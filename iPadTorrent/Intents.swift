import AppIntents

struct ContinueWatchingIntent: AppIntent {
    static let title: LocalizedStringResource = "Continue watching"
    static let description = IntentDescription("Opens the last film or episode where you stopped.")
    static let openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
        let model = DownloadModel.shared
        model.run()
        guard let item = model.continueWatching.first?.0 else { return .result(dialog: "Nothing in progress") }
        model.play(item)
        return .result(dialog: "Playing \(item.parsed.display)")
    }
}

struct AddMagnetIntent: AppIntent {
    static let title: LocalizedStringResource = "Add magnet link"
    static let description = IntentDescription("Adds a magnet link to PadTorrent.")
    static let openAppWhenRun = true
    @Parameter(title: "Magnet link") var link: String
    @MainActor func perform() async throws -> some IntentResult {
        let model = DownloadModel.shared
        model.run()
        model.addMagnet(link)
        return .result()
    }
}

struct DownloadStatusIntent: AppIntent {
    static let title: LocalizedStringResource = "Download status"
    static let description = IntentDescription("Tells you how the downloads are going.")
    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
        let model = DownloadModel.shared
        model.run()
        let active = model.jobs.filter { $0.snapshot.downloading || $0.snapshot.Phase == "queued" }
        guard let first = active.first else { return .result(dialog: "No active downloads") }
        let percent = Int(first.snapshot.progress * 100)
        return .result(dialog: "\(active.count) active. \(first.title): \(percent)%")
    }
}

struct PadTorrentShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: ContinueWatchingIntent(), phrases: ["Continue watching in \(.applicationName)"], shortTitle: "Continue watching", systemImageName: "play.fill")
        AppShortcut(intent: DownloadStatusIntent(), phrases: ["Download status in \(.applicationName)"], shortTitle: "Download status", systemImageName: "arrow.down.circle")
        AppShortcut(intent: AddMagnetIntent(), phrases: ["Add a magnet link to \(.applicationName)"], shortTitle: "Add magnet link", systemImageName: "link")
    }
}
