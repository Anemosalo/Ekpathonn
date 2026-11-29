import SwiftUI
import UIKit

/// Home, built for someone who can't see it: guidance starts by itself, and there are only two things to find,
/// Ask Compass (a big button over the lower part of the screen) and Settings (small, top right, last for
/// VoiceOver). The camera stays behind them for sighted helpers, low-vision users and demos; VoiceOver skips it.
struct ContentView: View {
    enum MainView: String { case camera, radar }

    @StateObject private var engine = CompassEngine()
    @AppStorage("compass.mainView") private var mainView: MainView = .camera
    @State private var showSettings = false

    var body: some View {
        GeometryReader { geo in
            let safe = geo.safeAreaInsets
            ZStack {
                Color.black.ignoresSafeArea()

                if mainView == .camera {
                    CameraHUDView(engine: engine, hud: engine.hud,
                                  topInset: safe.top + 60,
                                  bottomInset: safe.bottom + (engine.mode == .testTone ? 330 : geo.size.height * 0.36 + 70))
                        .accessibilityHidden(true)
                        .ignoresSafeArea()
                        .transition(.opacity)
                } else {
                    RadarHomeView(hud: engine.hud)
                        .accessibilityHidden(true)
                        .padding(.top, 72)
                        .padding(.bottom, geo.size.height * 0.36 + 70)
                        .padding(.horizontal, 8)
                        .transition(.opacity)
                }

                chrome(height: geo.size.height)
            }
            .animation(.easeInOut(duration: 0.25), value: mainView)
            .animation(.spring(response: 0.35, dampingFraction: 0.9), value: engine.showDescriptionCaption)
            .animation(.spring(response: 0.35, dampingFraction: 0.9), value: engine.mode)
        }
        .preferredColorScheme(.dark)
        .tint(CompassStyle.accent)
        .sheet(isPresented: $showSettings) {
            SettingsView(engine: engine)
        }
        // VoiceOver magic tap (two-finger double-tap): start / send a spoken question from anywhere.
        .accessibilityAction(.magicTap) { engine.toggleTalk() }
        .onAppear {
            UIApplication.shared.isIdleTimerDisabled = true
            engine.start()
            engine.startGuidanceAndAnnounce()
        }
        .onDisappear {
            UIApplication.shared.isIdleTimerDisabled = false
            engine.stop()
        }
    }

    private func chrome(height: CGFloat) -> some View {
        VStack(spacing: 10) {
            HStack(spacing: 10) {
                // For sighted viewers only: the hazard sounds already tell a blind user all of this.
                StatusCapsule(engine: engine, hud: engine.hud)
                    .accessibilityHidden(true)
                Spacer(minLength: 8)
                GlassIconButton(systemName: "gearshape.fill", label: "Settings") {
                    showSettings = true
                }
                .accessibilitySortPriority(-1)   // last when swiping: Ask Compass comes first
            }

            Group {
                if let error = engine.audioError {
                    NoticePill(text: error, isError: true)
                } else if engine.status != "Tracking OK" && !engine.status.isEmpty {
                    NoticePill(text: engine.status)
                }
            }
            .accessibilityHidden(true)

            Spacer()

            if engine.mode == .testTone {
                TestTonePanel(engine: engine)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            } else {
                Group {
                    if engine.showDescriptionCaption && !engine.lastDescription.isEmpty {
                        AnswerCard(engine: engine)
                    }
                    DistanceStrip(hud: engine.hud)
                }
                .accessibilityHidden(true)   // the answer is spoken, and is also the Ask button's value
                TalkButton(engine: engine, style: .hero)
                    .frame(height: height * 0.36)
                    .accessibilitySortPriority(1)
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 4)
        .padding(.bottom, 8)
    }
}

/// The radar as the home view: you at the bottom, each LiDAR slice drawn out to its distance.
private struct RadarHomeView: View {
    @ObservedObject var hud: CompassLiveHUD

