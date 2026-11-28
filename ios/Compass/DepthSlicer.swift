import ARKit
import simd

/// One vertical slice of the view: nearest obstacle, nearest downward drop, and nearest single step up.
struct Slice {
    var centerAngle: Float               // radians, 0 = straight ahead, positive = right
    var distance: Float?                 // metres along the floor to nearest obstacle; nil = clear
    var dropDistance: Float? = nil       // metres along the floor to nearest drop/step-down edge; nil = no drop
    var dropDepth: Float? = nil          // metres below floor of detected drop (distinguishes single step vs. stairs)
    var stepUpDistance: Float? = nil     // metres along the floor to a single low step/curb going UP; nil = none
    var dropGroundHeight: Float? = nil   // ground height at the drop edge, relative to floor reference
    var stepUpGroundHeight: Float? = nil // ground height just before the step-up riser, relative to floor reference
    var minY: Float? = nil               // world Y of obstacle bottom in the winning nearest bin
    var maxY: Float? = nil               // world Y of obstacle top in the winning nearest bin
}

/// A vertical ARPlaneAnchor projected onto the horizontal floor (x, z) for instant offline wall tagging.
struct WallPlane {
    var id: Int
    var center: SIMD2<Float>
    var tangent: SIMD2<Float>
    var normal: SIMD2<Float>
    var halfWidth: Float

    /// True when a world-space floor point lies within ~22 cm of this wall segment.
    func contains(_ point: SIMD2<Float>, thickness: Float = 0.22, margin: Float = 0.25) -> Bool {
        let d = point - center
        return abs(simd_dot(d, normal)) < thickness && abs(simd_dot(d, tangent)) <= halfWidth + margin
    }
}

struct DepthResult {
    var slices: [Slice]
    var floorFromPlane: Bool         // true when the floor height comes from a plane ARKit detected
    var floorFromDepth: Bool = false // true when floor height was locked directly from near-field LiDAR floor pixels
    var bodyYaw: Float               // radians, which way the phone faces around the vertical axis (left = positive)
    var position: SIMD2<Float>       // the phone's world position on the floor plane (x, z)
    var forward: SIMD2<Float>        // the phone's forward direction on the floor plane (x, z), unit length
    var wallPlanes: [WallPlane] = []
    var floorY: Float = 0            // world height of the floor reference (for projecting floor points)
}

/// Turns the LiDAR depth map into per-slice obstacle distances,
/// downward drop/single-step-down detection, AND single-step-up detection at 15 Hz offline.
final class DepthSlicer {
    let sliceCount: Int
    let span: Float                      // radians, total horizontal span covered by the slices

    var maxDistance: Float = 5.0
    var dropMaxDistance: Float = 4.2     // drops checked further out so stairs down warn before the lip
    var stepUpMaxDistance: Float = 2.6   // single steps up checked within walking corridor range
    var minHeight: Float = 0.14          // metres above the floor when floor is uncalibrated
    var maxHeight: Float = 2.0           // metres above the floor; anything higher is above the head
    var chestHeight: Float = 1.3         // phone height above the floor, used until ARKit or depth finds the floor
    var pixelStep = 3                    // every 3rd pixel (~5400 samples) for crisp single-step density
    var minPoints = 3                    // points needed in one 10 cm bin to count as an obstacle
    var smoothing: Float = 0.58          // 0…1 at 15 Hz (matches 0.35 at 30 Hz: 1 - (1 - 0.35)^2 ≈ 0.58)
    var approachSmoothing: Float = 0.96  // 0…1 at 15 Hz (matches 0.80 at 30 Hz: 1 - (1 - 0.80)^2 = 0.96; fast = safer)

