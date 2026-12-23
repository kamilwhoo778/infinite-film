import Foundation

/// Data the app shares with its Home Screen widget through an App Group.
/// The group is `group.<app bundle id>` or, after re-signing, one granted by the embedded provisioning profile.
struct WidgetItem: Codable, Identifiable {
    var id: String
    var title: String
    var detail: String
    var progress: Double
    var poster: String?
}

enum SharedStore {
    /// nil when the app was signed without any App Group.
    static let folder: URL? = {
        for group in candidates {
            guard let root = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) else { continue }
            // Other apps signed with the same certificate can use the same group, so keep our own folder.
            let folder = root.appending(path: "PadTorrent", directoryHint: .isDirectory)
            try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            if FileManager.default.fileExists(atPath: folder.path) { return folder }
        }
        return nil
    }()
    private static var candidates: [String] {
        var identifier = Bundle.main.bundleIdentifier ?? "local.kamil.padtorrent"
        if identifier.hasSuffix(".activity") { identifier.removeLast(".activity".count) }
        // The widget lives in PadTorrent.app/PlugIns/PadTorrentActivity.appex.
        let own = Bundle.main.bundleURL
        let places = own.pathExtension == "appex" ? [own.deletingLastPathComponent().deletingLastPathComponent(), own] : [own]
        for place in places {
            let granted = groups(in: place.appending(path: "embedded.mobileprovision"))
            if !granted.isEmpty { return ["group." + identifier] + granted }
        }
        return ["group." + identifier]
    }
    /// The profile is a signed envelope around a plain XML property list.
    private static func groups(in profile: URL) -> [String] {
        guard let data = try? Data(contentsOf: profile),
              let start = data.range(of: Data("<?xml".utf8)),
              let end = data.range(of: Data("</plist>".utf8), in: start.lowerBound..<data.endIndex),
              let root = try? PropertyListSerialization.propertyList(from: data.subdata(in: start.lowerBound..<end.upperBound), format: nil) as? [String: Any],
              let entitlements = root["Entitlements"] as? [String: Any] else { return [] }
        return (entitlements["com.apple.security.application-groups"] as? [String] ?? []).sorted()
    }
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
