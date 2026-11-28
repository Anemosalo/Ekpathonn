import Foundation
import simd

/// Exact camera projection geometry for 3D visibility checks (pure Swift, no ARKit).
///
/// Coordinates match ARKit camera space (`+X` sensor right, `+Y` sensor up, `-Z` forward into the scene)
/// and raw sensor pixels (`u` in `0…width`, `v` in `0…height`), so portrait, landscape, and arbitrary
/// chest pitch/roll are handled automatically with exact optics.
struct CameraFrustum {
    var invTransform: simd_float4x4   // camera.transform.inverse
    var fx: Float
    var fy: Float
    var cx: Float
    var cy: Float
    var width: Float
    var height: Float
    var nearZ: Float = 0.30           // LiDAR reliable minimum depth
    var maxRange: Float
    var marginFrac: Float = 0.06      // inset from sensor edges to prevent border flicker

    /// True when a single 3D world point projects cleanly inside the sensor image and depth range.
    func contains(world p: SIMD3<Float>, maxRange overrideMaxRange: Float? = nil) -> Bool {
        intersectsVerticalSegment(x: p.x, z: p.z, minY: p.y, maxY: p.y, maxRange: overrideMaxRange)
    }

    /// Exact Cyrus-Beck 1D clip of the vertical world segment `(x, minY…maxY, z)` against all 6
    /// camera frustum planes. Handles close tall obstacles whose top & bottom both exit the frame
    /// while their middle fills the camera, as well as low bollards exiting the bottom and flat drops.
    func intersectsVerticalSegment(
        x: Float,
        z: Float,
        minY: Float,
        maxY: Float,
        maxRange overrideMaxRange: Float? = nil,
        minVisibleHeight: Float = 0.05
    ) -> Bool {
        let farZ = overrideMaxRange ?? maxRange
        let loY = min(minY, maxY)
        let hiY = max(minY, maxY)
        let c0 = invTransform * SIMD4<Float>(x, loY, z, 1)
        let c1 = invTransform * SIMD4<Float>(x, hiY, z, 1)
        let z0 = -c0.z
        let z1 = -c1.z
        let mx = width * marginFrac
        let my = height * marginFrac

        var tMin: Float = 0
        var tMax: Float = 1

        func clip(_ f0: Float, _ f1: Float) -> Bool {
            if f0 < 0 && f1 < 0 { return false }
            if f0 >= 0 && f1 >= 0 { return true }
            let denom = f0 - f1
            if abs(denom) < 1e-7 { return f0 >= 0 }
            let t = f0 / denom
            if f0 < 0 {
                tMin = max(tMin, t)
            } else {
                tMax = min(tMax, t)
            }
            return tMin <= tMax
        }

        // 1. z >= nearZ and 2. z <= farZ (guarantees z(t) > 0 for all remaining t).
        guard clip(z0 - nearZ, z1 - nearZ) else { return false }
        guard clip(farZ - z0, farZ - z1) else { return false }

        // 3. u >= mx  <=>  fx * c.x + (cx - mx) * z >= 0
        guard clip(fx * c0.x + (cx - mx) * z0, fx * c1.x + (cx - mx) * z1) else { return false }
        // 4. u <= width - mx  <=>  (width - mx - cx) * z - fx * c.x >= 0
        guard clip((width - mx - cx) * z0 - fx * c0.x, (width - mx - cx) * z1 - fx * c1.x) else { return false }
        // 5. v >= my  <=>  (cy - my) * z - fy * c.y >= 0
        guard clip((cy - my) * z0 - fy * c0.y, (cy - my) * z1 - fy * c1.y) else { return false }
        // 6. v <= height - my  <=>  (height - my - cy) * z + fy * c.y >= 0
        guard clip((height - my - cy) * z0 + fy * c0.y, (height - my - cy) * z1 + fy * c1.y) else { return false }

        let span = hiY - loY
        if span >= minVisibleHeight {
            return (tMax - tMin) * span >= minVisibleHeight
        }
        return true
    }
}

