import Foundation
import simd

/// One obstacle followed across frames, as the user should hear it.
struct AttendedHazard {
    var id: Int                      // stable while the obstacle is tracked
    var hazard: Hazard               // body frame, recomputed every frame from its world position / intruding edge
    var presence: Float              // 0…1, smoothed: how loud the quiet filter lets it be
    var target: Float                // 0…1, where presence is heading
    var reason: String               // why it sounds, for the debug screen
    var label: String? = nil         // optional semantic label from the vision context model
    var role: String? = nil          // "Path", "Gap", or "Drop" when actively playing
    var inCorridor: Bool = false     // true when the hazard's extent intrudes into the active walking corridor
    var isChokePoint: Bool = false   // true when paired with an opposite-side obstacle forming an impassable narrow gap
    var chokeGapWidth: Float? = nil  // width (metres) of the narrow gap when isChokePoint is true
}

/// Fitted 2D world-space straight curb line from clustered shallow drop-edge points.
struct CurbLine {
    var centroid: SIMD2<Float>
    var tangent: SIMD2<Float>        // unit vector along the curb edge
    var normal: SIMD2<Float>         // unit vector perpendicular to the curb edge
    var minProj: Float               // minimum projection along tangent relative to centroid
    var maxProj: Float               // maximum projection along tangent relative to centroid
    var spanLength: Float            // chord span along tangent (metres)
    var rms: Float                   // RMS perpendicular residual (metres)
    var maxDepth: Float              // maximum drop depth observed in this cluster (metres)

    var start: SIMD2<Float> { centroid + tangent * minProj }
    var end: SIMD2<Float> { centroid + tangent * maxProj }
}

/// Pure-Swift world-space curb-line orientation filter (Top 5 #4).
///
/// Accumulates world-space drop edge points across slices and recent frames, fits straight 2D
/// principal-component lines to shallow drop clusters, and identifies straight curbs running
/// safely parallel outside the user's walking path.
///
/// Safety invariants (all must hold before any drop can be classified as parallel-safe):
/// 1. Shallow only: max cluster depth and hazard dropDepth < 0.35 m (never stairs or deep drops).
/// 2. Crisp straight curb: >= 4 points, chord span >= 0.55 m, RMS residual < 0.08 m, max residual < 0.16 m.
/// 3. Lateral margin: perpendicular distance from user >= max(0.48 m, corridor + 0.08 m).
/// 4. Parallel heading: sin(angle) < 0.34 (< 20°) against BOTH walking pathDir AND phone/torso forward.
/// 5. Not drifting: drift speed toward curb < 0.12 m/s AND time to cross > 3.5 s.
/// 6. Outside path ahead: extrapolated line stays outside ±corridor at 2.0 m ahead along pathDir,
///    and the observed curb segment never intrudes into the walking corridor.
final class CurbLineAnalyzer {
    /// Rolling time window of world-space drop edge points (seconds; ~9 frames at 15 Hz so even
    /// a single outer slice hitting a parallel curb at 0.9 m sideways spans >= 0.55 m while walking).
    var windowSeconds: TimeInterval = 0.60
    /// Single-linkage clustering radius connecting adjacent portrait slice hits along a parallel curb (metres).
    var clusterRadius: Float = 1.15
    var minClusterPoints: Int = 4
    var deepDropThreshold: Float = 0.35
    var minSpanLength: Float = 0.55
    var maxRMSResidual: Float = 0.08
    var maxPointResidual: Float = 0.16
    var lineMatchRadius: Float = 0.35
    var minParallelClearance: Float = 0.48
    var maxParallelSinCross: Float = 0.34    // ~19.9°
    var maxParallelDriftSpeed: Float = 0.12  // m/s
    var minParallelCrossTime: Float = 3.5    // s
    var lookaheadMeters: Float = 2.0
    var maxPoints: Int = 200

    private struct DropEdgeSample {
        var position: SIMD2<Float>
        var depth: Float
        var time: TimeInterval
    }

    private var samples: [DropEdgeSample] = []
    private(set) var lines: [CurbLine] = []
    private var lastTime: TimeInterval? = nil
    private var lastPosition: SIMD2<Float>? = nil

    func reset() {
        samples.removeAll()
        lines.removeAll()
        lastTime = nil
        lastPosition = nil
    }

    /// Ingests world-space drop edge samples for the current frame and refits candidate straight curb lines.
    /// Clears immediately whenever ARKit tracking is not `.normal` or a pose jump occurs.
    func update(
        dropEdges: [(world: SIMD2<Float>, depth: Float)],
        position: SIMD2<Float>,
        time: TimeInterval,
        trackingNormal: Bool
    ) {
        guard trackingNormal else {
            reset()
            return
        }
        if let prevT = lastTime {
            let dt = time - prevT
            if dt < -0.1 || dt > 2.0 {
                reset()
            } else if let prevP = lastPosition, dt > 0, simd_distance(position, prevP) / Float(dt) > 5.0 {
                reset()
            }
        }
        lastTime = time
        lastPosition = position

        for edge in dropEdges {
            samples.append(DropEdgeSample(position: edge.world, depth: edge.depth, time: time))
        }
        samples.removeAll { time - $0.time > windowSeconds }
        if samples.count > maxPoints {
            samples.removeFirst(samples.count - maxPoints)
        }
        fitLines()
    }

    /// Returns the matching straight curb line if `world` and every supplied extent vertex
    /// (`leftWorld`, `nearestWorld`, `rightWorld`) lie on a shallow parallel curb that satisfies
    /// every safety invariant; otherwise nil.
    func matchingParallelLine(
        for world: SIMD2<Float>,
        leftWorld: SIMD2<Float>? = nil,
        nearestWorld: SIMD2<Float>? = nil,
        rightWorld: SIMD2<Float>? = nil,
        position: SIMD2<Float>,
        forward: SIMD2<Float>,
        pathDir: SIMD2<Float>,
        velocity: SIMD2<Float>,
        corridor: Float
    ) -> CurbLine? {
        for line in lines {
            if isLineParallelSafe(
                line,
                for: world,
                position: position,
                forward: forward,
                pathDir: pathDir,
                velocity: velocity,
                corridor: corridor,
                allowBehindSpan: false
            ) {
                var allVerticesOnLine = true
                for extra in [leftWorld, nearestWorld, rightWorld] {
                    if let p = extra, abs(simd_dot(p - line.centroid, line.normal)) > lineMatchRadius {
                        allVerticesOnLine = false
                        break
                    }
                }
                guard allVerticesOnLine else { continue }
                return line
            }
        }
        return nil
    }

