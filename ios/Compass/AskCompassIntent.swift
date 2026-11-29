import AppIntents

/// "Ask Compass" without the screen: Siri ("Ask Compass"), the Shortcuts app, or Back Tap
/// (Settings → Accessibility → Touch → Back Tap → Double Tap → the "Ask Compass" shortcut).
/// Like the VoiceOver magic tap: the first trigger starts listening, the next one sends the question.
struct AskCompassIntent: AppIntent {
    static var title: LocalizedStringResource = "Ask Compass"
    static var description = IntentDescription("Start or send a spoken question to Compass about what is around you.")
    static var openAppWhenRun: Bool = true

    @MainActor
    func perform() async throws -> some IntentResult {
        if let engine = CompassEngine.current {
            engine.toggleTalk()
        } else {
            CompassEngine.pendingAsk = true
        }
        return .result()
    }
}

struct CompassShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: AskCompassIntent(),
            phrases: ["Ask \(.applicationName)", "Talk to \(.applicationName)"],
            shortTitle: "Ask Compass",
            systemImageName: "mic.fill"
        )
    }
}
