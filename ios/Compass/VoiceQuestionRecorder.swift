import AVFoundation
import Foundation

/// One audio-session setup for the whole app, so the hazard sounds, the voice callouts and the push-to-talk
/// microphone never fight over the category (each switch restarts the 3D audio engine and drops a beat).
///
/// `.playAndRecord` is set once and kept. Options:
/// - `.mixWithOthers`: the user can keep a screen reader, music or a call app's audio.
/// - `.defaultToSpeaker`: without headphones, sound comes from the loudspeaker, not the earpiece.
/// - `.allowBluetoothA2DP` (and NOT `.allowBluetooth`): AirPods stay in high-quality stereo for the 3D sounds,
///   and the question is recorded with the iPhone's own microphone. HFP would turn the AirPods into a
///   low-quality headset and break the spatial audio.
enum CompassAudioSession {
    static func activate() throws {
        let session = AVAudioSession.sharedInstance()
        if session.category != .playAndRecord
            || !session.categoryOptions.contains(.defaultToSpeaker)
            || !session.categoryOptions.contains(.allowBluetoothA2DP) {
            try session.setCategory(.playAndRecord, mode: .default,
                                    options: [.mixWithOthers, .defaultToSpeaker, .allowBluetoothA2DP])
        }
        // Without this, iOS silences every vibration while the mic records, so the talk button would feel dead.
        if !session.allowHapticsAndSystemSoundsDuringRecording {
            try? session.setAllowHapticsAndSystemSoundsDuringRecording(true)
        }
        try session.setActive(true)
    }
}

/// Records one push-to-talk question to a 16 kHz mono WAV while the talk button is held.
/// The file is small (32 KB a second) and goes straight to the backend's /ask, which hears and answers it.
final class VoiceQuestionRecorder: NSObject, AVAudioRecorderDelegate {
    struct Recording {
        let data: Data
        let duration: TimeInterval
        /// Loudest metered moment in dBFS. Below about -45 dB nobody spoke into the phone.
        let peakPower: Float
    }

    /// Longest question we record; the engine sends automatically when it is reached.
    static let maxDuration: TimeInterval = 15

    private var recorder: AVAudioRecorder?
    private var meterTimer: Timer?
    private var peak: Float = -160
    private let url = FileManager.default.temporaryDirectory.appendingPathComponent("compass-question.wav")

    var isRecording: Bool { recorder?.isRecording == true }

    /// Asks for microphone access the first time. Completion runs on the main thread.
    static func requestPermission(_ completion: @escaping (Bool) -> Void) {
        let done: (Bool) -> Void = { granted in DispatchQueue.main.async { completion(granted) } }
        if #available(iOS 17.0, *) {
            switch AVAudioApplication.shared.recordPermission {
            case .granted: done(true)
            case .denied: done(false)
            default: AVAudioApplication.requestRecordPermission(completionHandler: done)
            }
        } else {
            AVAudioSession.sharedInstance().requestRecordPermission(done)
        }
    }

    static var permissionGranted: Bool {
        if #available(iOS 17.0, *) {
            return AVAudioApplication.shared.recordPermission == .granted
        }
        return AVAudioSession.sharedInstance().recordPermission == .granted
    }

    static var permissionDenied: Bool {
        if #available(iOS 17.0, *) {
            return AVAudioApplication.shared.recordPermission == .denied
        }
        return AVAudioSession.sharedInstance().recordPermission == .denied
    }

    func start() throws {
        stopAndDiscard()
        try CompassAudioSession.activate()
        let settings: [String: Any] = [
            AVFormatIDKey: kAudioFormatLinearPCM,
            AVSampleRateKey: 16_000,
            AVNumberOfChannelsKey: 1,
            AVLinearPCMBitDepthKey: 16,
            AVLinearPCMIsFloatKey: false,
            AVLinearPCMIsBigEndianKey: false,
        ]
        let rec = try AVAudioRecorder(url: url, settings: settings)
        rec.isMeteringEnabled = true
        rec.delegate = self
        guard rec.record(forDuration: Self.maxDuration + 0.5) else {
            throw NSError(domain: "Compass", code: -20,
                          userInfo: [NSLocalizedDescriptionKey: "The microphone could not start"])
        }
        recorder = rec
        peak = -160
        let t = Timer(timeInterval: 0.05, repeats: true) { [weak self] _ in
            guard let self = self, let r = self.recorder, r.isRecording else { return }
            r.updateMeters()
            self.peak = max(self.peak, r.peakPower(forChannel: 0))
        }
        RunLoop.main.add(t, forMode: .common)
        meterTimer = t
    }

    /// Stops and returns what was recorded (nil if nothing usable was written).
    func finish() -> Recording? {
        guard let rec = recorder else { return nil }
        let duration = rec.currentTime
        rec.updateMeters()
        peak = max(peak, rec.peakPower(forChannel: 0))
        rec.stop()
        cleanUp()
        guard let data = try? Data(contentsOf: url), data.count > 1_000 else { return nil }
        try? FileManager.default.removeItem(at: url)
        return Recording(data: data, duration: duration, peakPower: peak)
    }

    func stopAndDiscard() {
        recorder?.stop()
        recorder?.deleteRecording()
        cleanUp()
    }

    private func cleanUp() {
        meterTimer?.invalidate()
        meterTimer = nil
        recorder = nil
    }
}