    /// Evaluates all six safety invariants for `line` against the user's LIVE pose and velocity.
    func isLineParallelSafe(
        _ line: CurbLine,
        for point: SIMD2<Float>,
        position: SIMD2<Float>,
        forward: SIMD2<Float>,
        pathDir: SIMD2<Float>,
        velocity: SIMD2<Float>,
        corridor: Float,
        allowBehindSpan: Bool
    ) -> Bool {
        // Invariant 1 & 2: shallow, long, crisp straight curb.
        guard line.maxDepth < deepDropThreshold,
              line.spanLength >= minSpanLength,
              line.rms < maxRMSResidual else { return false }

        // Point-to-line spatial association.
        let dp = point - line.centroid
        guard abs(simd_dot(dp, line.normal)) <= lineMatchRadius else { return false }
        let proj = simd_dot(dp, line.tangent)
        let spanPad: Float = allowBehindSpan ? 1.60 : 0.50
        guard proj >= line.minProj - spanPad && proj <= line.maxProj + spanPad else { return false }

        // Invariant 3: safe lateral clearance from user.
        let rel = line.centroid - position
        let signedPerp = simd_dot(rel, line.normal)
        let dPerp = abs(signedPerp)
        let requiredClearance = max(minParallelClearance, corridor + 0.08)
        guard dPerp >= requiredClearance else { return false }
        let nToward = signedPerp >= 0 ? line.normal : -line.normal

        // Invariant 4: parallel to BOTH walking direction AND phone/torso facing (< 20°).
        let sinCross = max(abs(simd_dot(pathDir, line.normal)), abs(simd_dot(forward, line.normal)))
        guard sinCross < maxParallelSinCross else { return false }

        // Invariant 5: not drifting toward the curb.
        let vToward = simd_dot(velocity, nToward)
        let tCross: Float = vToward > 0.05 ? dPerp / vToward : .infinity
        guard vToward < maxParallelDriftSpeed && tCross > minParallelCrossTime else { return false }

        // Invariant 6: stays outside the walking corridor over the lookahead horizon and observed span.
        let perpAtLookahead = dPerp - lookaheadMeters * simd_dot(pathDir, nToward)
        guard perpAtLookahead >= corridor else { return false }

        let pathRight = SIMD2<Float>(-pathDir.y, pathDir.x)
        if AttentionFilter.closestCorridorPoint(
            aWorld: line.start,
            bWorld: line.end,
            position: position,
            pathDir: pathDir,
            pathRight: pathRight,
            corridor: corridor
        ) != nil {
            return false
        }

        return true
    }

    private func fitLines() {
        lines.removeAll(keepingCapacity: true)
        let count = samples.count
        guard count >= minClusterPoints else { return }

        var visited = [Bool](repeating: false, count: count)
        var queue: [Int] = []
        queue.reserveCapacity(count)

        for start in 0..<count where !visited[start] {
            visited[start] = true
            queue.removeAll(keepingCapacity: true)
            queue.append(start)
            var head = 0
            while head < queue.count {
                let idx = queue[head]
                head += 1
                let p = samples[idx].position
                for j in 0..<count where !visited[j] {
                    if simd_distance(p, samples[j].position) <= clusterRadius {
                        visited[j] = true
                        queue.append(j)
                    }
                }
            }

            guard queue.count >= minClusterPoints else { continue }
            var maxDepth: Float = 0
            var sum = SIMD2<Float>(0, 0)
            for idx in queue {
                maxDepth = max(maxDepth, samples[idx].depth)
                sum += samples[idx].position
            }
            // Deep drops / stairs (>= 0.35 m) are never treated as parallel curbs.
            guard maxDepth < deepDropThreshold else { continue }

            let n = Float(queue.count)
            let centroid = sum / n
            var sxx: Float = 0
            var syy: Float = 0
            var sxy: Float = 0
            for idx in queue {
                let d = samples[idx].position - centroid
                sxx += d.x * d.x
                syy += d.y * d.y
                sxy += d.x * d.y
            }

            let trace = sxx + syy
            let diff = sxx - syy
            let disc = sqrt(max(0, diff * diff + 4 * sxy * sxy))
            let lambdaMin = max(0, 0.5 * (trace - disc))
            let rms = sqrt(lambdaMin / n)
            guard rms < maxRMSResidual else { continue }

            let theta = 0.5 * atan2(2 * sxy, diff)
            let tHat = SIMD2<Float>(cos(theta), sin(theta))
            let nHat = SIMD2<Float>(-tHat.y, tHat.x)

            var minProj: Float = .infinity
            var maxProj: Float = -.infinity
            var maxResid: Float = 0
            for idx in queue {
                let d = samples[idx].position - centroid
                let proj = simd_dot(d, tHat)
                minProj = min(minProj, proj)
                maxProj = max(maxProj, proj)
                maxResid = max(maxResid, abs(simd_dot(d, nHat)))
            }
            let spanLength = maxProj - minProj
            guard spanLength >= minSpanLength && maxResid < maxPointResidual else { continue }

            lines.append(CurbLine(
                centroid: centroid,
                tangent: tHat,
                normal: nHat,
                minProj: minProj,
                maxProj: maxProj,
                spanLength: spanLength,
                rms: rms,
                maxDepth: maxDepth
            ))
        }
    }
}

/// Focuses strictly on your unified walking corridor (using actual walking velocity or learned lanyard
/// heading, hazard horizontal extent, and narrow-gap choke points) plus non-parallel drops, staying
/// silent for side clutter and parallel curbs while NEVER timing out obstacles in front when standing still.
///
/// An obstacle sounds when:
/// - it is a drop / fall-off (always, except a straight shallow curb running safely parallel beside your path),
/// - its horizontal extent intrudes into your walking corridor within range (< 2.0 m standing or walking,
///   or < 2.4 s TTC while walking) — NEVER stops while standing still,
/// - it pairs with an opposite-side obstacle to form an impassable narrow gap (< 0.82 m),
/// - it is moving across in front of you while standing still,
/// - or the vision context model flags a high-priority center obstacle (person, stairs, glass).
final class AttentionFilter {
    /// Half the width of your walking path, in metres (matches the live camera corridor rails).
    var corridorHalfWidth: Float = 0.38
    /// Minimum clear lateral gap between left and right obstacles before flagging a choke point (metres).
    var minPassableWidth: Float = 0.82
    /// Maximum ahead range for standing/baseline choke-point detection (metres).
    var chokeMaxRange: Float = 2.2
    /// Depth overlap margin when pairing left and right obstacles into a choke point (metres).
    var chokeDepthOverlap: Float = 0.55
    /// Obstacles inside the corridor within this range sound continuously whether walking OR standing still.
    var standingFrontRange: Float = 2.0
    var standingFrontLevel: Float = 1.0
    /// Slower than this counts as standing still, in m/s.
    var walkingSpeed: Float = 0.25
    /// Closing speed that counts as walking towards an obstacle, in m/s.
    var approachSpeed: Float = 0.22
    /// While walking faster, also wake up in-path obstacles within this many seconds of contact.
    var maxTimeToContact: Float = 2.4
    /// An obstacle moving faster than this while you stand still counts as moving, in m/s.
    var movingObstacleSpeed: Float = 0.6
    /// Maximum distance at which a moving obstacle cues you while standing still, in metres.
    var movingObstacleRange: Float = 2.0
    var movingCueLevel: Float = 0.55
    /// A sighting within this distance of a track updates it, in metres.
    var matchRadius: Float = 0.5
    var fadeInSeconds: Float = SoundConfig.fadeInSeconds
    var fadeOutSeconds: Float = SoundConfig.fadeOutSeconds
    /// Maximum auto-learned chest lanyard yaw offset (radians, ±25°).
    var maxLanyardYawOffset: Float = 0.44
    /// Off = every obstacle inside the corridor (plus choke points and drops) plays out to full farDistance.
    var enabled = true