    private let binSize: Float = 0.1
    private var smoothed: [Float?]
    private var sliceMinY: [Float?]
    private var sliceMaxY: [Float?]
    private var missedFrames: [Int]
    private var smoothedDrops: [Float?]
    private var smoothedDropDepths: [Float?]
    private var dropHitFrames: [Int]
    private var dropMissedFrames: [Int]
    private var smoothedStepUps: [Float?]
    private var stepUpHitFrames: [Int]
    private var stepUpMissedFrames: [Int]
    /// Points lower than this above the local ground are ground texture, not obstacles.
    var obstacleMinHeightOverGround: Float = 0.15
    private let ground: GroundAnalyzer
    // Pass-2 point buffers, allocated once (256 × 192 depth map, every 3rd pixel ≈ 5,500 points).
    private let pointCapacity = 8192
    private var pointCount = 0
    private var ptSlice: [UInt8]
    private var ptDistance: [Float]
    private var ptHeight: [Float]
    private var ptConfident: [Bool]
    private var ptBin: [Int16]
    private var calibratedPhoneHeight: Float? = nil
    private var smoothedDepthFloorY: Float? = nil
    private var walkTrail: [(t: TimeInterval, xz: SIMD2<Float>, y: Float)] = []
    private var walkedSlope: Float = 0

    init(sliceCount: Int = 9, spanDegrees: Float = 60) {
        self.sliceCount = sliceCount
        self.span = spanDegrees * .pi / 180
        smoothed = Array(repeating: nil, count: sliceCount)
        sliceMinY = Array(repeating: nil, count: sliceCount)
        sliceMaxY = Array(repeating: nil, count: sliceCount)
        missedFrames = Array(repeating: 0, count: sliceCount)
        smoothedDrops = Array(repeating: nil, count: sliceCount)
        smoothedDropDepths = Array(repeating: nil, count: sliceCount)
        dropHitFrames = Array(repeating: 0, count: sliceCount)
        dropMissedFrames = Array(repeating: 0, count: sliceCount)
        smoothedStepUps = Array(repeating: nil, count: sliceCount)
        stepUpHitFrames = Array(repeating: 0, count: sliceCount)
        stepUpMissedFrames = Array(repeating: 0, count: sliceCount)
        ground = GroundAnalyzer(sliceCount: sliceCount)
        ptSlice = Array(repeating: 0, count: pointCapacity)
        ptDistance = Array(repeating: 0, count: pointCapacity)
        ptHeight = Array(repeating: 0, count: pointCapacity)
        ptConfident = Array(repeating: false, count: pointCapacity)
        ptBin = Array(repeating: -1, count: pointCapacity)
    }

