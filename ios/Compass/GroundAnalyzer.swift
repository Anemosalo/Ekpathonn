import Foundation

/// What the ground does in one slice, ahead of the user.
struct GroundSliceResult {
    /// Ground height per distance bin, relative to the floor reference: only bins accepted as the
    /// walkable ground the user stands on (nil = not seen, or another level / an obstacle's base).
    var ground: [Float?]
    /// A step or drop down: where the edge is and how deep the lower level is.
    var stepDown: (distance: Float, depth: Float)?
    /// A single step or curb up: where its riser is and how high it is.
    var stepUp: (distance: Float, height: Float)?
}

/// Slope-aware step and drop detection. Pure Swift (no ARKit).
///
/// The old detector compared every ground point with ONE flat, level floor, so a sloped street
/// looked like it was rising into a "step up" or falling into a "drop", and
/// rough paving added noise on top. This one follows the ground outward from the user in each
/// slice, bin by bin, with a local line fit that is allowed to slope (up to `maxSlope`).
/// A **slope** is a smooth change: every bin stays close to the fitted line, so the line just
/// tilts along with it. A **step** is a sudden jump: one bin to the next lands far off the line,
/// and the new level persists (a lower level for a drop; a level plateau for a step up).
///
/// Heights are medians of 2 cm histogram buckets per 10 cm bin, which ignores the bumps and
/// grooves of bricks and tactile paving. Thresholds grow with distance, because LiDAR gets
/// noisier further away. Small steps are confirmed across two neighbouring slices; the caller
/// adds confirmation over time (several frames in a row).
final class GroundAnalyzer {
    let sliceCount: Int
    let binSize: Float = 0.1
    let minDistance: Float = 0.3
    let maxDistance: Float = 3.6
    let binCount: Int

    // Height histogram range, relative to the floor reference.
    let hMin: Float = -1.2
    let hMax: Float = 0.45
    let hStep: Float = 0.02
    let hBuckets: Int

    /// Steepest ground the fit follows (0.2 = 20 %). Steeper than this counts as a step.
    var maxSlope: Float = 0.20
    /// A step up higher than this is an obstacle's base, not a step.
    var stepUpMaxHeight: Float = 0.30
    /// Small steps (shallower than `deepDrop`) are only reported this close.
    var stepMaxRange: Float = 2.8
    /// Drops at least this deep count as "deep" (stairs, holes) and need less confirmation.
    var deepDrop: Float = 0.35
    /// How strongly a slope from a short baseline is pulled towards flat (m²).
    var slopeRidge: Float = 0.03
    /// The first ground seen must be within this distance to anchor the fit.
    var seedMaxDistance: Float = 2.6

    private var hist: [UInt16]
    private var counts: [Int32]
    private var deepCounts: [Int32]

    init(sliceCount: Int = 9) {
        self.sliceCount = sliceCount
        binCount = Int(((maxDistance - minDistance) / binSize).rounded())
        hBuckets = Int(((hMax - hMin) / hStep).rounded())
        hist = Array(repeating: 0, count: sliceCount * binCount * hBuckets)
        counts = Array(repeating: 0, count: sliceCount * binCount)
        deepCounts = Array(repeating: 0, count: sliceCount * binCount)
    }

    /// Ground noise allowed around the fitted line, in metres.
    func noise(_ d: Float) -> Float { 0.03 + 0.012 * d }
    /// Smallest jump that counts as a step, in metres (9.5 cm at 1 m, 13.5 cm at 3 m).
    func stepThreshold(_ d: Float) -> Float { max(0.09, 0.075 + 0.02 * d) }
    /// Points needed in a 10 cm bin to trust its height.
    func minPoints(_ d: Float) -> Int { d < 1.5 ? 6 : (d < 2.5 ? 4 : 3) }

    func distance(ofBin b: Int) -> Float { minDistance + (Float(b) + 0.5) * binSize }

