import SwiftUI

// MARK: - Design tokens

/// The Compass look, shared with the film and the deck: hazard colours mean one thing each and always sit
/// next to a word; the mint accent marks the one thing that matters on a screen.
enum CompassStyle {
    static let drop = Color(red: 1.0, green: 0.235, blue: 0.196)      // #FF3C32
    static let object = Color(red: 1.0, green: 0.627, blue: 0.157)    // #FFA028
    static let wall = Color(red: 0.353, green: 0.588, blue: 1.0)      // #5A96FF
    static let accent = Color(red: 0.243, green: 0.902, blue: 0.659)  // #3EE6A8
    static let stepUp = Color(red: 0.96, green: 0.76, blue: 0.0)

    static func color(for type: HazardType) -> Color {
        switch type {
        case .drop: return drop
        case .wall: return wall
        case .object: return object
        }
    }
}

/// Frosted glass over the camera, like the controls in Camera and Maps.
struct GlassBackground<S: InsettableShape>: ViewModifier {
    let shape: S
    func body(content: Content) -> some View {
        content
            .background(.ultraThinMaterial, in: shape)
            .overlay(shape.strokeBorder(Color.white.opacity(0.12), lineWidth: 0.5))
    }
}

extension View {
    func glass<S: InsettableShape>(_ shape: S) -> some View { modifier(GlassBackground(shape: shape)) }
    func glassCapsule() -> some View { glass(Capsule()) }
    func glassCard(_ radius: CGFloat = 22) -> some View { glass(RoundedRectangle(cornerRadius: radius, style: .continuous)) }
}

/// Round glass icon button (settings, radar), 44 pt so it's easy to hit.
struct GlassIconButton: View {
    let systemName: String
    let label: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: systemName)
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 44, height: 44)
                .glass(Circle())
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}

// MARK: - Status capsule

/// "Quiet" / "Sounding" with the AI's scene, top left, for sighted viewers. Not a control.
struct StatusCapsule: View {
    @ObservedObject var engine: CompassEngine
    @ObservedObject var hud: CompassLiveHUD

    var body: some View {
        HStack(spacing: 8) {
            Circle()
                .fill(dotColor)
                .frame(width: 8, height: 8)
                .shadow(color: dotColor.opacity(0.8), radius: isSounding ? 4 : 0)
            Text(title)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(.white)
            if let detail = detail {
                Text(detail)
                    .font(.subheadline)
                    .foregroundStyle(.white.opacity(0.65))
                    .lineLimit(1)
            }
        }
        .padding(.horizontal, 14)
        .frame(height: 44)
        .glassCapsule()
    }

    private var isSounding: Bool { engine.mode == .live && !hud.playing.isEmpty }

    private var title: String {
        switch engine.mode {
        case .live: return isSounding ? "Sounding" : "Quiet"
        case .numbers: return "Preview"
        case .testTone: return "Test tone"
        }
    }

    private var detail: String? {
        guard engine.mode == .live else { return nil }
        if !engine.contextScene.isEmpty { return engine.contextScene.capitalized }
        return engine.aiContextEnabled ? "LiDAR" : "LiDAR only"
    }

    private var dotColor: Color {
        switch engine.mode {
        case .live:
            if engine.contextMode == .alert { return CompassStyle.drop }
            return isSounding ? CompassStyle.object : CompassStyle.accent
        case .numbers: return .white.opacity(0.6)
        case .testTone: return CompassStyle.wall
        }
    }
}

// MARK: - Answer card

/// What Compass heard and said. Large, high-contrast text for low-vision users.
struct AnswerCard: View {
    @ObservedObject var engine: CompassEngine

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: icon)
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(engine.isListening ? CompassStyle.drop : CompassStyle.accent)
                .frame(width: 28, height: 28)
                .background(Color.white.opacity(0.08), in: Circle())
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                if !engine.lastHeard.isEmpty {
                    Text(engine.lastHeard)
                        .font(.footnote)
                        .foregroundStyle(.white.opacity(0.6))
                        .fixedSize(horizontal: false, vertical: true)
                }
                Text(engine.lastDescription)
                    .font(.body.weight(.medium))
                    .foregroundStyle(.white)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 0)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .glassCard()
        .accessibilityElement(children: .combine)
        .transition(.move(edge: .bottom).combined(with: .opacity))
    }

    private var icon: String {
        if engine.isListening { return "mic.fill" }
        if engine.isDescribing { return "ellipsis" }
        return "sparkles"
    }
}

// MARK: - Distance strip

/// The nine LiDAR slices, left to right: a slim bar per slice that fills as things get closer.
struct DistanceStrip: View {
    @ObservedObject var hud: CompassLiveHUD
    var maxDistance: Float = 3.0

    var body: some View {
        if !hud.slices.isEmpty { strip }
    }