    /// Your current walking speed, in m/s (for the debug screen).
    private(set) var speed: Float = 0
    /// Effective corridor half-width on the latest frame (including any AI `corridorScale`).
    private(set) var activeCorridorHalfWidth: Float = 0.38
    /// Auto-learned chest-lanyard twist (radians; positive = walking path is right of phone forward).
    private(set) var lanyardYawOffset: Float = 0
    /// All currently visible/remembered tracks (both sounding and muted), for the live camera HUD.
    private(set) var tracked: [AttendedHazard] = []
    /// World-space curb-line analyzer exposed for inspection and testing.
    let curbAnalyzer = CurbLineAnalyzer()

    private struct Track {
        var id: Int
        var world: SIMD2<Float>
        var leftWorld: SIMD2<Float>?
        var rightWorld: SIMD2<Float>?
        var nearestWorld: SIMD2<Float>?
        var type: HazardType
        var remembered: Bool
        var minAngle: Float?
        var maxAngle: Float?
        var wallPlaneID: Int?
        var dropDepth: Float?
        var isStepUp: Bool
        var groundY: Float?
        var sliceCount: Int
        var minY: Float?
        var maxY: Float?
        var inputParallelCurb: Bool
        var lastParallelLine: CurbLine? = nil
        var firstSeen: TimeInterval
        var lastSeen: TimeInterval
        var presence: Float = 0
        var noveltyUntil: TimeInterval = 0
        var noveltyReason = ""
        var history: [(t: TimeInterval, p: SIMD2<Float>)] = []
    }

    private struct PathSegment {
        var aWorld: SIMD2<Float>
        var bWorld: SIMD2<Float>
        var aAlong: Float
        var aLat: Float
        var bAlong: Float
        var bLat: Float
    }

    private struct TrackEval {
        var seenNow: Bool
        var insideCorridor: Bool
        var audioWorld: SIMD2<Float>
        var effectiveDistance: Float
        var effectiveAlong: Float
        var closing: Float
        var cue: AnchoredCue?
        var isStepRejected: Bool
        var chokeSegments: [PathSegment]
        var chokeAlongMin: Float
        var chokeAlongMax: Float
        var chokeLatMin: Float
        var chokeLatMax: Float
    }

    private var tracks: [Track] = []
    private var nextID = 1
    private var positions: [(t: TimeInterval, p: SIMD2<Float>)] = []
    private var lastTime: TimeInterval? = nil
    private var lastForward: SIMD2<Float>? = nil
    private var steadyWalkDuration: Float = 0
    private var lastChokeTrackID: Int? = nil

    // Snapshot of the latest frame's unified walking geometry for CalloutPlanner / verifier queries.
    private var lastPosition: SIMD2<Float>? = nil
    private var lastForwardDir: SIMD2<Float>? = nil
    private var lastPathDir: SIMD2<Float>? = nil
    private var lastVelocity: SIMD2<Float> = .zero

    func reset() {
        tracks.removeAll()
        tracked.removeAll()
        positions.removeAll()
        curbAnalyzer.reset()
        lastTime = nil
        lastForward = nil
        steadyWalkDuration = 0
        lanyardYawOffset = 0
        lastChokeTrackID = nil
        lastPosition = nil
        lastForwardDir = nil
        lastPathDir = nil
        lastVelocity = .zero
        speed = 0
        activeCorridorHalfWidth = corridorHalfWidth
    }

    /// True when the latest frame classifies `hazard` (a shallow `.drop`) as a straight curb
    /// running safely parallel outside the walking path. Never true for stairs/deep drops (>= 0.35 m),
    /// when the quiet filter is off, or when the drop's extent intrudes into the walking corridor.
    func isParallelCurb(hazard: Hazard, position: SIMD2<Float>, forward: SIMD2<Float>) -> Bool {
        guard enabled, hazard.type == .drop, (hazard.dropDepth ?? 0.25) < curbAnalyzer.deepDropThreshold else {
            return false
        }
        let bodyRight = SIMD2<Float>(-forward.y, forward.x)
        let world = Self.toWorld(angle: hazard.angle, distance: hazard.distance, position: position, forward: forward, right: bodyRight)
        let extent = Self.worldExtent(for: hazard, world: world, position: position, forward: forward, right: bodyRight)

        let pDir = lastPathDir ?? Self.rotateRight(forward, by: lanyardYawOffset)
        let pRight = SIMD2<Float>(-pDir.y, pDir.x)
        let corridor = activeCorridorHalfWidth

        // Never classify a drop crossing or intruding into the walking path as parallel-safe.
        if Self.corridorIntrusion(
            world: world,
            leftWorld: extent.left,
            nearestWorld: extent.nearest,
            rightWorld: extent.right,
            position: position,
            pathDir: pDir,
            pathRight: pRight,
            corridor: corridor
        ) != nil {
            return false
        }

        if curbAnalyzer.matchingParallelLine(
            for: world,
            leftWorld: extent.left,
            nearestWorld: extent.nearest,
            rightWorld: extent.right,
            position: position,
            forward: forward,
            pathDir: pDir,
            velocity: lastVelocity,
            corridor: corridor
        ) != nil {
            return true
        }

        // For remembered drop pieces right beside the user's hip, check the matched track's re-validated line.
        if hazard.remembered {
            for track in tracks where track.type == .drop && simd_distance(track.world, world) <= matchRadius {
                if let cached = track.lastParallelLine,
                   curbAnalyzer.isLineParallelSafe(
                       cached,
                       for: world,
                       position: position,
                       forward: forward,
                       pathDir: pDir,
                       velocity: lastVelocity,
                       corridor: corridor,
                       allowBehindSpan: true
                   ) {
                    return true
                }
            }
        }
        return false
    }

    /// Compatibility overload for 2-argument rejection callbacks that don't inspect drop depth.
    func update(hazards: [Hazard], position: SIMD2<Float>, forward: SIMD2<Float>,
                time: TimeInterval, context: SceneContext? = nil,
                isRejected: (SIMD2<Float>, Bool) -> Bool) -> [AttendedHazard] {
        withoutActuallyEscaping(isRejected) { fn in
            update(hazards: hazards, position: position, forward: forward, time: time, context: context,
                   isRejected: { world, isDown, _ in fn(world, isDown) })
        }
    }

