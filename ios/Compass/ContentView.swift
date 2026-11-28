import SwiftUI
import UIKit

struct ContentView: View {
    private enum MainView: String {
        case camera
        case radar
    }

    @StateObject private var engine = CompassEngine()
    @AppStorage("compass.mainView") private var mainView: MainView = .camera
    @State private var fullscreenCamera = false
    @State private var showDeveloper = false

    var body: some View {
        NavigationStack {
            Form {
                cameraAndModeSection

                if engine.mode == .testTone {
                    testToneSection
                } else {
                    askCompassSection
                }

                soundAndWarningsSection
                headTrackingSection
                aiVisionSection
                developerSection
            }
            .navigationTitle("Compass")
        }
        .onAppear {
            UIApplication.shared.isIdleTimerDisabled = true
            engine.start()
        }
        .onDisappear {
            UIApplication.shared.isIdleTimerDisabled = false
            engine.stop()
        }
        .fullScreenCover(isPresented: $fullscreenCamera) {
            ZStack {
                Color.black.ignoresSafeArea()
                CameraHUDView(engine: engine, hud: engine.hud, isFullscreen: true) {
                    fullscreenCamera = false
                }
                .ignoresSafeArea(edges: .bottom)
            }
        }
    }

    // MARK: - 1. Camera & mode

    private var cameraAndModeSection: some View {
        Section {
            Picker("Mode", selection: $engine.mode) {
                Text("Live").tag(CompassEngine.Mode.live)
                Text("Preview").tag(CompassEngine.Mode.numbers)
                Text("Test tone").tag(CompassEngine.Mode.testTone)
            }
            .pickerStyle(.segmented)

            Picker("View", selection: $mainView) {
                Text("Camera").tag(MainView.camera)
                Text("Radar").tag(MainView.radar)
            }
            .pickerStyle(.segmented)

            if mainView == .camera {
                if fullscreenCamera {
                    Color.black
                        .frame(height: 320)
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                        .listRowInsets(EdgeInsets(top: 8, leading: 12, bottom: 8, trailing: 12))
                        .accessibilityHidden(true)
                } else {
                    CameraHUDView(engine: engine, hud: engine.hud, isFullscreen: false) {
                        fullscreenCamera = true
                    }
                    .frame(height: 320)
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                    .listRowInsets(EdgeInsets(top: 8, leading: 12, bottom: 8, trailing: 12))
                }
            } else {
                RadarPanelView(hud: engine.hud)
                    .frame(height: 320)
                    .listRowInsets(EdgeInsets(top: 8, leading: 12, bottom: 8, trailing: 12))
            }

            if engine.status != "Tracking OK" {
                Text(engine.status)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }

            if let error = engine.audioError {
                Text(error)
                    .font(.footnote)
                    .foregroundStyle(.red)
            }
        }
    }

    // MARK: - 2. Ask Compass

