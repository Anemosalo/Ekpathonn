import ARKit
import AVFoundation
import Combine
import Foundation
import QuartzCore
import UIKit

/// Fast-changing per-frame LiDAR and telemetry state observed only by live visual views
/// (CameraHUDView, RadarPanelView, DeveloperPlayingTelemetryView).
/// Kept separate from CompassEngine so 15 Hz depth updates never rebuild ContentView's Form
/// or interfere with taps on the Mode segmented picker.
final class CompassLiveHUD: ObservableObject {
    private(set) var slices: [Slice] = []
    /// Live mode: what is playing (at most 1 focused forward voice).
    private(set) var playing: [AttendedHazard] = []
    /// Live / Preview mode: all tracked obstacles (both active and muted), for the live camera HUD.
    private(set) var tracked: [AttendedHazard] = []
    /// Live horizontal field of view of the portrait camera preview, in radians.
    private(set) var cameraHFOV: Float = 0.85
    /// Live mode: your walking speed in m/s, from ARKit's tracking.
    private(set) var walkingSpeed: Float = 0
    /// Live mode: active walking corridor half-width in metres (mirrors AttentionFilter).
    private(set) var corridorHalfWidth: Float = 0.38

    /// Batches per-frame updates into at most one objectWillChange notification and skips
    /// notifying entirely when nothing visually changed.
    func update(
        slices: [Slice]? = nil,
        playing: [AttendedHazard]? = nil,
        tracked: [AttendedHazard]? = nil,
        walkingSpeed: Float? = nil,
        cameraHFOV: Float? = nil,
        corridorHalfWidth: Float? = nil
    ) {
        var changed = false
        if let newSlices = slices, !Self.slicesEqual(self.slices, newSlices) {
            changed = true
        }
        if let newPlaying = playing, !Self.attendedEqual(self.playing, newPlaying) {
            changed = true
        }
        if let newTracked = tracked, !Self.attendedEqual(self.tracked, newTracked) {
            changed = true
        }
        if let newSpeed = walkingSpeed {
            let speedChanged = abs(self.walkingSpeed - newSpeed) >= 0.05
                || (self.walkingSpeed > 0.25) != (newSpeed > 0.25)
                || (newSpeed == 0 && self.walkingSpeed != 0)
            if speedChanged { changed = true }
        }
        if let newHFOV = cameraHFOV, abs(self.cameraHFOV - newHFOV) > 0.01 {
            changed = true
        }
        if let newCorridor = corridorHalfWidth, abs(self.corridorHalfWidth - newCorridor) > 0.01 {
            changed = true
        }
        guard changed else { return }

        objectWillChange.send()
        if let newSlices = slices { self.slices = newSlices }
        if let newPlaying = playing { self.playing = newPlaying }
        if let newTracked = tracked { self.tracked = newTracked }
        if let newSpeed = walkingSpeed { self.walkingSpeed = newSpeed }
        if let newHFOV = cameraHFOV, abs(self.cameraHFOV - newHFOV) > 0.01 { self.cameraHFOV = newHFOV }
        if let newCorridor = corridorHalfWidth, abs(self.corridorHalfWidth - newCorridor) > 0.01 {
            self.corridorHalfWidth = newCorridor
        }
    }

    func clearLive() {
        update(playing: [], tracked: [], walkingSpeed: 0, corridorHalfWidth: 0.38)
    }

    private static func optionalFloatClose(_ a: Float?, _ b: Float?, tol: Float = 0.005) -> Bool {
        switch (a, b) {
        case (nil, nil): return true
        case let (x?, y?): return abs(x - y) <= tol
        default: return false
        }
    }

    private static func slicesEqual(_ a: [Slice], _ b: [Slice]) -> Bool {
        guard a.count == b.count else { return false }
        for i in a.indices {
            let x = a[i], y = b[i]
            if abs(x.centerAngle - y.centerAngle) > 0.001
                || !optionalFloatClose(x.distance, y.distance)
                || !optionalFloatClose(x.dropDistance, y.dropDistance)
                || !optionalFloatClose(x.dropDepth, y.dropDepth)
                || !optionalFloatClose(x.stepUpDistance, y.stepUpDistance) {
                return false
            }
        }
        return true
    }

    private static func attendedEqual(_ a: [AttendedHazard], _ b: [AttendedHazard]) -> Bool {
        guard a.count == b.count else { return false }
        for i in a.indices {
            let x = a[i], y = b[i]
            if x.id != y.id
                || x.hazard.type != y.hazard.type
                || abs(x.hazard.angle - y.hazard.angle) > 0.005
                || abs(x.hazard.distance - y.hazard.distance) > 0.005
                || x.hazard.remembered != y.hazard.remembered
                || x.hazard.isStepUp != y.hazard.isStepUp
                || x.hazard.isParallelCurb != y.hazard.isParallelCurb
                || !optionalFloatClose(x.hazard.dropDepth, y.hazard.dropDepth)
                || abs(x.presence - y.presence) > 0.005
                || abs(x.target - y.target) > 0.005
                || x.reason != y.reason
                || x.label != y.label
                || x.role != y.role
                || x.inCorridor != y.inCorridor
                || x.isChokePoint != y.isChokePoint
                || !optionalFloatClose(x.chokeGapWidth, y.chokeGapWidth) {
                return false
            }
        }
        return true
    }
}

/// Minimal delegate that listens only for ARSession configuration errors (no per-frame callback)
/// so a custom 30 fps video format can fall back cleanly to ARKit's default if unsupported.
private final class ARSessionErrorDelegate: NSObject, ARSessionDelegate {
    var onFail: ((Error) -> Void)?

    func session(_ session: ARSession, didFailWithError error: Error) {
        onFail?(error)
    }
}

/// Ties it together: ARKit depth → slices → hazards → center-corridor quiet filter → 1 spatial voice.
/// Everything runs on the main thread except audio synthesis and background vision requests.
final class CompassEngine: ObservableObject {
    /// Target rate for the LiDAR depth & hazard pipeline (the poll timer stays at 30 Hz for
    /// head tracking and the test-tone tap clock).
    static let depthHz: Double = 15
    /// Slightly below 1/depthHz (8 ms jitter allowance) so 30 fps ARFrames hit every 2nd frame reliably.
    private static let minDepthInterval: TimeInterval = (1.0 / depthHz) - 0.008
    /// Tolerate ~0.4 s of missing depth before silencing Live mode (12 frames at 30 Hz → 6 frames at 15 Hz).
    private static let missingDepthLimit: Int = max(1, Int((0.4 * depthHz).rounded()))

    enum Mode: String, CaseIterable, Identifiable {
        case numbers = "Numbers"     // build step 1: depth slices on screen, no sound
        case testTone = "Test tone"  // build step 2: one sound you place by hand
        case live = "Live"           // build step 3: slices drive the sound
        var id: String { rawValue }
    }

    enum SoundStyle: String, CaseIterable, Identifiable {
        case continuous = "Continuous wave"
        case tapping = "Tapping sound"
        var id: String { rawValue }
    }

    /// Separate ObservableObject for high-frequency HUD/radar data (never invalidates ContentView's Form).
    let hud = CompassLiveHUD()