    /// - Parameters:
    ///   - hazards: everything detected this frame (live and remembered), body frame
    ///   - position: the phone's world position on the floor (x, z)
    ///   - forward: the phone's forward direction on the floor (x, z), unit length
    ///   - context: optional scene policy from the small vision model; nil = pure offline rules
    ///   - isRejected: optional per-spot step verifier rejection `(world, isDown, dropDepth) -> Bool`
    ///   - dropEdges: optional per-slice world drop edge points for world-space curb-line orientation fitting
    ///   - trackingNormal: true when ARKit world tracking is `.normal` (gates lanyard learning and curb lines)
    /// - Returns: tracked obstacles that are audible or fading, drops first then loudest/nearest.
    func update(hazards: [Hazard], position: SIMD2<Float>, forward: SIMD2<Float>,
                time: TimeInterval, context: SceneContext? = nil,
                isRejected: ((SIMD2<Float>, Bool, Float?) -> Bool)? = nil,
                dropEdges: [(world: SIMD2<Float>, depth: Float)] = [],
                trackingNormal: Bool = true) -> [AttendedHazard] {
        let dt = Float(min(0.2, max(0.001, time - (lastTime ?? time - 1.0 / 30))))
        if let prevPos = positions.last {
            let gap = time - prevPos.t
            if gap < -0.1 || gap > 2.0 || (gap > 0 && simd_distance(position, prevPos.p) / Float(gap) > 5.0) {
                positions.removeAll()
                steadyWalkDuration = 0
                curbAnalyzer.reset()
            }
        }
        lastTime = time
        let bodyRight = SIMD2<Float>(-forward.y, forward.x)

        let corridor = corridorHalfWidth * (context?.corridorScale ?? 1.0)
        activeCorridorHalfWidth = corridor
        let alertMode = context?.mode == .alert
        let quietMode = context?.mode == .quiet
        let effectiveApproach = alertMode ? approachSpeed * 0.75 : (quietMode ? approachSpeed * 1.2 : approachSpeed)

        // Your walking velocity over the last ~0.5 s (with spike guard on tracking glitches).
        positions.append((time, position))
        positions.removeAll { time - $0.t > 0.6 }
        var velocity = SIMD2<Float>(0, 0)
        if trackingNormal, let first = positions.first, time - first.t > 0.2 {
            let v = (position - first.p) / Float(time - first.t)
            if simd_length(v) <= 3.5 {
                velocity = v
            }
        }
        speed = simd_length(velocity)
        let walking = speed > walkingSpeed

        // Auto-learn constant chest-lanyard yaw twist during steady straight walking (never during turns/sidesteps).
        var yawRate: Float = .infinity
        if let prevFwd = lastForward {
            yawRate = abs(Self.signedAngle(from: prevFwd, to: forward)) / dt
        }
        lastForward = forward
        if trackingNormal && speed > 0.45 && speed <= 3.5 && yawRate < 0.20 {
            let velDir = velocity / speed
            let rawOffset = Self.signedAngle(from: forward, to: velDir)
            if abs(rawOffset) < 0.60 {
                steadyWalkDuration += dt
                if steadyWalkDuration >= 1.0 {
                    let clampedTarget = max(-maxLanyardYawOffset, min(maxLanyardYawOffset, rawOffset))
                    let alpha = 1 - exp(-dt / 1.0)
                    lanyardYawOffset += (clampedTarget - lanyardYawOffset) * alpha
                    lanyardYawOffset = max(-maxLanyardYawOffset, min(maxLanyardYawOffset, lanyardYawOffset))
                }
            } else {
                steadyWalkDuration = 0
            }
        } else {
            steadyWalkDuration = 0
        }

        // Single unified walking path direction: actual velocity while walking, learned chest heading when still.
        let pathDir = walking ? (velocity / speed) : Self.rotateRight(forward, by: lanyardYawOffset)
        let pathRight = SIMD2<Float>(-pathDir.y, pathDir.x)

        lastPosition = position
        lastForwardDir = forward
        lastPathDir = pathDir
        lastVelocity = velocity

        // Update world-space curb-line orientation analyzer from per-slice drop edges (or live drop hazards fallback).
        let curbInputEdges: [(world: SIMD2<Float>, depth: Float)]
        if !dropEdges.isEmpty {
            curbInputEdges = dropEdges
        } else {
            var fallbackEdges: [(world: SIMD2<Float>, depth: Float)] = []
            for h in hazards where h.type == .drop && !h.remembered {
                let dep = h.dropDepth ?? 0.25
                let w = Self.toWorld(angle: h.angle, distance: h.distance, position: position, forward: forward, right: bodyRight)
                let ext = Self.worldExtent(for: h, world: w, position: position, forward: forward, right: bodyRight)
                if let l = ext.left, let r = ext.right {
                    fallbackEdges.append((world: l, depth: dep))
                    if let n = ext.nearest, simd_distance(n, l) > 0.05 && simd_distance(n, r) > 0.05 {
                        fallbackEdges.append((world: n, depth: dep))
                    }
                    if simd_distance(r, l) > 0.05 {
                        fallbackEdges.append((world: r, depth: dep))
                    }
                } else {
                    fallbackEdges.append((world: w, depth: dep))
                }
            }
            curbInputEdges = fallbackEdges
        }
        curbAnalyzer.update(dropEdges: curbInputEdges, position: position, time: time, trackingNormal: trackingNormal)

        // Match this frame's hazards to tracks by world position (keep drops separate from walls/objects).
        var matched = Set<Int>()
        for hazard in hazards {
            let world = Self.toWorld(angle: hazard.angle, distance: hazard.distance, position: position, forward: forward, right: bodyRight)
            let extent = Self.worldExtent(for: hazard, world: world, position: position, forward: forward, right: bodyRight)
            var best: Int?
            var bestDistance = matchRadius
            for (i, track) in tracks.enumerated()
            where !matched.contains(i) && (track.type == .drop) == (hazard.type == .drop) {
                var d = simd_distance(track.world, world)
                if let nA = track.nearestWorld, let nB = extent.nearest {
                    d = min(d, simd_distance(nA, nB))
                }
                if d < bestDistance { best = i; bestDistance = d }
            }
            if let i = best {
                let delta = world - tracks[i].world
                tracks[i].world = world
                if extent.left != nil && extent.right != nil {
                    tracks[i].leftWorld = extent.left
                    tracks[i].rightWorld = extent.right
                    tracks[i].nearestWorld = extent.nearest
                } else if hazard.remembered, simd_length(delta) < 0.35 {
                    // Preserve known horizontal span when an obstacle transitions into blind-zone memory.
                    if let l = tracks[i].leftWorld { tracks[i].leftWorld = l + delta }
                    if let r = tracks[i].rightWorld { tracks[i].rightWorld = r + delta }
                    if let n = tracks[i].nearestWorld { tracks[i].nearestWorld = n + delta }
                } else {
                    tracks[i].leftWorld = nil
                    tracks[i].rightWorld = nil
                    tracks[i].nearestWorld = nil
                }
                tracks[i].type = hazard.type
                tracks[i].remembered = hazard.remembered
                tracks[i].minAngle = hazard.minAngle
                tracks[i].maxAngle = hazard.maxAngle
                tracks[i].wallPlaneID = hazard.wallPlaneID
                tracks[i].dropDepth = hazard.dropDepth
                tracks[i].isStepUp = hazard.isStepUp
                tracks[i].groundY = hazard.groundY
                tracks[i].sliceCount = hazard.sliceCount
                tracks[i].minY = hazard.minY ?? tracks[i].minY
                tracks[i].maxY = hazard.maxY ?? tracks[i].maxY
                tracks[i].inputParallelCurb = hazard.isParallelCurb
                tracks[i].lastSeen = time
                matched.insert(i)
            } else {
                let track = Track(
                    id: nextID,
                    world: world,
                    leftWorld: extent.left,
                    rightWorld: extent.right,
                    nearestWorld: extent.nearest,
                    type: hazard.type,
                    remembered: hazard.remembered,
                    minAngle: hazard.minAngle,
                    maxAngle: hazard.maxAngle,
                    wallPlaneID: hazard.wallPlaneID,
                    dropDepth: hazard.dropDepth,
                    isStepUp: hazard.isStepUp,
                    groundY: hazard.groundY,
                    sliceCount: hazard.sliceCount,
                    minY: hazard.minY,
                    maxY: hazard.maxY,
                    inputParallelCurb: hazard.isParallelCurb,
                    firstSeen: time,
                    lastSeen: time
                )
                nextID += 1
                tracks.append(track)
                matched.insert(tracks.count - 1)
            }
        }
        // Not matched this frame = neither seen nor remembered now. Clearing the flag lets a
        // remembered drop fade out once ObstacleMemory forgets it.
        for i in tracks.indices where !matched.contains(i) { tracks[i].remembered = false }

        // Pass 1: Evaluate each track's extent-safe corridor intrusion, nearest point, cue match, and choke geometry.
        let chokeMaxAlong: Float = walking ? max(chokeMaxRange, min(2.8, speed * maxTimeToContact)) : chokeMaxRange
        var evals: [TrackEval] = []
        evals.reserveCapacity(tracks.count)

        for i in tracks.indices {
            var track = tracks[i]
            let seenNow = track.lastSeen == time

            let corridorHit = Self.corridorIntrusion(
                world: track.world,
                leftWorld: track.leftWorld,
                nearestWorld: track.nearestWorld,
                rightWorld: track.rightWorld,
                position: position,
                pathDir: pathDir,
                pathRight: pathRight,
                corridor: corridor
            )
            let insideCorridor = corridorHit != nil

            let audioWorld: SIMD2<Float>
            if let hit = corridorHit {
                audioWorld = hit.world
            } else {
                audioWorld = Self.closestPointOnExtent(
                    world: track.world,
                    leftWorld: track.leftWorld,
                    nearestWorld: track.nearestWorld,
                    rightWorld: track.rightWorld,
                    position: position
                )
            }
            let effectiveOffset = audioWorld - position
            let effectiveDistance = simd_length(effectiveOffset)
            let effectiveAlong = simd_dot(effectiveOffset, pathDir)
            let closing = effectiveDistance > 0.01 ? simd_dot(velocity, effectiveOffset / effectiveDistance) : 0

            // Match visual cue from the vision model (try stable centroid first, then corridor-intruding edge).
            let cue = enabled ? (context?.matchCue(forWorld: track.world) ?? context?.matchCue(forWorld: audioWorld)) : nil
            if let cue = cue {
                if cue.type == .drop {
                    track.type = .drop
                } else if track.type != .drop {
                    track.type = cue.type
                }
            }
            tracks[i] = track

            let isStepRejected = (track.isStepUp || (track.type == .drop && (track.dropDepth ?? 0.25) < curbAnalyzer.deepDropThreshold))
                && isRejected?(track.world, track.type == .drop, track.dropDepth) == true

            // Clip extent polyline to the ahead choke-point depth band [0.15, chokeMaxAlong].
            var chokeSegs: [PathSegment] = []
            var cAlongMin: Float = .infinity
            var cAlongMax: Float = -.infinity
            var cLatMin: Float = .infinity
            var cLatMax: Float = -.infinity
            let pairs = Self.extentSegmentPairs(
                world: track.world,
                leftWorld: track.leftWorld,
                nearestWorld: track.nearestWorld,
                rightWorld: track.rightWorld
            )
            for (aW, bW) in pairs {
                if let seg = Self.clipSegmentToAlongBand(
                    aWorld: aW,
                    bWorld: bW,
                    position: position,
                    pathDir: pathDir,
                    pathRight: pathRight,
                    minAlong: 0.15,
                    maxAlong: chokeMaxAlong
                ) {
                    chokeSegs.append(seg)
                    cAlongMin = min(cAlongMin, min(seg.aAlong, seg.bAlong))
                    cAlongMax = max(cAlongMax, max(seg.aAlong, seg.bAlong))
                    cLatMin = min(cLatMin, min(seg.aLat, seg.bLat))
                    cLatMax = max(cLatMax, max(seg.aLat, seg.bLat))
                }
            }

            evals.append(TrackEval(
                seenNow: seenNow,
                insideCorridor: insideCorridor,
                audioWorld: audioWorld,
                effectiveDistance: effectiveDistance,
                effectiveAlong: effectiveAlong,
                closing: closing,
                cue: cue,
                isStepRejected: isStepRejected,
                chokeSegments: chokeSegs,
                chokeAlongMin: cAlongMin,
                chokeAlongMax: cAlongMax,
                chokeLatMin: cLatMin,
                chokeLatMax: cLatMax
            ))
        }

        // Pass 2: Passable-gap / choke-point detector across active non-drop tracks bracketing the path centerline.
        let effectiveMinPassableWidth = max(0.72, min(1.00, minPassableWidth * (context?.corridorScale ?? 1.0)))
        var leftIndices: [Int] = []
        var rightIndices: [Int] = []
        for i in tracks.indices {
            let track = tracks[i]
            let ev = evals[i]
            guard (ev.seenNow || track.remembered),
                  track.type != .drop,
                  !ev.isStepRejected,
                  !ev.chokeSegments.isEmpty else { continue }
            if let cue = ev.cue, cue.action == .suppress, !track.isStepUp, ev.effectiveDistance >= 0.90 {
                continue
            }
            if ev.chokeLatMax <= 0 && abs(ev.chokeLatMax) < 1.0 {
                leftIndices.append(i)
            } else if ev.chokeLatMin >= 0 && ev.chokeLatMin < 1.0 {
                rightIndices.append(i)
            }
        }

        var bestChokePair: (leftIdx: Int, rightIdx: Int, gapWidth: Float,
                            leftInnerWorld: SIMD2<Float>, rightInnerWorld: SIMD2<Float>,
                            leftLat: Float, rightLat: Float, leftDist: Float, rightDist: Float)? = nil

        for li in leftIndices {
            let evL = evals[li]
            for ri in rightIndices {
                let evR = evals[ri]
                guard evL.chokeAlongMin <= evR.chokeAlongMax + chokeDepthOverlap,
                      evR.chokeAlongMin <= evL.chokeAlongMax + chokeDepthOverlap else { continue }

                let lBandMin = max(0.15, evR.chokeAlongMin - chokeDepthOverlap)
                let lBandMax = min(chokeMaxAlong, evR.chokeAlongMax + chokeDepthOverlap)
                let rBandMin = max(0.15, evL.chokeAlongMin - chokeDepthOverlap)
                let rBandMax = min(chokeMaxAlong, evL.chokeAlongMax + chokeDepthOverlap)

                guard let lInner = Self.innermostPoint(
                    segments: evL.chokeSegments,
                    position: position,
                    pathDir: pathDir,
                    pathRight: pathRight,
                    minAlong: lBandMin,
                    maxAlong: lBandMax,
                    maximizeLat: true
                ),
                let rInner = Self.innermostPoint(
                    segments: evR.chokeSegments,
                    position: position,
                    pathDir: pathDir,
                    pathRight: pathRight,
                    minAlong: rBandMin,
                    maxAlong: rBandMax,
                    maximizeLat: false
                ) else { continue }

                guard lInner.lat <= 0 && rInner.lat >= 0 else { continue }
                let gapWidth = rInner.lat - lInner.lat
                guard gapWidth < effectiveMinPassableWidth else { continue }

                let pairMinDist = min(lInner.distance, rInner.distance)
                let shouldReplace: Bool
                if let cur = bestChokePair {
                    let curMinDist = min(cur.leftDist, cur.rightDist)
                    if abs(gapWidth - cur.gapWidth) > 0.05 {
                        shouldReplace = gapWidth < cur.gapWidth
                    } else {
                        shouldReplace = pairMinDist < curMinDist
                    }
                } else {
                    shouldReplace = true
                }
                if shouldReplace {
                    bestChokePair = (
                        leftIdx: li,
                        rightIdx: ri,
                        gapWidth: gapWidth,
                        leftInnerWorld: lInner.world,
                        rightInnerWorld: rInner.world,
                        leftLat: lInner.lat,
                        rightLat: rInner.lat,
                        leftDist: lInner.distance,
                        rightDist: rInner.distance
                    )
                }
            }
        }

        var chokeWinnerIdx: Int? = nil
        var chokeWinnerGap: Float? = nil
        if let pair = bestChokePair {
            let absLatL = abs(pair.leftLat)
            let absLatR = abs(pair.rightLat)
            let chosen: Int
            if abs(pair.leftDist - pair.rightDist) > 0.12 {
                chosen = pair.leftDist < pair.rightDist ? pair.leftIdx : pair.rightIdx
            } else if abs(absLatL - absLatR) > 0.06 {
                chosen = absLatL < absLatR ? pair.leftIdx : pair.rightIdx
            } else if tracks[pair.leftIdx].id == lastChokeTrackID {
                chosen = pair.leftIdx
            } else if tracks[pair.rightIdx].id == lastChokeTrackID {
                chosen = pair.rightIdx
            } else {
                chosen = pair.leftDist <= pair.rightDist ? pair.leftIdx : pair.rightIdx
            }
            chokeWinnerIdx = chosen
            chokeWinnerGap = pair.gapWidth
            lastChokeTrackID = tracks[chosen].id

            // Anchor the announced choke point's spatial audio at its gap-facing inner edge.
            if !evals[chosen].insideCorridor {
                let innerW = (chosen == pair.leftIdx) ? pair.leftInnerWorld : pair.rightInnerWorld
                let innerOffset = innerW - position
                let innerDist = simd_length(innerOffset)
                evals[chosen].audioWorld = innerW
                evals[chosen].effectiveDistance = innerDist
                evals[chosen].effectiveAlong = simd_dot(innerOffset, pathDir)
                evals[chosen].closing = innerDist > 0.01 ? simd_dot(velocity, innerOffset / innerDist) : 0
            }
        } else {
            lastChokeTrackID = nil
        }

        // Pass 3: Apply quiet filter rules, parallel-curb suppression, presence smoothing, and build output.
        var out: [AttendedHazard] = []
        var allVisible: [AttendedHazard] = []
        for i in tracks.indices {
            var track = tracks[i]
            let ev = evals[i]
            let seenNow = ev.seenNow
            let distance = ev.effectiveDistance
            let along = ev.effectiveAlong
            let closing = ev.closing
            let insideCorridor = ev.insideCorridor
            let isChokePoint = (chokeWinnerIdx == i)
            let gapWidth: Float? = isChokePoint ? chokeWinnerGap : nil
            let chokeReason = gapWidth.map { String(format: "narrow gap (%.1f m)", $0) } ?? "narrow gap"
            let cue = ev.cue

            // An obstacle moving on its own in front of you while you stand still (uses stable centroid world).
            if seenNow {
                track.history.append((time, track.world))
                track.history.removeAll { time - $0.t > 0.6 }
                if enabled, !walking, let first = track.history.first, time - first.t > 0.3,
                   distance < (alertMode ? movingObstacleRange * 1.25 : movingObstacleRange),
                   simd_distance(first.p, track.world) / Float(time - first.t) > movingObstacleSpeed {
                    track.noveltyUntil = max(track.noveltyUntil, time + 0.6)
                    track.noveltyReason = "moving"
                }
            }

            let ttc = along / max(speed, 0.1)
            let inPath = walking && insideCorridor &&
                (distance < standingFrontRange || (closing > effectiveApproach && ttc < maxTimeToContact))
            // Standing still NEVER times out or mutes an obstacle inside the forward corridor.
            let inFrontStanding = !walking && insideCorridor && distance < standingFrontRange
            let movingCue = time < track.noveltyUntil
            // Physical safety floor: nothing in the walking path closer than 0.9 m is ever muted.
            let collisionSafety = insideCorridor && distance < 0.90

            // World-space parallel curb-line check (shallow drops strictly outside the walking path only).
            var isParallelCurb = false
            if enabled,
               track.type == .drop,
               (track.dropDepth ?? 0.25) < curbAnalyzer.deepDropThreshold,
               !insideCorridor,
               !collisionSafety {
                if let matchedLine = curbAnalyzer.matchingParallelLine(
                    for: track.world,
                    leftWorld: track.leftWorld,
                    nearestWorld: track.nearestWorld,
                    rightWorld: track.rightWorld,
                    position: position,
                    forward: forward,
                    pathDir: pathDir,
                    velocity: velocity,
                    corridor: corridor
                ) {
                    isParallelCurb = true
                    track.lastParallelLine = matchedLine
                } else if track.remembered,
                          let cached = track.lastParallelLine,
                          curbAnalyzer.isLineParallelSafe(
                              cached,
                              for: track.world,
                              position: position,
                              forward: forward,
                              pathDir: pathDir,
                              velocity: velocity,
                              corridor: corridor,
                              allowBehindSpan: true
                          ) {
                    isParallelCurb = true
                } else if track.inputParallelCurb {
                    let latAbs = abs(simd_dot(track.world - position, pathRight))
                    if latAbs >= max(curbAnalyzer.minParallelClearance, corridor + 0.08)
                        && closing < curbAnalyzer.maxParallelDriftSpeed {
                        isParallelCurb = true
                    }
                    track.lastParallelLine = nil
                } else {
                    track.lastParallelLine = nil
                }
            } else {
                track.lastParallelLine = nil
            }

            var target: Float = 0
            var reason = "quiet"
            if !enabled {
                target = (seenNow || track.remembered) && (insideCorridor || isChokePoint || track.type == .drop) ? 1 : 0
                reason = target > 0 ? (isChokePoint ? chokeReason : "filter off") : "outside path"
            } else if ev.isStepRejected && !collisionSafety {
                // The vision model checked this spot and is confident it's not a step (a slope,
                // paving, a strip, a shadow). Never for stairs, never within 0.9 m in the path.
                target = 0
                reason = "AI: no step there"
            } else if track.type == .drop {
                if isParallelCurb {
                    target = 0
                    reason = "parallel curb"
                } else {
                    target = 1
                    reason = cue.map { "drop · \($0.reason)" } ?? String(format: "drop, %.1f m", distance)
                }
            } else if isChokePoint {
                target = 1
                reason = chokeReason
            } else if let cue = cue, insideCorridor || cue.action == .blindspot || cue.action == .boost {
                switch cue.action {
                case .boost, .blindspot:
                    let boostRange: Float = alertMode ? 2.4 : 2.0
                    if inPath {
                        target = 1
                        reason = "AI: \(cue.reason)"
                    } else if inFrontStanding {
                        target = standingFrontLevel
                        reason = "AI: \(cue.reason)"
                    } else if insideCorridor && distance < boostRange {
                        target = distance < 1.3 ? 1.0 : 0.85
                        reason = "AI: \(cue.reason)"
                    } else if movingCue {
                        target = max(movingCueLevel, 0.7)
                        reason = "AI: \(cue.reason)"
                    }
                case .suppress where !track.isStepUp && track.type != .drop:
                    if collisionSafety {
                        target = 1
                        reason = "close in path (safety override)"
                    } else {
                        target = 0
                        reason = "AI muted: \(cue.reason)"
                    }
                case .normal, .suppress:
                    if inPath {
                        target = 1
                        reason = String(format: "in your path, %.1f s", ttc)
                    } else if inFrontStanding {
                        target = standingFrontLevel
                        reason = String(format: "ahead, %.1f m", distance)
                    } else if movingCue {
                        target = movingCueLevel
                        reason = track.noveltyReason
                    }
                }
            } else {
                if inPath {
                    target = 1
                    reason = String(format: "in your path, %.1f s", ttc)
                } else if inFrontStanding {
                    target = standingFrontLevel
                    reason = String(format: "ahead, %.1f m", distance)
                } else if movingCue {
                    target = movingCueLevel
                    reason = track.noveltyReason
                }
            }
            if !seenNow && !track.remembered { target = 0 }   // lost: fade out

            let tau = target > track.presence ? fadeInSeconds : fadeOutSeconds
            track.presence += (target - track.presence) * (1 - exp(-dt / tau))
            tracks[i] = track

            func bodyAngle(_ w: SIMD2<Float>) -> Float {
                let d = w - position
                return atan2(simd_dot(d, bodyRight), simd_dot(d, forward))
            }

            let angle = bodyAngle(ev.audioWorld)
            let hazard = Hazard(
                type: track.type,
                angle: angle,
                distance: distance,
                remembered: track.remembered,
                minAngle: track.minAngle,
                maxAngle: track.maxAngle,
                wallPlaneID: track.wallPlaneID,
                dropDepth: track.dropDepth,
                isStepUp: track.isStepUp,
                groundY: track.groundY,
                sliceCount: track.sliceCount,
                minY: track.minY,
                maxY: track.maxY,
                leftEdgeAngle: track.leftWorld.map(bodyAngle),
                leftEdgeDistance: track.leftWorld.map { simd_distance($0, position) },
                rightEdgeAngle: track.rightWorld.map(bodyAngle),
                rightEdgeDistance: track.rightWorld.map { simd_distance($0, position) },
                nearestAngle: track.nearestWorld.map(bodyAngle),
                nearestDistance: track.nearestWorld.map { simd_distance($0, position) },
                isParallelCurb: isParallelCurb
            )
            let attended = AttendedHazard(
                id: track.id,
                hazard: hazard,
                presence: track.presence,
                target: target,
                reason: reason,
                label: cue?.label,
                role: nil,
                inCorridor: insideCorridor,
                isChokePoint: isChokePoint,
                chokeGapWidth: gapWidth
            )
            if seenNow || track.remembered || track.presence > 0.005 {
                allVisible.append(attended)
            }
            if track.presence > 0.005 || target > 0 {
                out.append(attended)
            }
        }

        // Forget tracks that are gone and silent.
        tracks.removeAll { time - $0.lastSeen > 0.5 && $0.presence < 0.005 }
        if tracks.count > 60 {
            tracks.sort { $0.lastSeen > $1.lastSeen }
            tracks.removeLast(tracks.count - 60)
        }

        tracked = allVisible.sorted { $0.hazard.distance < $1.hazard.distance }

        return out.sorted { a, b in
            let da = a.hazard.type == .drop, db = b.hazard.type == .drop
            if da != db { return da }
            let pa = max(a.presence, a.target), pb = max(b.presence, b.target)
            if abs(pa - pb) > 0.05 { return pa > pb }
            return a.hazard.distance < b.hazard.distance
        }
    }

