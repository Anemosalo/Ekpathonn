import AVFoundation
import UIKit

/// Hazard sounds placed in 3D with HRTF.
///
/// Uses a crossfade pool of mono AVAudioSourceNodes: when one hazard leaves and another enters,
/// the old hazard stays at its real 3D position and fades DOWN smoothly while the new hazard
/// claims a free node at its own 3D position and fades UP. Supports both Continuous wave and
/// soft organic Tapping sound styles.
final class SpatialAudio {
    let voiceCount: Int
    /// Off by default so sounds sit precisely at their real angle without spanning wide.
    /// When enabled, gently spreads narrow forward angles (1.5x) for extra L/R separation.
    var wideDirectionality = false
    /// False = smooth continuous wave (default); true = soft organic wooden/marimba tap.
    var tapMode = false

    private let poolSize: Int
    private var tapClockPhase: Double = 0
    private var lastSyncTime: TimeInterval? = nil
    private var hadTapHazard = false

    private struct SlotState {
        var key: Int? = nil
        var typeIndex: Int = HazardType.object.rawValue
        var isTap: Bool = false
        var smoothedAngle: Float = 0
        var isActive: Bool = false
        var releasedAt: TimeInterval? = nil
    }

    private let engine = AVAudioEngine()
    private let environment = AVAudioEnvironmentNode()
    private var nodes: [AVAudioSourceNode] = []
    private var synths: [VoiceSynth] = []
    private var controls: [UnsafeMutablePointer<VoiceControl>] = []
    private var slots: [SlotState]
    private var configured = false
    private var wantsRunning = false
    private var configObserver: NSObjectProtocol?
    private var interruptionObserver: NSObjectProtocol?
    private var activeObserver: NSObjectProtocol?

    init(voiceCount: Int = SoundConfig.maxVoices) {
        self.voiceCount = max(1, voiceCount)
        self.poolSize = max(self.voiceCount * 2, 4)
        self.slots = Array(repeating: SlotState(), count: self.poolSize)
    }

    deinit {
        for observer in [configObserver, interruptionObserver, activeObserver].compactMap({ $0 }) {
            NotificationCenter.default.removeObserver(observer)
        }
        engine.stop()
        for control in controls {
            control.deinitialize(count: 1)
            control.deallocate()
        }
    }

    func start() throws {
        wantsRunning = true
        if engine.isRunning { return }
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
        try session.setActive(true)
        if !configured {
            configure()
            configured = true
        }
        engine.prepare()
        try engine.start()
    }

    func stop() {
        wantsRunning = false
        silenceAll()
        engine.stop()
    }

