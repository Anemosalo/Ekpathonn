import SwiftUI

/// "Ask Compass": hold to talk, release to send. A quick tap keeps the one-tap "What am I looking at?".
/// While an answer is playing, touching the button cuts it off (hold on to ask the next question straight away).
///
/// VoiceOver: double-tap starts listening, double-tap again sends. The two-finger double-tap (magic tap)
/// does the same from anywhere in the app (set on the root view in ContentView).
struct TalkButton: View {
    enum Style { case hero, overlay, row }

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
            .accessibilityValue(accessibilityValue)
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
        case .hero: heroContent
        case .overlay: overlayContent
        case .row: rowContent
        }
    }

    // Home screen: a large target over the lower part of the screen, findable by touch without aiming.
    private var heroContent: some View {
        let ready = !engine.isListening && !engine.isSpeakingDescription && !engine.isDescribing
        return VStack(spacing: 14) {
            ZStack {
                Circle()
                    .fill(ready ? Color.black : Color.white.opacity(0.16))
                    .frame(width: 84, height: 84)
                icon
                    .font(.system(size: 34, weight: .semibold))
                    .foregroundStyle(ready ? CompassStyle.accent : .white)
            }
            .scaleEffect(engine.isListening && pulse ? 1.08 : 1)
            VStack(spacing: 4) {
                Text(title)
                    .font(.title2.weight(.bold))
                if let sub = subtitle {
                    Text(sub)
                        .font(.body)
                        .opacity(0.65)
                        .multilineTextAlignment(.center)
                        .lineLimit(2)
                        .minimumScaleFactor(0.8)
                }
            }
        }
        .foregroundStyle(ready ? Color.black : Color.white)
        .padding(20)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background {
            let shape = RoundedRectangle(cornerRadius: 36, style: .continuous)
            if ready {
                shape.fill(Color.white)
            } else if engine.isListening {
                shape.fill(CompassStyle.drop)
            } else {
                shape.fill(.ultraThinMaterial)
                    .overlay(shape.strokeBorder(Color.white.opacity(0.14), lineWidth: 0.5))
            }
        }
        .overlay {
            if engine.isListening {
                RoundedRectangle(cornerRadius: 36, style: .continuous)
                    .strokeBorder(CompassStyle.drop.opacity(pulse ? 0.0 : 0.6), lineWidth: pulse ? 12 : 2)
                    .scaleEffect(pulse ? 1.04 : 1.0)
            }
        }
        .scaleEffect(pressed && !engine.isListening ? 0.98 : 1)
        .animation(engine.isListening ? .easeOut(duration: 1.0).repeatForever(autoreverses: false) : .default,
                   value: pulse)
        .animation(.spring(response: 0.25, dampingFraction: 0.8), value: pressed)
        .animation(.easeInOut(duration: 0.2), value: engine.isListening)
        .shadow(color: .black.opacity(0.35), radius: 20, y: 8)
    }

    // The one primary control on the home screen: big enough to find and hold with a thumb, without looking.
    private var overlayContent: some View {
        let ready = !engine.isListening && !engine.isSpeakingDescription && !engine.isDescribing
        return HStack(spacing: 14) {
            ZStack {
                Circle()
                    .fill(ready ? Color.black : Color.white.opacity(0.18))
                    .frame(width: 44, height: 44)
                icon
                    .font(.system(size: 18, weight: .semibold))
                    .foregroundStyle(ready ? CompassStyle.accent : .white)
            }
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(.headline)
                if let sub = subtitle {
                    Text(sub)
                        .font(.subheadline)
                        .opacity(0.65)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                }
            }
            Spacer(minLength: 0)
        }
        .foregroundStyle(ready ? Color.black : Color.white)
        .padding(.leading, 10)
        .padding(.trailing, 18)
        .frame(maxWidth: .infinity, minHeight: 68)
        .background {
            if ready {
                Capsule().fill(Color.white)
            } else if engine.isListening {
                Capsule().fill(CompassStyle.drop)
            } else {
                Capsule().fill(.ultraThinMaterial)
                    .overlay(Capsule().strokeBorder(Color.white.opacity(0.14), lineWidth: 0.5))
            }
        }
        .overlay {
            if engine.isListening {
                Capsule()
                    .strokeBorder(CompassStyle.drop.opacity(pulse ? 0.0 : 0.6), lineWidth: pulse ? 10 : 2)
                    .scaleEffect(pulse ? 1.06 : 1.0)
            }
        }
        .scaleEffect(pressed && !engine.isListening ? 0.97 : 1)
        .animation(engine.isListening ? .easeOut(duration: 1.0).repeatForever(autoreverses: false) : .default,
                   value: pulse)
        .animation(.spring(response: 0.25, dampingFraction: 0.8), value: pressed)
        .animation(.easeInOut(duration: 0.2), value: engine.isListening)
        .shadow(color: .black.opacity(0.35), radius: 18, y: 8)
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

    /// The last answer, so a VoiceOver user can hear it again without an extra element to swipe to.
    private var accessibilityValue: String {
        guard !engine.isListening, !engine.isDescribing, !engine.lastDescription.isEmpty else { return "" }
        return engine.lastDescription
    }

    private var accessibilityLabel: String {
        if engine.isListening { return greek ? "Σε ακούω. Πάτα δύο φορές για αποστολή." : "Listening. Double-tap to send." }
        if engine.isDescribing { return greek ? "Σκέφτομαι" : "Thinking" }
        if engine.isSpeakingDescription { return greek ? "Σταμάτα την απάντηση" : "Stop the answer" }
        return greek ? "Ρώτα το Compass" : "Ask Compass"
    }
}
