import ARKit
import SceneKit
import SwiftUI

/// Lightweight live ARKit camera preview sharing CompassEngine's existing ARSession.
/// Runs on the GPU with no extra camera pipeline or frame retention.
struct ARCameraPreview: UIViewRepresentable {
    let session: ARSession

    func makeUIView(context: Context) -> ARSCNView {
        let view = ARSCNView(frame: .zero)
        view.session = session
        view.scene = SCNScene()
        view.automaticallyUpdatesLighting = false
        view.backgroundColor = .black
        view.preferredFramesPerSecond = 30
        view.contentMode = .scaleAspectFill
        view.clipsToBounds = true
        view.isUserInteractionEnabled = false
        return view
    }

    func updateUIView(_ uiView: ARSCNView, context: Context) {
        if uiView.session !== session {
            uiView.session = session
        }
    }

    static func dismantleUIView(_ uiView: ARSCNView, coordinator: ()) {
        // Stop SceneKit's render loop when switching to Radar or fullscreen without pausing the shared ARSession.
        uiView.isPlaying = false
    }
}

/// Live camera view with real-time LiDAR depth slices, walking corridor guides,
/// and glowing markers showing exactly which objects are sounding vs. muted.
struct CameraHUDView: View {
    @ObservedObject var engine: CompassEngine
    @ObservedObject var hud: CompassLiveHUD
    /// Room kept clear for the home screen's glass controls above and below the camera.
    var topInset: CGFloat = 64
    var bottomInset: CGFloat = 52

    private static let amber = CompassStyle.stepUp

