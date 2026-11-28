import Foundation
import simd

/// Language for pre-recorded voice callouts bundled inside the app.
enum CalloutLanguage: String, CaseIterable, Identifiable {
    case greek = "el"
    case english = "en"

    var id: String { rawValue }
    var displayName: String { self == .greek ? "Ελληνικά" : "English" }
}

/// Structural elevation hazards that deserve a short spoken word when first approached.
enum CalloutKind: String, CaseIterable, Identifiable {
    case stairsUp = "stairs_up"
    case stairsDown = "stairs_down"
    case stepDown = "step_down"
    case stepUp = "step_up"

    var id: String { rawValue }

    /// Priority when two callouts compete on the same frame (descending hazards always win).
    var priority: Int {
        switch self {
        case .stairsDown: return 4
        case .stepDown: return 3
        case .stairsUp: return 2
        case .stepUp: return 1
        }
    }

    /// Downward vs. upward family — used so the same physical staircase/step never double-announces,
    /// except when safely upgrading a single-step callout to full stairs going down.
    var isDownward: Bool { self == .stairsDown || self == .stepDown }

    /// Whether this callout represents a full staircase rather than a single step.
    var isStairs: Bool { self == .stairsUp || self == .stairsDown }

    func resourceName(language: CalloutLanguage) -> String {
        "callout_\(rawValue)_\(language.rawValue)"
    }

    func displayText(language: CalloutLanguage) -> String {
        switch (self, language) {
        case (.stairsUp, .english):   return "Stairs up"
        case (.stairsDown, .english): return "Stairs down"
        case (.stepDown, .english):   return "Step down"
        case (.stepUp, .english):     return "Step up"
        case (.stairsUp, .greek):     return "Σκάλα πάνω"
        case (.stairsDown, .greek):   return "Σκάλα κάτω"
        case (.stepDown, .greek):     return "Σκαλοπάτι κάτω"
        case (.stepUp, .greek):       return "Σκαλοπάτι πάνω"
        }
    }
}

/// One candidate elevation hazard observed on the current frame (from offline LiDAR or Vision AI).
struct CalloutObservation {
    var kind: CalloutKind
    var world: SIMD2<Float>
    var distance: Float
    var angle: Float
    /// True when already confirmed by Vision AI (no extra frame-dwell needed);
    /// false for 30 Hz LiDAR detections (requires short continuous stability dwell).
    var preConfirmed: Bool = false
}

/// Smart anti-spam planner for pre-recorded voice callouts.
///
/// Pure Swift (no AVFoundation/ARKit), so it runs in both the iOS app and unit tests.
/// Combines three anti-spam layers:
/// 1. Range + forward cone + stability dwell (no far-away or 1-frame-glitch callouts).
/// 2. ARKit world-space spot memory (`sameSpotRadius`): approaching, standing still at, looking
///    away and back at, or climbing/descending the SAME physical staircase/step NEVER repeats.
/// 3. Episode reset + pacing: a physical spot only re-arms after it has been completely unseen
///    for ≥ 8 s AND you either moved ≥ 2.2 m away or ≥ 25 s elapsed. Allows one-way safety
///    upgrade from `stepDown` → `stairsDown` if a deeper staircase is revealed.
final class CalloutPlanner {
    /// Maximum distance to trigger a stairs callout, in metres (~3–4 steps ahead).
    var stairsTriggerRange: Float = 2.5
    /// Maximum distance to trigger a single-step callout, in metres.
    var stepTriggerRange: Float = 2.1
    /// Only announce hazards roughly ahead of you (radians, ~26°; the LiDAR view is about ±30°).
    var maxTriggerAngle: Float = 0.45
    /// How long a 30 Hz LiDAR detection must remain present before speaking (seconds).
    var lidarDwellSeconds: TimeInterval = 0.45
    /// Brief dropout tolerance so 1–2 missed frames don't reset stability dwell.
    /// Must stay well below lidarDwellSeconds, or two separate glitches add up to a callout.
    var flickerGraceSeconds: TimeInterval = 0.20
    /// Two sightings within this world distance belong to the SAME physical stairs/step.
    var sameSpotRadius: Float = 1.85
    /// Keep a spot suppressed if the user is still physically standing right beside it.
    var standingNearSpotRadius: Float = 1.50
    /// Minimum time a spot must be completely unseen before it can ever re-arm.
    var rearmUnseenSeconds: TimeInterval = 8.0
    /// Distance the user must move away (alongside `rearmUnseenSeconds`) to re-arm a spot.
    var rearmMovedAwayMeters: Float = 2.2
    /// Even without moving far, re-arm after this much continuous absence.
    var rearmLongSilenceSeconds: TimeInterval = 25.0
    /// Minimum gap between any two spoken callouts so clips never pile up.
    var minGapBetweenCallouts: TimeInterval = 1.8
    /// Secondary guard against slight ARKit drift for the same exact kind within recent seconds.
    var recentKindCooldownSeconds: TimeInterval = 9.0
    var recentKindDriftRadius: Float = 2.8