    func process(frame: ARFrame) -> DepthResult? {
        guard let depthData = frame.sceneDepth else { return nil }
        let depthMap = depthData.depthMap
        let confidenceMap = depthData.confidenceMap

        CVPixelBufferLockBaseAddress(depthMap, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(depthMap, .readOnly) }
        if let c = confidenceMap { CVPixelBufferLockBaseAddress(c, .readOnly) }
        defer { if let c = confidenceMap { CVPixelBufferUnlockBaseAddress(c, .readOnly) } }

        guard let depthBase = CVPixelBufferGetBaseAddress(depthMap) else { return nil }
        let width = CVPixelBufferGetWidth(depthMap)
        let height = CVPixelBufferGetHeight(depthMap)
        let depthRowBytes = CVPixelBufferGetBytesPerRow(depthMap)
        let confBase = confidenceMap.flatMap { CVPixelBufferGetBaseAddress($0) }
        let confRowBytes = confidenceMap.map { CVPixelBufferGetBytesPerRow($0) } ?? 0

        let camera = frame.camera
        let k = camera.intrinsics
        let sx = Float(width) / Float(camera.imageResolution.width)
        let sy = Float(height) / Float(camera.imageResolution.height)
        let fx = k[0][0] * sx, fy = k[1][1] * sy
        let cx = k[2][0] * sx, cy = k[2][1] * sy

        let transform = camera.transform
        let camPos = SIMD3<Float>(transform.columns.3.x, transform.columns.3.y, transform.columns.3.z)
        let userXZ = SIMD2<Float>(camPos.x, camPos.z)
        var forward = SIMD2<Float>(-transform.columns.2.x, -transform.columns.2.z)
        let flatLength = simd_length(forward)
        guard flatLength > 0.3 else { return nil }
        forward /= flatLength
        let right = SIMD2<Float>(-forward.y, forward.x)
        let bodyYaw = atan2(-forward.x, -forward.y)

        updateWalkedSlope(frame: frame, userXZ: userXZ, camY: camPos.y, forward: forward)
        let floor = estimateFloor(frame: frame, cameraY: camPos.y, userXZ: userXZ, flatLength: flatLength)
        // With a trusted floor, keep points down to 10 cm so a single 12–18 cm step UP registers cleanly.
        let effectiveMinHeight: Float = floor.trusted ? 0.10 : minHeight

        let binCount = Int(maxDistance / binSize) + 1
        let stepBinCount = Int(stepUpMaxDistance / binSize) + 1
        var medHistogram = [Int](repeating: 0, count: sliceCount * binCount)
        var lowHistogram = [Int](repeating: 0, count: sliceCount * binCount)
        var tallObsHist = [Int](repeating: 0, count: sliceCount * stepBinCount)

        // Near-field LiDAR floor-height buckets (0.35…1.50 m ahead, 0.85…1.73 m below camera) anchored
        // around calibratedPhoneHeight ± 0.25 m so benches/planters/car bonnets never pull the floor up.
        let floorBucketMin: Float = 0.85
        let floorBucketStep: Float = 0.04
        let floorBucketCount = 22
        var floorYHist = [Int](repeating: 0, count: floorBucketCount)
        var floorYSliceMask = [Int](repeating: 0, count: floorBucketCount)

        let halfSpan = span / 2
        let sliceWidth = span / Float(sliceCount)
        let minConfidence = ARConfidenceLevel.medium.rawValue

        // Pass 1: every sampled pixel becomes a world point. Confident points that could be ground
        // go to the slope-aware GroundAnalyzer; all points are kept for pass 2 (obstacles).
        ground.reset()
        pointCount = 0
        for v in stride(from: 0, to: height, by: pixelStep) {
            let depthRow = (depthBase + v * depthRowBytes).assumingMemoryBound(to: Float32.self)
            let confRow = confBase.map { ($0 + v * confRowBytes).assumingMemoryBound(to: UInt8.self) }
            for u in stride(from: 0, to: width, by: pixelStep) {
                let conf = confRow.map { Int($0[u]) } ?? minConfidence
                let z = depthRow[u]
                guard z > 0.1, z < maxDistance + 0.5 else { continue }
                let xc = (Float(u) - cx) * z / fx
                let yc = (Float(v) - cy) * z / fy
                let world = transform * SIMD4<Float>(xc, -yc, -z, 1)

                let offset = SIMD2<Float>(world.x - camPos.x, world.z - camPos.z)
                let ahead = simd_dot(offset, forward)
                guard ahead > 0.05 else { continue }
                let side = simd_dot(offset, right)
                let angle = atan2(side, ahead)
                guard abs(angle) < halfSpan else { continue }
                let distance = (ahead * ahead + side * side).squareRoot()
                guard distance < maxDistance else { continue }

                let slice = min(sliceCount - 1, Int((angle + halfSpan) / sliceWidth))
                let heightAboveFloor = world.y - floor.y
                let belowCam = camPos.y - world.y
                let confident = conf >= minConfidence

                if confident {
                    if distance >= 0.35 && distance <= 1.50 && belowCam >= floorBucketMin && belowCam < floorBucketMin + Float(floorBucketCount) * floorBucketStep {
                        let fb = Int((belowCam - floorBucketMin) / floorBucketStep)
                        floorYHist[fb] += 1
                        floorYSliceMask[fb] |= (1 << slice)
                    }
                    ground.add(slice: slice, distance: distance, height: heightAboveFloor)
                }
                if pointCount < pointCapacity {
                    ptSlice[pointCount] = UInt8(slice)
                    ptDistance[pointCount] = distance
                    ptHeight[pointCount] = heightAboveFloor
                    ptConfident[pointCount] = confident
                    pointCount += 1
                }
            }
        }

        // Update near-field depth-based floor lock when ARKit hasn't published a horizontal plane yet.
        // Anchor the search to calibratedPhoneHeight ± 0.25 m and pick the dominant prior-consistent band
        // rather than blindly snapping to the highest dense band (which would snap onto benches/planters/bonnets).
        let priorPhoneHeight = calibratedPhoneHeight ?? chestHeight
        let floorLockTolerance: Float = 0.25
        if !floor.fromPlane {
            var bestMeasuredY: Float? = nil
            var bestBandScore: Float = -.infinity
            for b in 0..<(floorBucketCount - 1) {
                let count = floorYHist[b] + floorYHist[b + 1]
                let mask = floorYSliceMask[b] | floorYSliceMask[b + 1]
                let sliceSpan = mask.nonzeroBitCount
                guard count >= 18 && sliceSpan >= 2 else { continue }
                let bandBelowCam = floorBucketMin + (Float(b) + 1.0) * floorBucketStep
                let distFromPrior = abs(bandBelowCam - priorPhoneHeight)
                guard distFromPrior <= floorLockTolerance else { continue }
                let lowerPenalty: Float = bandBelowCam > priorPhoneHeight + 0.08 ? 0.8 : 0.0
                let score = Float(count) * (1.0 + 0.15 * Float(sliceSpan))
                    / (1.0 + 12.0 * distFromPrior * distFromPrior + lowerPenalty)
                if score > bestBandScore {
                    bestBandScore = score
                    bestMeasuredY = camPos.y - bandBelowCam
                }
            }
            if let measuredY = bestMeasuredY {
                if let old = smoothedDepthFloorY, abs((camPos.y - old) - priorPhoneHeight) <= 0.30 {
                    // Reject sudden single-frame jumps onto elevated obstacles; only smooth consistent floor updates.
                    if abs(measuredY - old) < 0.22 {
                        // 0.28 at 15 Hz matches 0.15 at 30 Hz: 1 - (1 - 0.15)^2 ≈ 0.28 (~0.20 s time constant).
                        smoothedDepthFloorY = old + 0.28 * (measuredY - old)
                    }
                } else {
                    smoothedDepthFloorY = measuredY
                }
            }
        } else {
            smoothedDepthFloorY = floor.y
        }

        // The ground in each slice: follows slopes, finds real steps and drops (see GroundAnalyzer).
        let groundResults = ground.analyze(floorTrusted: floor.trusted, walkedSlope: walkedSlope)

        // Pass 2: obstacles are measured from the LOCAL ground under them, so a street rising ahead
        // isn't an "obstacle". Where the ground isn't known, fall back to the floor reference.
        for i in 0..<pointCount {
            let s = Int(ptSlice[i])
            let distance = ptDistance[i]
            let local = ground.groundHeight(groundResults[s], at: distance)
            let h = ptHeight[i] - (local ?? 0)
            let minH: Float = local != nil ? obstacleMinHeightOverGround : effectiveMinHeight
            guard h > minH && h < maxHeight else {
                ptBin[i] = -1
                continue
            }
            let bin = min(binCount - 1, Int(distance / binSize))
            ptBin[i] = Int16(bin)
            if ptConfident[i] {
                medHistogram[s * binCount + bin] += 1
                if h >= 0.32 && h <= 1.90 && distance < stepUpMaxDistance {
                    tallObsHist[s * stepBinCount + min(stepBinCount - 1, Int(distance / binSize))] += 1
                }
            } else {
                lowHistogram[s * binCount + bin] += 1
            }
        }

        var nearestDist = [Float?](repeating: nil, count: sliceCount)
        var nearestBin = [Int?](repeating: nil, count: sliceCount)
        var nearestConfOnly = [Bool](repeating: true, count: sliceCount)
        for s in 0..<sliceCount {
            for b in 0..<binCount where medHistogram[s * binCount + b] >= minPoints {
                nearestDist[s] = (Float(b) + 0.5) * binSize
                nearestBin[s] = b
                nearestConfOnly[s] = true
                break
            }
            if nearestDist[s] == nil {
                for b in 0..<binCount where (medHistogram[s * binCount + b] + lowHistogram[s * binCount + b]) >= 6 {
                    nearestDist[s] = (Float(b) + 0.5) * binSize
                    nearestBin[s] = b
                    nearestConfOnly[s] = false
                    break
                }
            }
        }

        // Collect world Y heights of points in each slice's winning nearest bin (robust percentiles reject
        // 1–2 flying edge pixels so a 50 cm bollard doesn't falsely look 1.8 m tall to ObstacleMemory).
        var sliceYs = [[Float]](repeating: [], count: sliceCount)
        for i in 0..<pointCount {
            let b = Int(ptBin[i])
            guard b >= 0 else { continue }
            let s = Int(ptSlice[i])
            guard nearestBin[s] == b else { continue }
            if nearestConfOnly[s] && !ptConfident[i] { continue }
            sliceYs[s].append(floor.y + ptHeight[i])
        }

        var slices: [Slice] = []
        slices.reserveCapacity(sliceCount)
        for s in 0..<sliceCount {
            if let n = nearestDist[s] {
                missedFrames[s] = 0
                if let old = smoothed[s] {
                    let a = n < old ? approachSmoothing : smoothing
                    smoothed[s] = old + a * (n - old)
                } else {
                    smoothed[s] = n
                }
                if !sliceYs[s].isEmpty {
                    let ys = sliceYs[s].sorted()
                    let lo = ys.count >= 4 ? ys[1] : ys[0]
                    let hi: Float
                    if ys.count >= 5 {
                        hi = ys[Int(Float(ys.count - 1) * 0.90)]
                    } else if ys.count >= 3 {
                        hi = ys[ys.count - 2]
                    } else {
                        hi = ys[ys.count - 1]
                    }
                    sliceMinY[s] = lo
                    sliceMaxY[s] = max(lo, hi)
                }
            } else {
                missedFrames[s] += 1
                // > 1 at 15 Hz clears on the 2nd missed frame (133 ms), matching > 3 (4 frames = 133 ms) at 30 Hz.
                if missedFrames[s] > 1 {
                    smoothed[s] = nil
                    sliceMinY[s] = nil
                    sliceMaxY[s] = nil
                }
            }

            // A) Steps and drops down at 15 Hz: both need 2 frames in a row (~133 ms).
            //    Small steps drop 3→2 to preserve real-time latency; deep drops stay at 2 (never 1)
            //    so single-frame LiDAR glitches cannot trigger an unverified deep-drop alarm.
            var rawEdgeDrop: Float? = nil
            var rawDropDepth: Float? = nil
            if let sd = groundResults[s].stepDown, sd.distance < dropMaxDistance {
                // An obstacle clearly in front of the edge hides it.
                if !(smoothed[s].map { $0 < sd.distance - 0.15 } ?? false) {
                    rawEdgeDrop = sd.distance
                    rawDropDepth = sd.depth
                }
            }
            if let d = rawEdgeDrop, let dep = rawDropDepth {
                dropMissedFrames[s] = 0
                dropHitFrames[s] = min(dropHitFrames[s] + 1, 10)
                let needed = 2
                if dropHitFrames[s] >= needed {
                    if let old = smoothedDrops[s] {
                        let a = d < old ? approachSmoothing : smoothing
                        smoothedDrops[s] = old + a * (d - old)
                    } else {
                        smoothedDrops[s] = d
                    }
                    if let oldDep = smoothedDropDepths[s] {
                        // 0.64 at 15 Hz matches 0.40 at 30 Hz: 1 - (1 - 0.40)^2 = 0.64 (~65 ms time constant).
                        smoothedDropDepths[s] = oldDep + 0.64 * (dep - oldDep)
                    } else {
                        smoothedDropDepths[s] = dep
                    }
                }
            } else {
                dropMissedFrames[s] += 1
                // > 2 at 15 Hz tolerates 2 missed frames (133 ms) and clears on the 3rd (200 ms),
                // matching the 133 ms tolerance of > 4 at 30 Hz.
                if dropMissedFrames[s] > 2 {
                    smoothedDrops[s] = nil
                    smoothedDropDepths[s] = nil
                    dropHitFrames[s] = 0
                }
            }

            // B) Single steps / curbs up, rejected next to tall surfaces (a wall or person's base),
            //    2 frames in a row at 15 Hz (~133 ms, matching 3 frames = 100 ms at 30 Hz).
            var confirmedStepUp: Float? = nil
            if let su = groundResults[s].stepUp, su.distance < stepUpMaxDistance {
                let b = min(stepBinCount - 1, Int(su.distance / binSize))
                var tallSum = 0
                for tb in max(0, b - 3)...min(stepBinCount - 1, b + 3) { tallSum += tallObsHist[s * stepBinCount + tb] }
                if tallSum <= 2 { confirmedStepUp = su.distance }
            }
            if let su = confirmedStepUp {
                stepUpMissedFrames[s] = 0
                stepUpHitFrames[s] = min(stepUpHitFrames[s] + 1, 10)
                if stepUpHitFrames[s] >= 2 {
                    if let old = smoothedStepUps[s] {
                        let a = su < old ? approachSmoothing : smoothing
                        smoothedStepUps[s] = old + a * (su - old)
                    } else {
                        smoothedStepUps[s] = su
                    }
                }
            } else {
                stepUpMissedFrames[s] += 1
                // > 2 at 15 Hz matches the 133 ms dropout tolerance of > 4 at 30 Hz.
                if stepUpMissedFrames[s] > 2 {
                    smoothedStepUps[s] = nil
                    stepUpHitFrames[s] = 0
                }
            }

            let dropGroundH = smoothedDrops[s].flatMap { ground.groundHeight(groundResults[s], at: $0) }
            let stepUpGroundH = smoothedStepUps[s].flatMap {
                ground.groundHeight(groundResults[s], at: max(ground.minDistance, $0 - ground.binSize))
            }

            let center = -halfSpan + (Float(s) + 0.5) * sliceWidth
            slices.append(Slice(
                centerAngle: center,
                distance: smoothed[s],
                dropDistance: smoothedDrops[s],
                dropDepth: smoothedDropDepths[s],
                stepUpDistance: smoothedStepUps[s],
                dropGroundHeight: dropGroundH,
                stepUpGroundHeight: stepUpGroundH,
                minY: sliceMinY[s],
                maxY: sliceMaxY[s]
            ))
        }
        return DepthResult(
            slices: slices,
            floorFromPlane: floor.fromPlane,
            floorFromDepth: floor.fromDepth,
            bodyYaw: bodyYaw,
            position: userXZ,
            forward: forward,
            wallPlanes: extractWallPlanes(frame: frame),
            floorY: floor.y
        )
    }