    var body: some View {
        GeometryReader { geo in
            let w = geo.size.width
            let h = geo.size.height
            let playingIDs = Set(hud.playing.map { $0.id })
            let verifierText = verifierPillText
            let chokeGap = activeChokeGapWidth
            let topClearance: CGFloat = topInset + 8 + (verifierText != nil ? 40 : 0) + (chokeGap != nil ? 40 : 0)

            ZStack {
                // Non-interactive live visual layer summarized as one VoiceOver element.
                ZStack {
                    ARCameraPreview(session: engine.arSession)
                        .accessibilityHidden(true)

                    corridorOverlay(
                        size: geo.size,
                        hasActiveInCenter: hasActiveCenterHazard(playingIDs: playingIDs),
                        isChokePoint: chokeGap != nil
                    )
                    .accessibilityHidden(true)

                    markersOverlay(
                        width: w,
                        height: h,
                        topClearance: topClearance,
                        playingIDs: playingIDs
                    )
                    .accessibilityHidden(true)
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(hudAccessibilitySummary)

                // Verifier pill, narrow-gap pill and the spoken-callout banner, under the home screen's top bar.
                VStack(spacing: 8) {
                    if let verifierText = verifierText {
                        verifierPill(text: verifierText)
                            .accessibilityHidden(true)
                    }
                    if let gap = chokeGap {
                        narrowGapPill(gapWidth: gap)
                            .accessibilityHidden(true)
                    }
                    if let banner = engine.activeCalloutBanner {
                        calloutBanner(text: banner)
                    }
                    Spacer()
                }
                .padding(.horizontal, 16)
                .padding(.top, topInset + 8)
            }
            .clipped()
        }
    }

    // MARK: - VoiceOver Summary

    private var hudAccessibilitySummary: String {
        guard engine.mode == .live else {
            return engine.mode == .testTone ? "Live camera. Test tone mode." : "Live camera. Preview."
        }
        guard !hud.playing.isEmpty else {
            return "Live camera. Quiet."
        }
        let items = hud.playing.map { item -> String in
            let name: String
            if item.isChokePoint {
                if let gap = item.chokeGapWidth {
                    name = String(format: "narrow gap %.1f metres", gap)
                } else {
                    name = "narrow gap"
                }
            } else if let label = item.label, !label.isEmpty {
                name = label.lowercased()
            } else if item.hazard.isStepUp {
                name = "step up"
            } else if item.hazard.type == .drop, let depth = item.hazard.dropDepth, depth < 0.35 {
                name = "step down"
            } else {
                name = item.hazard.type.label.lowercased()
            }
            let dist = String(format: "%.1f", item.hazard.distance)
            return "\(name) \(dist) metres \(angleText(item.hazard.angle))"
        }
        return "Live camera. Sounding: \(items.joined(separator: ", "))."
    }

    // MARK: - Corridor Guides

    private func corridorOverlay(size: CGSize, hasActiveInCenter: Bool, isChokePoint: Bool) -> some View {
        Canvas { context, sz in
            // True 3D perspective walking corridor rails matching AttentionFilter's active corridor half-width,
            // plotted at the same distance→Y mapping as the markers so inside rails == PATH, outside == muted.
            let halfTan = max(0.2, tan(CGFloat(hud.cameraHFOV) / 2))
            let halfWidthM: CGFloat = CGFloat(hud.corridorHalfWidth)
            let railColor: Color = isChokePoint ? Self.amber : (hasActiveInCenter ? CompassStyle.object : CompassStyle.accent.opacity(0.75))
            let dashPattern: [CGFloat] = isChokePoint ? [4, 4] : [2, 7]

            func railPoint(side: CGFloat, distance: CGFloat) -> CGPoint {
                let angle = atan2(side * halfWidthM, distance)
                let xFrac = 0.5 + tan(angle) / (2 * halfTan)
                let distNorm = min(1, max(0, (distance - 0.4) / 3.0))
                let y = sz.height * (0.68 - 0.30 * distNorm)
                return CGPoint(x: min(max(xFrac * sz.width, 4), sz.width - 4), y: y)
            }

            let depths: [CGFloat] = [0.7, 1.0, 1.4, 1.9, 2.6]
            for side: CGFloat in [-1, 1] {
                var rail = Path()
                for (i, d) in depths.enumerated() {
                    let pt = railPoint(side: side, distance: d)
                    if i == 0 { rail.move(to: pt) } else { rail.addLine(to: pt) }
                }
                context.stroke(rail, with: .color(.black.opacity(0.3)),
                               style: StrokeStyle(lineWidth: 4, lineCap: .round, dash: dashPattern))
                context.stroke(rail, with: .color(railColor),
                               style: StrokeStyle(lineWidth: 2, lineCap: .round, dash: dashPattern))
            }
        }
        .allowsHitTesting(false)
    }

    // MARK: - Object Markers

    private struct ProjectedMarker {
        let item: AttendedHazard
        let isPlaying: Bool
        let rawXFrac: CGFloat
        let onScreen: Bool
    }

    private struct PlacedBadge: Identifiable {
        let item: AttendedHazard
        let isPlaying: Bool
        let position: CGPoint
        var id: Int { item.id }
    }

    private struct PlacedDot: Identifiable {
        let item: AttendedHazard
        let position: CGPoint
        var id: Int { item.id }
    }

    private func markersOverlay(
        width: CGFloat,
        height: CGFloat,
        topClearance: CGFloat,
        playingIDs: Set<Int>
    ) -> some View {
        let hfov = max(0.35, hud.cameraHFOV)
        let halfTan = tan(hfov / 2)

        // Include every tracked hazard (plus any active playing hazard) before limiting
        // so the playing badge is never dropped by a prefix limit.
        var allItems = hud.tracked
        let trackedIDs = Set(allItems.map { $0.id })
        for item in hud.playing where !trackedIDs.contains(item.id) {
            allItems.append(item)
        }

        let projected: [ProjectedMarker] = allItems.map { item in
            let isPlaying = playingIDs.contains(item.id)
            let rawXFrac = 0.5 + CGFloat(tan(item.hazard.angle)) / CGFloat(2 * halfTan)
            let inFront = abs(item.hazard.angle) < .pi / 2
            let onScreen = inFront && rawXFrac >= -0.05 && rawXFrac <= 1.05
            return ProjectedMarker(item: item, isPlaying: isPlaying, rawXFrac: rawXFrac, onScreen: onScreen)
        }

        let offscreenPlaying = projected
            .filter { !$0.onScreen && $0.isPlaying }
            .map { $0.item }

        let onScreen = projected.filter { $0.onScreen }

        // Full badges only for playing items, plus drops and step-ups with presence > 0.3 (at most 3).
        let badgeCandidates = onScreen
            .filter { entry in
                entry.isPlaying || ((entry.item.hazard.type == .drop || entry.item.hazard.isStepUp) && entry.item.presence > 0.3)
            }
            .sorted { a, b in
                if a.isPlaying != b.isPlaying { return a.isPlaying }
                let aDrop = a.item.hazard.type == .drop
                let bDrop = b.item.hazard.type == .drop
                if aDrop != bDrop { return aDrop }
                if a.item.hazard.distance != b.item.hazard.distance {
                    return a.item.hazard.distance < b.item.hazard.distance
                }
                return a.item.id < b.item.id
            }

        let chosenBadges = Array(badgeCandidates.prefix(3))
        let badgeIDs = Set(chosenBadges.map { $0.item.id })

        let badgeWidth: CGFloat = 156
        let badgePadX = min(badgeWidth / 2, width / 2)
        var placedRects: [CGRect] = []
        var placedBadges: [PlacedBadge] = []
        placedBadges.reserveCapacity(chosenBadges.count)

        for entry in chosenBadges {
            let clampedX = min(max(entry.rawXFrac * width, badgePadX), max(badgePadX, width - badgePadX))
            let distNorm = CGFloat(min(1, max(0, (entry.item.hazard.distance - 0.4) / 3.0)))
            let baseY = height * (0.68 - 0.30 * distNorm)
            let badgeHeight: CGFloat = entry.isPlaying ? 78 : 58
            let resolved = resolveBadgeY(
                baseY: baseY,
                x: clampedX,
                badgeWidth: badgeWidth,
                badgeHeight: badgeHeight,
                topClearance: topClearance,
                placed: placedRects,
                overlayHeight: height
            )
            placedRects.append(resolved.rect)
            placedBadges.append(PlacedBadge(
                item: entry.item,
                isPlaying: entry.isPlaying,
                position: CGPoint(x: clampedX, y: resolved.y)
            ))
        }

        let dotPadX = min(CGFloat(12), width / 2)
        let dotMinY = min(topClearance, height / 2)
        let dotMaxY = max(dotMinY, height - bottomInset)
        let placedDots: [PlacedDot] = onScreen.compactMap { entry in
            guard !badgeIDs.contains(entry.item.id) else { return nil }
            let x = min(max(entry.rawXFrac * width, dotPadX), max(dotPadX, width - dotPadX))
            let distNorm = CGFloat(min(1, max(0, (entry.item.hazard.distance - 0.4) / 3.0)))
            let baseY = height * (0.68 - 0.30 * distNorm)
            let y = min(max(baseY, dotMinY), dotMaxY)
            return PlacedDot(item: entry.item, position: CGPoint(x: x, y: y))
        }

        return ZStack {
            ForEach(placedDots) { dot in
                markerDot(item: dot.item)
                    .position(x: dot.position.x, y: dot.position.y)
                    .zIndex(0)
            }

            ForEach(placedBadges) { badge in
                markerBadge(item: badge.item, isPlaying: badge.isPlaying)
                    .position(x: badge.position.x, y: badge.position.y)
                    .zIndex(badge.isPlaying ? 10 : 1)
            }

            ForEach(offscreenPlaying, id: \.id) { item in
                let isRight = item.hazard.angle > 0
                let edgeX: CGFloat = isRight ? max(width / 2, width - 48) : min(48, width / 2)
                edgeArrow(item: item, isRight: isRight)
                    .position(x: edgeX, y: height * 0.5)
                    .zIndex(10)
            }
        }
        .allowsHitTesting(false)
    }

    /// Places a badge at `baseY` (clamped inside overlay bounds), moving it down by its height + 6 pt
    /// whenever its rectangle would intersect an already-placed badge. Falls back upward if moving down
    /// would exit the bottom bound.
    private func resolveBadgeY(
        baseY: CGFloat,
        x: CGFloat,
        badgeWidth: CGFloat,
        badgeHeight: CGFloat,
        topClearance: CGFloat,
        placed: [CGRect],
        overlayHeight: CGFloat
    ) -> (y: CGFloat, rect: CGRect) {
        let spacing: CGFloat = 6
        let halfH = badgeHeight / 2
        let minY = min(topClearance + halfH, overlayHeight / 2)
        let maxY = max(minY, overlayHeight - bottomInset - halfH)
        let startY = min(max(baseY, minY), maxY)

        func makeRect(at y: CGFloat) -> CGRect {
            CGRect(x: x - badgeWidth / 2, y: y - halfH, width: badgeWidth, height: badgeHeight)
        }

        var y = startY
        var rect = makeRect(at: y)
        var fitsDown = true
        for _ in 0..<(placed.count + 1) {
            let blockers = placed.filter { $0.intersects(rect) }
            guard let lowest = blockers.max(by: { $0.maxY < $1.maxY }) else {
                return (y, rect)
            }
            let nextY = lowest.maxY + spacing + halfH
            if nextY > maxY {
                fitsDown = false
                break
            }
            y = nextY
            rect = makeRect(at: y)
        }

        if !fitsDown {
            var upY = startY
            var upRect = makeRect(at: upY)
            for _ in 0..<(placed.count + 1) {
                let blockers = placed.filter { $0.intersects(upRect) }
                guard let highest = blockers.min(by: { $0.minY < $1.minY }) else {
                    return (upY, upRect)
                }
                let nextUpY = highest.minY - spacing - halfH
                if nextUpY < minY {
                    break
                }
                upY = nextUpY
                upRect = makeRect(at: upY)
            }
        }

        let clampedY = min(max(y, minY), maxY)
        return (clampedY, makeRect(at: clampedY))
    }

    private func markerDot(item: AttendedHazard) -> some View {
        let accent = item.hazard.isStepUp ? Self.amber : hazardColor(item.hazard.type)
        return Circle()
            .fill(accent.opacity(0.55))
            .frame(width: 8, height: 8)
    }

    private func markerBadge(item: AttendedHazard, isPlaying: Bool) -> some View {
        let accent = (item.hazard.isStepUp || item.isChokePoint) ? Self.amber : hazardColor(item.hazard.type)
        let roleTextColor: Color = (item.hazard.isStepUp || item.isChokePoint || item.hazard.type != .drop) ? .black : .white
        let title: String = {
            if let lbl = item.label, !lbl.isEmpty {
                return "\(lbl.capitalized) · \(String(format: "%.1fm", item.hazard.distance))"
            }
            if item.hazard.isStepUp {
                return "Step Up · \(String(format: "%.1fm", item.hazard.distance))"
            }
            if item.hazard.type == .drop, let dep = item.hazard.dropDepth, dep < 0.35 {
                return "Step Down · \(String(format: "%.1fm", item.hazard.distance))"
            }
            return "\(item.hazard.type.label) · \(String(format: "%.1fm", item.hazard.distance))"
        }()

        return VStack(spacing: 3) {
            ZStack {
                if isPlaying {
                    Circle()
                        .stroke(accent.opacity(0.75), lineWidth: 2.5)
                        .frame(width: 24, height: 24)
                }
                Circle()
                    .fill(isPlaying ? accent : Color.white.opacity(0.65))
                    .frame(width: isPlaying ? 12 : 7, height: isPlaying ? 12 : 7)
            }

            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 4) {
                    if isPlaying, let role = item.role {
                        Text(role.uppercased())
                            .font(.system(size: 10, weight: .bold))
                            .padding(.horizontal, 5)
                            .padding(.vertical, 1)
                            .background(accent)
                            .foregroundStyle(roleTextColor)
                            .clipShape(Capsule())
                    }
                    Text(title)
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(isPlaying ? .white : .white.opacity(0.88))
                        .lineLimit(1)
                }
                Text(item.reason)
                    .font(.system(size: 11, weight: .medium))
                    .foregroundStyle(Color.white.opacity(0.92))
                    .lineLimit(1)
                if isPlaying {
                    GeometryReader { barGeo in
                        ZStack(alignment: .leading) {
                            Capsule().fill(Color.white.opacity(0.22))
                            Capsule()
                                .fill(accent)
                                .frame(width: barGeo.size.width * CGFloat(min(1, max(0, item.presence))))
                        }
                    }
                    .frame(height: 3)
                }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .glassCard(12)
            .overlay(
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .strokeBorder(isPlaying ? accent : Color.white.opacity(0.0), lineWidth: 1.5)
            )
            .frame(maxWidth: 156)
        }
    }