    func reset() {
        for i in hist.indices { hist[i] = 0 }
        for i in counts.indices { counts[i] = 0; deepCounts[i] = 0 }
    }

    /// Adds one confident LiDAR point that could be ground.
    /// - Parameter height: metres relative to the floor reference (negative = below it).
    func add(slice: Int, distance: Float, height: Float) {
        guard slice >= 0, slice < sliceCount, distance >= minDistance, distance < maxDistance else { return }
        let b = Int((distance - minDistance) / binSize)
        guard b >= 0, b < binCount else { return }
        let cell = slice * binCount + b
        if height < hMin {
            if height > -4 { deepCounts[cell] += 1 }
            return
        }
        guard height < hMax else { return }
        let hb = min(hBuckets - 1, Int((height - hMin) / hStep))
        let i = cell * hBuckets + hb
        if hist[i] < UInt16.max { hist[i] += 1 }
        counts[cell] += 1
    }

    /// Median ground height per bin for one slice. Deep bins (mostly below hMin) return -1.5.
    private func medians(slice s: Int) -> [Float?] {
        var out = [Float?](repeating: nil, count: binCount)
        for b in 0..<binCount {
            let cell = s * binCount + b
            let n = Int(counts[cell]), deep = Int(deepCounts[cell])
            let d = distance(ofBin: b)
            if deep >= minPoints(d) && deep > n { out[b] = -1.5; continue }
            guard n >= minPoints(d) else { continue }
            let half = (n + 1) / 2
            var acc = 0
            for hb in 0..<hBuckets {
                acc += Int(hist[cell * hBuckets + hb])
                if acc >= half { out[b] = hMin + (Float(hb) + 0.5) * hStep; break }
            }
        }
        return out
    }

    /// Least-squares line through the accepted ground points, slope limited to ±maxSlope.
    private func predict(_ fit: [(d: Float, h: Float)], at d: Float) -> Float {
        guard let last = fit.last else { return 0 }
        guard fit.count >= 2, let first = fit.first, last.d - first.d >= 0.15 else {
            return fit.map { $0.h }.reduce(0, +) / Float(fit.count)
        }
        let n = Float(fit.count)
        let md = fit.map { $0.d }.reduce(0, +) / n
        let mh = fit.map { $0.h }.reduce(0, +) / n
        var sxy: Float = 0, sxx: Float = 0
        for p in fit { sxy += (p.d - md) * (p.h - mh); sxx += (p.d - md) * (p.d - md) }
        // Ridge term: a slope measured over a short, noisy stretch is pulled towards flat, so a few
        // close bins can't invent a steep slope that the ground "falls away" from further out.
        let slope = min(maxSlope, max(-maxSlope, sxy / (sxx + slopeRidge)))
        return mh + slope * (d - md)
    }

    private enum UnseededOutcome {
        case drop(distance: Float, depth: Float)
        case smoothSlope([(bin: Int, d: Float, h: Float)])
        case none
    }