/// Keeps obstacles and drops after they leave the camera's 3D view frustum (below the bottom edge
/// for low bollards/planters/curbs, above the top edge, closer than LiDAR's minimum range, or past
/// the real horizontal FOV) so they keep sounding right up until you reach or pass them.
///
/// ARKit's world tracking anchors every sighting as a 3D vertical segment `(x, minY…maxY, z)`.
/// Each frame, items still inside the real camera frustum are NOT remembered and are purged quickly
/// if live depth rays pass clear through them (anti-ghosting), while items in the blind zone ahead
/// keep updating their body-frame angle and distance until passed behind the user or timed out.
final class ObstacleMemory {
    /// How long an out-of-path obstacle outside the frustum is kept after it was last seen.
    var holdSeconds: TimeInterval = 4.0
    /// How long an in-path obstacle or drop in the blind zone is kept while walking.
    var inPathHoldSeconds: TimeInterval = 5.0
    /// How long an in-path obstacle or drop in the blind zone is kept while standing still.
    var stationaryHoldSeconds: TimeInterval = 12.0
    /// Lateral half-width around forward that counts as in-path for blind-zone retention (metres).
    var pathHalfWidth: Float = 0.45
    /// Forget non-drop obstacles once this far behind the user's chest along `forward` (metres).
    var passedBehindLimit: Float = -0.20
    /// Forget drops once this far behind the user's chest so stepped-past curbs stop immediately.
    var dropPassedBehindLimit: Float = -0.15
    /// Non-drop obstacles farther than this from you are forgotten (metres).
    var maxRadius: Float = 2.6
    /// Drops farther than this from you are forgotten (metres).
    var dropMaxRadius: Float = 3.2
    /// A sighting within this distance of a stored obstacle updates it instead of adding a new one.
    var matchRadius: Float = 0.5
    /// A stored obstacle that is visible in the frustum but unseen for this long has moved or was noise.
    var goneAfter: TimeInterval = 0.4
    /// Faster purge when live depth rays clearly see empty space beyond an in-frustum non-drop item.
    var carvedGoneAfter: TimeInterval = 0.22
    /// Horizontal angular inset from the slicer/HFOV edge so border items don't flicker.
    var viewMargin: Float = 3 * .pi / 180
    var maxItems = 30

    private struct Item {
        var position: SIMD2<Float>   // world x, z
        var minY: Float              // world bottom Y
        var maxY: Float              // world top Y
        var type: HazardType
        var lastSeen: TimeInterval
        var dropDepth: Float? = nil
        var isStepUp: Bool = false
        var groundY: Float? = nil
        var sliceCount: Int = 1
    }
    private var items: [Item] = []
    private var lastPosition: SIMD2<Float>? = nil
    private var lastUpdateTime: TimeInterval? = nil

    func reset() {
        items.removeAll()
        lastPosition = nil
        lastUpdateTime = nil
    }