    /// Extracts vertical ARPlaneAnchors wider than ~0.85 m so walls are recognized offline at 15 Hz.
    private func extractWallPlanes(frame: ARFrame) -> [WallPlane] {
        var walls: [WallPlane] = []
        for anchor in frame.anchors {
            guard let plane = anchor as? ARPlaneAnchor, plane.alignment == .vertical else { continue }
            let t = plane.transform
            let horizWidth: Float = abs(t.columns.0.y) < abs(t.columns.2.y)
                ? plane.planeExtent.width
                : plane.planeExtent.height
            guard horizWidth >= 0.85 else { continue }
            let normalRaw = SIMD2<Float>(t.columns.1.x, t.columns.1.z)
            let nLen = simd_length(normalRaw)
            guard nLen > 0.5 else { continue }
            let normal = normalRaw / nLen
            let tangent = SIMD2<Float>(-normal.y, normal.x)
            let worldCenter = t * SIMD4<Float>(plane.center.x, plane.center.y, plane.center.z, 1)
            walls.append(WallPlane(
                id: plane.identifier.hashValue,
                center: SIMD2<Float>(worldCenter.x, worldCenter.z),
                tangent: tangent,
                normal: normal,
                halfWidth: horizWidth * 0.5
            ))
        }
        return walls
    }

