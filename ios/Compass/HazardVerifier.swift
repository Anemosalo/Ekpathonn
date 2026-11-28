import Foundation
import simd

/// "LiDAR proposes, the AI checks." Remembers the vision model's verdicts on LiDAR's own
/// step / curb / drop candidates, anchored in world space.
///
/// LiDAR is fast and precise about WHERE a level change is, but can't tell a real curb from a
/// slope, paving pattern, tactile strip, shadow or puddle. Vision is slow but good at exactly that.
/// The app marks the candidate's actual ground point on the camera frame and asks one targeted
/// question about it.
///
/// Safety (a missed real step is worse than a false alarm):
/// - Stairs and deep drops (>= 0.35 m) are never asked about or vetoed.
/// - A `.falseAlarm` verdict covers only its own tight spot (0.38 m radius) and never vetoes a
///   deeper candidate (> +0.05 m), so a rejected tactile strip beside a real curb can't silence it.
/// - Strong LiDAR (`depth >= 0.18 || sliceCount >= 4 || distance <= 1.3`) requires `pReal <= 0.10`
///   to accept a `.falseAlarm`; `depth >= 0.25 && sliceCount >= 4` is never vetoed (always `.unsure`).
/// - Far verdicts (asked beyond 1.9 m, `.falseAlarm` or `.unsure`) are re-checked once when the
///   user gets closer (`<= min(askedDistance - 0.8, 1.7)`), updating the existing spot in place.
/// - A monotonic `generation` incremented by `reset()` ensures late answers from a previous session
///   or mode are ignored without clearing the current `inFlight` state.
/// - Anything within 0.9 m in the walking path keeps sounding / speaking whatever the AI says
///   (enforced in AttentionFilter and CompassEngine.verifyGate), and closer than 1.35 m never waits.
/// Pure Swift (no ARKit).
final class HazardVerifier {
    enum Kind: String { case stepDown = "step_down", stepUp = "step_up" }
    enum Verdict: Equatable { case pending, real, falseAlarm, unsure }

    struct Candidate {
        var kind: Kind
        var world: SIMD2<Float>   // floor position (x, z) of the edge / riser
        var distance: Float
        var angle: Float
        var depth: Float?         // metres, for steps down
        var groundY: Float = 0    // world Y of the ground at the edge / riser
        var sliceCount: Int = 1   // neighbouring LiDAR slices supporting this candidate
    }

    struct Spot {
        var kind: Kind
        var world: SIMD2<Float>
        var verdict: Verdict
        var askedAt: TimeInterval
        var answeredAt: TimeInterval?
        var pReal: Float?
        var askedDistance: Float = 0
        var attempts: Int = 1
        var depth: Float? = nil
        var strong: Bool = false
        var sliceCount: Int = 1
    }

    /// Two sightings within this distance are the same spot (for `.real`, `.pending`, `.unsure`).
    var sameSpotRadius: Float = 0.7
    /// A `.falseAlarm` only covers its own tight spot so a nearby curb isn't silenced.
    var falseAlarmRadius: Float = 0.38
    /// A candidate deeper than a `.falseAlarm` spot by more than this (metres) is never vetoed by it.
    var falseAlarmDepthTolerance: Float = 0.05
    /// A step-size callout waits at most this long for the verdict, then speaks anyway.
    var waitSeconds: TimeInterval = 1.2
    /// At most one question this often.
    var minInterval: TimeInterval = 0.45
    /// Only candidates this close are worth asking about (beyond, the image is too small).
    var maxRange: Float = 3.0
    /// Verdicts are forgotten after this long, or when you are this far away.
    var verdictLifetime: TimeInterval = 45
    var forgetDistance: Float = 6

    private(set) var spots: [Spot] = []
    private(set) var inFlight = false
    private(set) var generation = 0
    private var lastSent: TimeInterval = -100
    private(set) var asked = 0, confirmed = 0, rejected = 0, unsure = 0

    func reset() {
        generation += 1
        spots.removeAll()
        inFlight = false
        lastSent = -100
    }

    /// Strong LiDAR evidence requires higher AI certainty to veto.
    func isStrong(_ c: Candidate) -> Bool {
        (c.depth ?? 0) >= 0.18 || c.sliceCount >= 4 || c.distance <= 1.3
    }

    private func matches(_ s: Spot, world: SIMD2<Float>, kind: Kind, depth: Float?) -> Bool {
        guard s.kind == kind else { return false }
        let d = simd_distance(s.world, world)
        if s.verdict == .falseAlarm {
            guard d <= falseAlarmRadius else { return false }
            if let newD = depth, let oldD = s.depth, newD > oldD + falseAlarmDepthTolerance { return false }
            return true
        }
        return d <= sameSpotRadius
    }