    /// One slice on its own (no cross-slice confirmation).
    /// - Parameters:
    ///   - floorTrusted: true when the floor reference is anchored to an ARKit plane or depth floor lock.
    ///   - walkedSlope: recent vertical slope walked by the user (rise / run, clamped to ±maxSlope).
    func analyzeSlice(_ s: Int, floorTrusted: Bool = false, walkedSlope: Float = 0) -> GroundSliceResult {
        let med = medians(slice: s)
        var result = GroundSliceResult(ground: [Float?](repeating: nil, count: binCount), stepDown: nil, stepUp: nil)

        // Anchor the lower seed bound on the user's standing floor (0, 0), allowing recent downhill travel
        // so walking down a slope keeps seeding while cresting an uphill onto flat ground isn't penalized.
        let clampedWalkSlope = min(maxSlope, max(-maxSlope, walkedSlope))
        let lowerSlopeRef = min(0, clampedWalkSlope)

        // Seed: the first two or three consistent ground bins, as close as possible.
        var fit: [(d: Float, h: Float)] = []
        var skippedLowCount = 0
        var j = 0
        while j < binCount {
            let d = distance(ofBin: j)
            if d > seedMaxDistance { break }
            if let h = med[j] {
                if h <= -1.0 || (floorTrusted && h < lowerSlopeRef * d - stepThreshold(d)) {
                    skippedLowCount += 1
                    if skippedLowCount >= 2 { break }
                    j += 1
                    continue
                }
                skippedLowCount = 0
                if let last = fit.last, abs(h - last.h) > noise(d) + maxSlope * (d - last.d) {
                    for c in 0..<j { result.ground[c] = nil }
                    fit = [(d, h)]   // inconsistent: restart the seed here
                } else {
                    fit.append((d, h))
                }
                result.ground[j] = h
                if fit.count >= 3 || (fit.count >= 2 && d > 1.4) { break }
            }
            j += 1
        }
        if fit.count < 2 {
            // Standing-floor anchor fallback: when visible ground starts past a curb lip or deep stairwell
            // (e.g. phone upright or standing at the edge), test the visible lower level against standing
            // floor (d = 0, h = 0) rather than seeding on the lower level or returning nothing.
            switch analyzeUnseeded(med: med, priorFit: fit, floorTrusted: floorTrusted, lowerSlopeRef: lowerSlopeRef) {
            case .drop(let edge, let depth):
                result.stepDown = (edge, depth)
                return result
            case .smoothSlope(let seedBins):
                for c in 0..<binCount { result.ground[c] = nil }
                fit = []
                var lastBin = 0
                for item in seedBins {
                    result.ground[item.bin] = item.h
                    fit.append((item.d, item.h))
                    lastBin = item.bin
                }
                j = lastBin
            case .none:
                return result
            }
        }
        guard fit.count >= 2 else { return result }
        var lastAccepted = fit.last!.d
        var ambiguous: [(d: Float, h: Float, r: Float)] = []
        j += 1

        while j < binCount {
            let d = distance(ofBin: j)
            guard let h = med[j] else { j += 1; continue }
            let p = predict(fit, at: d)
            let r = h - p

            if abs(r) <= noise(d) {
                result.ground[j] = h
                fit.append((d, h))
                if fit.count > 6 { fit.removeFirst() }
                lastAccepted = d
                ambiguous.removeAll()
                j += 1
                continue
            }

            // The next ground bins within 45 cm, to see whether the new level persists.
            var next: [(d: Float, h: Float)] = []
            var k = j + 1
            while k < binCount && distance(ofBin: k) - d <= 0.45 && next.count < 3 {
                if let hk = med[k] { next.append((distance(ofBin: k), hk)) }
                k += 1
            }

            if r <= -stepThreshold(d) {
                // Down: the lower level must persist (stairs keep going down, a curb stays down).
                // A short pothole comes back up soon, so one more low bin is enough (with the
                // neighbouring-slice and multi-frame checks on top).
                let persists = next.contains { $0.h - predict(fit, at: $0.d) <= -0.7 * stepThreshold($0.d) }
                let deepAlone = next.isEmpty && (h <= -1.4 || r <= -0.5)
                if persists || deepAlone {
                    let edge = min(d - binSize / 2, lastAccepted + binSize / 2 + 0.05)
                    // Depth: the deepest level within 1.2 m past the edge (tells a curb from a staircase).
                    // Robust: the second-deepest low bin, so one noisy bin can't fake a staircase.
                    var lows: [Float] = [-r]
                    var m = j + 1
                    while m < binCount && distance(ofBin: m) - d <= 1.2 {
                        if let hm = med[m] {
                            let below = -(hm - predict(fit, at: distance(ofBin: m)))
                            if below >= 0.7 * stepThreshold(distance(ofBin: m)) { lows.append(below) }
                        }
                        m += 1
                    }
                    lows.sort(by: >)
                    var depth = lows.count >= 2 ? lows[1] : lows[0]
                    if h <= -1.4 { depth = max(depth, 1.0) }
                    if depth >= deepDrop || edge <= stepMaxRange {
                        result.stepDown = (edge, depth)
                    }
                    return result
                }
            } else if r >= stepThreshold(d) {
                if r > stepUpMaxHeight + 0.05 { return result }   // an obstacle's base; the ground beyond is hidden
                // Up: a level plateau that persists (an obstacle has nothing level behind its front).
                let plateau = !next.isEmpty && next.allSatisfy {
                    abs($0.h - h) <= noise($0.d) + maxSlope * ($0.d - d) && $0.h - predict(fit, at: $0.d) >= 0.7 * stepThreshold($0.d)
                }
                if plateau && d <= stepMaxRange {
                    let height = ([h] + next.map { $0.h }).map { $0 - p }.sorted()[next.count / 2]
                    if height <= stepUpMaxHeight {
                        result.stepUp = (min(d - binSize / 2, lastAccepted + binSize / 2 + 0.05), height)
                    }
                    return result
                }
            }

            // Off the line but not a confirmed step: noise, or the slope changed faster than the fit.
            ambiguous.append((d, h, r))
            if ambiguous.count >= 3 {
                let a = ambiguous.map { (d: $0.d, h: $0.h) }
                // Follow only a gradual change: never re-anchor onto a level a full step away.
                let consistent = zip(a, a.dropFirst()).allSatisfy { abs($1.h - $0.h) <= noise($1.d) + maxSlope * ($1.d - $0.d) }
                    && ambiguous.allSatisfy { abs($0.r) < stepThreshold($0.d) }
                if consistent {
                    for p in a { result.ground[Int((p.d - minDistance) / binSize)] = p.h }
                    fit = a            // the ground really changed gradually: follow it from here
                    lastAccepted = a.last!.d
                }
                ambiguous.removeAll()
            }
            j += 1
        }
        return result
    }