    // MARK: - 2D Path & Extent Geometry Helpers

    private static func toWorld(
        angle: Float,
        distance: Float,
        position: SIMD2<Float>,
        forward: SIMD2<Float>,
        right: SIMD2<Float>
    ) -> SIMD2<Float> {
        position + forward * (cos(angle) * distance) + right * (sin(angle) * distance)
    }

    private static func worldExtent(
        for hazard: Hazard,
        world: SIMD2<Float>,
        position: SIMD2<Float>,
        forward: SIMD2<Float>,
        right: SIMD2<Float>
    ) -> (left: SIMD2<Float>?, nearest: SIMD2<Float>?, right: SIMD2<Float>?) {
        let left: SIMD2<Float>?
        if let la = hazard.leftEdgeAngle, let ld = hazard.leftEdgeDistance {
            left = toWorld(angle: la, distance: ld, position: position, forward: forward, right: right)
        } else if let minA = hazard.minAngle {
            left = toWorld(angle: minA, distance: hazard.distance, position: position, forward: forward, right: right)
        } else {
            left = nil
        }

        let rightPt: SIMD2<Float>?
        if let ra = hazard.rightEdgeAngle, let rd = hazard.rightEdgeDistance {
            rightPt = toWorld(angle: ra, distance: rd, position: position, forward: forward, right: right)
        } else if let maxA = hazard.maxAngle {
            rightPt = toWorld(angle: maxA, distance: hazard.distance, position: position, forward: forward, right: right)
        } else {
            rightPt = nil
        }

        let nearest: SIMD2<Float>?
        if let na = hazard.nearestAngle, let nd = hazard.nearestDistance {
            nearest = toWorld(angle: na, distance: nd, position: position, forward: forward, right: right)
        } else if left != nil && rightPt != nil {
            nearest = world
        } else {
            nearest = nil
        }
        return (left, nearest, rightPt)
    }

