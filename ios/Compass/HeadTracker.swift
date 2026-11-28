import CoreMotion
import Foundation

/// Reads head rotation from AirPods (Pro, 3rd gen and later, Max).
/// yawDegrees is how far the head has turned since start or recenter; left = positive.
final class HeadTracker {
    private let manager = CMHeadphoneMotionManager()
    private var zero: Double?
    private(set) var yawDegrees: Float = 0
    var onUpdate: (() -> Void)?

    var isAvailable: Bool { manager.isDeviceMotionAvailable }

    func start() {
        guard manager.isDeviceMotionAvailable, !manager.isDeviceMotionActive else { return }
        manager.startDeviceMotionUpdates(to: .main) { [weak self] motion, _ in
            guard let self = self, let motion = motion else { return }
            let yaw = motion.attitude.yaw
            if self.zero == nil { self.zero = yaw }
            self.yawDegrees = wrapDegrees(Float((yaw - (self.zero ?? yaw)) * 180 / .pi))
            self.onUpdate?()
        }
    }

    func stop() {
        manager.stopDeviceMotionUpdates()
        zero = nil
        yawDegrees = 0
    }

    /// The next reading becomes "straight ahead".
    func recenter() {
        zero = nil
        yawDegrees = 0
    }
}