    private var askCompassSection: some View {
        Section {
            Button {
                engine.describeWhatISee()
            } label: {
                HStack {
                    if engine.isDescribing {
                        ProgressView()
                            .accessibilityHidden(true)
                    } else {
                        Image(systemName: engine.isSpeakingDescription ? "stop.circle.fill" : "eye.fill")
                            .accessibilityHidden(true)
                    }
                    Text(describeActionTitle)
                        .fontWeight(.semibold)
                    Spacer()
                    Text(engine.calloutLanguage.displayName)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                .foregroundStyle(engine.isSpeakingDescription ? .red : .accentColor)
            }
            .disabled(engine.isDescribing)

            if !engine.lastDescription.isEmpty {
                Text(engine.lastDescription)
                    .font(.subheadline)
                    .padding(.vertical, 2)
            }
        } header: {
            Text("Ask Compass")
        }
    }

    private var describeActionTitle: String {
        if engine.isDescribing {
            return engine.calloutLanguage == .greek ? "Κοιτάζω…" : "Looking…"
        }
        if engine.isSpeakingDescription {
            return engine.calloutLanguage == .greek ? "Σταμάτα" : "Stop"
        }
        return engine.calloutLanguage == .greek ? "Τι βλέπω;" : "What am I looking at?"
    }

    // MARK: - Test tone (Test tone mode only)

    private var testToneSection: some View {
        Section {
            Picker("Sound", selection: $engine.testType) {
                Text("Drop").tag(HazardType.drop)
                Text("Obstacle").tag(HazardType.object)
            }
            VStack(alignment: .leading) {
                Text(engine.hideTestAngle ? "Angle: hidden" : "Angle: \(angleText(engine.testAngle * .pi / 180))")
                Slider(value: $engine.testAngle, in: -180...180, step: 5)
                    .accessibilityLabel("Angle")
                    .accessibilityValue(engine.hideTestAngle ? "Hidden" : angleText(engine.testAngle * .pi / 180))
            }
            VStack(alignment: .leading) {
                Text(String(format: "Distance: %.1f m", engine.testDistance))
                Slider(value: $engine.testDistance, in: SoundConfig.nearDistance...SoundConfig.farDistance, step: 0.1)
                    .accessibilityLabel("Distance")
                    .accessibilityValue(String(format: "%.1f metres", engine.testDistance))
            }
            HStack {
                Button("Random angle") { engine.randomizeTestAngle() }
                    .buttonStyle(.borderless)
                Spacer()
                Button("Reveal") { engine.hideTestAngle = false }
                    .buttonStyle(.borderless)
            }
        } header: {
            Text("Test tone")
        } footer: {
            Text("Tap Random angle, close your eyes, point at the sound, then tap Reveal.")
        }
    }

    // MARK: - 3. Sound & warnings

    private var soundAndWarningsSection: some View {
        Section {
            Picker("Sound style", selection: $engine.soundStyle) {
                ForEach(CompassEngine.SoundStyle.allCases) { style in
                    Text(style.rawValue).tag(style)
                }
            }
            .pickerStyle(.segmented)

            Toggle("Quiet filter", isOn: $engine.quietFilter)
            Toggle("Voice callouts (stairs & steps)", isOn: $engine.voiceCalloutsEnabled)

            Picker("Language", selection: $engine.calloutLanguage) {
                ForEach(CalloutLanguage.allCases) { lang in
                    Text(lang.displayName).tag(lang)
                }
            }
            .pickerStyle(.segmented)

            Toggle("Remember obstacles and drops out of view", isOn: $engine.rememberObstacles)
        } header: {
            Text("Sound & warnings")
        }
    }

    // MARK: - 4. Head tracking (AirPods)

    private var headTrackingSection: some View {
        Section {
            Toggle("Keep sounds in place when I turn my head", isOn: $engine.headTracking)
                .disabled(!engine.headphonesMotionAvailable)
            if !engine.headphonesMotionAvailable {
                Text("Needs AirPods Pro, AirPods (3rd generation or later) or AirPods Max.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            if engine.headTracking {
                Button("Recenter: face forward, then tap") {
                    engine.recenterHead()
                }
            }
        } header: {
            Text("Head tracking (AirPods)")
        }
    }

    // MARK: - 5. AI vision

    private var aiVisionSection: some View {
        Section {
            Toggle("Dynamic AI context", isOn: $engine.aiContextEnabled)

            VStack(alignment: .leading, spacing: 4) {
                Text("Server URL")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .accessibilityHidden(true)
                HStack {
                    TextField("http://localhost:8787", text: $engine.contextServerURL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .keyboardType(.URL)
                        .font(.footnote.monospaced())
                        .accessibilityLabel("Server URL")
                    Button("Test") { engine.testContextServer() }
                        .buttonStyle(.borderless)
                        .accessibilityLabel("Test server connection")
                }
            }

            HStack(spacing: 6) {
                Circle()
                    .fill(engine.contextActive ? Color.green : Color.secondary.opacity(0.4))
                    .frame(width: 8, height: 8)
                    .accessibilityHidden(true)
                Text(engine.contextStatus)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
        } header: {
            Text("AI vision")
        } footer: {
            Text("Run the backend on a computer on the same Wi-Fi or hotspot, e.g. http://<host-ip>:8787.")
        }
    }

    // MARK: - 6. Developer

    private var developerSection: some View {
        Section {
            DisclosureGroup("Developer", isExpanded: $showDeveloper) {
                Text(floorStatusText)
                    .font(.footnote)
                    .foregroundStyle(.secondary)

                DeveloperPlayingTelemetryView(
                    hud: engine.hud,
                    quietFilter: engine.quietFilter,
                    soundStyle: engine.soundStyle
                )

                if !engine.verifierSummary.isEmpty {
                    Text(engine.verifierSummary)
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }

                developerAIInfo

                if !engine.lastDescriptionMeta.isEmpty {
                    Text("Last description: \(engine.lastDescriptionMeta)")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }

                Toggle("Widen L/R stereo", isOn: $engine.wideDirectionality)
                    .disabled(engine.headTracking)
                if engine.headTracking {
                    Text("Off while head tracking is on")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }

                if engine.headTracking {
                    Toggle("Flip head tracking direction", isOn: $engine.flipHeadYaw)
                }

                Toggle("Fast AI updates", isOn: $engine.aiFastMode)

                ForEach(CalloutKind.allCases) { kind in
                    Button {
                        engine.previewCallout(kind)
                    } label: {
                        HStack {
                            Text("Preview: \(kind.displayText(language: engine.calloutLanguage))")
                            Spacer()
                            Image(systemName: "speaker.wave.2")
                                .foregroundStyle(.secondary)
                                .accessibilityHidden(true)
                        }
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var developerAIInfo: some View {
        if !engine.contextScene.isEmpty {
            VStack(alignment: .leading, spacing: 4) {
                HStack {
                    Text(engine.contextScene)
                        .font(.subheadline.weight(.semibold))
                    if let mode = engine.contextMode {
                        Text(mode.rawValue.uppercased())
                            .font(.caption2.weight(.semibold))
                            .padding(.horizontal, 6)
                            .padding(.vertical, 2)
                            .background(modeColor(mode).opacity(0.18))
                            .foregroundStyle(modeColor(mode))
                            .clipShape(Capsule())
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

    // MARK: - Helpers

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
        case .quiet: return .blue
        case .normal: return .green
        case .alert: return .orange
        }
    }

    private func actionColor(_ action: CueAction) -> Color {
        switch action {
        case .boost, .blindspot: return .orange
        case .suppress: return .secondary
        case .normal: return .primary
        }
    }
}

/// Top-down radar alternative to the live camera view. Observes only CompassLiveHUD so
/// 15 Hz depth updates never invalidate ContentView's Form.
private struct RadarPanelView: View {
    @ObservedObject var hud: CompassLiveHUD

    var body: some View {
        VStack(spacing: 8) {
            SliceRadar(slices: hud.slices, playing: hud.playing)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            SliceNumbers(slices: hud.slices)
        }
        .padding(.vertical, 8)
        .padding(.horizontal, 6)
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
                context.stroke(ring, with: .color(.secondary.opacity(0.3)), lineWidth: 1)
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
                        context.fill(wedge, with: .color(Color.red.opacity(0.65)))
                    } else if let upD = slice.stepUpDistance {
                        var wedge = Path()
                        wedge.move(to: origin)
                        wedge.addLine(to: point(slice.centerAngle - halfWidth, min(upD, maxDistance)))
                        wedge.addLine(to: point(slice.centerAngle + halfWidth, min(upD, maxDistance)))
                        wedge.closeSubpath()
                        context.fill(wedge, with: .color(Color.yellow.opacity(0.65)))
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
            context.fill(you, with: .color(.blue))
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
        if distance < 1 { return .red }
        if distance < 2 { return .orange }
        return .green
    }
}