    var body: some View {
        SliceRadar(slices: hud.slices, playing: hud.playing)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

// MARK: - Settings

/// Settings, laid out like the iOS Settings app.
struct SettingsView: View {
    @ObservedObject var engine: CompassEngine
    @AppStorage("compass.mainView") private var mainView: ContentView.MainView = .camera
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Picker(selection: $engine.mode) {
                        Text("Live guidance").tag(CompassEngine.Mode.live)
                        Text("Preview, no sound").tag(CompassEngine.Mode.numbers)
                        Text("Test tone").tag(CompassEngine.Mode.testTone)
                    } label: {
                        SettingsLabel("Mode", symbol: "waveform", color: CompassStyle.accent)
                    }
                    Picker(selection: $engine.soundStyle) {
                        ForEach(CompassEngine.SoundStyle.allCases) { style in
                            Text(style.rawValue).tag(style)
                        }
                    } label: {
                        SettingsLabel("Sound", symbol: "speaker.wave.2.fill", color: .pink)
                    }
                    Toggle(isOn: $engine.quietFilter) {
                        SettingsLabel("Quiet filter", symbol: "moon.fill", color: .indigo)
                    }
                    Toggle(isOn: $engine.rememberObstacles) {
                        SettingsLabel("Remember out of view", symbol: "clock.arrow.circlepath", color: .teal)
                    }
                } header: {
                    Text("Guidance")
                } footer: {
                    Text("Quiet filter plays only what is in your path and getting closer, what is new, and drops.")
                }

                Section {
                    Picker(selection: $engine.calloutLanguage) {
                        ForEach(CalloutLanguage.allCases) { lang in
                            Text(lang.displayName).tag(lang)
                        }
                    } label: {
                        SettingsLabel("Language", symbol: "globe", color: .blue)
                    }
                    Toggle(isOn: $engine.voiceCalloutsEnabled) {
                        SettingsLabel("Stair and step callouts", symbol: "figure.stairs", color: .orange)
                    }
                } header: {
                    Text("Voice")
                } footer: {
                    Text("Ask Compass and the spoken callouts use this language.")
                }

                Section {
                    Toggle(isOn: $engine.headTracking) {
                        SettingsLabel("Keep sounds in place", symbol: "airpodspro", color: .gray)
                    }
                    .disabled(!engine.headphonesMotionAvailable)
                    if engine.headTracking {
                        Button {
                            engine.recenterHead()
                        } label: {
                            SettingsLabel("Recenter: face forward", symbol: "scope", color: .gray)
                        }
                    }
                } header: {
                    Text("Head tracking")
                } footer: {
                    Text(engine.headphonesMotionAvailable
                         ? "Sounds stay where the obstacle is when you turn your head."
                         : "Needs AirPods Pro, AirPods (3rd generation or later) or AirPods Max.")
                }

                Section {
                    Toggle(isOn: $engine.aiContextEnabled) {
                        SettingsLabel("Scene understanding", symbol: "sparkles", color: .purple)
                    }
                    HStack(spacing: 12) {
                        SettingsIcon(symbol: "server.rack", color: .gray)
                        TextField("http://192.168.1.10:8787", text: $engine.contextServerURL)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .keyboardType(.URL)
                            .font(.body.monospaced())
                            .accessibilityLabel("Server address")
                        Button("Test") { engine.testContextServer() }
                            .buttonStyle(.borderless)
                            .accessibilityLabel("Test server connection")
                    }
                    HStack(spacing: 12) {
                        SettingsIcon(symbol: engine.contextActive ? "checkmark" : "antenna.radiowaves.left.and.right",
                                     color: engine.contextActive ? .green : .gray)
                        Text(engine.contextStatus)
                            .foregroundStyle(.secondary)
                            .lineLimit(2)
                    }
                    .accessibilityElement(children: .combine)
                } header: {
                    Text("AI")
                } footer: {
                    Text("Run the backend on a computer on the same Wi-Fi or hotspot. Hazard sounds work without it.")
                }

                Section {
                    Picker(selection: $mainView) {
                        Text("Camera").tag(ContentView.MainView.camera)
                        Text("Radar").tag(ContentView.MainView.radar)
                    } label: {
                        SettingsLabel("Background view", symbol: "camera.fill", color: .gray)
                    }
                } header: {
                    Text("Display")
                } footer: {
                    Text("What sighted people see behind the Ask button. It doesn't change the sounds.")
                }

                Section {
                    NavigationLink {
                        DeveloperView(engine: engine)
                    } label: {
                        SettingsLabel("Developer", symbol: "hammer.fill", color: .gray)
                    }
                }
            }
            .listStyle(.insetGrouped)
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }.fontWeight(.semibold)
                }
            }
        }
        .preferredColorScheme(.dark)
        .tint(CompassStyle.accent)
    }
}

