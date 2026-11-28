import AVFoundation
import Foundation

/// Preloads and plays the bundled studio voice callout clips (.m4a) with near-zero latency,
/// AND speaks on-demand "What am I looking at?" scene descriptions via AVSpeechSynthesizer,
/// smoothly ducking the spatial audio engine while any speech plays.
final class VoiceCalloutPlayer: NSObject, AVAudioPlayerDelegate, AVSpeechSynthesizerDelegate {
    var onSpeakingChanged: ((Bool) -> Void)?

    private var players: [String: AVAudioPlayer] = [:]
    private var activePlayer: AVAudioPlayer? = nil
    private let synthesizer = AVSpeechSynthesizer()
    private var speechFinishedHandler: (() -> Void)? = nil
    private var preloaded = false

    override init() {
        super.init()
        synthesizer.delegate = self
    }

    func preload() {
        guard !preloaded else { return }
        preloaded = true
        for lang in CalloutLanguage.allCases {
            for kind in CalloutKind.allCases {
                let name = kind.resourceName(language: lang)
                if let url = locateAudio(named: name),
                   let player = try? AVAudioPlayer(contentsOf: url) {
                    player.delegate = self
                    player.volume = 1.0
                    player.prepareToPlay()
                    players[name] = player
                }
            }
        }
    }

    /// Plays one bundled pre-recorded callout clip. Does not interrupt an in-flight user-requested description.
    func play(_ kind: CalloutKind, language: CalloutLanguage, interruptDescription: Bool = false) {
        if !preloaded { preload() }
        if synthesizer.isSpeaking && !interruptDescription { return }
        stop()

        let name = kind.resourceName(language: language)
        if let player = players[name] {
            activePlayer = player
            player.currentTime = 0
            onSpeakingChanged?(true)
            player.play()
            return
        }

        // Defensive fallback only if a bundle audio clip were somehow missing.
        speakDescription(kind.displayText(language: language), language: language)
    }

    /// Speaks an on-demand scene description aloud in Greek or English using the highest-quality installed voice.
    func speakDescription(_ text: String, language: CalloutLanguage, onFinished: (() -> Void)? = nil) {
        stop()
        let cleaned = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleaned.isEmpty else {
            onFinished?()
            return
        }
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
        try? session.setActive(true)

        let utterance = AVSpeechUtterance(string: cleaned)
        utterance.voice = bestVoice(for: language)
        utterance.rate = AVSpeechUtteranceDefaultSpeechRate * 1.04
        utterance.pitchMultiplier = 1.0
        utterance.postUtteranceDelay = 0.08
        speechFinishedHandler = onFinished
        onSpeakingChanged?(true)
        synthesizer.speak(utterance)
    }

    func stop() {
        var wasActive = false
        if let active = activePlayer {
            active.stop()
            active.currentTime = 0
            activePlayer = nil
            wasActive = true
        }
        if synthesizer.isSpeaking {
            synthesizer.stopSpeaking(at: .immediate)
            wasActive = true
        }
        if let cb = speechFinishedHandler {
            speechFinishedHandler = nil
            cb()
        }
        if wasActive {
            onSpeakingChanged?(false)
        }
    }

    // MARK: - AVAudioPlayerDelegate

    func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        if activePlayer === player {
            activePlayer = nil
            if !synthesizer.isSpeaking {
                onSpeakingChanged?(false)
            }
        }
    }

    // MARK: - AVSpeechSynthesizerDelegate

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        finishSpeech()
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        finishSpeech()
    }

    private func finishSpeech() {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            let cb = self.speechFinishedHandler
            self.speechFinishedHandler = nil
            if self.activePlayer == nil {
                self.onSpeakingChanged?(false)
            }
            cb?()
        }
    }

    private func bestVoice(for language: CalloutLanguage) -> AVSpeechSynthesisVoice? {
        let prefix = language == .greek ? "el" : "en"
        let preferredCode = language == .greek ? "el-GR" : "en-US"
        let candidates = AVSpeechSynthesisVoice.speechVoices().filter {
            $0.language.lowercased().hasPrefix(prefix)
        }
        // Prefer Premium > Enhanced > Default, preferring el-GR / en-US locale match.
        let ranked = candidates.sorted { a, b in
            if a.quality.rawValue != b.quality.rawValue {
                return a.quality.rawValue > b.quality.rawValue
            }
            let aExact = a.language.caseInsensitiveCompare(preferredCode) == .orderedSame
            let bExact = b.language.caseInsensitiveCompare(preferredCode) == .orderedSame
            if aExact != bExact { return aExact }
            return a.name < b.name
        }
        return ranked.first ?? AVSpeechSynthesisVoice(language: preferredCode)
    }

    private func locateAudio(named name: String) -> URL? {
        Bundle.main.url(forResource: name, withExtension: "m4a")
            ?? Bundle.main.url(forResource: name, withExtension: "m4a", subdirectory: "Audio")
    }
}