    private func edgeArrow(item: AttendedHazard, isRight: Bool) -> some View {
        let accent = hazardColor(item.hazard.type)
        return HStack(spacing: 3) {
            if !isRight { Image(systemName: "chevron.left") }
            Text(String(format: "%.1fm", item.hazard.distance))
            if isRight { Image(systemName: "chevron.right") }
        }
        .font(.footnote.weight(.bold))
        .foregroundStyle(item.hazard.type == .drop ? .white : .black)
        .padding(.horizontal, 8)
        .padding(.vertical, 5)
        .background(accent.opacity(0.92))
        .clipShape(Capsule())
        .accessibilityHidden(true)
    }

    private func verifierPill(text: String) -> some View {
        HStack {
            HStack(spacing: 5) {
                Image(systemName: "checkmark.shield.fill")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(CompassStyle.accent)
                    .accessibilityHidden(true)
                Text(text)
                    .font(.footnote.weight(.semibold).monospacedDigit())
                    .foregroundStyle(.white)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .glassCapsule()

            Spacer(minLength: 0)
        }
        .allowsHitTesting(false)
    }

    private func narrowGapPill(gapWidth: Float) -> some View {
        HStack {
            HStack(spacing: 5) {
                Image(systemName: "arrow.right.and.line.vertical.and.arrow.left")
                    .font(.footnote.weight(.bold))
                    .foregroundStyle(Self.amber)
                    .accessibilityHidden(true)
                Text(String(format: "Narrow gap · %.1f m", gapWidth))
                    .font(.footnote.weight(.bold).monospacedDigit())
                    .foregroundStyle(.white)
                    .lineLimit(1)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .glassCapsule()
            .overlay(Capsule().strokeBorder(Self.amber.opacity(0.7), lineWidth: 1))

            Spacer(minLength: 0)
        }
        .allowsHitTesting(false)
    }

    private func calloutBanner(text: String) -> some View {
        HStack(spacing: 6) {
            Image(systemName: "speaker.wave.2.fill")
                .font(.headline)
                .foregroundStyle(CompassStyle.accent)
                .accessibilityHidden(true)
            Text(text)
                .font(.headline)
                .foregroundStyle(.white)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
        .glassCapsule()
        .accessibilityElement(children: .combine)
    }

    private var verifierPillText: String? {
        let trimmed = engine.verifierSummary.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        return Self.shortVerifierText(from: trimmed)
    }

    private static func shortVerifierText(from summary: String) -> String {
        let parts = summary.split(separator: "·")
        guard parts.count >= 2 else { return summary }

        func singleInt(in segment: Substring) -> Int? {
            let tokens = segment.split(whereSeparator: { !($0.isASCII && $0.isNumber) })
            guard tokens.count == 1, let token = tokens.first else { return nil }
            return Int(token)
        }

        var falseAlarms: Int?
        var confirmed: Int?
        for part in parts {
            let lower = part.lowercased()
            if lower.contains("false alarm") {
                falseAlarms = singleInt(in: part)
            } else if lower.contains("confirmed") {
                confirmed = singleInt(in: part)
            }
        }

        if let falseAlarms = falseAlarms, let confirmed = confirmed {
            let alarmWord = falseAlarms == 1 ? "false alarm" : "false alarms"
            return "AI: \(falseAlarms) \(alarmWord) caught · \(confirmed) confirmed"
        }
        return summary
    }

    // MARK: - Helpers

    private var activeChokeGapWidth: Float? {
        hud.playing.first(where: { $0.isChokePoint && ($0.presence > 0.1 || $0.target > 0) })?.chokeGapWidth
    }

    private func hasActiveCenterHazard(playingIDs: Set<Int>) -> Bool {
        hud.playing.contains { item in
            item.presence > 0.1 && (item.inCorridor || item.isChokePoint)
        } || hud.tracked.contains { item in
            playingIDs.contains(item.id)
                && item.presence > 0.1
                && (item.inCorridor || item.isChokePoint)
        }
    }

    private func hazardColor(_ type: HazardType) -> Color {
        switch type {
        case .drop: return CompassStyle.drop
        case .wall: return CompassStyle.wall
        case .object: return CompassStyle.object
        }
    }

}