    @Published var mode: Mode = .numbers {
        didSet {
            guard mode != oldValue else { return }
            modeChanged()
        }
    }
    @Published private(set) var status = "Starting…"
    @Published private(set) var audioError: String?
    @Published private(set) var floorFromPlane = false
    @Published private(set) var floorFromDepth = false
    /// Live mode: keep obstacles and drops after they leave the camera's 3D view frustum.
    @Published var rememberObstacles = true { didSet { memory.reset() } }
    /// Live mode: quiet by default. Off = every obstacle inside the corridor plays, for comparison.
    @Published var quietFilter = true { didSet { attention.enabled = quietFilter; attention.reset() } }
    /// Toggle between Continuous wave (smooth warm octave) and Tapping sound (soft organic wooden tap).
    @Published var soundStyle: SoundStyle = .continuous { didSet { soundStyleChanged() } }
    /// Off = precise 1:1 angles without spanning wide. On = gently widens narrow forward angles.
    @Published var wideDirectionality: Bool = false { didSet { syncWideDirectionality() } }
    /// Pre-recorded voice callouts ("Stairs up", "Stairs down", "Step down", "Step up") with anti-spam memory.
    @Published var voiceCalloutsEnabled: Bool = true {
        didSet {
            if !voiceCalloutsEnabled {
                calloutPlayer.stop()
                activeCalloutBanner = nil
            }
        }
    }
    /// Language for bundled pre-recorded voice callouts (Greek or English).
    @Published var calloutLanguage: CalloutLanguage = CalloutLanguage(
        rawValue: UserDefaults.standard.string(forKey: "compass.calloutLanguage") ?? "el"
    ) ?? .greek {
        didSet {
            UserDefaults.standard.set(calloutLanguage.rawValue, forKey: "compass.calloutLanguage")
        }
    }
    /// Briefly shown on the camera HUD when a pre-recorded callout speaks.
    @Published private(set) var activeCalloutBanner: String? = nil
    /// On-demand "What am I looking at?" state (Step 6).
    @Published private(set) var isDescribing: Bool = false
    @Published private(set) var isSpeakingDescription: Bool = false
    @Published private(set) var lastDescription: String = ""
    @Published private(set) var lastDescriptionMeta: String = ""
    @Published private(set) var showDescriptionCaption: Bool = false
    /// Push-to-talk: true while the talk button is held and the microphone records the question.
    @Published private(set) var isListening: Bool = false
    /// What the AI heard the user ask last (shown above the answer on the caption card).
    @Published private(set) var lastHeard: String = ""
    /// Live mode: ask the small center-focused vision model for dynamic scene & object context.
    @Published var aiContextEnabled = true { didSet { aiContextToggled() } }
    /// On = ~1.8 s active / 4.5 s idle (fits gemini-decision-1 Free Tier & Paid Tier).
    @Published var aiFastMode = true { didSet { contextAdvisor.fastPolling = aiFastMode } }
    /// Backend URL for the vision context server (stored locally in UserDefaults).
    @Published var contextServerURL: String = UserDefaults.standard.string(forKey: "compass.contextServerURL") ?? "http://localhost:8787" {
        didSet {
            UserDefaults.standard.set(contextServerURL, forKey: "compass.contextServerURL")
            contextAdvisor.serverURL = contextServerURL
        }
    }
    @Published private(set) var contextStatus = "Idle"
    @Published private(set) var contextScene = ""
    @Published private(set) var contextMode: ContextMode? = nil
    @Published private(set) var contextSummary = ""
    @Published private(set) var contextCues: [AnchoredCue] = []
    @Published private(set) var contextActive = false
    /// e.g. "AI checked 6 · 4 false alarms caught · 1 confirmed".
    @Published private(set) var verifierSummary = ""

    // Test tone (step 2)
    @Published var testType: HazardType = .object { didSet { updateTestTone() } }
    @Published var testAngle: Float = 0 { didSet { updateTestTone() } }        // degrees, + = right
    @Published var testDistance: Float = 1.5 { didSet { updateTestTone() } }   // metres
    @Published var hideTestAngle = false

    // Head tracking
    @Published var headTracking = false { didSet { headTrackingChanged() } }
    @Published var flipHeadYaw = false { didSet { applyHeadYaw() } }
    @Published private(set) var headphonesMotionAvailable = false

    /// Shared ARSession so the live camera HUD renders the exact same camera stream with zero extra overhead.
    var arSession: ARSession { session }

    private let session = ARSession()
    private let slicer = DepthSlicer()
    private let audio = SpatialAudio()
    private let head = HeadTracker()
    private let memory = ObstacleMemory()
    private let attention = AttentionFilter()
    private let contextAdvisor = ContextAdvisor()
    /// AI verdicts on LiDAR's own step / curb candidates ("LiDAR proposes, the AI checks").
    private let verifier = HazardVerifier()
    private let calloutPlanner = CalloutPlanner()
    private let calloutPlayer = VoiceCalloutPlayer()
    private var bannerClearWorkItem: DispatchWorkItem? = nil
    private var captionClearWorkItem: DispatchWorkItem? = nil
    private let questionRecorder = VoiceQuestionRecorder()
    private var talkStartedAt: CFTimeInterval = 0
    /// Started by a VoiceOver double-tap or the magic tap: ends on the next one, never treated as a quick tap.
    private var talkIsToggle = false
    /// This press started by cutting off a spoken answer: a quick tap then only stops it.
    private var pressInterruptedSpeech = false
    private let haptics = TalkHaptics()
    private var talkAutoSend: DispatchWorkItem? = nil
    private var talkHistory: [(question: String, answer: String, at: Date)] = []
    private var lastSeenHazards: [Hazard] = []
    private var pathVoiceID: Int? = nil
    private var timer: Timer?
    private var missingDepthFrames = 0
    private var lastFrameTimestamp: TimeInterval = 0
    private var lastDepthTimestamp: TimeInterval = 0
    private var bodyYaw: Float = 0
    private var bodyYawZero: Float = 0
    private var started = false
    private var modeTransitionID: UInt64 = 0
    private var audioStarted = false
    private var lastSyncedContextReceivedAt: TimeInterval? = nil
    private var sessionDelegate: ARSessionErrorDelegate? = nil
    private var usingCustomVideoFormat = false
    private var trackingLimitedSince: TimeInterval? = nil

    /// The running engine, so Siri and Back Tap (AskCompassIntent) can start a question.
    static weak var current: CompassEngine?
    /// Set when Siri or Back Tap asked before the app had started: listen as soon as it's ready.
    static var pendingAsk = false

    func start() {
        guard !started else { return }
        started = true
        CompassEngine.current = self
        if head.isAvailable != headphonesMotionAvailable {
            headphonesMotionAvailable = head.isAvailable
        }
        head.onUpdate = { [weak self] in self?.applyHeadYaw() }
        contextAdvisor.serverURL = contextServerURL
        contextAdvisor.fastPolling = aiFastMode
        contextAdvisor.onUpdate = { [weak self] in self?.syncContextState() }
        audio.tapMode = (soundStyle == .tapping)
        syncWideDirectionality()
        calloutPlayer.onSpeakingChanged = { [weak self] speaking in
            self?.audio.setDucked(speaking)
        }
        calloutPlayer.preload()
        haptics.prepare()

        // Poll 30 times a second (drives Test tone tap clock even without LiDAR, and keeps head tracking responsive).
        let t = Timer(timeInterval: 1.0 / 30.0, repeats: true) { [weak self] _ in
            self?.tick()
        }
        // .common: keeps ticking while the user scrolls the screen or drags a slider
        // (the default mode paused all detection and sound during touches).
        RunLoop.main.add(t, forMode: .common)
        timer = t

        // If returning from stop() while already in Live or Test tone mode, resume audio cleanly.
        if mode == .live || mode == .testTone {
            scheduleAudioStart(for: mode, transitionID: modeTransitionID)
        }

        guard ARWorldTrackingConfiguration.supportsFrameSemantics(.sceneDepth) else {
            let msg = "No LiDAR on this iPhone, so no depth. Test tone still works."
            if status != msg { status = msg }
            return
        }
        let delegate = ARSessionErrorDelegate()
        delegate.onFail = { [weak self] error in
            DispatchQueue.main.async {
                self?.handleARSessionFailure(error)
            }
        }
        sessionDelegate = delegate
        session.delegate = delegate

        let config = makeARConfiguration(useDefaultVideoFormat: false)
        session.run(config)
    }

