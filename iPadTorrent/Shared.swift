import Foundation

/// Data the app shares with its Home Screen widget through the App Group `group.<app bundle id>`.
struct WidgetItem: Codable, Identifiable {
    var id: String
    var title: String
    var detail: String
    var progress: Double
    var poster: String?
}

enum SharedStore {
    static var group: String {
        var identifier = Bundle.main.bundleIdentifier ?? "local.kamil.padtorrent"
        if identifier.hasSuffix(".activity") { identifier.removeLast(".activity".count) }
        return "group." + identifier
    }
    /// nil when the app was signed without the App Group.
    static var folder: URL? { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) }
    static func read() -> [WidgetItem] {
        guard let url = folder?.appending(path: "widget.json"), let data = try? Data(contentsOf: url) else { return [] }
        return (try? JSONDecoder().decode([WidgetItem].self, from: data)) ?? []
    }
    static func link(_ key: String) -> URL? {
        var parts = URLComponents()
        parts.scheme = "padtorrent"
        parts.host = "play"
        parts.queryItems = [URLQueryItem(name: "key", value: key)]
        return parts.url
    }
}
