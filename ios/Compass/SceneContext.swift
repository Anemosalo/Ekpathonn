import Foundation
import simd

/// High-level alertness mode suggested by the vision context model.
enum ContextMode: String, Codable {
    case quiet
    case normal
    case alert
}

/// How the vision context model wants AttentionFilter to treat a visible object/region.
enum CueAction: String, Codable {
    case boost
    case normal
    case suppress
    case blindspot
}

/// One visual cue anchored in world space at the camera pose where the frame was captured.
/// Anchoring in world space compensates for any body rotation during the network round-trip.
struct AnchoredCue: Identifiable {
    let id: Int
    let label: String
    let type: HazardType
    let action: CueAction
    let reason: String
    let origin: SIMD2<Float>
    let worldDir: SIMD2<Float>
    let estimatedDistance: Float?
    let angleAtCapture: Float
}

/// The active scene policy returned by the small vision model.
/// Pure Swift (no ARKit/UIKit).
struct SceneContext {
    let scene: String
    let mode: ContextMode
    let corridorScale: Float
    let suppressStatic: Bool
    let summary: String
    let cues: [AnchoredCue]
    let capturedAt: TimeInterval
    let receivedAt: TimeInterval
    let latencyMs: Int

    /// Human-friendly label for the debug UI, e.g. "Seated desk".
    var sceneLabel: String {
        scene.replacingOccurrences(of: "_", with: " ").capitalized
    }

    /// Finds the visual cue whose world ray passes closest to an obstacle's world position.
    func matchCue(forWorld point: SIMD2<Float>, maxAngleRadians: Float = 0.28) -> AnchoredCue? {
        var best: AnchoredCue?
        var bestScore = maxAngleRadians

        for cue in cues {
            let v = point - cue.origin
            let dist = simd_length(v)
            guard dist > 0.15, dist < 5.5 else { continue }
            let dir = v / dist
            let cosAngle = max(-1, min(1, simd_dot(dir, cue.worldDir)))
            let angleErr = acos(cosAngle)
            guard angleErr <= maxAngleRadians else { continue }

            // Mild distance tie-breaker if the model estimated a distance.
            var score = angleErr
            if let est = cue.estimatedDistance {
                score += min(0.08, abs(dist - est) * 0.02)
            }
            if score < bestScore {
                bestScore = score
                best = cue
            }
        }
        return best
    }

    /// Creates visual-only hazards for LiDAR blind spots (e.g. glass doors, mirrors, stairs down)
    /// that do not already overlap a LiDAR-detected obstacle.
    func blindspotHazards(position: SIMD2<Float>, forward: SIMD2<Float>,
                          existing: [Hazard], maxRange: Float) -> [Hazard] {
        let bodyRight = SIMD2<Float>(-forward.y, forward.x)
        var out: [Hazard] = []

        for cue in cues where cue.action == .blindspot || (cue.type == .drop && cue.estimatedDistance != nil) {
            let est = max(0.6, min(maxRange - 0.1, cue.estimatedDistance ?? 2.0))
            let world = cue.origin + cue.worldDir * est
            let offset = world - position
            let dist = simd_length(offset)
            guard dist > 0.3, dist <= maxRange else { continue }
            let angle = atan2(simd_dot(offset, bodyRight), simd_dot(offset, forward))

            // Avoid duplicating an obstacle LiDAR already detected in the same direction & depth.
            let overlapsExisting = existing.contains { h in
                abs(h.angle - angle) < 0.26 && abs(h.distance - dist) < 1.0 && (cue.type != .drop || h.type == .drop)
            }
            if overlapsExisting { continue }

            // Vision-AI stairs-down / drop blindspots get a deep dropDepth (>= 0.35 m) so a nearby
            // small-step false-alarm verdict can never veto them in AttentionFilter.
            let dropDepth: Float? = cue.type == .drop ? 0.50 : nil
            out.append(Hazard(type: cue.type, angle: angle, distance: dist, remembered: false, dropDepth: dropDepth))
        }
        return out
    }
}

// MARK: - Backend JSON wire payloads

struct ContextHazardPayload: Codable {
    let angleDeg: Float
    let distanceM: Float
    let type: String
    let remembered: Bool

    enum CodingKeys: String, CodingKey {
        case angleDeg = "angle_deg"
        case distanceM = "distance_m"
        case type
        case remembered
    }
}

struct ContextRequestPayload: Codable {
    let imageJpegB64: String
    let hfovDeg: Float
    let walkingSpeedMps: Float
    let hazards: [ContextHazardPayload]