    /// Evaluates visible ground when no standing-floor seed (`fit.count >= 2`) was found:
    /// 1. Deep stairwells (`med <= -1.0` or strictly below the steepest walkable `-maxSlope * d` slope) → drop.
    /// 2. Lower flat/sloped surface past a curb lip → linear fit extrapolated to `d = 0`:
    ///    a real step has `h(0)` a full step below 0; a smooth downhill slope extrapolates back near 0.
    private func analyzeUnseeded(
        med: [Float?],
        priorFit: [(d: Float, h: Float)],
        floorTrusted: Bool,
        lowerSlopeRef: Float
    ) -> UnseededOutcome {
        let startBin = priorFit.last.map { Int(($0.d - minDistance) / binSize) + 1 } ?? 0

        func edgeDistance(forFirstLow firstD: Float) -> Float {
            if let last = priorFit.last {
                return min(firstD - binSize / 2, last.d + binSize / 2 + 0.05)
            }
            return max(minDistance, firstD - 0.15)
        }

        // 1. Deep stairwell (med <= -1.0, i.e. > 1 m below floor reference — unmistakable even before floor lock).
        var firstDeepBin: Int? = nil
        var firstLowBin: Int? = nil
        var deepBinCount = 0
        for b in startBin..<binCount {
            guard let h = med[b] else { continue }
            let d = distance(ofBin: b)
            if firstLowBin == nil && h < lowerSlopeRef * d - stepThreshold(d) {
                firstLowBin = b
            }
            if h <= -1.0 {
                if firstDeepBin == nil { firstDeepBin = b }
                if d - distance(ofBin: firstDeepBin!) <= 1.2 {
                    deepBinCount += 1
                }
            }
        }
        if deepBinCount >= 2, let fdb = firstDeepBin {
            let leadBin = firstLowBin.map { min($0, fdb) } ?? fdb
            let edge = edgeDistance(forFirstLow: distance(ofBin: leadBin))
            return .drop(distance: edge, depth: max(deepDrop, 1.0))
        }

        guard floorTrusted else { return .none }

        // 2. Steep stairs / deep drop: >= 2 bins strictly below the steepest possible walkable slope (-maxSlope * d).
        var steepBins: [(d: Float, h: Float)] = []
        var firstSteepAnchorD: Float? = nil
        for b in startBin..<binCount {
            guard let h = med[b] else { continue }
            let d = distance(ofBin: b)
            if h <= -maxSlope * d - noise(d) - 0.08 {
                if firstSteepAnchorD == nil { firstSteepAnchorD = d }
                if d - firstSteepAnchorD! <= 1.2 {
                    steepBins.append((d, h))
                }
            }
        }
        if steepBins.count >= 2, let anchorD = firstSteepAnchorD {
            let leadD = firstLowBin.map { min(distance(ofBin: $0), anchorD) } ?? anchorD
            let edge = edgeDistance(forFirstLow: leadD)
            var lows = steepBins.map { -($0.h - lowerSlopeRef * $0.d) }
            lows.sort(by: >)
            var depth = lows.count >= 2 ? lows[1] : lows[0]
            if steepBins.contains(where: { $0.h <= -1.4 }) { depth = max(depth, 1.0) }
            if depth >= deepDrop || edge <= stepMaxRange {
                return .drop(distance: edge, depth: depth)
            }
            return .none
        }

        // 3. Lower flat road / curb just past the bottom of the FOV vs. a smooth downhill slope.
        // Gather the first contiguous consistent band of non-deep bins (up to 1.4 m span).
        var band: [(bin: Int, d: Float, h: Float)] = []
        for b in startBin..<binCount {
            guard let h = med[b], h > -1.0 else { continue }
            let d = distance(ofBin: b)
            if band.isEmpty {
                guard d <= seedMaxDistance else { return .none }
                guard h < lowerSlopeRef * d - stepThreshold(d) else { continue }
                band.append((b, d, h))
            } else {
                let firstD = band[0].d
                if d - firstD > 1.4 { break }
                let prev = band[band.count - 1]
                if d - prev.d > 0.35 {
                    if band.count == 1 && d <= seedMaxDistance && h < lowerSlopeRef * d - stepThreshold(d) {
                        band = [(b, d, h)]
                        continue
                    }
                    break
                }
                if abs(h - prev.h) > noise(d) + maxSlope * (d - prev.d) {
                    if band.count == 1 && d <= seedMaxDistance && h < lowerSlopeRef * d - stepThreshold(d) {
                        band = [(b, d, h)]
                        continue
                    }
                    break
                }
                band.append((b, d, h))
            }
        }
        guard band.count >= 3, let first = band.first, let last = band.last, last.d - first.d >= 0.25 else {
            return .none
        }

        let n = Float(band.count)
        let md = band.map { $0.d }.reduce(0, +) / n
        let mh = band.map { $0.h }.reduce(0, +) / n
        var sxy: Float = 0, sxx: Float = 0
        for p in band {
            let dd = p.d - md
            sxy += dd * (p.h - mh)
            sxx += dd * dd
        }
        // Small ridge (0.004) keeps short baselines numerically stable without pulling true 15 % slopes flat.
        let slope = min(maxSlope, max(-maxSlope, sxy / (sxx + 0.004)))
        let hAt0 = mh - slope * md
        let binSigma = 0.20 * noise(md)
        let hAt0Margin = binSigma * (1.0 / n + (md * md) / max(sxx, 0.01)).squareRoot()

        if hAt0 <= -(stepThreshold(first.d) + hAt0Margin) {
            let edge = edgeDistance(forFirstLow: first.d)
            var depth = -hAt0
            // Check if the ground drops even further below this band's slope within 1.2 m (e.g. curb -> stairs).
            var extraLows: [Float] = [depth]
            for b in (first.bin + 1)..<binCount {
                let d = distance(ofBin: b)
                if d - first.d > 1.2 { break }
                guard let hb = med[b] else { continue }
                if hb <= -1.4 {
                    extraLows.append(1.0)
                } else {
                    let expectedOnBand = mh + slope * (d - md)
                    if hb < expectedOnBand - noise(d) {
                        extraLows.append(max(depth, -(hb - lowerSlopeRef * d)))
                    }
                }
            }
            extraLows.sort(by: >)
            if extraLows.count >= 2 { depth = max(depth, extraLows[1]) }
            if depth >= deepDrop || edge <= stepMaxRange {
                return .drop(distance: edge, depth: depth)
            }
            return .none
        }

        // Extrapolated intercept at d = 0 is close to 0 → smooth downhill slope, not a step.
        // Recover up to 5 bins as the ground seed so `predict` has a solid baseline and Pass 2
        // measures obstacles from the sloped ground.
        return .smoothSlope(Array(band.prefix(5)))
    }