    private static func extentSegmentPairs(
        world: SIMD2<Float>,
        leftWorld: SIMD2<Float>?,
        nearestWorld: SIMD2<Float>?,
        rightWorld: SIMD2<Float>?
    ) -> [(SIMD2<Float>, SIMD2<Float>)] {
        if let l = leftWorld, let r = rightWorld {
            if let n = nearestWorld {
                return [(l, n), (n, r)]
            }
            return [(l, r)]
        }
        return [(world, world)]
    }

    /// Signed angle in radians from unit vector `a` to unit vector `b` in the XZ floor plane (positive = right).
    static func signedAngle(from a: SIMD2<Float>, to b: SIMD2<Float>) -> Float {
        let aRight = SIMD2<Float>(-a.y, a.x)
        return atan2(simd_dot(b, aRight), simd_dot(b, a))
    }

    /// Rotates a unit floor direction vector `v` clockwise (to the right) by `radians`.
    static func rotateRight(_ v: SIMD2<Float>, by radians: Float) -> SIMD2<Float> {
        let c = cos(radians)
        let s = sin(radians)
        let right = SIMD2<Float>(-v.y, v.x)
        return v * c + right * s
    }

    @inline(__always)
    private static func clipHalfSpace(_ v0: Float, _ v1: Float, _ t0: inout Float, _ t1: inout Float) -> Bool {
        if v0 < 0 && v1 < 0 { return false }
        if v0 >= 0 && v1 >= 0 { return true }
        let denom = v0 - v1
        if abs(denom) < 1e-7 { return v0 >= 0 }
        let t = v0 / denom
        if v0 < 0 {
            t0 = max(t0, t)
        } else {
            t1 = min(t1, t)
        }
        return t0 <= t1
    }