    /// Live-mode spatial crossfade update: keeps a continuing track on its own 3D node,
    /// smoothly fades out departing tracks at their last real position, and fades in new tracks
    /// on a free node in either Continuous wave or soft Tapping style.
    func sync(hazard: (key: Int, hazard: Hazard, presence: Float, target: Float)?, time: TimeInterval) {
        guard !nodes.isEmpty else { return }

        // Mark slots that have finished fading out (~0.85 s after release) as completely free.
        for i in slots.indices {
            if !slots[i].isActive, let rel = slots[i].releasedAt, time - rel > 0.85 {
                slots[i].key = nil
                slots[i].releasedAt = nil
            }
        }

        guard let item = hazard else {
            for i in slots.indices where slots[i].isActive {
                slots[i].isActive = false
                slots[i].releasedAt = time
                controls[i].pointee.active = false
            }
            hadTapHazard = false
            lastSyncTime = time
            return
        }

        let tIdx = item.hazard.type.rawValue
        let isTap = tapMode && item.hazard.type != .drop
        let effectivePresence = isTap ? max(item.presence, item.target * 0.8) : item.presence
        // Keep distant drops (2.1–3.2 m) clearly audible early before you reach the edge.
        let audioDistance = item.hazard.type == .drop ? min(item.hazard.distance, 2.1) : item.hazard.distance
        var activeSlot: Int? = nil

        // 1. Reuse existing active slot if (key, type, tapMode) matches.
        if let idx = slots.firstIndex(where: {
            $0.isActive && $0.key == item.key && $0.typeIndex == tIdx && $0.isTap == isTap
        }) {
            activeSlot = idx
            let delta = wrapRadians(item.hazard.angle - slots[idx].smoothedAngle)
            slots[idx].smoothedAngle = wrapRadians(slots[idx].smoothedAngle + delta * 0.28)
            applyPosition(slot: idx, angle: slots[idx].smoothedAngle)
            controls[idx].pointee.tapMode = isTap
            controls[idx].pointee.params = SoundConfig.params(
                type: item.hazard.type, distance: audioDistance, presence: effectivePresence
            )
            controls[idx].pointee.active = true
        }

        // 2. Release any other active slots so they fade DOWN smoothly at their last real 3D position.
        for i in slots.indices where slots[i].isActive && i != activeSlot {
            slots[i].isActive = false
            slots[i].releasedAt = time
            controls[i].pointee.active = false
        }

        // 3. If this is a new track (or switched style/type), claim a free slot and fade UP from silence.
        if activeSlot == nil {
            let slotIdx: Int? =
                slots.indices.first(where: { !slots[$0].isActive && slots[$0].key == nil }) ??
                slots.indices
                    .filter { !slots[$0].isActive }
                    .min(by: { (slots[$0].releasedAt ?? 0) < (slots[$1].releasedAt ?? 0) })
            if let idx = slotIdx {
                activeSlot = idx
                slots[idx] = SlotState(
                    key: item.key,
                    typeIndex: tIdx,
                    isTap: isTap,
                    smoothedAngle: item.hazard.angle,
                    isActive: true,
                    releasedAt: nil
                )
                let control = controls[idx]
                control.pointee.typeIndex = tIdx
                control.pointee.pitchScale = 1.0
                control.pointee.tapMode = isTap
                control.pointee.params = SoundConfig.params(
                    type: item.hazard.type, distance: audioDistance, presence: effectivePresence
                )
                applyPosition(slot: idx, angle: item.hazard.angle)
                control.pointee.active = true
                // Publish the new sound last, so the audio thread never adopts it with stale settings.
                control.pointee.generation &+= 1
            }
        }

        // 4. Advance the calm tap clock when in Tapping sound mode.
        // Only trigger taps while the obstacle is actively wanted (target > 0) and confirmed (presence >= 0.25)
        // so 1-frame glitches and fading-out hazards never fire ghost taps.
        guard isTap, let idx = activeSlot, item.target > 0, item.presence >= 0.25 else {
            hadTapHazard = false
            lastSyncTime = time
            return
        }
        if !hadTapHazard {
            hadTapHazard = true
            tapClockPhase = 0.02
            lastSyncTime = time
            controls[idx].pointee.tapTrigger &+= 1
            return
        }
        let dt = min(0.15, max(0.001, time - (lastSyncTime ?? time)))
        lastSyncTime = time
        // Calm pace: ~0.85 Hz far (1.2 s spacing) -> ~2.4 Hz arm's reach (0.42 s spacing).
        let tapHz = Double(0.85 + 1.55 * SoundConfig.closeness(item.hazard.distance))
        let prev = tapClockPhase
        tapClockPhase = (tapClockPhase + dt * tapHz).truncatingRemainder(dividingBy: 1.0)
        if tapClockPhase < prev {
            controls[idx].pointee.tapTrigger &+= 1
        }
    }

    /// Drives the tap rhythm during Test tone mode when tapMode is enabled.
    func tickTestTone(time: TimeInterval, distance: Float) {
        guard tapMode, !controls.isEmpty, controls[0].pointee.active, controls[0].pointee.tapMode else { return }
        let dt = min(0.15, max(0.001, time - (lastSyncTime ?? time)))
        lastSyncTime = time
        let tapHz = Double(0.85 + 1.55 * SoundConfig.closeness(distance))
        let prev = tapClockPhase
        tapClockPhase = (tapClockPhase + dt * tapHz).truncatingRemainder(dividingBy: 1.0)
        if tapClockPhase < prev {
            controls[0].pointee.tapTrigger &+= 1
        }
    }

    /// Direct single-voice setter used by Test tone mode (instant angle slider response).
    func update(voice index: Int, hazard: Hazard?, key: Int, presence: Float = 1) {
        guard index < nodes.count else { return }
        let control = controls[index]
        guard let h = hazard else {
            control.pointee.active = false
            slots[index].isActive = false
            slots[index].key = nil
            return
        }
        let isTap = tapMode && h.type != .drop
        let isNew = slots[index].key != key
            || control.pointee.typeIndex != h.type.rawValue
            || control.pointee.tapMode != isTap
        if isNew {
            slots[index].key = key
            slots[index].typeIndex = h.type.rawValue
            slots[index].isTap = isTap
            slots[index].isActive = true
            slots[index].releasedAt = nil
            control.pointee.typeIndex = h.type.rawValue
            control.pointee.pitchScale = 1.0
            control.pointee.tapMode = isTap
        }
        slots[index].smoothedAngle = h.angle
        applyPosition(slot: index, angle: h.angle)
        control.pointee.params = SoundConfig.params(type: h.type, distance: h.distance, presence: presence)
        control.pointee.active = true
        // Publish the new sound last, so the audio thread never adopts it with stale settings.
        if isNew { control.pointee.generation &+= 1 }
        if isNew && isTap {
            tapClockPhase = 0.02
            lastSyncTime = nil
            control.pointee.tapTrigger &+= 1
        }
    }

    func silenceAll() {
        for i in 0..<controls.count { controls[i].pointee.active = false }
        for i in 0..<slots.count { slots[i] = SlotState() }
        hadTapHazard = false
        lastSyncTime = nil
        tapClockPhase = 0
    }

