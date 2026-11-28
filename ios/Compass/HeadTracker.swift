import CoreMotion
import Foundation

/// Reads head rotation from AirPods (Pro, 3rd gen and later, Max).
/// yawDegrees is how far the head has turned since start or recenter; left = positive.
final class HeadTracker: NSObject, CMHeadphoneMotionManagerDelegate {
    private let manager = CMHeadphoneMotionManager()
    private var zero: Double?
    private(set) var yawDegrees: Float = 0
    var onUpdate: (() -> Void)?

    var isAvailable: Bool { manager.isDeviceMotionAvailable }

    override init() {
        super.init()
        manager.delegate = self
    }

    func start() {
        guard manager.isDeviceMotionAvailable, !manager.isDeviceMotionActive else { return }
        manager.startDeviceMotionUpdates(to: .main) { [weak self] motion, error in
            guard let self = self else { return }
            guard error == nil, let motion = motion else {
                // No reliable head data: face forward rather than keep rotating sounds by a stale yaw.
                self.resetToForward()
                return
            }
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

    private func resetToForward() {
        guard zero != nil || yawDegrees != 0 else { return }
        recenter()
        onUpdate?()
    }

    // MARK: CMHeadphoneMotionManagerDelegate

    /// AirPods taken out or switched off mid-turn: without this the last head angle stays applied
    /// and every sound stays rotated by it. isDeviceMotionAvailable does not change on a disconnect.
    func headphoneMotionManagerDidDisconnect(_ manager: CMHeadphoneMotionManager) {
        DispatchQueue.main.async { [weak self] in self?.resetToForward() }
    }

    /// AirPods back in: whichever way the head faces now becomes "straight ahead".
    func headphoneMotionManagerDidConnect(_ manager: CMHeadphoneMotionManager) {
        DispatchQueue.main.async { [weak self] in self?.recenter() }
    }
}