    /// All slices, with small steps confirmed by a neighbouring slice.
    func analyze(floorTrusted: Bool = false, walkedSlope: Float = 0) -> [GroundSliceResult] {
        var results = (0..<sliceCount).map { analyzeSlice($0, floorTrusted: floorTrusted, walkedSlope: walkedSlope) }
        func neighbourHasDown(_ s: Int, near d: Float) -> Bool {
            [s - 1, s + 1].contains { n in
                n >= 0 && n < sliceCount && results[n].stepDown.map { abs($0.distance - d) <= 0.35 } == true
            }
        }
        func neighbourHasUp(_ s: Int, near d: Float) -> Bool {
            [s - 1, s + 1].contains { n in
                n >= 0 && n < sliceCount && results[n].stepUp.map { abs($0.distance - d) <= 0.3 } == true
            }
        }
        var keepDown = [Bool](repeating: true, count: sliceCount)
        var keepUp = [Bool](repeating: true, count: sliceCount)
        for s in 0..<sliceCount {
            if let sd = results[s].stepDown, sd.depth < deepDrop, !neighbourHasDown(s, near: sd.distance) { keepDown[s] = false }
            if let su = results[s].stepUp, !neighbourHasUp(s, near: su.distance) { keepUp[s] = false }
        }
        for s in 0..<sliceCount {
            if !keepDown[s] { results[s].stepDown = nil }
            if !keepUp[s] { results[s].stepUp = nil }
        }
        return results
    }