    /// Clips a world-space segment `[aWorld, bWorld]` against the forward walking corridor
    /// (`along > 0`, `|lat| <= corridor`) and returns the point on the intruding portion closest to `position`.
    static func closestCorridorPoint(
        aWorld: SIMD2<Float>,
        bWorld: SIMD2<Float>,
        position: SIMD2<Float>,
        pathDir: SIMD2<Float>,
        pathRight: SIMD2<Float>,
        corridor: Float
    ) -> (world: SIMD2<Float>, distance: Float)? {
        let aRel = aWorld - position
        let bRel = bWorld - position
        let aAlong = simd_dot(aRel, pathDir)
        let aLat = simd_dot(aRel, pathRight)
        let bAlong = simd_dot(bRel, pathDir)
        let bLat = simd_dot(bRel, pathRight)

        var t0: Float = 0
        var t1: Float = 1
        guard clipHalfSpace(aAlong, bAlong, &t0, &t1) else { return nil }
        guard clipHalfSpace(aLat + corridor, bLat + corridor, &t0, &t1) else { return nil }
        guard clipHalfSpace(corridor - aLat, corridor - bLat, &t0, &t1) else { return nil }

        let along0 = aAlong + t0 * (bAlong - aAlong)
        let along1 = aAlong + t1 * (bAlong - aAlong)
        guard max(along0, along1) > 0.001 else { return nil }

        let p0 = SIMD2<Float>(aAlong, aLat)
        let d = SIMD2<Float>(bAlong - aAlong, bLat - aLat)
        let d2 = simd_dot(d, d)
        let tStar = d2 > 1e-8 ? min(t1, max(t0, -simd_dot(p0, d) / d2)) : t0
        let worldPt = aWorld + (bWorld - aWorld) * tStar
        return (worldPt, simd_distance(worldPt, position))
    }