    enum CodingKeys: String, CodingKey {
        case imageJpegB64 = "image_jpeg_b64"
        case hfovDeg = "hfov_deg"
        case walkingSpeedMps = "walking_speed_mps"
        case hazards
    }
}

struct ContextCuePayload: Codable {
    let label: String
    let x: Float
    let type: String
    let action: String
    let estimatedDistanceM: Float?
    let reason: String

    enum CodingKeys: String, CodingKey {
        case label
        case x
        case type
        case action
        case estimatedDistanceM = "estimated_distance_m"
        case reason
    }
}

struct ContextResponsePayload: Codable {
    let scene: String
    let mode: String
    let corridorScale: Float
    let suppressStatic: Bool
    let summary: String
    let cues: [ContextCuePayload]
    let latencyMs: Int
    let model: String

    enum CodingKeys: String, CodingKey {
        case scene
        case mode
        case corridorScale = "corridor_scale"
        case suppressStatic = "suppress_static"
        case summary
        case cues
        case latencyMs = "latency_ms"
        case model
    }

    func toSceneContext(capturePosition: SIMD2<Float>, captureForward: SIMD2<Float>,
                        hfovRadians: Float, capturedAt: TimeInterval, receivedAt: TimeInterval) -> SceneContext {
        let bodyRight = SIMD2<Float>(-captureForward.y, captureForward.x)
        let halfTan = tan(max(0.2, min(2.0, hfovRadians)) / 2)

        let anchored: [AnchoredCue] = cues.enumerated().map { idx, c in
            let clampedX = max(0, min(1, c.x))
            let angle = atan((clampedX - 0.5) * 2 * halfTan)
            let dir = simd_normalize(captureForward * cos(angle) + bodyRight * sin(angle))
            let hazardType: HazardType
            switch c.type.lowercased() {
            case "drop": hazardType = .drop
            case "wall": hazardType = .wall
            default: hazardType = .object
            }
            let action = CueAction(rawValue: c.action.lowercased()) ?? .normal
            return AnchoredCue(
                id: idx,
                label: c.label,
                type: hazardType,
                action: action,
                reason: c.reason,
                origin: capturePosition,
                worldDir: dir,
                estimatedDistance: c.estimatedDistanceM,
                angleAtCapture: angle
            )
        }

        return SceneContext(
            scene: scene,
            mode: ContextMode(rawValue: mode.lowercased()) ?? .normal,
            corridorScale: max(0.65, min(1.4, corridorScale)),
            suppressStatic: suppressStatic,
            summary: summary,
            cues: anchored,
            capturedAt: capturedAt,
            receivedAt: receivedAt,
            latencyMs: latencyMs
        )
    }
}

struct HealthResponsePayload: Codable {
    let ok: Bool
    let model: String
    let hasKey: Bool

    enum CodingKeys: String, CodingKey {
        case ok
        case model
        case hasKey = "has_key"
    }
}

struct DescribeRequestPayload: Codable {
    let imageJpegB64: String
    let language: String
    let question: String?
    let hazards: [ContextHazardPayload]

    enum CodingKeys: String, CodingKey {
        case imageJpegB64 = "image_jpeg_b64"
        case language
        case question
        case hazards
    }
}

/// One earlier question and answer, so follow-ups ("and what colour is it?") make sense.
struct AskTurnPayload: Codable {
    let question: String
    let answer: String
}

/// POST /ask: push-to-talk question (recorded voice) about the current camera frame.
struct AskRequestPayload: Codable {
    let imageJpegB64: String
    let audioWavB64: String?
    let question: String?
    let language: String
    let hfovDeg: Float
    let hazards: [ContextHazardPayload]
    let history: [AskTurnPayload]

    enum CodingKeys: String, CodingKey {
        case imageJpegB64 = "image_jpeg_b64"
        case audioWavB64 = "audio_wav_b64"
        case question
        case language
        case hfovDeg = "hfov_deg"
        case hazards
        case history
    }
}

struct AskResponsePayload: Codable {
    let heard: String
    let understood: Bool
    let answer: String
    let latencyMs: Int
    let model: String

    enum CodingKeys: String, CodingKey {
        case heard
        case understood
        case answer
        case latencyMs = "latency_ms"
        case model
    }
}

struct DescribeResponsePayload: Codable {
    let text: String
    let latencyMs: Int
    let model: String

    enum CodingKeys: String, CodingKey {
        case text
        case latencyMs = "latency_ms"
        case model
    }
}