    /// - Parameters:
    ///   - seen: every hazard found in this frame, in the body frame
    ///   - position: the phone's world position (x, z)
    ///   - forward: the phone's forward direction on the floor (x, z), unit length
    ///   - halfSpan: min(real horizontal half-FOV from intrinsics, slicer.span / 2), in radians
    ///   - viewRange: max live detection range for obstacles, in metres
    ///   - time: current frame timestamp
    ///   - dropViewRange: max live detection range for drops (defaults to `max(viewRange, dropMaxRadius)`)
    ///   - frustum: exact 3D camera frustum; when nil, falls back to horizontal angle + range
    ///   - floorY: current floor reference world Y (used when a hazard lacks explicit vertical extent)
    ///   - liveSlices: per-slice live obstacle distances `(centerAngle, distance)` for free-space carving
    ///   - walking: true when user is walking (selects moving vs. stationary blind-zone hold time)
    /// - Returns: remembered hazards that are outside the camera's 3D view now, nearest first.
    func update(
        seen: [Hazard],
        position: SIMD2<Float>,
        forward: SIMD2<Float>,
        halfSpan: Float,
        viewRange: Float,
        time: TimeInterval,
        dropViewRange: Float? = nil,
        frustum: CameraFrustum? = nil,
        floorY: Float = 0,
        liveSlices: [(angle: Float, distance: Float?)] = [],
        walking: Bool = true
    ) -> [Hazard] {
        // Guard against ARKit tracking teleports or timestamp discontinuities.
        if let prevPos = lastPosition, let prevTime = lastUpdateTime {
            let dt = time - prevTime
            if dt < -0.5 || dt > 3.0 || (dt > 0 && simd_distance(position, prevPos) / Float(dt) > 5.0) {
                items.removeAll()
            }
        }
        lastPosition = position
        lastUpdateTime = time

        let effectiveDropRange = dropViewRange ?? max(viewRange, dropMaxRadius)
        let right = SIMD2<Float>(-forward.y, forward.x)

        func toWorld(_ h: Hazard) -> SIMD2<Float> {
            position + forward * (cos(h.angle) * h.distance) + right * (sin(h.angle) * h.distance)
        }
        func toBody(_ p: SIMD2<Float>) -> (angle: Float, distance: Float, along: Float, lateral: Float) {
            let offset = p - position
            let along = simd_dot(offset, forward)
            let lat = simd_dot(offset, right)
            return (atan2(lat, along), simd_length(offset), along, lat)
        }
        func verticalExtent(for h: Hazard) -> (minY: Float, maxY: Float) {
            if h.type == .drop {
                let y = h.groundY ?? floorY
                return (y, y)
            }
            if let lo = h.minY, let hi = h.maxY {
                return (min(lo, hi), max(lo, hi))
            }
            let base = h.groundY ?? floorY
            if h.isStepUp {
                return (base, base + 0.22)
            }
            // Conservative fallback height when caller didn't supply measured vertical bounds.
            return (base + 0.15, base + 0.60)
        }
        func isVisible(_ item: Item, body b: (angle: Float, distance: Float, along: Float, lateral: Float)) -> Bool {
            let itemRange = item.type == .drop ? effectiveDropRange : viewRange
            let insideHorizontal = abs(b.angle) < max(0, halfSpan - viewMargin) && b.distance < itemRange
            guard insideHorizontal else { return false }
            if let frustum = frustum {
                // Horizontal floor distance is already gated by `b.distance < itemRange` above;
                // allow slant-depth headroom so a downward-tilted camera doesn't clip near `itemRange`.
                return frustum.intersectsVerticalSegment(
                    x: item.position.x,
                    z: item.position.y,
                    minY: item.minY,
                    maxY: item.maxY,
                    maxRange: max(itemRange + 0.8, 5.0)
                )
            }
            return true
        }
        func isCarved(_ item: Item, body b: (angle: Float, distance: Float, along: Float, lateral: Float)) -> Bool {
            guard item.type != .drop, !liveSlices.isEmpty else { return false }
            guard let slice = liveSlices.min(by: { abs($0.angle - b.angle) < abs($1.angle - b.angle) }),
                  abs(slice.angle - b.angle) <= 0.08 else {
                return false
            }
            // Live depth ray passes cleanly past where the remembered obstacle sits (it moved away).
            guard let liveDist = slice.distance else { return true }
            return liveDist > b.distance + 0.40
        }

        for hazard in seen {
            let p = toWorld(hazard)
            let ext = verticalExtent(for: hazard)
            var best: Int?
            var bestDistance = matchRadius
            for (i, item) in items.enumerated() where (item.type == .drop) == (hazard.type == .drop) {
                let d = simd_distance(item.position, p)
                if d < bestDistance { best = i; bestDistance = d }
            }
            if let i = best {
                items[i].position = p
                items[i].type = hazard.type
                items[i].lastSeen = time
                items[i].dropDepth = hazard.dropDepth
                items[i].isStepUp = hazard.isStepUp
                items[i].groundY = hazard.groundY ?? items[i].groundY
                items[i].sliceCount = hazard.sliceCount
                if hazard.type == .drop {
                    items[i].minY = ext.minY
                    items[i].maxY = ext.maxY
                } else if hazard.minY != nil && hazard.maxY != nil {
                    // Keep the lowest observed base (so a bollard's base exiting the bottom doesn't raise minY)
                    // and smoothly track the top Y.
                    let groundFloor = hazard.groundY ?? floorY
                    items[i].minY = max(groundFloor, min(items[i].minY, ext.minY))
                    items[i].maxY = max(items[i].minY, items[i].maxY + 0.5 * (ext.maxY - items[i].maxY))
                }
            } else {
                items.append(Item(
                    position: p,
                    minY: ext.minY,
                    maxY: ext.maxY,
                    type: hazard.type,
                    lastSeen: time,
                    dropDepth: hazard.dropDepth,
                    isStepUp: hazard.isStepUp,
                    groundY: hazard.groundY,
                    sliceCount: hazard.sliceCount
                ))
            }
        }

        items.removeAll { item in
            let b = toBody(item.position)
            let maxR = item.type == .drop ? dropMaxRadius : maxRadius
            if b.distance > maxR { return true }
            let behindLimit = item.type == .drop ? dropPassedBehindLimit : passedBehindLimit
            if b.along < behindLimit { return true }

            let age = time - item.lastSeen
            if isVisible(item, body: b) {
                let limit = isCarved(item, body: b) ? carvedGoneAfter : goneAfter
                return age > limit
            }
            let inPath = b.along > -0.10 && abs(b.lateral) < pathHalfWidth
            let hold: TimeInterval
            if inPath || item.type == .drop {
                hold = walking ? inPathHoldSeconds : stationaryHoldSeconds
            } else {
                hold = holdSeconds
            }
            return age > hold
        }
        if items.count > maxItems {
            items.sort { $0.lastSeen > $1.lastSeen }
            items.removeLast(items.count - maxItems)
        }

        var remembered: [Hazard] = []
        for item in items where item.lastSeen < time {
            let b = toBody(item.position)
            guard !isVisible(item, body: b) else { continue }   // inside camera frustum but missed briefly: not a memory
            remembered.append(Hazard(
                type: item.type,
                angle: b.angle,
                distance: b.distance,
                remembered: true,
                dropDepth: item.dropDepth,
                isStepUp: item.isStepUp,
                groundY: item.groundY,
                sliceCount: item.sliceCount,
                minY: item.minY,
                maxY: item.maxY
            ))
        }
        return remembered.sorted { $0.distance < $1.distance }
    }
}