    /// Tests a hazard's extent polyline (and representative centroid) against the walking corridor,
    /// returning the closest corridor-intruding world point if any part enters the corridor.
    private static func corridorIntrusion(
        world: SIMD2<Float>,
        leftWorld: SIMD2<Float>?,
        nearestWorld: SIMD2<Float>?,
        rightWorld: SIMD2<Float>?,
        position: SIMD2<Float>,
        pathDir: SIMD2<Float>,
        pathRight: SIMD2<Float>,
        corridor: Float
    ) -> (world: SIMD2<Float>, distance: Float)? {
        var best: (world: SIMD2<Float>, distance: Float)? = nil
        for (aW, bW) in extentSegmentPairs(world: world, leftWorld: leftWorld, nearestWorld: nearestWorld, rightWorld: rightWorld) {
            if let hit = closestCorridorPoint(
                aWorld: aW,
                bWorld: bW,
                position: position,
                pathDir: pathDir,
                pathRight: pathRight,
                corridor: corridor
            ) {
                if best == nil || hit.distance < best!.distance {
                    best = hit
                }
            }
        }
        // Also check the representative centroid so effective distance never exceeds an in-corridor centroid.
        if let cHit = closestCorridorPoint(
            aWorld: world,
            bWorld: world,
            position: position,
            pathDir: pathDir,
            pathRight: pathRight,
            corridor: corridor
        ) {
            if best == nil || cHit.distance < best!.distance {
                best = cHit
            }
        }
        return best
    }

    /// Closest point on a hazard's extent polyline to `position` (used when outside the corridor).
    private static func closestPointOnExtent(
        world: SIMD2<Float>,
        leftWorld: SIMD2<Float>?,
        nearestWorld: SIMD2<Float>?,
        rightWorld: SIMD2<Float>?,
        position: SIMD2<Float>
    ) -> SIMD2<Float> {
        var bestWorld = world
        var bestDist = simd_distance(world, position)
        for (aW, bW) in extentSegmentPairs(world: world, leftWorld: leftWorld, nearestWorld: nearestWorld, rightWorld: rightWorld) {
            let ab = bW - aW
            let ab2 = simd_dot(ab, ab)
            let t = ab2 > 1e-8 ? min(1, max(0, simd_dot(position - aW, ab) / ab2)) : 0
            let pt = aW + ab * t
            let d = simd_distance(pt, position)
            if d < bestDist {
                bestDist = d
                bestWorld = pt
            }
        }
        return bestWorld
    }

    private static func clipSegmentToAlongBand(
        aWorld: SIMD2<Float>,
        bWorld: SIMD2<Float>,
        position: SIMD2<Float>,
        pathDir: SIMD2<Float>,
        pathRight: SIMD2<Float>,
        minAlong: Float,
        maxAlong: Float
    ) -> PathSegment? {
        let aRel = aWorld - position
        let bRel = bWorld - position
        let aAlong = simd_dot(aRel, pathDir)
        let bAlong = simd_dot(bRel, pathDir)
        var t0: Float = 0
        var t1: Float = 1
        guard clipHalfSpace(aAlong - minAlong, bAlong - minAlong, &t0, &t1) else { return nil }
        guard clipHalfSpace(maxAlong - aAlong, maxAlong - bAlong, &t0, &t1) else { return nil }
        let p0 = aWorld + (bWorld - aWorld) * t0
        let p1 = aWorld + (bWorld - aWorld) * t1
        let r0 = p0 - position
        let r1 = p1 - position
        return PathSegment(
            aWorld: p0,
            bWorld: p1,
            aAlong: simd_dot(r0, pathDir),
            aLat: simd_dot(r0, pathRight),
            bAlong: simd_dot(r1, pathDir),
            bLat: simd_dot(r1, pathRight)
        )
    }

    /// Finds the innermost point (largest `lat` for left-side, smallest `lat` for right-side) across
    /// `segments` clipped to `[minAlong, maxAlong]`.
    private static func innermostPoint(
        segments: [PathSegment],
        position: SIMD2<Float>,
        pathDir: SIMD2<Float>,
        pathRight: SIMD2<Float>,
        minAlong: Float,
        maxAlong: Float,
        maximizeLat: Bool
    ) -> (world: SIMD2<Float>, lat: Float, distance: Float)? {
        var best: (world: SIMD2<Float>, lat: Float, distance: Float)? = nil
        for seg in segments {
            guard let clipped = clipSegmentToAlongBand(
                aWorld: seg.aWorld,
                bWorld: seg.bWorld,
                position: position,
                pathDir: pathDir,
                pathRight: pathRight,
                minAlong: minAlong,
                maxAlong: maxAlong
            ) else { continue }

            let candidates = [
                (world: clipped.aWorld, lat: clipped.aLat, distance: simd_distance(clipped.aWorld, position)),
                (world: clipped.bWorld, lat: clipped.bLat, distance: simd_distance(clipped.bWorld, position))
            ]
            for c in candidates {
                if let cur = best {
                    let latBetter = maximizeLat ? (c.lat > cur.lat + 0.005) : (c.lat < cur.lat - 0.005)
                    let latTied = abs(c.lat - cur.lat) <= 0.005 && c.distance < cur.distance
                    if latBetter || latTied { best = c }
                } else {
                    best = c
                }
            }
        }
        return best
    }
}