    func stop() {
        modeTransitionID &+= 1
        timer?.invalidate()
        timer = nil
        session.pause()
        session.delegate = nil
        sessionDelegate = nil
        usingCustomVideoFormat = false
        audio.stop()
        audioStarted = false
        calloutPlayer.stop()
        calloutPlanner.reset()
        stopListening(send: false)
        if activeCalloutBanner != nil { activeCalloutBanner = nil }
        if isDescribing { isDescribing = false }
        if isSpeakingDescription { isSpeakingDescription = false }
        if showDescriptionCaption { showDescriptionCaption = false }
        head.stop()
        verifier.reset()
        if !verifierSummary.isEmpty { verifierSummary = "" }
        contextAdvisor.reset()
        syncContextState()
        lastFrameTimestamp = 0
        lastDepthTimestamp = 0
        missingDepthFrames = 0
        trackingLimitedSince = nil
        memory.reset()
        attention.reset()
        hud.clearLive()
        started = false
    }

    func testContextServer() {
        contextAdvisor.serverURL = contextServerURL
        contextStatus = "Testing…"
        contextAdvisor.checkHealth { [weak self] ok, message in
            guard let self = self else { return }
            self.contextStatus = message
            if !ok { self.contextActive = false }
        }
    }

    func randomizeTestAngle() {
        hideTestAngle = true
        testAngle = Float(Int.random(in: -36...36) * 5)
    }

    func recenterHead() {
        head.recenter()
        bodyYawZero = bodyYaw
        applyHeadYaw()
    }

    /// Plays one bundled pre-recorded voice callout immediately so the user can test volume & language.
    func previewCallout(_ kind: CalloutKind) {
        try? CompassAudioSession.activate()
        speakCallout(kind, interruptDescription: true)
    }

    /// On-demand "What am I looking at?" (Step 6): sends the current upright camera frame + LiDAR readings
    /// to POST /describe and speaks a concise 1–2 sentence description in Greek or English (no turn directions).
    /// Tapping while speaking stops playback immediately.
    func describeWhatISee() {
        describeWhatISee(haptic: true)
    }

    private func describeWhatISee(haptic: Bool) {
        if isSpeakingDescription {
            calloutPlayer.stop()
            isSpeakingDescription = false
            showDescriptionCaption = false
            return
        }
        guard !isDescribing, !isListening else { return }

        if haptic { UIImpactFeedbackGenerator(style: .medium).impactOccurred() }
        lastHeard = ""
        guard let frame = session.currentFrame else {
            let msg = calloutLanguage == .greek
                ? "Η κάμερα δεν είναι ακόμη έτοιμη."
                : "Camera is not ready yet."
            presentDescription(msg, meta: "Camera waiting")
            return
        }

        contextAdvisor.serverURL = contextServerURL
        isDescribing = true
        captionClearWorkItem?.cancel()
        showDescriptionCaption = true
        lastDescription = calloutLanguage == .greek ? "Κοιτάζω μπροστά…" : "Looking ahead…"
        lastDescriptionMeta = ""

        let lang = calloutLanguage
        let hazardsSnapshot = lastSeenHazards
        contextAdvisor.describe(frame: frame, hazards: hazardsSnapshot, language: lang) { [weak self] result in
            guard let self = self else { return }
            self.isDescribing = false
            switch result {
            case .success(let payload):
                self.presentDescription(payload.text, meta: "\(payload.latencyMs) ms · \(payload.model)")
            case .failure(let error):
                let fallback = self.offlineLidarDescription(hazards: hazardsSnapshot, language: lang)
                self.presentDescription(fallback, meta: "Offline fallback (\(error.localizedDescription))")
            }
        }
    }