/// The rounded, coloured icon tile used in iOS Settings.
struct SettingsIcon: View {
    let symbol: String
    let color: Color

    var body: some View {
        Image(systemName: symbol)
            .font(.system(size: 14, weight: .semibold))
            .foregroundStyle(.white)
            .frame(width: 29, height: 29)
            .background(color, in: RoundedRectangle(cornerRadius: 7, style: .continuous))
            .accessibilityHidden(true)
    }
}

struct SettingsLabel: View {
    let title: String
    let symbol: String
    let color: Color

    init(_ title: String, symbol: String, color: Color) {
        self.title = title
        self.symbol = symbol
        self.color = color
    }

    var body: some View {
        HStack(spacing: 12) {
            SettingsIcon(symbol: symbol, color: color)
            Text(title).foregroundStyle(.primary)
        }
    }
}

// MARK: - Developer

private struct DeveloperView: View {
    @ObservedObject var engine: CompassEngine

    var body: some View {
        List {
            Section("Live") {
                Text(floorStatusText)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                DeveloperPlayingTelemetryView(hud: engine.hud, quietFilter: engine.quietFilter,
                                              soundStyle: engine.soundStyle)
                SliceNumbers(slices: engine.hud.slices)
            }

            Section("AI") {
                Toggle("Fast AI updates", isOn: $engine.aiFastMode)
                if !engine.verifierSummary.isEmpty {
                    Text(engine.verifierSummary).font(.footnote).foregroundStyle(.secondary)
                }
                developerAIInfo
                if !engine.lastDescriptionMeta.isEmpty {
                    LabeledContent("Last answer", value: engine.lastDescriptionMeta)
                        .font(.footnote)
                }
            }

            Section("Audio") {
                Toggle("Widen left/right stereo", isOn: $engine.wideDirectionality)
                    .disabled(engine.headTracking)
                if engine.headTracking {
                    Toggle("Flip head tracking direction", isOn: $engine.flipHeadYaw)
                }
            }

            Section("Preview callouts") {
                ForEach(CalloutKind.allCases) { kind in
                    Button {
                        engine.previewCallout(kind)
                    } label: {
                        HStack {
                            Text(kind.displayText(language: engine.calloutLanguage))
                            Spacer()
                            Image(systemName: "play.circle.fill")
                                .foregroundStyle(.secondary)
                                .accessibilityHidden(true)
                        }
                    }
                }
            }
        }
        .listStyle(.insetGrouped)
        .navigationTitle("Developer")
        .navigationBarTitleDisplayMode(.inline)
    }

