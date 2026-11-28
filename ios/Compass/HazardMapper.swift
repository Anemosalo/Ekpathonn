import Foundation
import simd

/// Turns depth slices into single-surface obstacles (walls/objects)
/// AND downward drop/fall hazards.
///
/// Neighbouring slices at consistent depth belong to ONE physical surface — we never artificially
/// split one wall or staircase into two hazards. Wide center-spanning surfaces anchor straight ahead.
enum HazardMapper {
    /// Slices whose obstacle distances differ by less than this belong to the same contiguous surface.
    static let joinTolerance: Float = 0.35
    /// Slices whose drop-edge distances differ by less than this belong to the same descending staircase / ledge.
    static let dropJoinTolerance: Float = 0.60
    /// Drops are surfaced slightly further out than walls so you hear stairs down before reaching the edge.
    static let dropMaxRange: Float = 3.2
    /// Maximum distance (metres) center-anchoring may shift a wide hazard farther than its true nearest slice.
    static let centerAnchorTolerance: Float = 0.15
    /// Lateral cap (metres) when expanding a group's outer slices by half a slice width so corners aren't shrunk
    /// without falsely closing normal 0.95 m hallways/doorways.
    static let maxEdgeExpandMeters: Float = 0.05

    static func hazards(from slices: [Slice], maxCount: Int,
                        position: SIMD2<Float> = .zero,
                        forward: SIMD2<Float> = SIMD2<Float>(0, 1),
                        wallPlanes: [WallPlane] = [],
                        maxRange: Float = SoundConfig.farDistance,
                        floorY: Float = 0) -> [Hazard] {
        let rawSliceWidth: Float = slices.count >= 2
            ? abs(slices[1].centerAngle - slices[0].centerAngle)
            : 0
        let sliceWidth: Float = rawSliceWidth > 0.001
            ? rawSliceWidth
            : Float(60.0 / 9.0) * .pi / 180
        let halfSlice = sliceWidth * 0.5
        func edgeExpand(for distance: Float) -> Float {
            min(halfSlice, atan2(maxEdgeExpandMeters, max(distance, 0.2)))
        }

        // 1. Group downward drops / fall-offs first (highest safety priority).
        var dropGroups: [[(angle: Float, distance: Float, depth: Float, groundH: Float?)]] = []
        var currentDrop: [(angle: Float, distance: Float, depth: Float, groundH: Float?)] = []
        for slice in slices {
            guard let d = slice.dropDistance, d <= dropMaxRange else {
                if !currentDrop.isEmpty { dropGroups.append(currentDrop); currentDrop = [] }
                continue
            }
            if let last = currentDrop.last, abs(last.distance - d) > dropJoinTolerance {
                dropGroups.append(currentDrop)
                currentDrop = []
            }
            currentDrop.append((angle: slice.centerAngle, distance: d, depth: slice.dropDepth ?? 0.25,
                                groundH: slice.dropGroundHeight))
        }
        if !currentDrop.isEmpty { dropGroups.append(currentDrop) }

        let drops: [Hazard] = dropGroups.compactMap { group -> Hazard? in
            guard let first = group.first, let last = group.last else { return nil }
            let minDist = group.map { $0.distance }.min() ?? first.distance
            // Break near-equal distance ties toward the centerline so inner edges win cleanly.
            let nearestItem = group
                .filter { $0.distance <= minDist + 0.02 }
                .min { abs($0.angle) < abs($1.angle) } ?? first
            let nearest = nearestItem.distance
            let minAngle = first.angle
            let maxAngle = last.angle
            let maxDepth = group.map { $0.depth }.max() ?? 0.25
            let spansCenter = (minAngle < 0 && maxAngle > 0) || group.contains { abs($0.angle) <= 0.18 }
            let angle: Float
            let distance: Float
            let repGroundH: Float?
            if spansCenter && group.count >= 2,
               let centerBest = group.filter({ abs($0.angle) <= 0.24 }).min(by: { $0.distance < $1.distance }),
               centerBest.distance <= nearest + centerAnchorTolerance {
                angle = centerBest.angle
                distance = centerBest.distance
                repGroundH = centerBest.groundH ?? nearestItem.groundH
            } else {
                let close = group.filter { $0.distance <= nearest + centerAnchorTolerance }
                angle = close.map { $0.angle }.reduce(0, +) / Float(close.count)
                distance = nearest
                repGroundH = nearestItem.groundH
            }
            let groundH = repGroundH ?? group
                .filter { $0.groundH != nil }
                .min(by: { abs($0.distance - distance) < abs($1.distance - distance) })?.groundH
            return Hazard(
                type: .drop,
                angle: angle,
                distance: distance,
                remembered: false,
                minAngle: minAngle,
                maxAngle: maxAngle,
                wallPlaneID: nil,
                dropDepth: maxDepth,
                groundY: groundH.map { floorY + $0 },
                sliceCount: group.count,
                leftEdgeAngle: first.angle - edgeExpand(for: first.distance),
                leftEdgeDistance: first.distance,
                rightEdgeAngle: last.angle + edgeExpand(for: last.distance),
                rightEdgeDistance: last.distance,
                nearestAngle: nearestItem.angle,
                nearestDistance: nearest
            )
        }

        // 2. Group above-floor obstacles (walls, objects, and single steps up).
        var groups: [[(angle: Float, distance: Float, isStepUp: Bool, groundH: Float?)]] = []
        var current: [(angle: Float, distance: Float, isStepUp: Bool, groundH: Float?)] = []

        for slice in slices {
            // If a thin 12 cm single step UP was detected even without general distance, surface it too.
            let effectiveDist: Float?
            let sliceIsStepUp: Bool
            if let su = slice.stepUpDistance, su <= maxRange,
               (slice.distance == nil || abs(su - (slice.distance ?? su)) <= 0.30 || su < (slice.distance ?? 99)) {
                effectiveDist = min(su, slice.distance ?? su)
                sliceIsStepUp = true
            } else {
                effectiveDist = slice.distance
                sliceIsStepUp = false
            }

            guard let d = effectiveDist, d <= maxRange else {
                if !current.isEmpty { groups.append(current); current = [] }
                continue
            }
            if let last = current.last, abs(last.distance - d) > joinTolerance {
                groups.append(current)
                current = []
            }
            current.append((angle: slice.centerAngle, distance: d, isStepUp: sliceIsStepUp,
                            groundH: sliceIsStepUp ? slice.stepUpGroundHeight : nil))
        }
        if !current.isEmpty { groups.append(current) }

        let bodyRight = SIMD2<Float>(-forward.y, forward.x)
        let found: [Hazard] = groups.compactMap { group -> Hazard? in
            guard let first = group.first, let last = group.last else { return nil }
            let minDist = group.map { $0.distance }.min() ?? first.distance
            let nearestItem = group
                .filter { $0.distance <= minDist + 0.02 }
                .min { abs($0.angle) < abs($1.angle) } ?? first
            let nearest = nearestItem.distance

            let minAngle = first.angle
            let maxAngle = last.angle
            let stepSliceCount = group.filter { $0.isStepUp }.count
            let groupIsStepUp = stepSliceCount >= 2 && stepSliceCount * 2 >= group.count
            let spansCenter = (minAngle < 0 && maxAngle > 0) || group.contains { abs($0.angle) <= 0.18 }

            // If this wide surface blocks straight ahead, place its single sound where it intersects
            // the forward path only when center distance stays within 15 cm of the true nearest point.
            let angle: Float
            let distance: Float
            let repGroundH: Float?
            if spansCenter && group.count >= 3,
               let centerBest = group.filter({ abs($0.angle) <= 0.24 }).min(by: { $0.distance < $1.distance }),
               centerBest.distance <= nearest + centerAnchorTolerance {
                angle = centerBest.angle
                distance = centerBest.distance
                repGroundH = centerBest.groundH ?? nearestItem.groundH
            } else {
                let close = group.filter { $0.distance <= nearest + centerAnchorTolerance }
                angle = close.map { $0.angle }.reduce(0, +) / Float(close.count)
                distance = nearest
                repGroundH = nearestItem.groundH
            }
            let groundH: Float? = groupIsStepUp
                ? (repGroundH ?? group
                    .filter { $0.groundH != nil }
                    .min(by: { abs($0.distance - distance) < abs($1.distance - distance) })?.groundH)
                : nil

            var type: HazardType = .object
            var wallID: Int? = nil
            if !wallPlanes.isEmpty && !groupIsStepUp {
                // Check the representative point (and group midpoint) against vertical ARPlaneAnchors.
                let pts = [
                    position + forward * (cos(angle) * distance) + bodyRight * (sin(angle) * distance),
                    position + forward * (cos(group[group.count / 2].angle) * group[group.count / 2].distance)
                             + bodyRight * (sin(group[group.count / 2].angle) * group[group.count / 2].distance)
                ]
                if let plane = wallPlanes.first(where: { p in pts.contains(where: { p.contains($0) }) }) {
                    type = .wall
                    wallID = plane.id
                }
            }
            return Hazard(
                type: type,
                angle: angle,
                distance: distance,
                remembered: false,
                minAngle: minAngle,
                maxAngle: maxAngle,
                wallPlaneID: wallID,
                isStepUp: groupIsStepUp,
                groundY: groundH.map { floorY + $0 },
                sliceCount: group.count,
                leftEdgeAngle: first.angle - edgeExpand(for: first.distance),
                leftEdgeDistance: first.distance,
                rightEdgeAngle: last.angle + edgeExpand(for: last.distance),
                rightEdgeDistance: last.distance,
                nearestAngle: nearestItem.angle,
                nearestDistance: nearest
            )
        }

        // Merge any fragmented groups that lie on the exact same vertical ARPlaneAnchor into one wall,
        // preserving the outer left/right edges and true nearest point.
        var merged: [Hazard] = []
        for h in found {
            if let wid = h.wallPlaneID, let idx = merged.firstIndex(where: { $0.wallPlaneID == wid }) {
                let existing = merged[idx]
                let newMin = min(existing.minAngle ?? existing.angle, h.minAngle ?? h.angle)
                let newMax = max(existing.maxAngle ?? existing.angle, h.maxAngle ?? h.angle)
                let preferNew = (h.distance < existing.distance - centerAnchorTolerance)
                    || (abs(h.distance - existing.distance) <= centerAnchorTolerance && abs(h.angle) < abs(existing.angle))
                var combined = preferNew ? h : existing
                combined.minAngle = newMin
                combined.maxAngle = newMax
                combined.sliceCount = existing.sliceCount + h.sliceCount

                let exLeftA = existing.leftEdgeAngle ?? existing.minAngle ?? existing.angle
                let hLeftA = h.leftEdgeAngle ?? h.minAngle ?? h.angle
                if hLeftA < exLeftA {
                    combined.leftEdgeAngle = hLeftA
                    combined.leftEdgeDistance = h.leftEdgeDistance ?? h.distance
                } else {
                    combined.leftEdgeAngle = exLeftA
                    combined.leftEdgeDistance = existing.leftEdgeDistance ?? existing.distance
                }

                let exRightA = existing.rightEdgeAngle ?? existing.maxAngle ?? existing.angle
                let hRightA = h.rightEdgeAngle ?? h.maxAngle ?? h.angle
                if hRightA > exRightA {
                    combined.rightEdgeAngle = hRightA
                    combined.rightEdgeDistance = h.rightEdgeDistance ?? h.distance
                } else {
                    combined.rightEdgeAngle = exRightA
                    combined.rightEdgeDistance = existing.rightEdgeDistance ?? existing.distance
                }

                let exNearD = existing.nearestDistance ?? existing.distance
                let hNearD = h.nearestDistance ?? h.distance
                let exNearA = existing.nearestAngle ?? existing.angle
                let hNearA = h.nearestAngle ?? h.angle
                if hNearD < exNearD - 0.02 || (abs(hNearD - exNearD) <= 0.02 && abs(hNearA) < abs(exNearA)) {
                    combined.nearestAngle = hNearA
                    combined.nearestDistance = hNearD
                } else {
                    combined.nearestAngle = exNearA
                    combined.nearestDistance = exNearD
                }

                merged[idx] = combined
            } else {
                merged.append(h)
            }
        }

        let all = drops.sorted { $0.distance < $1.distance } + merged.sorted { $0.distance < $1.distance }
        return Array(all.prefix(maxCount))
    }
}