    private var strip: some View {
        HStack(alignment: .bottom, spacing: 5) {
            ForEach(Array(hud.slices.enumerated()), id: \.offset) { _, slice in
                VStack(spacing: 5) {
                    Text(label(slice))
                        .font(.system(size: 11, weight: .semibold, design: .rounded).monospacedDigit())
                        .foregroundStyle(textColor(slice))
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                    GeometryReader { g in
                        ZStack(alignment: .bottom) {
                            Capsule().fill(Color.white.opacity(0.10))
                            Capsule()
                                .fill(barColor(slice))
                                .frame(height: max(3, g.size.height * fill(slice)))
                        }
                    }
                    .frame(height: 22)
                }
                .frame(maxWidth: .infinity)
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .glassCard(18)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Distances from left to right")
        .accessibilityValue(hud.slices.map { $0.distance.map { String(format: "%.1f metres", $0) } ?? "nothing" }
            .joined(separator: ", "))
    }

    private func fill(_ s: Slice) -> CGFloat {
        if s.dropDistance != nil || s.stepUpDistance != nil { return 1 }
        guard let d = s.distance else { return 0 }
        return CGFloat(max(0, min(1, 1 - (d - 0.3) / (maxDistance - 0.3))))
    }

    private func label(_ s: Slice) -> String {
        if let d = s.dropDistance { return String(format: "↓%.1f", d) }
        if let d = s.stepUpDistance { return String(format: "↑%.1f", d) }
        return s.distance.map { String(format: "%.1f", $0) } ?? "–"
    }

    private func barColor(_ s: Slice) -> Color {
        if s.dropDistance != nil { return CompassStyle.drop }
        if s.stepUpDistance != nil { return CompassStyle.stepUp }
        guard let d = s.distance else { return .clear }
        if d < 1.0 { return CompassStyle.object }
        return Color.white.opacity(d < 2.0 ? 0.75 : 0.4)
    }

    private func textColor(_ s: Slice) -> Color {
        if s.dropDistance != nil { return CompassStyle.drop }
        if s.stepUpDistance != nil { return CompassStyle.stepUp }
        guard let d = s.distance else { return .white.opacity(0.35) }
        return d < 1.0 ? CompassStyle.object : .white.opacity(0.85)
    }
}

// MARK: - Test tone panel

struct TestTonePanel: View {
    @ObservedObject var engine: CompassEngine

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text("Test tone").font(.headline).foregroundStyle(.white)
                Spacer()
                Picker("Sound", selection: $engine.testType) {
                    Text("Drop").tag(HazardType.drop)
                    Text("Obstacle").tag(HazardType.object)
                }
                .pickerStyle(.segmented)
                .frame(width: 180)
            }
            slider(title: "Direction",
                   value: engine.hideTestAngle ? "Hidden" : angleText(engine.testAngle * .pi / 180),
                   binding: $engine.testAngle, range: -180...180, step: 5)
            slider(title: "Distance", value: String(format: "%.1f m", engine.testDistance),
                   binding: $engine.testDistance, range: SoundConfig.nearDistance...SoundConfig.farDistance, step: 0.1)
            HStack(spacing: 10) {
                Button { engine.randomizeTestAngle() } label: {
                    Label("Random direction", systemImage: "shuffle").frame(maxWidth: .infinity)
                }
                Button { engine.hideTestAngle = false } label: {
                    Label("Reveal", systemImage: "eye").frame(maxWidth: .infinity)
                }
            }
            .buttonStyle(.bordered)
            .tint(.white)
            .controlSize(.large)
            Text("Close your eyes, point at the sound, then reveal.")
                .font(.footnote)
                .foregroundStyle(.white.opacity(0.6))
        }
        .padding(16)
        .glassCard()
    }

    private func slider(title: String, value: String, binding: Binding<Float>,
                        range: ClosedRange<Float>, step: Float) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(title).font(.subheadline).foregroundStyle(.white.opacity(0.7))
                Spacer()
                Text(value).font(.subheadline.weight(.semibold).monospacedDigit()).foregroundStyle(.white)
            }
            Slider(value: binding, in: range, step: step)
                .tint(CompassStyle.accent)
                .accessibilityLabel(title)
                .accessibilityValue(value)
        }
    }
}

// MARK: - Notice

/// Tracking or audio problems, shown quietly under the top bar.
struct NoticePill: View {
    let text: String
    var isError = false

    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: isError ? "exclamationmark.triangle.fill" : "info.circle.fill")
                .foregroundStyle(isError ? CompassStyle.drop : .white.opacity(0.7))
                .accessibilityHidden(true)
            Text(text)
                .font(.footnote.weight(.medium))
                .foregroundStyle(.white)
                .lineLimit(2)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .glassCapsule()
    }
}