    /// Turns the listener's head. Used by head tracking so sounds stay put when the head turns.
    func setListenerYaw(degrees: Float) {
        environment.listenerAngularOrientation = AVAudio3DAngularOrientation(yaw: degrees, pitch: 0, roll: 0)
    }

    /// Gently ducks spatial audio while a short pre-recorded voice callout plays so the word is crystal clear.
    func setDucked(_ ducked: Bool) {
        engine.mainMixerNode.outputVolume = ducked ? SoundConfig.master * 0.32 : SoundConfig.master
    }

    // MARK: - Private

    private func applyPosition(slot index: Int, angle: Float) {
        let halfPi = Float.pi / 2
        let audioAngle: Float
        if wideDirectionality && abs(angle) <= halfPi {
            audioAngle = halfPi * tanh(1.5 * angle / halfPi)
        } else {
            audioAngle = angle
        }
        // 1 m away in the hazard's direction. Listener faces -Z, +X is right.
        nodes[index].position = AVAudio3DPoint(x: sin(audioAngle), y: 0, z: -cos(audioAngle))
    }

    private func wrapRadians(_ r: Float) -> Float {
        var x = r.truncatingRemainder(dividingBy: 2 * .pi)
        if x > .pi { x -= 2 * .pi }
        if x < -.pi { x += 2 * .pi }
        return x
    }

    private func configure() {
        var sampleRate = engine.outputNode.outputFormat(forBus: 0).sampleRate
        if sampleRate <= 0 { sampleRate = 48_000 }
        guard let mono = AVAudioFormat(standardFormatWithSampleRate: sampleRate, channels: 1),
              let stereo = AVAudioFormat(standardFormatWithSampleRate: sampleRate, channels: 2) else { return }

        engine.attach(environment)
        engine.connect(environment, to: engine.mainMixerNode, format: stereo)
        environment.outputType = .headphones
        environment.listenerPosition = AVAudio3DPoint(x: 0, y: 0, z: 0)
        environment.reverbParameters.enable = false
        environment.distanceAttenuationParameters.referenceDistance = 1   // sources sit at 1 m: no extra fade
        engine.mainMixerNode.outputVolume = SoundConfig.master

        let specs = HazardType.allCases.map { SoundConfig.spec(for: $0) }
        for _ in 0..<poolSize {
            let control = UnsafeMutablePointer<VoiceControl>.allocate(capacity: 1)
            control.initialize(to: VoiceControl())
            let synth = VoiceSynth(control: control, specs: specs, sampleRate: Float(sampleRate),
                                   seed: 0x1234_5678 &+ UInt32(controls.count) &* 7919)
            let node = AVAudioSourceNode(format: mono, renderBlock: SpatialAudio.renderBlock(for: synth))
            engine.attach(node)
            engine.connect(node, to: environment, format: mono)   // must be mono to be placed in 3D
            node.renderingAlgorithm = .HRTFHQ
            node.sourceMode = .pointSource
            node.position = AVAudio3DPoint(x: 0, y: 0, z: -1)
            controls.append(control)
            synths.append(synth)
            nodes.append(node)
        }

        // Connecting or removing AirPods stops the engine. Start it again.
        configObserver = NotificationCenter.default.addObserver(
            forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main
        ) { [weak self] _ in
            guard let self = self, self.wantsRunning else { return }
            try? self.engine.start()
        }

        // A phone call, Siri or another app's audio interrupts the session and stops the engine.
        // Restart when the interruption ends, and also whenever the app becomes active again.
        interruptionObserver = NotificationCenter.default.addObserver(
            forName: AVAudioSession.interruptionNotification, object: nil, queue: .main
        ) { [weak self] note in
            guard let self = self, self.wantsRunning,
                  let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
                  AVAudioSession.InterruptionType(rawValue: raw) == .ended else { return }
            self.restartIfNeeded()
        }
        activeObserver = NotificationCenter.default.addObserver(
            forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main
        ) { [weak self] _ in
            self?.restartIfNeeded()
        }
    }

    /// Reactivates the audio session and engine if they were stopped behind our back.
    private func restartIfNeeded() {
        guard wantsRunning, !engine.isRunning else { return }
        try? AVAudioSession.sharedInstance().setActive(true)
        engine.prepare()
        try? engine.start()
    }

    /// Kept static so the closure captures nothing but the synth (it runs on the audio thread).
    private static func renderBlock(for synth: VoiceSynth) -> AVAudioSourceNodeRenderBlock {
        return { _, _, frameCount, audioBufferList in
            let buffers = UnsafeMutableAudioBufferListPointer(audioBufferList)
            guard let first = buffers.first, let data = first.mData else { return noErr }
            synth.render(frameCount: Int(frameCount), into: data.assumingMemoryBound(to: Float.self))
            return noErr
        }
    }
}