    private struct Pending {
        var firstSeen: TimeInterval
        var lastSeen: TimeInterval
    }

    private struct AnnouncedSpot {
        var kind: CalloutKind
        var world: SIMD2<Float>
        var announcedAt: TimeInterval
        var lastSeen: TimeInterval
    }

    private var pending: [CalloutKind: Pending] = [:]
    private var announcedSpots: [AnnouncedSpot] = []
    private var lastSpokenAt: TimeInterval? = nil

    func reset() {
        pending.removeAll()
        announcedSpots.removeAll()
        lastSpokenAt = nil
    }

    /// Evaluates current observations and returns at most one callout to speak right now (or nil).
    func update(observations: [CalloutObservation], position: SIMD2<Float>, time: TimeInterval) -> CalloutKind? {
        // 1. Refresh lastSeen for any already-announced physical spot that is still visible or right beside us.
        for obs in observations {
            for i in announcedSpots.indices {
                if announcedSpots[i].kind.isDownward == obs.kind.isDownward,
                   simd_distance(announcedSpots[i].world, obs.world) <= sameSpotRadius {
                    announcedSpots[i].lastSeen = time
                    // Slowly track the staircase centroid as the user walks onto/along it so climbing never re-triggers.
                    announcedSpots[i].world += (obs.world - announcedSpots[i].world) * 0.15
                }
            }
        }
        for i in announcedSpots.indices {
            if simd_distance(position, announcedSpots[i].world) <= standingNearSpotRadius {
                announcedSpots[i].lastSeen = time
            }
        }

        // 2. Re-arm spots only after the user has genuinely left them behind.
        announcedSpots.removeAll { spot in
            let unseen = time - spot.lastSeen
            guard unseen >= rearmUnseenSeconds else { return false }
            let movedAway = simd_distance(position, spot.world) >= rearmMovedAwayMeters
            return movedAway || unseen >= rearmLongSilenceSeconds
        }

        // 3. Filter to observations within approach range and forward cone.
        let eligible = observations.filter { obs in
            let maxRange = obs.kind.isStairs ? stairsTriggerRange : stepTriggerRange
            return obs.distance > 0.15 && obs.distance <= maxRange && abs(obs.angle) <= maxTriggerAngle
        }

        // 4. Update continuous stability dwell timers.
        let seenKinds = Set(eligible.map { $0.kind })
        for kind in seenKinds {
            if var p = pending[kind] {
                p.lastSeen = time
                pending[kind] = p
            } else {
                pending[kind] = Pending(firstSeen: time, lastSeen: time)
            }
        }
        pending = pending.filter { _, p in time - p.lastSeen <= flickerGraceSeconds }

        // 5. Global pacing guard so callouts never talk over one another.
        if let last = lastSpokenAt, time - last < minGapBetweenCallouts {
            return nil
        }

        // 6. Pick highest-priority stable candidate not already announced at this physical spot.
        let ranked = eligible.sorted { a, b in
            if a.kind.priority != b.kind.priority { return a.kind.priority > b.kind.priority }
            return a.distance < b.distance
        }

        for obs in ranked {
            let dwell = pending[obs.kind].map { time - $0.firstSeen } ?? 0
            guard obs.preConfirmed || dwell >= lidarDwellSeconds else { continue }

            // Check if this physical spot was already announced.
            if let idx = announcedSpots.firstIndex(where: { spot in
                spot.kind.isDownward == obs.kind.isDownward &&
                simd_distance(spot.world, obs.world) <= sameSpotRadius
            }) {
                // One-way safety upgrade: if we initially said "Step down" at the lip and now see full
                // "Stairs down", announce the upgrade ONCE. Never downgrade or repeat.
                if announcedSpots[idx].kind == .stepDown && obs.kind == .stairsDown {
                    announcedSpots[idx].kind = .stairsDown
                    announcedSpots[idx].announcedAt = time
                    announcedSpots[idx].lastSeen = time
                    lastSpokenAt = time
                    return .stairsDown
                }
                continue
            }

            // Secondary drift guard: same exact kind announced very recently nearby.
            let recentlySameKind = announcedSpots.contains { spot in
                spot.kind == obs.kind &&
                (time - spot.announcedAt) < recentKindCooldownSeconds &&
                simd_distance(spot.world, obs.world) <= recentKindDriftRadius
            }
            if recentlySameKind { continue }

            // New genuine elevation hazard ahead: announce ONCE and anchor it in world space.
            announcedSpots.append(AnnouncedSpot(
                kind: obs.kind,
                world: obs.world,
                announcedAt: time,
                lastSeen: time
            ))
            if announcedSpots.count > 24 {
                announcedSpots.removeFirst(announcedSpots.count - 24)
            }
            lastSpokenAt = time
            return obs.kind
        }

        return nil
    }
}
