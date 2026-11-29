import UIKit

/// What the blind user feels on the Ask Compass button, so every step is clear without looking or listening.
///
///   finger down      one sharp tap, at once (before the mic or the network does anything)
///   while held       a soft pulse about once a second: "still listening". Not one long buzz: the phone's
///                    motor is loud in its own microphone and would cover the question.
///   12 s held        a warning pattern: the 15 s limit is close
///   let go / sent    a double tap ("done, sent")
///   problem          the triple error pattern (didn't hear you, mic off, no connection)
///   answer arrives   one light tap just before the voice starts
///
/// iOS mutes all haptics while the microphone records unless the audio session allows it;
/// `CompassAudioSession.activate()` turns that on.
final class TalkHaptics {
    private let press = UIImpactFeedbackGenerator(style: .rigid)
    private let tick = UIImpactFeedbackGenerator(style: .soft)
    private let light = UIImpactFeedbackGenerator(style: .light)
    private let notify = UINotificationFeedbackGenerator()
    private var heartbeat: Timer?
    private var heartbeatStart: CFTimeInterval = 0
    private var warned = false

    /// Wake the Taptic Engine so the first tap comes without delay.
    func prepare() {
        press.prepare()
        notify.prepare()
    }

    func pressed() {
        press.impactOccurred(intensity: 1.0)
        tick.prepare()
    }

    func startListening(maxDuration: TimeInterval) {
        stopListening()
        heartbeatStart = CACurrentMediaTime()
        warned = false
        let t = Timer(timeInterval: 0.9, repeats: true) { [weak self] _ in
            guard let self = self else { return }
            let held = CACurrentMediaTime() - self.heartbeatStart
            if !self.warned && held >= maxDuration - 3 {
                self.warned = true
                self.notify.notificationOccurred(.warning)
            } else {
                self.tick.impactOccurred(intensity: 0.55)
                self.tick.prepare()
            }
        }
        RunLoop.main.add(t, forMode: .common)
        heartbeat = t
        notify.prepare()
    }

    func stopListening() {
        heartbeat?.invalidate()
        heartbeat = nil
    }

    func sent() {
        stopListening()
        notify.notificationOccurred(.success)
    }

    func problem() {
        stopListening()
        notify.notificationOccurred(.error)
    }

    func answerArrived() {
        light.impactOccurred(intensity: 0.7)
    }
}