    private func spotIndex(near world: SIMD2<Float>, kind: Kind, depth: Float?) -> Int? {
        var best: Int? = nil
        var bestDist: Float = .infinity
        for i in spots.indices where matches(spots[i], world: world, kind: kind, depth: depth) {
            let d = simd_distance(spots[i].world, world)
            if d < bestDist { bestDist = d; best = i }
        }
        return best
    }

    func spot(near world: SIMD2<Float>, kind: Kind, depth: Float? = nil) -> Spot? {
        spotIndex(near: world, kind: kind, depth: depth).map { spots[$0] }
    }

    func verdict(near world: SIMD2<Float>, kind: Kind, depth: Float? = nil) -> Verdict? {
        spot(near: world, kind: kind, depth: depth)?.verdict
    }

    /// True while a question about this spot is out and still worth waiting for.
    func isWaiting(near world: SIMD2<Float>, kind: Kind, time: TimeInterval, depth: Float? = nil) -> Bool {
        guard let s = spot(near: world, kind: kind, depth: depth), s.verdict == .pending else { return false }
        return time - s.askedAt < waitSeconds
    }

    /// True when a far `.falseAlarm` or `.unsure` spot should be re-checked once from closer range.
    private func canRecheck(_ spot: Spot, candidateDistance: Float) -> Bool {
        (spot.verdict == .falseAlarm || spot.verdict == .unsure)
            && spot.attempts < 2
            && spot.askedDistance > 1.9
            && candidateDistance <= min(spot.askedDistance - 0.8, 1.7)
    }

    /// Picks the nearest candidate to ask about now (unasked, or a far verdict ready to re-check), or nil.
    func nextQuestion(from candidates: [Candidate], time: TimeInterval) -> Candidate? {
        guard !inFlight, time - lastSent >= minInterval else { return nil }
        return candidates
            .filter { c in
                guard c.distance >= 0.5 && c.distance <= maxRange else { return false }
                guard let existing = spot(near: c.world, kind: c.kind, depth: c.depth) else { return true }
                return canRecheck(existing, candidateDistance: c.distance)
            }
            .min { $0.distance < $1.distance }
    }

    /// Marks `c` as in flight, updating an existing `.falseAlarm`/`.unsure` spot in place on re-check.
    /// Returns the current `generation` to pass back into `record`.
    @discardableResult
    func markAsked(_ c: Candidate, time: TimeInterval) -> Int {
        inFlight = true
        lastSent = time
        asked += 1
        let strong = isStrong(c)
        if let i = spotIndex(near: c.world, kind: c.kind, depth: c.depth),
           spots[i].verdict == .falseAlarm || spots[i].verdict == .unsure {
            spots[i].world = c.world
            spots[i].verdict = .pending
            spots[i].askedAt = time
            spots[i].answeredAt = nil
            spots[i].pReal = nil
            spots[i].askedDistance = c.distance
            spots[i].attempts += 1
            spots[i].depth = c.depth
            spots[i].strong = strong
            spots[i].sliceCount = c.sliceCount
        } else {
            spots.append(Spot(
                kind: c.kind,
                world: c.world,
                verdict: .pending,
                askedAt: time,
                answeredAt: nil,
                pReal: nil,
                askedDistance: c.distance,
                attempts: 1,
                depth: c.depth,
                strong: strong,
                sliceCount: c.sliceCount
            ))
        }
        return generation
    }

    /// Records the answer for the spot asked about at `world`. nil verdict = the request failed.
    /// Answers from an older `generation` are ignored without touching `inFlight`.
    func record(world: SIMD2<Float>, kind: Kind, verdict: Verdict?, pReal: Float?,
                time: TimeInterval, generation: Int? = nil) {
        if let g = generation, g != self.generation { return }
        inFlight = false
        guard let i = spots.firstIndex(where: {
            $0.kind == kind && $0.verdict == .pending && simd_distance($0.world, world) < 0.01
        }) else { return }
        var v = verdict ?? .unsure
        if v == .falseAlarm {
            let s = spots[i]
            if (s.depth ?? 0) >= 0.25 && s.sliceCount >= 4 {
                v = .unsure
            } else if s.strong {
                if let p = pReal, p <= 0.10 {
                    v = .falseAlarm
                } else {
                    v = .unsure
                }
            }
        }
        spots[i].verdict = v
        spots[i].answeredAt = time
        spots[i].pReal = pReal
        switch v {
        case .real: confirmed += 1
        case .falseAlarm: rejected += 1
        default: unsure += 1
        }
    }

    /// Drops old and far-away verdicts. A pending question that never came back counts as unsure.
    func prune(position: SIMD2<Float>, time: TimeInterval) {
        for i in spots.indices where spots[i].verdict == .pending && time - spots[i].askedAt > 6 {
            spots[i].verdict = .unsure
            unsure += 1
            inFlight = false
        }
        spots.removeAll { time - $0.askedAt > verdictLifetime || simd_distance($0.world, position) > forgetDistance }
    }
}
