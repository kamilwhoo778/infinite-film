import SwiftUI

struct EpisodeInfo: Codable, Equatable {
    var name: String
    var image: String?
    var summary: String
}

/// Episode names and pictures. Pictures come from TVmaze, or from the video itself once it is downloaded.
@MainActor final class EpisodeStore: ObservableObject {
    static let shared = EpisodeStore()
    /// Show id -> season * 1000 + episode -> details.
    @Published private(set) var shows: [String: [Int: EpisodeInfo]] = [:]
    @Published private(set) var images: [String: UIImage] = [:]
    private var failedFrames = Set<String>()
    private var folder: URL { URL.cachesDirectory.appending(path: "Episodes", directoryHint: .isDirectory) }

    func info(_ item: MediaItem) -> EpisodeInfo? { shows[item.entryID]?[item.order] }

    func load(_ entry: LibraryEntry, model: DownloadModel) async {
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let online = UserDefaults.standard.object(forKey: "padtorrent.metadata") as? Bool ?? true
        if entry.isShow && shows[entry.id] == nil {
            let file = folder.appending(path: MetaStore.fileName(entry.id) + ".json")
            let age = (try? file.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate).map { Date().timeIntervalSince($0) } ?? .infinity
            let saved = (try? Data(contentsOf: file)).flatMap { try? JSONDecoder().decode([Int: EpisodeInfo].self, from: $0) }
            if let saved { shows[entry.id] = saved }
            if online, saved == nil || age > 86_400, let fresh = await Self.fetch(entry.title) {
                shows[entry.id] = fresh
                try? JSONEncoder().encode(fresh).write(to: file, options: .atomic)
            }
        }
        for item in entry.items where images[item.id] == nil {
            if Task.isCancelled { return }
            let file = folder.appending(path: MetaStore.fileName("episode:" + item.id))
            if let image = UIImage(contentsOfFile: file.path) {
                images[item.id] = image
                continue
            }
            var picture: UIImage?
            if online, let text = info(item)?.image, let link = URL(string: text), let (data, _) = try? await URLSession.shared.data(from: link) {
                picture = UIImage(data: data)
            }
            if picture == nil, !failedFrames.contains(item.id), let local = model.localURL(item) {
                picture = await FrameGrabber.grab(local)
                if picture == nil { failedFrames.insert(item.id) }
            }
            guard let picture else { continue }
            images[item.id] = picture
            try? picture.jpegData(compressionQuality: 0.8)?.write(to: file, options: .atomic)
        }
    }
    func reset() {
        shows.removeAll()
        images.removeAll()
        failedFrames.removeAll()
        try? FileManager.default.removeItem(at: folder)
    }

    private static func fetch(_ title: String) async -> [Int: EpisodeInfo]? {
        var parts = URLComponents(string: "https://api.tvmaze.com/singlesearch/shows")!
        parts.queryItems = [URLQueryItem(name: "q", value: title), URLQueryItem(name: "embed", value: "episodes")]
        guard let url = parts.url, let (data, response) = try? await URLSession.shared.data(from: url),
              (response as? HTTPURLResponse)?.statusCode == 200,
              let root = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              let embedded = root["_embedded"] as? [String: Any], let rows = embedded["episodes"] as? [[String: Any]] else { return nil }
        var map: [Int: EpisodeInfo] = [:]
        for row in rows {
            guard let season = row["season"] as? Int, let number = row["number"] as? Int else { continue }
            let picture = row["image"] as? [String: Any]
            let summary = (row["summary"] as? String ?? "").replacingOccurrences(of: "<[^>]+>", with: "", options: .regularExpression)
            map[season * 1000 + number] = EpisodeInfo(name: row["name"] as? String ?? "", image: picture?["medium"] as? String, summary: summary)
        }
        return map
    }
}

struct EpisodeRow: View {
    let item: MediaItem
    let play: () -> Void
    @ObservedObject private var store = EpisodeStore.shared
    @ObservedObject private var watch = WatchStore.shared
    var body: some View {
        let seen = watch.entry(item.id)
        let done = seen?.finished == true
        let info = store.info(item)
        Button(action: play) {
            HStack(alignment: .center, spacing: 18) {
                thumbnail(done: done, position: done ? nil : seen?.position)
                VStack(alignment: .leading, spacing: 5) {
                    title(info).font(.body.weight(.semibold)).lineLimit(2)
                    if let text = info?.summary, !text.isEmpty { Text(text).font(.subheadline).foregroundStyle(.secondary).lineLimit(2) }
                    Text(item.complete ? bytes(Double(item.length)) : "\(Int(item.fraction * 100))%").font(.caption.monospacedDigit()).foregroundStyle(item.complete ? Color.secondary : Color.teal)
                }
                Spacer(minLength: 0)
            }.padding(.vertical, 12).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .contextMenu {
            Button(done ? "Mark as unwatched" : "Mark as watched", systemImage: done ? "circle" : "checkmark.circle") { watch.setWatched(item.id, !done) }
        }
    }
    private func title(_ info: EpisodeInfo?) -> Text {
        guard let number = item.parsed.episode else { return Text(verbatim: item.name) }
        if let name = info?.name, !name.isEmpty { return Text(verbatim: "\(number). \(name)") }
        return Text("Episode \(number)")
    }
    private func thumbnail(done: Bool, position: Double?) -> some View {
        Color(.secondarySystemBackground)
            .frame(width: 176, height: 99)
            .overlay {
                if let image = store.images[item.id] { Image(uiImage: image).resizable().scaledToFill() }
                else { Image(systemName: "film").font(.title2).foregroundStyle(.tertiary) }
            }
            .overlay { Image(systemName: "play.fill").font(.callout).foregroundStyle(.white).padding(10).background(.black.opacity(0.45), in: Circle()) }
            .overlay(alignment: .bottom) {
                if let position, position > 0.005 { ProgressView(value: position).tint(.teal).padding(8) }
            }
            .overlay(alignment: .topTrailing) {
                if done { Image(systemName: "checkmark.circle.fill").foregroundStyle(.white, .teal).padding(6).accessibilityLabel("Finished") }
            }
            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
    }
}