    /// Floor height in world space: prefers the horizontal ARKit plane directly under your feet
    /// (breaking ties toward the HIGHER plane so a lower single step ahead never beats your standing floor).
    private func estimateFloor(
        frame: ARFrame,
        cameraY: Float,
        userXZ: SIMD2<Float>,
        flatLength: Float
    ) -> (y: Float, fromPlane: Bool, fromDepth: Bool, trusted: Bool) {
        let expected = cameraY - (calibratedPhoneHeight ?? chestHeight)
        var bestY: Float? = nil
        var bestScore: Float = .infinity

        for anchor in frame.anchors {
            guard let plane = anchor as? ARPlaneAnchor, plane.alignment == .horizontal else { continue }
            let y = plane.transform.columns.3.y
            let belowCam = cameraY - y
            guard belowCam >= 0.78, belowCam <= 1.72, abs(y - expected) < 0.48 else { continue }
            let area = plane.planeExtent.width * plane.planeExtent.height
            guard area >= 0.18 || abs(y - expected) < 0.25 else { continue }

            let worldCenter = plane.transform * SIMD4<Float>(plane.center.x, plane.center.y, plane.center.z, 1)
            let planeXZ = SIMD2<Float>(worldCenter.x, worldCenter.z)
            // Use the smaller half-extent so a huge lower room floor ahead doesn't pretend to be under your feet.
            let conservativeRadius = min(plane.planeExtent.width, plane.planeExtent.height) * 0.5
            let horizDist = max(0, simd_distance(userXZ, planeXZ) - conservativeRadius)
            // Slight preference for higher floors (smaller belowCam) so your upper landing beats a lower step.
            let lowerPenalty = max(0, expected - y) * 1.4
            let score = horizDist + abs(y - expected) * 1.2 + lowerPenalty
            if score < bestScore {
                bestScore = score
                bestY = y
            }
        }

        if let y = bestY {
            let measuredHeight = cameraY - y
            if flatLength > 0.75 && measuredHeight >= 0.90 && measuredHeight <= 1.60 {
                if let old = calibratedPhoneHeight {
                    // 0.15 at 15 Hz matches 0.08 at 30 Hz: 1 - (1 - 0.08)^2 ≈ 0.15 (~0.40 s time constant).
                    calibratedPhoneHeight = old + 0.15 * (measuredHeight - old)
                } else {
                    calibratedPhoneHeight = measuredHeight
                }
            }
            return (y, true, false, true)
        }

        let priorPhoneHeight = calibratedPhoneHeight ?? chestHeight
        if let dy = smoothedDepthFloorY,
           abs((cameraY - dy) - priorPhoneHeight) <= 0.28,
           (cameraY - dy) >= 0.85, (cameraY - dy) <= 1.70 {
            return (dy, false, true, true)
        }

        return (expected, false, false, false)
    }