    @ViewBuilder
    private var developerAIInfo: some View {
        if !engine.contextScene.isEmpty {
            VStack(alignment: .leading, spacing: 4) {
                HStack {
                    Text(engine.contextScene)
                        .font(.subheadline.weight(.semibold))
                    if let mode = engine.contextMode {
                        Text(mode.rawValue.capitalized)
                            .font(.caption2.weight(.semibold))
                            .padding(.horizontal, 6)
                            .padding(.vertical, 2)
                            .background(modeColor(mode).opacity(0.18), in: Capsule())
                            .foregroundStyle(modeColor(mode))
                    }
                }
                if !engine.contextSummary.isEmpty {
                    Text(engine.contextSummary)
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
            }
        }
        ForEach(engine.contextCues) { cue in
            HStack {
                Text("\(cue.label.capitalized) (\(cue.type.label.lowercased()))")
                    .font(.footnote.weight(.medium))
                Spacer()
                Text("\(angleText(cue.angleAtCapture)) · \(cue.action.rawValue)")
                    .font(.caption)
                    .foregroundStyle(actionColor(cue.action))
            }
        }
    }

    private var floorStatusText: String {
        if engine.floorFromPlane {
            return "Floor: ARKit plane · fall detection active"
        }
        if engine.floorFromDepth {
            return "Floor: LiDAR locked · fall detection active"
        }
        return "Floor: calibrating (point briefly at floor for small steps; deep drops active)"
    }

    private func modeColor(_ mode: ContextMode) -> Color {
        switch mode {
        case .quiet: return CompassStyle.wall
        case .normal: return CompassStyle.accent
        case .alert: return CompassStyle.object
        }
    }

    private func actionColor(_ action: CueAction) -> Color {
        switch action {
        case .boost, .blindspot: return CompassStyle.object
        case .suppress: return .secondary
        case .normal: return .primary
        }
    }
}

/// Playing hazard + walking speed readout for the Developer section.
/// Observes CompassLiveHUD directly so expanding Developer never invalidates ContentView's Form.
private struct DeveloperPlayingTelemetryView: View {
    @ObservedObject var hud: CompassLiveHUD
    let quietFilter: Bool
    let soundStyle: CompassEngine.SoundStyle

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Playing")
                .font(.caption.weight(.semibold))
                .foregroundStyle(.secondary)
            if hud.playing.isEmpty {
                Text(quietFilter ? "Silent: nothing needs attention" : "Nothing within range")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            } else {
                ForEach(hud.playing, id: \.id) { item in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(playingTitle(for: item))
                            .font(.footnote)
                        Text("\(item.reason) · \(Int((item.presence * 100).rounded()))%")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
            }
            Text(hud.walkingSpeed > 0.25
                 ? String(format: "Walking %.1f m/s · %@", hud.walkingSpeed, soundStyle.rawValue)
                 : "Standing still · \(soundStyle.rawValue)")
                .font(.caption)
                .foregroundStyle(.secondary)
        }
    }

    private func playingTitle(for item: AttendedHazard) -> String {
        let prefix = item.role.map { "[\($0)] " } ?? ""
        if let label = item.label, !label.isEmpty {
            return "\(prefix)\(label.capitalized) · \(item.hazard.description)"
        }
        return "\(prefix)\(item.hazard.description)"
    }
}

/// The nine slice distances as numbers, left to right (build step 1).
struct SliceNumbers: View {
    let slices: [Slice]