    /// Ground height at a distance in one slice, relative to the floor reference: the nearest
    /// accepted ground bin within 0.5 m, else extrapolated from the last accepted ground (slope
    /// limited to ±12 %, at most 2 m further). nil = unknown.
    func groundHeight(_ result: GroundSliceResult, at d: Float) -> Float? {
        let b = Int((d - minDistance) / binSize)
        for off in 0...5 {
            for c in Set([b - off, b + off]) where c >= 0 && c < binCount {
                if let h = result.ground[c] { return h }
            }
        }
        // Extrapolate from a ridge-regularised line through the last six accepted bins before d.
        var known: [(d: Float, h: Float)] = []
        var c = min(b, binCount - 1)
        while c >= 0 && known.count < 6 {
            if let h = result.ground[c] { known.append((distance(ofBin: c), h)) }
            c -= 1
        }
        guard let last = known.first, d - last.d <= 2.0 else { return nil }
        let line = Array(known.reversed())
        let n = Float(line.count)
        let md = line.map { $0.d }.reduce(0, +) / n
        let mh = line.map { $0.h }.reduce(0, +) / n
        var sxy: Float = 0, sxx: Float = 0
        for p in line { sxy += (p.d - md) * (p.h - mh); sxx += (p.d - md) * (p.d - md) }
        let slope = min(0.12, max(-0.12, sxy / (sxx + slopeRidge)))
        return mh + slope * (d - md)
    }
}