    /// Tracks the user's recently walked vertical slope from ARKit 6DoF motion while tracking is normal,
    /// feeding GroundAnalyzer's standing-floor anchor without importing ARKit into GroundAnalyzer.
    private func updateWalkedSlope(frame: ARFrame, userXZ: SIMD2<Float>, camY: Float, forward: SIMD2<Float>) {
        guard case .normal = frame.camera.trackingState else {
            walkTrail.removeAll()
            walkedSlope = 0
            return
        }
        let t = frame.timestamp
        if let last = walkTrail.last, (t < last.t || simd_distance(userXZ, last.xz) > 1.5) {
            walkTrail.removeAll()
            walkedSlope = 0
        }
        if walkTrail.isEmpty || simd_distance(userXZ, walkTrail.last!.xz) >= 0.15 {
            walkTrail.append((t, userXZ, camY))
        }
        walkTrail.removeAll { t - $0.t > 6.0 || simd_distance(userXZ, $0.xz) > 2.2 }
        if walkTrail.isEmpty {
            walkTrail.append((t, userXZ, camY))
        }

        if let ref = walkTrail.first(where: { simd_distance(userXZ, $0.xz) >= 0.80 }) {
            let delta = userXZ - ref.xz
            let horiz = simd_length(delta)
            if horiz >= 0.80 && simd_dot(delta, forward) > 0.65 * horiz {
                let raw = min(0.18, max(-0.18, (camY - ref.y) / horiz))
                walkedSlope += 0.25 * (raw - walkedSlope)
            } else {
                walkedSlope *= 0.85
            }
        } else {
            walkedSlope *= 0.95
        }
    }
}