    /// Opening the app is all a blind user should need: switch to Live guidance, then say so and vibrate,
    /// so they know it's working without looking at the screen.
    func startGuidanceAndAnnounce() {
        if mode != .live { mode = .live }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) { [weak self] in
            guard let self = self, self.mode == .live, !self.isListening, !self.isDescribing else { return }
            if CompassEngine.pendingAsk {
                CompassEngine.pendingAsk = false
                self.toggleTalk()
                return
            }
            UINotificationFeedbackGenerator().notificationOccurred(.success)
            self.calloutPlayer.speakDescription(self.calloutLanguage == .greek
                ? "Το Compass είναι έτοιμο."
                : "Compass is ready.", language: self.calloutLanguage)
        }
    }

    // MARK: - Push-to-talk ("Ask Compass")
    //
    // Hold the talk button, ask out loud, let go. Only what is said while the button is held is recorded, so
    // other people talking nearby can't trigger it (the backend is also told to ignore background voices).
    // A quick tap (under 0.35 s) keeps the old one-tap "What am I looking at?". On Compass Glasses the same
    // flow runs from a button on top of the right arm.

    /// The finger went down on the talk button.
    func talkPressBegan() {
        haptics.pressed()
        talkIsToggle = false
        pressInterruptedSpeech = isSpeakingDescription
        beginListening()
    }

    /// The finger came up: a quick tap describes the view, a hold sends the question.
    func talkPressEnded() {
        guard isListening, !talkIsToggle else { return }
        if CACurrentMediaTime() - talkStartedAt < 0.35 {
            stopListening(send: false)
            if !pressInterruptedSpeech { describeWhatISee(haptic: false) }
        } else {
            stopListening(send: true)
        }
    }

    /// VoiceOver double-tap and the two-finger magic tap: first one starts listening, the next one sends.
    func toggleTalk() {
        if isListening {
            stopListening(send: true)
        } else {
            haptics.pressed()
            talkIsToggle = true
            beginListening()
        }
    }

    private func beginListening() {
        // Speaking over the answer stops it, like interrupting a person.
        if isSpeakingDescription {
            calloutPlayer.stop()
            isSpeakingDescription = false
        }
        guard !isListening, !isDescribing else { return }

        if VoiceQuestionRecorder.permissionDenied {
            presentDescription(calloutLanguage == .greek
                ? "Το μικρόφωνο είναι κλειστό για το Compass. Άνοιξέ το στις Ρυθμίσεις, στο Compass."
                : "The microphone is off for Compass. Turn it on in Settings, Compass.",
                meta: "Microphone denied")
            haptics.problem()
            return
        }
        if VoiceQuestionRecorder.permissionGranted {
            startRecordingQuestion()
            return
        }
        // First use: the permission alert takes the touch, so don't start recording behind it.
        VoiceQuestionRecorder.requestPermission { [weak self] granted in
            guard let self = self, granted else { return }
            self.presentDescription(self.calloutLanguage == .greek
                ? "Το μικρόφωνο είναι έτοιμο. Κράτα πατημένο το κουμπί και ρώτα."
                : "The microphone is ready. Hold the button and ask.",
                meta: "Microphone allowed")
        }
    }

    private func startRecordingQuestion() {
        guard !isListening, !isDescribing else { return }
        do {
            try questionRecorder.start()
        } catch {
            presentDescription(calloutLanguage == .greek
                ? "Το μικρόφωνο δεν ξεκίνησε. Δοκίμασε ξανά."
                : "The microphone didn't start. Try again.",
                meta: "Mic error (\(error.localizedDescription))")
            haptics.problem()
            return
        }
        talkStartedAt = CACurrentMediaTime()
        isListening = true
        lastHeard = ""
        captionClearWorkItem?.cancel()
        showDescriptionCaption = true
        lastDescription = calloutLanguage == .greek ? "Σε ακούω…" : "Listening…"
        lastDescriptionMeta = ""
        haptics.startListening(maxDuration: VoiceQuestionRecorder.maxDuration)

        talkAutoSend?.cancel()
        let work = DispatchWorkItem { [weak self] in
            guard let self = self, self.isListening else { return }
            self.stopListening(send: true)
        }
        talkAutoSend = work
        DispatchQueue.main.asyncAfter(deadline: .now() + VoiceQuestionRecorder.maxDuration, execute: work)
    }

    private func stopListening(send: Bool) {
        talkAutoSend?.cancel()
        talkAutoSend = nil
        talkIsToggle = false
        guard isListening else { return }
        isListening = false
        haptics.stopListening()
        guard send else {
            questionRecorder.stopAndDiscard()
            showDescriptionCaption = false
            return
        }
        guard let recording = questionRecorder.finish(), recording.duration >= 0.3 else {
            haptics.problem()
            presentDescription(calloutLanguage == .greek
                ? "Δεν σε άκουσα. Κράτα πατημένο το κουμπί όσο μιλάς."
                : "I didn't hear you. Keep holding the button while you speak.",
                meta: "Too short")
            return
        }
        // Nobody spoke into the phone (only a hum or far-away voices): don't send it.
        guard recording.peakPower > -42 else {
            haptics.problem()
            presentDescription(calloutLanguage == .greek
                ? "Δεν σε άκουσα. Μίλα πιο κοντά στο τηλέφωνο."
                : "I didn't hear you. Speak closer to the phone.",
                meta: String(format: "Too quiet (%.0f dB)", recording.peakPower))
            return
        }
        haptics.sent()
        sendQuestion(recording)
    }

    private func sendQuestion(_ recording: VoiceQuestionRecorder.Recording) {
        guard let frame = session.currentFrame else {
            presentDescription(calloutLanguage == .greek ? "Η κάμερα δεν είναι ακόμη έτοιμη." : "Camera is not ready yet.",
                               meta: "Camera waiting")
            return
        }
        contextAdvisor.serverURL = contextServerURL
        isDescribing = true
        lastDescription = calloutLanguage == .greek ? "Σκέφτομαι…" : "Thinking…"

        // Follow-ups only make sense for a couple of minutes; after that every question starts fresh.
        talkHistory.removeAll { Date().timeIntervalSince($0.at) > 120 }
        let history = talkHistory.suffix(4).map { AskTurnPayload(question: $0.question, answer: $0.answer) }
        let lang = calloutLanguage
        let hazardsSnapshot = lastSeenHazards
        contextAdvisor.ask(frame: frame, audioWAV: recording.data, hazards: hazardsSnapshot, language: lang,
                           history: Array(history)) { [weak self] result in
            guard let self = self else { return }
            self.isDescribing = false
            switch result {
            case .success(let payload):
                self.lastHeard = payload.understood ? payload.heard : ""
                if payload.understood && !payload.heard.isEmpty {
                    self.talkHistory.append((payload.heard, payload.answer, Date()))
                }
                if payload.understood { self.haptics.answerArrived() } else { self.haptics.problem() }
                self.presentDescription(payload.answer, meta: "\(payload.latencyMs) ms · \(payload.model)")
            case .failure(let error):
                let busy = (error as NSError).code == 429
                let prefix: String
                if busy {
                    prefix = lang == .greek ? "Το AI είναι απασχολημένο, ρώτα ξανά σε λίγο." : "The AI is busy, ask again in a moment."
                } else {
                    prefix = lang == .greek ? "Δεν μπορώ να απαντήσω χωρίς σύνδεση." : "I can't answer without a connection."
                }
                let lidar = self.offlineLidarDescription(hazards: hazardsSnapshot, language: lang)
                    .replacingOccurrences(of: "Χωρίς σύνδεση με τον διακομιστή. ", with: "")
                    .replacingOccurrences(of: "Χωρίς σύνδεση. ", with: "")
                    .replacingOccurrences(of: "Server offline. ", with: "")
                self.haptics.problem()
                self.presentDescription("\(prefix) \(lidar)", meta: "Ask failed (\(error.localizedDescription))")
            }
        }
    }

    // MARK: - Private

    private func tick() {
        if mode == .testTone {
            audio.tickTestTone(time: CACurrentMediaTime(), distance: testDistance)
            if !hud.tracked.isEmpty || !hud.playing.isEmpty {
                hud.clearLive()
            }
        }

        guard let frame = session.currentFrame, frame.timestamp != lastFrameTimestamp else { return }
        lastFrameTimestamp = frame.timestamp

        let text = describe(frame.camera.trackingState)
        if text != status { status = text }
        if head.isAvailable != headphonesMotionAvailable {
            headphonesMotionAvailable = head.isAvailable
            if !head.isAvailable && headTracking { headTracking = false }   // AirPods gone: stop rotating by a frozen yaw
        }

        // Keep body yaw and AirPods head-tracking compensation responsive at full 30 Hz even on skipped depth ticks.
        let transform = frame.camera.transform
        let rawForward = SIMD2<Float>(-transform.columns.2.x, -transform.columns.2.z)
        let flatLen = simd_length(rawForward)
        if flatLen > 0.3 {
            let forward = rawForward / flatLen
            bodyYaw = atan2(-forward.x, -forward.y)
            if headTracking { applyHeadYaw() }
        }

        // Run the depth & hazard pipeline at ~depthHz (15 Hz) using frame timestamps so dropped ticks recover cleanly.
        if lastDepthTimestamp > 0,
           frame.timestamp >= lastDepthTimestamp,
           frame.timestamp - lastDepthTimestamp < Self.minDepthInterval {
            return
        }
        lastDepthTimestamp = frame.timestamp

        guard let result = slicer.process(frame: frame) else {
            // Tolerate ~0.4 s without depth (a glitch, or the phone tilted steeply down at a curb).
            missingDepthFrames += 1
            if mode == .live && missingDepthFrames == Self.missingDepthLimit { silenceLive() }
            return
        }
        missingDepthFrames = 0
        if result.floorFromPlane != floorFromPlane { floorFromPlane = result.floorFromPlane }
        if result.floorFromDepth != floorFromDepth { floorFromDepth = result.floorFromDepth }
        bodyYaw = result.bodyYaw

        let camT = frame.camera.transform
        let imgW = Float(frame.camera.imageResolution.width)
        let imgH = Float(frame.camera.imageResolution.height)
        let fx = max(1, frame.camera.intrinsics[0][0])
        let fy = max(1, frame.camera.intrinsics[1][1])
        let isLandscape = abs(camT.columns.1.y) >= abs(camT.columns.0.y)
        let hfov = isLandscape ? 2 * atan(imgW / (2 * fx)) : 2 * atan(imgH / (2 * fy))

        if mode == .live {
            let rawSeen = HazardMapper.hazards(from: result.slices, maxCount: Int.max,
                                               position: result.position, forward: result.forward,
                                               wallPlanes: result.wallPlanes, floorY: result.floorY)
            let seen = enrichVerticalExtent(rawSeen, from: result)
            lastSeenHazards = seen
            var candidates = seen
            var remembered: [Hazard] = []
            let trackingNormal: Bool
            if case .normal = frame.camera.trackingState {
                trackingNormal = true
            } else {
                trackingNormal = false
            }
            let trackingOK = updateTrackingGuard(frame.camera.trackingState, time: frame.timestamp)
            if rememberObstacles && trackingOK {
                let k = frame.camera.intrinsics
                let frustum = CameraFrustum(
                    invTransform: camT.inverse,
                    fx: k[0][0],
                    fy: k[1][1],
                    cx: k[2][0],
                    cy: k[2][1],
                    width: imgW,
                    height: imgH,
                    maxRange: SoundConfig.farDistance
                )
                let liveSlices = result.slices.map { (angle: $0.centerAngle, distance: $0.distance) }
                remembered = memory.update(
                    seen: seen,
                    position: result.position,
                    forward: result.forward,
                    halfSpan: min(hfov * 0.5, slicer.span * 0.5),
                    viewRange: SoundConfig.farDistance,
                    time: frame.timestamp,
                    dropViewRange: HazardMapper.dropMaxRange,
                    frustum: frustum,
                    floorY: result.floorY,
                    liveSlices: liveSlices,
                    walking: attention.speed > attention.walkingSpeed
                )
                candidates += remembered
            }
            var activeContext: SceneContext? = nil
            if aiContextEnabled {
                contextAdvisor.consider(frame: frame, result: result, hazards: candidates, walkingSpeed: attention.speed)
                activeContext = contextAdvisor.activeContext(at: frame.timestamp)
                if let ctx = activeContext {
                    candidates += ctx.blindspotHazards(
                        position: result.position,
                        forward: result.forward,
                        existing: candidates,
                        maxRange: SoundConfig.farDistance
                    )
                } else if contextActive {
                    contextActive = false
                    if contextStatus != "Stale (LiDAR fallback)" {
                        contextStatus = "Stale (LiDAR fallback)"
                    }
                }
            }
            let bodyRight = SIMD2<Float>(-result.forward.y, result.forward.x)
            let dropEdges: [(world: SIMD2<Float>, depth: Float)] = result.slices.compactMap { s in
                guard let d = s.dropDistance else { return nil }
                let w = result.position + result.forward * (cos(s.centerAngle) * d)
                                        + bodyRight * (sin(s.centerAngle) * d)
                return (world: w, depth: s.dropDepth ?? 0.25)
            }
            let verifier = self.verifier
            let rejected: ((SIMD2<Float>, Bool, Float?) -> Bool)? = aiContextEnabled
                ? { world, isDown, depth in
                    verifier.verdict(near: world, kind: isDown ? .stepDown : .stepUp, depth: depth) == .falseAlarm
                }
                : nil
            let attended = attention.update(hazards: candidates, position: result.position,
                                            forward: result.forward, time: frame.timestamp,
                                            context: activeContext, isRejected: rejected,
                                            dropEdges: dropEdges, trackingNormal: trackingNormal)
            if aiContextEnabled { askVerifier(frame: frame, result: result, seen: seen) }
            let chosen = assignPathVoice(attended, time: frame.timestamp)
            if voiceCalloutsEnabled {
                evaluateCallouts(seen: seen, remembered: remembered, result: result,
                                 context: activeContext, time: frame.timestamp)
            }
            let newPlaying = chosen.flatMap { ($0.presence > 0.02 || $0.target > 0) ? [$0] : [] } ?? []
            let newTracked = attention.tracked.map { item in
                var copy = item
                if let c = chosen, item.id == c.id { copy.role = c.role }
                return copy
            }
            hud.update(
                slices: result.slices,
                playing: newPlaying,
                tracked: newTracked,
                walkingSpeed: attention.speed,
                cameraHFOV: hfov,
                corridorHalfWidth: attention.activeCorridorHalfWidth
            )
        } else if mode == .numbers {
            let seen = HazardMapper.hazards(from: result.slices, maxCount: Int.max,
                                            position: result.position, forward: result.forward,
                                            wallPlanes: result.wallPlanes, floorY: result.floorY)
            lastSeenHazards = seen
            let newTracked = seen.enumerated().map { idx, h in
                AttendedHazard(id: -(idx + 1), hazard: h, presence: 0, target: 0, reason: "LiDAR preview")
            }
            hud.update(
                slices: result.slices,
                playing: [],
                tracked: newTracked,
                walkingSpeed: 0,
                cameraHFOV: hfov
            )
        } else {
            hud.update(slices: result.slices, cameraHFOV: hfov)
        }
    }

    /// Strictly 1 forward voice ("Path", "Gap", or "Drop") chosen from AttentionFilter's
    /// approved hazards (single source of truth), with stickiness hysteresis and smooth crossfade.
    private func assignPathVoice(_ attended: [AttendedHazard], time: TimeInterval) -> AttendedHazard? {
        let pool = attended.filter { $0.target > 0 || $0.presence > 0.005 }
        guard !pool.isEmpty else {
            pathVoiceID = nil
            audio.sync(hazard: nil, time: time)
            return nil
        }

        // A close obstacle inside the walking path (or forming a choke point) under 1 m
        // outranks a drop off to the side, but NEVER outranks a drop crossing the walking path.
        let closeBlocker = pool.contains {
            $0.hazard.type != .drop
                && ($0.inCorridor || $0.isChokePoint)
                && $0.hazard.distance < 1.0
                && max($0.presence, $0.target) > 0.3
        }
        func pathScore(_ a: AttendedHazard) -> Float {
            let inPath = a.inCorridor || a.isChokePoint
            let dropBonus: Float
            if a.hazard.type == .drop {
                dropBonus = (closeBlocker && !a.inCorridor) ? 0 : 100
            } else {
                dropBonus = 0
            }
            var s: Float = dropBonus
            s += max(a.presence, a.target) * 3.0
            s += max(0, SoundConfig.farDistance - a.hazard.distance)
            if inPath { s += 0.60 }
            if a.isChokePoint { s += 0.35 }
            s += max(0, 1.0 - abs(a.hazard.angle) / 0.60) * 0.45
            if a.id == pathVoiceID { s += 0.50 }
            return s
        }

        guard var bestPath = pool.max(by: { pathScore($0) < pathScore($1) }) else {
            pathVoiceID = nil
            audio.sync(hazard: nil, time: time)
            return nil
        }

        if bestPath.hazard.type == .drop {
            bestPath.role = "Drop"
        } else if bestPath.isChokePoint {
            bestPath.role = "Gap"
        } else {
            bestPath.role = "Path"
        }
        pathVoiceID = bestPath.id
        audio.sync(
            hazard: (key: bestPath.id, hazard: bestPath.hazard, presence: bestPath.presence, target: bestPath.target),
            time: time
        )
        return bestPath
    }

    private func silenceLive() {
        audio.silenceAll()   // spoken callouts and descriptions are left to finish
        pathVoiceID = nil
        hud.clearLive()
    }

    private func evaluateCallouts(seen: [Hazard], remembered: [Hazard] = [], result: DepthResult,
                                  context: SceneContext?, time: TimeInterval) {
        let bodyRight = SIMD2<Float>(-result.forward.y, result.forward.x)
        var observations: [CalloutObservation] = []

        // 1. Offline 15 Hz LiDAR drops & single steps up:
        //    - Drop >= 35 cm below floor = stairs down; 11–34 cm = single step down
        //    - Low plateau 10–27 cm above floor with open air above = single step up
        for h in seen {
            let world = result.position + result.forward * (cos(h.angle) * h.distance)
                                        + bodyRight * (sin(h.angle) * h.distance)
            if h.type == .drop {
                let kind: CalloutKind = (h.dropDepth ?? 0.25) >= 0.35 ? .stairsDown : .stepDown
                // Skip shallow curbs running safely parallel beside the walking path (never stairs down).
                if kind == .stepDown && attention.isParallelCurb(hazard: h, position: result.position, forward: result.forward) {
                    continue
                }
                // Stairs are never delayed or vetoed. A single step waits briefly for the AI's check.
                let gate = kind == .stairsDown ? (skip: false, confirmed: false)
                                               : verifyGate(world: world, kind: .stepDown, distance: h.distance,
                                                            depth: h.dropDepth, time: time)
                if gate.skip { continue }
                observations.append(CalloutObservation(
                    kind: kind,
                    world: world,
                    distance: h.distance,
                    angle: h.angle,
                    preConfirmed: gate.confirmed
                ))
            } else if h.isStepUp {
                let gate = verifyGate(world: world, kind: .stepUp, distance: h.distance, depth: nil, time: time)
                if gate.skip { continue }
                observations.append(CalloutObservation(
                    kind: .stepUp,
                    world: world,
                    distance: h.distance,
                    angle: h.angle,
                    preConfirmed: gate.confirmed
                ))
            }
        }

        // 1b. Remembered blind-zone drops that left the bottom of the FOV while deep (>= 0.35 m) or
        //     already verified/in-flight (never re-trigger a rejected false alarm or parallel curb).
        for h in remembered where h.type == .drop {
            let world = result.position + result.forward * (cos(h.angle) * h.distance)
                                        + bodyRight * (sin(h.angle) * h.distance)
            let isDeep = (h.dropDepth ?? 0.25) >= 0.35
            if isDeep {
                observations.append(CalloutObservation(
                    kind: .stairsDown,
                    world: world,
                    distance: h.distance,
                    angle: h.angle,
                    preConfirmed: false
                ))
            } else if attention.isParallelCurb(hazard: h, position: result.position, forward: result.forward) {
                continue
            } else if aiContextEnabled, let spot = verifier.spot(near: world, kind: .stepDown, depth: h.dropDepth),
                      spot.verdict != .falseAlarm {
                let gate = verifyGate(world: world, kind: .stepDown, distance: h.distance,
                                      depth: h.dropDepth, time: time)
                if !gate.skip {
                    observations.append(CalloutObservation(
                        kind: .stepDown,
                        world: world,
                        distance: h.distance,
                        angle: h.angle,
                        preConfirmed: gate.confirmed
                    ))
                }
            }
        }

        // 2. Fresh Vision AI elevation cues (catches stairs up, step up, and flat-held stairs/step down).
        if let ctx = context {
            for cue in ctx.cues {
                // Scene-level AI cues only announce stairs (which LiDAR can miss when the phone is held
                // flat). Single steps come from LiDAR and are checked spot by spot (verifyGate).
                guard let kind = calloutKind(for: cue), kind == .stairsDown || kind == .stairsUp else { continue }
                var dist = cue.estimatedDistance ?? 1.8
                // Prefer actual LiDAR distance if LiDAR sees a surface along the cue's direction.
                for h in seen {
                    let hWorld = result.position + result.forward * (cos(h.angle) * h.distance)
                                                 + bodyRight * (sin(h.angle) * h.distance)
                    let v = hWorld - cue.origin
                    let vLen = simd_length(v)
                    if vLen > 0.2, simd_dot(v / vLen, cue.worldDir) > 0.92 {
                        dist = min(dist, h.distance)
                    }
                }
                let world = cue.origin + cue.worldDir * dist
                let offset = world - result.position
                let liveDist = simd_length(offset)
                let liveAngle = atan2(simd_dot(offset, bodyRight), simd_dot(offset, result.forward))
                observations.append(CalloutObservation(
                    kind: kind,
                    world: world,
                    distance: liveDist,
                    angle: liveAngle,
                    preConfirmed: true
                ))
            }
        }

        if let triggered = calloutPlanner.update(observations: observations, position: result.position, time: time) {
            // Urgent downward callouts (stairs down / step down) must interrupt an ongoing scene description.
            speakCallout(triggered, interruptDescription: triggered.isDownward)
        }
    }

    /// Attaches measured world-space vertical extent (minY, maxY, groundY) from DepthSlicer slices
    /// onto HazardMapper outputs without editing HazardMapper.swift.
    private func enrichVerticalExtent(_ hazards: [Hazard], from result: DepthResult) -> [Hazard] {
        hazards.map { hazard in
            var h = hazard
            if h.type == .drop {
                let y = h.groundY ?? result.floorY
                h.groundY = y
                h.minY = y
                h.maxY = y
                return h
            }
            let loA = (h.minAngle ?? h.angle) - 0.01
            let hiA = (h.maxAngle ?? h.angle) + 0.01
            let inAngularSpan = result.slices.filter { $0.centerAngle >= loA && $0.centerAngle <= hiA }
            let nearMatching = inAngularSpan.filter { s in
                guard s.minY != nil, s.maxY != nil else { return false }
                if let d = s.distance, abs(d - h.distance) <= 0.30 { return true }
                if let su = s.stepUpDistance, abs(su - h.distance) <= 0.30 { return true }
                return false
            }
            let sourceSlices: [Slice]
            if !nearMatching.isEmpty {
                sourceSlices = nearMatching
            } else {
                let spanWithY = inAngularSpan.filter { $0.minY != nil && $0.maxY != nil }
                if !spanWithY.isEmpty {
                    sourceSlices = spanWithY
                } else if let closest = result.slices
                    .filter({ $0.minY != nil && $0.maxY != nil })
                    .min(by: { abs($0.centerAngle - h.angle) < abs($1.centerAngle - h.angle) }),
                    abs(closest.centerAngle - h.angle) <= 0.15 {
                    sourceSlices = [closest]
                } else {
                    sourceSlices = []
                }
            }
            if let minY = sourceSlices.compactMap({ $0.minY }).min(),
               let maxY = sourceSlices.compactMap({ $0.maxY }).max() {
                h.minY = minY
                h.maxY = maxY
            } else if h.isStepUp {
                let y = h.groundY ?? result.floorY
                h.groundY = y
                h.minY = y
                h.maxY = y + 0.22
            }
            if h.groundY == nil {
                h.groundY = result.floorY
            }
            return h
        }
    }

    /// Gates world-anchored ObstacleMemory on healthy ARKit tracking so relocalization or tracking loss
    /// cannot leave phantom obstacles in the user's path.
    private func updateTrackingGuard(_ state: ARCamera.TrackingState, time: TimeInterval) -> Bool {
        switch state {
        case .normal:
            trackingLimitedSince = nil
            return true
        case .notAvailable:
            trackingLimitedSince = time
            memory.reset()
            return false
        case .limited(let reason):
            switch reason {
            case .initializing, .relocalizing:
                trackingLimitedSince = time
                memory.reset()
                return false
            case .excessiveMotion, .insufficientFeatures:
                if trackingLimitedSince == nil { trackingLimitedSince = time }
                if time - (trackingLimitedSince ?? time) >= 0.5 {
                    memory.reset()
                    return false
                }
                return true
            @unknown default:
                trackingLimitedSince = time
                memory.reset()
                return false
            }
        }
    }

    /// How the AI's verdict on a LiDAR step affects its callout: skip it while the question is out
    /// (at most HazardVerifier.waitSeconds, never waiting closer than 1.35 m) or when the AI is
    /// confident it's not a step (only when distance >= 0.9 m); speak at once when confirmed, or
    /// after a wait (> 0.45 s) that ended in unsure / timeout / lost request; otherwise LiDAR alone.
    private func verifyGate(world: SIMD2<Float>, kind: HazardVerifier.Kind, distance: Float,
                            depth: Float? = nil, time: TimeInterval) -> (skip: Bool, confirmed: Bool) {
        guard aiContextEnabled else { return (false, false) }
        guard let spot = verifier.spot(near: world, kind: kind, depth: depth) else { return (false, false) }
        switch spot.verdict {
        case .pending:
            if distance < 1.35 { return (false, true) }
            if time - spot.askedAt < verifier.waitSeconds { return (true, false) }
            return (false, time - spot.askedAt > calloutPlanner.lidarDwellSeconds)
        case .falseAlarm:
            return distance >= 0.9 ? (true, false) : (false, false)
        case .real:
            return (false, true)
        case .unsure:
            return (false, time - spot.askedAt > calloutPlanner.lidarDwellSeconds)
        }
    }

    /// Asks the vision model about the nearest unchecked small step / curb LiDAR sees (one at a time).
    private func askVerifier(frame: ARFrame, result: DepthResult, seen: [Hazard]) {
        let time = frame.timestamp
        guard case .normal = frame.camera.trackingState else { return }
        verifier.prune(position: result.position, time: time)
        let right = SIMD2<Float>(-result.forward.y, result.forward.x)
        var candidates: [HazardVerifier.Candidate] = []
        for h in seen {
            let smallDrop = h.type == .drop && (h.dropDepth ?? 0.25) < 0.35
            guard smallDrop || h.isStepUp else { continue }
            if smallDrop && attention.isParallelCurb(hazard: h, position: result.position, forward: result.forward) {
                continue
            }
            let world = result.position + result.forward * (cos(h.angle) * h.distance) + right * (sin(h.angle) * h.distance)
            candidates.append(.init(
                kind: smallDrop ? .stepDown : .stepUp,
                world: world,
                distance: h.distance,
                angle: h.angle,
                depth: h.dropDepth,
                groundY: h.groundY ?? result.floorY,
                sliceCount: h.sliceCount
            ))
        }
        guard let c = verifier.nextQuestion(from: candidates, time: time) else { return }
        let floorPoint = SIMD3<Float>(c.world.x, c.groundY, c.world.y)
        let gen = verifier.generation
        let sent = contextAdvisor.verify(frame: frame, world: floorPoint, kind: c.kind,
                                         distance: c.distance, depth: c.depth) { [weak self] answer in
            guard let self = self else { return }
            self.verifier.record(world: c.world, kind: c.kind, verdict: answer?.verdict,
                                 pReal: answer?.pReal, time: self.lastFrameTimestamp, generation: gen)
            if self.verifier.generation == gen {
                let summary = "AI checked \(self.verifier.asked) · \(self.verifier.rejected) false alarms caught · \(self.verifier.confirmed) confirmed"
                if self.verifierSummary != summary {
                    self.verifierSummary = summary
                }
            }
        }
        if sent { _ = verifier.markAsked(c, time: time) }
    }

    private func calloutKind(for cue: AnchoredCue) -> CalloutKind? {
        let lbl = cue.label.lowercased()
        if lbl.contains("stairs down") { return .stairsDown }
        if lbl.contains("stairs up") { return .stairsUp }
        return nil
    }

    private func speakCallout(_ kind: CalloutKind, interruptDescription: Bool = false) {
        if isSpeakingDescription && !interruptDescription { return }
        calloutPlayer.play(kind, language: calloutLanguage, interruptDescription: interruptDescription)
        activeCalloutBanner = kind.displayText(language: calloutLanguage)
        bannerClearWorkItem?.cancel()
        let work = DispatchWorkItem { [weak self] in
            self?.activeCalloutBanner = nil
        }
        bannerClearWorkItem = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.2, execute: work)
    }

    private func presentDescription(_ text: String, meta: String) {
        lastDescription = text
        lastDescriptionMeta = meta
        showDescriptionCaption = true
        isSpeakingDescription = true
        captionClearWorkItem?.cancel()
        calloutPlayer.speakDescription(text, language: calloutLanguage) { [weak self] in
            guard let self = self else { return }
            self.isSpeakingDescription = false
            let work = DispatchWorkItem { [weak self] in
                if self?.isDescribing == false && self?.isSpeakingDescription == false {
                    self?.showDescriptionCaption = false
                }
            }
            self.captionClearWorkItem = work
            DispatchQueue.main.asyncAfter(deadline: .now() + 2.8, execute: work)
        }
    }

    private func offlineLidarDescription(hazards: [Hazard], language: CalloutLanguage) -> String {
        let forward = hazards
            .filter { abs($0.angle) <= 0.45 }
            .sorted { a, b in
                if (a.type == .drop) != (b.type == .drop) { return a.type == .drop }
                return a.distance < b.distance
            }
        guard let nearest = forward.first else {
            return language == .greek
                ? "Χωρίς σύνδεση με τον διακομιστή. Ο δρόμος μπροστά φαίνεται ελεύθερος."
                : "Server offline. The path directly ahead looks clear."
        }
        let dStr = String(format: "%.1f", nearest.distance)
        if language == .greek {
            let dGreek = dStr.replacingOccurrences(of: ".", with: ",")
            if nearest.type == .drop {
                return "Χωρίς σύνδεση. Το LiDAR εντοπίζει κατέβασμα ή σκαλοπάτι στα \(dGreek) μέτρα."
            } else if nearest.isStepUp {
                return "Χωρίς σύνδεση. Το LiDAR εντοπίζει σκαλοπάτι προς τα πάνω στα \(dGreek) μέτρα."
            } else if nearest.type == .wall {
                return "Χωρίς σύνδεση. Υπάρχει τοίχος μπροστά στα \(dGreek) μέτρα."
            }
            return "Χωρίς σύνδεση. Υπάρχει εμπόδιο μπροστά στα \(dGreek) μέτρα."
        } else {
            if nearest.type == .drop {
                return "Server offline. LiDAR detects a drop or step down at \(dStr) metres."
            } else if nearest.isStepUp {
                return "Server offline. LiDAR detects a step up at \(dStr) metres."
            } else if nearest.type == .wall {
                return "Server offline. There is a wall ahead at \(dStr) metres."
            }
            return "Server offline. There is an obstacle ahead at \(dStr) metres."
        }
    }

    private func modeChanged() {
        modeTransitionID &+= 1
        let transitionID = modeTransitionID
        let targetMode = mode

        // Keep didSet lightweight and non-blocking so the segmented Picker switches immediately on tap.
        verifier.reset()
        audio.silenceAll()
        pathVoiceID = nil
        if targetMode == .live {
            trackingLimitedSince = nil
            memory.reset()
            attention.reset()
            calloutPlanner.reset()
        }
        contextAdvisor.reset()
        hud.clearLive()

        // Publish secondary UI resets on the next main-queue turn (avoids re-entrant objectWillChange inside didSet).
        DispatchQueue.main.async { [weak self] in
            guard let self = self, self.modeTransitionID == transitionID, self.mode == targetMode else { return }
            if !self.verifierSummary.isEmpty { self.verifierSummary = "" }
            if targetMode == .live, self.activeCalloutBanner != nil {
                self.activeCalloutBanner = nil
            }
            self.syncContextState()
        }

        if targetMode == .live || targetMode == .testTone {
            scheduleAudioStart(for: targetMode, transitionID: transitionID)
        }
    }

    /// Defers AVAudioSession/AVAudioEngine startup so the segmented picker finishes committing first.
    /// Cold starts wait 30 ms (~2 frames) to clear CoreAnimation's transaction commit; warm starts run on the next turn.
    private func scheduleAudioStart(for targetMode: Mode, transitionID: UInt64) {
        let startWork = { [weak self] in
            guard let self = self,
                  self.started,
                  self.modeTransitionID == transitionID,
                  self.mode == targetMode else { return }
            self.startAudio()
            if targetMode == .testTone {
                self.updateTestTone()
            }
        }
        if audioStarted {
            DispatchQueue.main.async(execute: startWork)
        } else {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.03, execute: startWork)
        }
    }

    private func makeARConfiguration(useDefaultVideoFormat: Bool) -> ARWorldTrackingConfiguration {
        let config = ARWorldTrackingConfiguration()
        config.frameSemantics = [.sceneDepth]               // LiDAR depth + confidence (no smoothedSceneDepth)
        config.planeDetection = [.horizontal, .vertical]    // horizontal = floor estimate, vertical = wall tagging
        config.sceneReconstruction = []                     // no LiDAR mesh (saves heat & GPU)
        config.environmentTexturing = .none                 // unused
        config.isLightEstimationEnabled = false             // unused (lightEstimate unread; ARSCNView lighting off)
        config.providesAudioData = false                    // unused (app runs its own AVAudioEngine)
        config.isCollaborationEnabled = false               // unused
        config.videoHDRAllowed = false                      // unused; saves ISP/GPU power
        // Keep autofocus on so /verify, /context and /describe frames stay sharp on near curbs (0.5–3 m).
        config.isAutoFocusEnabled = true

        usingCustomVideoFormat = false
        if !useDefaultVideoFormat,
           let format30 = Self.preferred30FPSVideoFormat(matching: config.videoFormat) {
            config.videoFormat = format30
            usingCustomVideoFormat = true
        }
        return config
    }

    /// Picks a 30 fps format on the same back wide camera with the same aspect ratio and <= default resolution
    /// (prefers exact resolution match; avoids 4K and 16:9 FOV crops). Returns nil to keep the default.
    private static func preferred30FPSVideoFormat(
        matching defaultFormat: ARConfiguration.VideoFormat
    ) -> ARConfiguration.VideoFormat? {
        guard defaultFormat.framesPerSecond > 30 else { return nil }
        let defaultRes = defaultFormat.imageResolution
        let defaultAspect = defaultRes.width / max(1, defaultRes.height)
        let candidates = ARWorldTrackingConfiguration.supportedVideoFormats.filter { fmt in
            guard fmt.framesPerSecond == 30,
                  fmt.captureDevicePosition == defaultFormat.captureDevicePosition,
                  fmt.captureDeviceType == defaultFormat.captureDeviceType else { return false }
            let res = fmt.imageResolution
            guard res.width <= defaultRes.width, res.height <= defaultRes.height else { return false }
            let aspect = res.width / max(1, res.height)
            return abs(aspect - defaultAspect) < 0.02
        }
        if let exact = candidates.first(where: { $0.imageResolution == defaultRes }) {
            return exact
        }
        return candidates.max {
            ($0.imageResolution.width * $0.imageResolution.height) < ($1.imageResolution.width * $1.imageResolution.height)
        }
    }

    private func handleARSessionFailure(_ error: Error) {
        guard started, usingCustomVideoFormat else { return }
        if let arError = error as? ARError, arError.code == .unsupportedConfiguration {
            let fallback = makeARConfiguration(useDefaultVideoFormat: true)
            session.run(fallback)
        }
    }

    private func aiContextToggled() {
        verifier.reset()
        if !verifierSummary.isEmpty { verifierSummary = "" }
        if !aiContextEnabled {
            contextAdvisor.reset()
            syncContextState()
            if contextStatus != "Off (LiDAR only)" { contextStatus = "Off (LiDAR only)" }
        } else {
            contextAdvisor.serverURL = contextServerURL
            if contextStatus != "Waiting for frame…" { contextStatus = "Waiting for frame…" }
        }
    }

    private func syncContextState() {
        if contextStatus != contextAdvisor.statusText {
            contextStatus = contextAdvisor.statusText
        }
        if let ctx = contextAdvisor.latestContext {
            if !contextActive { contextActive = true }
            if contextScene != ctx.sceneLabel { contextScene = ctx.sceneLabel }
            if contextMode != ctx.mode { contextMode = ctx.mode }
            if contextSummary != ctx.summary { contextSummary = ctx.summary }
            if lastSyncedContextReceivedAt != ctx.receivedAt {
                lastSyncedContextReceivedAt = ctx.receivedAt
                contextCues = ctx.cues
            }
        } else {
            lastSyncedContextReceivedAt = nil
            if contextActive { contextActive = false }
            if !contextScene.isEmpty { contextScene = "" }
            if contextMode != nil { contextMode = nil }
            if !contextSummary.isEmpty { contextSummary = "" }
            if !contextCues.isEmpty { contextCues = [] }
        }
    }

    private func startAudio() {
        do {
            try audio.start()
            audioStarted = true
            if audioError != nil { audioError = nil }
        } catch {
            let msg = "Sound could not start: \(error.localizedDescription)"
            if audioError != msg { audioError = msg }
        }
    }

    private func updateTestTone() {
        guard mode == .testTone else { return }
        let hazard = Hazard(type: testType, angle: testAngle * .pi / 180, distance: testDistance)
        audio.update(voice: 0, hazard: hazard, key: -1)
    }

    private func headTrackingChanged() {
        syncWideDirectionality()
        if headTracking {
            head.start()
            recenterHead()
        } else {
            head.stop()
            audio.setListenerYaw(degrees: 0)
        }
    }

    private func syncWideDirectionality() {
        // Keep real 1:1 world angles when AirPods head tracking is active; spread when off.
        audio.wideDirectionality = wideDirectionality && !headTracking
    }

    private func soundStyleChanged() {
        audio.tapMode = (soundStyle == .tapping)
        if mode == .testTone {
            updateTestTone()
        }
    }

    /// Sounds are placed relative to the phone (the body). When the head turns but the body
    /// doesn't, turn the listener so the sounds stay where they are in the room.
    private func applyHeadYaw() {
        guard headTracking else { return }
        let bodyTurn = (bodyYaw - bodyYawZero) * 180 / .pi       // left = positive
        let headTurn = wrapDegrees(head.yawDegrees - bodyTurn)   // left = positive
        // The sign AVAudioEnvironmentNode expects is checked on the device: see "Flip direction".
        audio.setListenerYaw(degrees: flipHeadYaw ? -headTurn : headTurn)
    }

    private func describe(_ state: ARCamera.TrackingState) -> String {
        switch state {
        case .normal:
            return "Tracking OK"
        case .notAvailable:
            return "Tracking not available"
        case .limited(let reason):
            switch reason {
            case .initializing: return "Starting up: move the phone slowly"
            case .excessiveMotion: return "Moving too fast"
            case .insufficientFeatures: return "Too little detail in view"
            case .relocalizing: return "Relocalizing"
            @unknown default: return "Tracking limited"
            }
        }
    }
}
