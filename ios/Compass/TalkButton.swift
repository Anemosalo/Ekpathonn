import SwiftUI

/// "Ask Compass": hold to talk, release to send. A quick tap keeps the one-tap "What am I looking at?".
/// While an answer is playing, touching the button cuts it off (hold on to ask the next question straight away).
///
/// VoiceOver: double-tap starts listening, double-tap again sends. The two-finger double-tap (magic tap)
/// does the same from anywhere in the app (set on the root view in ContentView).
struct TalkButton: View {
    enum Style { case overlay, row }

    @ObservedObject var engine: CompassEngine
    var style: Style = .overlay
    @State private var pressed = false
    @State private var pulse = false

    private var greek: Bool { engine.calloutLanguage == .greek }

    var body: some View {
        content
            .contentShape(Rectangle())
            .gesture(
                DragGesture(minimumDistance: 0)
                    .onChanged { _ in
                        guard !pressed else { return }
                        pressed = true
                        engine.talkPressBegan()
                    }
                    .onEnded { _ in
                        pressed = false
                        engine.talkPressEnded()
                    }
            )
            .accessibilityElement(children: .ignore)
            .accessibilityAddTraits(.isButton)
            .accessibilityLabel(accessibilityLabel)
            .accessibilityHint(greek
                ? "Πάτα δύο φορές για να μιλήσεις, και ξανά δύο φορές για να στείλεις την ερώτηση."
                : "Double-tap to speak, then double-tap again to send your question.")
            .accessibilityAction { engine.toggleTalk() }
            .onChange(of: engine.isListening) { listening in
                pulse = listening
            }
    }

    @ViewBuilder private var content: some View {
        switch style {
        case .overlay: overlayContent
        case .row: rowContent
        }
    }

    // Big capsule on the full-screen camera view: easy to find and hold with a thumb.
    private var overlayContent: some View {
        HStack(spacing: 10) {
            icon.font(.title3.weight(.bold))
            VStack(alignment: .leading, spacing: 1) {
                Text(title).font(.headline)
                if let sub = subtitle {
                    Text(sub).font(.caption).opacity(0.85)
                }
            }
            Spacer(minLength: 0)
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 18)
        .frame(maxWidth: .infinity, minHeight: 64)
        .background(tint.opacity(0.94))
        .overlay(Capsule().stroke(Color.white.opacity(engine.isListening ? 0.9 : 0.22),
                                  lineWidth: engine.isListening ? 3 : 1))
        .clipShape(Capsule())
        .scaleEffect(engine.isListening ? (pulse ? 1.03 : 0.99) : (pressed ? 0.97 : 1))
        .animation(engine.isListening ? .easeInOut(duration: 0.6).repeatForever(autoreverses: true) : .easeOut(duration: 0.15),
                   value: pulse)
        .animation(.easeOut(duration: 0.12), value: pressed)
        .shadow(radius: 4)
    }

    // Row in the settings form.
    private var rowContent: some View {
        HStack(spacing: 10) {
            icon
            VStack(alignment: .leading, spacing: 2) {
                Text(title).fontWeight(.semibold)
                if let sub = subtitle {
                    Text(sub).font(.caption).foregroundStyle(.secondary)
                }
            }
            Spacer()
            Text(engine.calloutLanguage.displayName)
                .font(.caption)
                .foregroundStyle(.secondary)
        }
        .foregroundStyle(engine.isListening || engine.isSpeakingDescription ? Color.red : Color.accentColor)
        .padding(.vertical, 6)
    }

    @ViewBuilder private var icon: some View {
        if engine.isDescribing {
            ProgressView().tint(style == .overlay ? .white : nil).accessibilityHidden(true)
        } else {
            Image(systemName: iconName).accessibilityHidden(true)
        }
    }

    private var iconName: String {
        if engine.isListening { return "waveform" }
        if engine.isSpeakingDescription { return "stop.fill" }
        return "mic.fill"
    }

    private var tint: Color {
        if engine.isListening { return .red }
        if engine.isSpeakingDescription { return Color(red: 0.55, green: 0.12, blue: 0.12) }
        return .blue
    }

    private var title: String {
        if engine.isListening { return greek ? "Σε ακούω…" : "Listening…" }
        if engine.isDescribing { return greek ? "Σκέφτομαι…" : "Thinking…" }
        if engine.isSpeakingDescription { return greek ? "Σταμάτα" : "Stop" }
        return greek ? "Ρώτα το Compass" : "Ask Compass"
    }

    private var subtitle: String? {
        if engine.isListening { return greek ? "Άφησε το κουμπί για να στείλεις" : "Let go to send" }
        if engine.isDescribing { return nil }
        if engine.isSpeakingDescription { return greek ? "ή κράτα και ρώτα ξανά" : "or hold to ask again" }
        return greek ? "Κράτα και μίλα · πάτα για «τι βλέπω»" : "Hold and speak · tap for “what’s ahead”"
    }

    private var accessibilityLabel: String {
        if engine.isListening { return greek ? "Σε ακούω. Πάτα δύο φορές για αποστολή." : "Listening. Double-tap to send." }
        if engine.isDescribing { return greek ? "Σκέφτομαι" : "Thinking" }
        if engine.isSpeakingDescription { return greek ? "Σταμάτα την απάντηση" : "Stop the answer" }
        return greek ? "Ρώτα το Compass" : "Ask Compass"
    }
}
