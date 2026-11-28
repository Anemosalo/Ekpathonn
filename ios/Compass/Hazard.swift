import Foundation

/// The three kinds of hazard in the sound language. Raw values index the sound table in SpatialAudio.
enum HazardType: Int, CaseIterable {
    case drop = 0
    case wall = 1
    case object = 2

    var label: String {
        switch self {
        case .drop: return "Drop"
        case .wall: return "Wall"
        case .object: return "Object"
        }
    }
}

/// A hazard as the user should hear it, in the body frame (the phone on the chest).
struct Hazard {
    var type: HazardType
    var angle: Float      // radians, 0 = straight ahead, positive = right
    var distance: Float   // metres, measured along the floor
    var remembered = false  // true = out of the camera's view now, kept by ObstacleMemory
    /// Angular span of a merged contiguous surface (used so one wall never gets two voices).
    var minAngle: Float? = nil
    var maxAngle: Float? = nil
    /// Stable ID of the vertical ARPlaneAnchor this hazard lies on, if any.
    var wallPlaneID: Int? = nil
    /// For `.drop` hazards, how far below the floor the drop goes (metres) to distinguish single step vs. stairs.
    var dropDepth: Float? = nil
    /// True when LiDAR detected a low flat single step/curb going UP (10–27 cm high with clear air above).
    var isStepUp: Bool = false
    /// World Y of the ground at the hazard (for projecting onto the camera frame on slopes).
    var groundY: Float? = nil
    /// Number of neighbouring slices that formed this hazard (wider LiDAR support = stronger evidence).
    var sliceCount: Int = 1
    /// Measured world-space vertical extent (bottom and top Y in metres) for 3D camera-frustum visibility tests.
    var minY: Float? = nil
    var maxY: Float? = nil
    /// Physical left/right horizontal extent and nearest point in body frame (edges expanded by capped half-slice width),
    /// so corridor clearance never misses shoulder-clipping corners or angled surfaces.
    var leftEdgeAngle: Float? = nil
    var leftEdgeDistance: Float? = nil
    var rightEdgeAngle: Float? = nil
    var rightEdgeDistance: Float? = nil
    var nearestAngle: Float? = nil
    var nearestDistance: Float? = nil
    /// True when world-space curb-line analysis classified this shallow drop as a straight curb
    /// running safely parallel beside the walking path (never set for deep drops / stairs >= 0.35 m).
    var isParallelCurb: Bool = false

    var description: String {
        "\(type.label) \(String(format: "%.1f", distance)) m, \(angleText(angle))" + (remembered ? " (remembered)" : "")
    }
}

/// "ahead", "30° right", "15° left", "behind".
func angleText(_ radians: Float) -> String {
    let d = Int((radians * 180 / .pi).rounded())
    if abs(d) < 3 { return "ahead" }
    if abs(d) > 177 { return "behind" }
    return "\(abs(d))° \(d > 0 ? "right" : "left")"
}

/// Wraps an angle in degrees to -180…180.
func wrapDegrees(_ degrees: Float) -> Float {
    var x = degrees.truncatingRemainder(dividingBy: 360)
    if x > 180 { x -= 360 }
    if x < -180 { x += 360 }
    return x
}