    var body: some View {
        HStack(spacing: 2) {
            ForEach(Array(slices.enumerated()), id: \.offset) { _, slice in
                if let dropD = slice.dropDistance {
                    Text(String(format: "↓%.1f", dropD))
                        .font(.system(.callout, design: .monospaced).weight(.bold))
                        .foregroundStyle(.red)
                        .frame(maxWidth: .infinity)
                } else if let upD = slice.stepUpDistance {
                    Text(String(format: "↑%.1f", upD))
                        .font(.system(.callout, design: .monospaced).weight(.bold))
                        .foregroundStyle(.orange)
                        .frame(maxWidth: .infinity)
                } else {
                    Text(slice.distance.map { String(format: "%.1f", $0) } ?? "–")
                        .font(.system(.callout, design: .monospaced))
                        .frame(maxWidth: .infinity)
                }
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Distances from left to right")
        .accessibilityValue(slices.map { $0.distance.map { String(format: "%.1f metres", $0) } ?? "nothing" }.joined(separator: ", "))
    }
}

/// Top-down view: you near the bottom (room behind you for remembered obstacles), each slice
/// drawn as a wedge out to its distance.
struct SliceRadar: View {
    let slices: [Slice]
    let playing: [AttendedHazard]
    var maxDistance: Float = 5

    var body: some View {
        Canvas { context, size in
            let origin = CGPoint(x: size.width / 2, y: size.height * 0.7)
            let scale = (size.height * 0.7 - 8) / CGFloat(maxDistance)
            func point(_ angle: Float, _ distance: Float) -> CGPoint {
                CGPoint(x: origin.x + CGFloat(sin(angle) * distance) * scale,
                        y: origin.y - CGFloat(cos(angle) * distance) * scale)
            }
            for metres in 1...Int(maxDistance) {
                let r = CGFloat(metres) * scale
                let ring = Path(ellipseIn: CGRect(x: origin.x - r, y: origin.y - r, width: 2 * r, height: 2 * r))
                context.stroke(ring, with: .color(.white.opacity(0.12)), lineWidth: 1)
            }
            if slices.count > 1 {
                let halfWidth = (slices[1].centerAngle - slices[0].centerAngle) / 2
                for slice in slices {
                    if let d = slice.distance {
                        var wedge = Path()
                        wedge.move(to: origin)
                        wedge.addLine(to: point(slice.centerAngle - halfWidth, d))
                        wedge.addLine(to: point(slice.centerAngle + halfWidth, d))
                        wedge.closeSubpath()
                        context.fill(wedge, with: .color(color(for: d).opacity(0.55)))
                    }
                    if let dropD = slice.dropDistance {
                        var wedge = Path()
                        wedge.move(to: origin)
                        wedge.addLine(to: point(slice.centerAngle - halfWidth, min(dropD, maxDistance)))
                        wedge.addLine(to: point(slice.centerAngle + halfWidth, min(dropD, maxDistance)))
                        wedge.closeSubpath()
                        context.fill(wedge, with: .color(CompassStyle.drop.opacity(0.7)))
                    } else if let upD = slice.stepUpDistance {
                        var wedge = Path()
                        wedge.move(to: origin)
                        wedge.addLine(to: point(slice.centerAngle - halfWidth, min(upD, maxDistance)))
                        wedge.addLine(to: point(slice.centerAngle + halfWidth, min(upD, maxDistance)))
                        wedge.closeSubpath()
                        context.fill(wedge, with: .color(CompassStyle.stepUp.opacity(0.7)))
                    }
                }
            }
            // Dots: what is playing. Faint = fading or quiet, solid = loud, hollow = remembered.
            for item in playing {
                let hazard = item.hazard
                let p = point(hazard.angle, hazard.distance)
                let dot = Path(ellipseIn: CGRect(x: p.x - 6, y: p.y - 6, width: 12, height: 12))
                let style = GraphicsContext.Shading.color(.primary.opacity(Double(0.25 + 0.75 * item.presence)))
                if hazard.remembered {
                    context.stroke(dot, with: style, lineWidth: 2)
                } else {
                    context.fill(dot, with: style)
                }
            }
            let you = Path(ellipseIn: CGRect(x: origin.x - 4, y: origin.y - 4, width: 8, height: 8))
            context.fill(you, with: .color(CompassStyle.accent))
        }
        .clipped()
        .accessibilityElement()
        .accessibilityLabel("Obstacles seen from above")
        .accessibilityValue(summary)
    }

    private var summary: String {
        let seen = slices.compactMap { s in s.distance.map { (angle: s.centerAngle, distance: $0) } }
        guard let nearest = seen.min(by: { $0.distance < $1.distance }) else { return "Nothing within 5 metres" }
        return String(format: "Nearest %.1f metres, ", nearest.distance) + angleText(nearest.angle)
    }

    private func color(for distance: Float) -> Color {
        if distance < 1 { return CompassStyle.object }
        if distance < 2 { return .white.opacity(0.55) }
        return .white.opacity(0.28)
    }
}
