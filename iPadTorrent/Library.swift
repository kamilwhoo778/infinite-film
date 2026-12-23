import SwiftUI
import CoreSpotlight
import CryptoKit
import WidgetKit

/// Title, year and episode read from a release-style file name.
struct ParsedTitle: Hashable {
    var title: String
    var year: Int?
    var season: Int?
    var episode: Int?

    init(_ raw: String, fallback: String? = nil) {
        var text = raw
        if videoExtensions.contains((raw as NSString).pathExtension.lowercased()) { text = (raw as NSString).deletingPathExtension }
        text = text.replacingOccurrences(of: "[._]+", with: " ", options: .regularExpression)
        text = text.replacingOccurrences(of: "^\\s*(\\[[^\\]]*\\]\\s*)+", with: "", options: .regularExpression)
        var cut = text.endIndex
        func numbers(_ pattern: String, last: Bool = false) -> (Range<String.Index>, [Int])? {
            guard let regex = try? NSRegularExpression(pattern: pattern, options: .caseInsensitive),
                  case let matches = regex.matches(in: text, range: NSRange(text.startIndex..., in: text)),
                  let match = last ? matches.last : matches.first,
                  let whole = Range(match.range, in: text) else { return nil }
            var values: [Int] = []
            for group in 1..<match.numberOfRanges {
                if let range = Range(match.range(at: group), in: text), let value = Int(text[range]) { values.append(value) }
            }
            return (whole, values)
        }
        if let (range, values) = numbers("\\bS(\\d{1,2})\\s?-?\\s?E(\\d{1,3})") ?? numbers("\\b(\\d{1,2})x(\\d{2,3})\\b"), values.count == 2 {
            season = values[0]
            episode = values[1]
            cut = min(cut, range.lowerBound)
        }
        if let (range, values) = numbers("(?<=\\S)\\s*[\\(\\[]?\\b((?:19|20)\\d{2})\\b(?!p)", last: true), let value = values.first {
            year = value
            cut = min(cut, range.lowerBound)
        }
        if let (range, _) = numbers("\\b(2160p|1080p|1080i|720p|576p|480p|4k|uhd|hdr10?|bluray|blu-ray|bdrip|brrip|web-?dl|webrip|hdtv|dvdrip|remux|x264|x265|h ?264|h ?265|hevc|xvid|cz dabing|sk dabing|cz tit|multi)\\b") {
            cut = min(cut, range.lowerBound)
        }
        let trim = CharacterSet.whitespaces.union(CharacterSet(charactersIn: "-([{"))
        var name = String(text[..<cut]).trimmingCharacters(in: trim)
        if name.isEmpty, let fallback {
            let parent = ParsedTitle(fallback)
            name = parent.title.replacingOccurrences(of: "\\s+(S\\d{1,2}|Season \\d+|Seria \\d+).*$", with: "", options: [.regularExpression, .caseInsensitive])
            if year == nil { year = parent.year }
        }
        title = name.isEmpty ? text.trimmingCharacters(in: .whitespaces) : name
    }
    var code: String? {
        guard let season, let episode else { return nil }
        return String(format: "S%02dE%02d", season, episode)
    }
    var display: String { code.map { title + " · " + $0 } ?? title }
}

struct MediaItem: Identifiable, Hashable {
    let id: String
    let transferID: String
    let index: Int
    let name: String
    let torrent: String
    let length: Int64
    let fraction: Double
    let complete: Bool
    let url: URL?
    let parsed: ParsedTitle

    init(id: String, transferID: String, index: Int, name: String, torrent: String, length: Int64, fraction: Double, complete: Bool, url: URL?) {
        self.id = id
        self.transferID = transferID
        self.index = index
        self.name = name
        self.torrent = torrent
        self.length = length
        self.fraction = fraction
        self.complete = complete
        self.url = url
        parsed = TitleCache.parse(name, torrent)
    }
    var isEpisode: Bool { parsed.episode != nil }
    var order: Int { (parsed.season ?? 0) * 1000 + (parsed.episode ?? 0) }
    var entryID: String {
        let base = parsed.title.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil)
        return isEpisode ? "tv:" + base : "film:" + base + ":" + String(parsed.year ?? 0)
    }
}
/// The library is rebuilt every second while torrents run, so parsed names are kept.
enum TitleCache {
    private static let lock = NSLock()
    nonisolated(unsafe) private static var values: [String: ParsedTitle] = [:]
    static func parse(_ name: String, _ torrent: String) -> ParsedTitle {
        lock.lock()
        defer { lock.unlock() }
        let key = name + "\n" + torrent
        if let value = values[key] { return value }
        if values.count > 5000 { values.removeAll() }
        let value = ParsedTitle(name, fallback: torrent)
        values[key] = value
        return value
    }
}

struct LibraryEntry: Identifiable, Hashable {
    let id: String
    let title: String
    let year: Int?
    let isShow: Bool
    var items: [MediaItem]
    var fraction: Double { items.isEmpty ? 0 : items.reduce(0.0) { $0 + $1.fraction } / Double(items.count) }

    static func group(_ media: [MediaItem]) -> [LibraryEntry] {
        var order: [String] = []
        var map: [String: LibraryEntry] = [:]
        for item in media {
            let key = item.entryID
            if map[key] == nil {
                order.append(key)
                map[key] = LibraryEntry(id: key, title: item.parsed.title, year: item.parsed.year, isShow: item.isEpisode, items: [])
            }
            map[key]?.items.append(item)
        }
        return order.compactMap { key in
            guard var entry = map[key] else { return nil }
            entry.items.sort { $0.order < $1.order }
            return entry
        }
    }
}

struct PlayItem: Identifiable, Equatable {
    let id: String
    let url: URL
    let title: String
    let transferID: String?
    let index: Int?
    let streaming: Bool
    init(id: String, url: URL, title: String, transferID: String?, index: Int?, streaming: Bool) {
        self.id = id
        self.url = url
        self.title = title
        self.transferID = transferID
        self.index = index
        self.streaming = streaming
    }
    init(_ item: MediaItem, url: URL, streaming: Bool) {
        self.init(id: item.id, url: url, title: item.parsed.display, transferID: item.transferID, index: item.index, streaming: streaming)
    }
}

// MARK: Watch progress

struct WatchEntry: Codable, Equatable {
    var position: Double
    var lengthMs: Int
    var updated: Date
    var finished: Bool { position > 0.93 }
}

/// Playback positions. Synced through iCloud when the app is signed with the key-value store entitlement.
@MainActor final class WatchStore: ObservableObject {
    static let shared = WatchStore()
    @Published private(set) var entries: [String: WatchEntry] = [:]
    private let cloudKey = "watch.v1"
    private var lastCloud = Date.distantPast
    private var file: URL { URL.applicationSupportDirectory.appending(path: "PadTorrent", directoryHint: .isDirectory).appending(path: "Watch.json") }

    private init() {
        if let data = try? Data(contentsOf: file), let saved = try? JSONDecoder().decode([String: WatchEntry].self, from: data) { entries = saved }
        NotificationCenter.default.addObserver(forName: NSUbiquitousKeyValueStore.didChangeExternallyNotification, object: nil, queue: .main) { _ in
            Task { @MainActor in WatchStore.shared.pull() }
        }
        NSUbiquitousKeyValueStore.default.synchronize()
        pull()
    }
    func entry(_ key: String) -> WatchEntry? { entries[key] }
    func save(_ key: String, position: Double, lengthMs: Int, flush: Bool) {
        guard position.isFinite else { return }
        entries[key] = WatchEntry(position: min(1, max(0, position)), lengthMs: lengthMs, updated: Date())
        store(cloud: flush || Date().timeIntervalSince(lastCloud) > 60)
    }
    func setWatched(_ key: String, _ watched: Bool) {
        entries[key] = WatchEntry(position: watched ? 1 : 0, lengthMs: entries[key]?.lengthMs ?? 0, updated: Date())
        store(cloud: true)
    }
    private func pull() {
        guard let data = NSUbiquitousKeyValueStore.default.data(forKey: cloudKey),
              let remote = try? JSONDecoder().decode([String: WatchEntry].self, from: data) else { return }
        var merged = entries
        for (key, value) in remote where value.updated > (merged[key]?.updated ?? .distantPast) { merged[key] = value }
        if merged != entries {
            entries = merged
            store(cloud: false)
        }
    }
    private func store(cloud: Bool) {
        try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? JSONEncoder().encode(entries).write(to: file, options: .atomic)
        guard cloud else { return }
        lastCloud = Date()
        var recent: [String: WatchEntry] = [:]
        for (key, value) in entries.sorted(by: { $0.value.updated > $1.value.updated }).prefix(400) { recent[key] = value }
        if let data = try? JSONEncoder().encode(recent) { NSUbiquitousKeyValueStore.default.set(data, forKey: cloudKey) }
    }
}

// MARK: Posters and descriptions

struct MediaInfo: Codable, Equatable {
    var title: String
    var overview: String
    var year: String
    var rating: Double?
    var genres: [String]
    var hasPoster: Bool
    var source: String
    var checked: Date
}

@MainActor final class MetaStore: ObservableObject {
    static let shared = MetaStore()
    @Published private(set) var info: [String: MediaInfo] = [:]
    private var running = Set<String>()
    private let images = NSCache<NSString, UIImage>()
    private var folder: URL { URL.cachesDirectory.appending(path: "Posters", directoryHint: .isDirectory) }
    private var file: URL { folder.appending(path: "info.json") }

    private init() {
        if let data = try? Data(contentsOf: file), let saved = try? JSONDecoder().decode([String: MediaInfo].self, from: data) { info = saved }
    }
    nonisolated static func fileName(_ key: String) -> String {
        SHA256.hash(data: Data(key.utf8)).prefix(12).map { String(format: "%02x", $0) }.joined() + ".jpg"
    }
    func posterURL(_ key: String) -> URL { folder.appending(path: Self.fileName(key)) }
    func poster(_ key: String) -> UIImage? {
        if let image = images.object(forKey: key as NSString) { return image }
        guard info[key]?.hasPoster == true, let image = UIImage(contentsOfFile: posterURL(key).path) else { return nil }
        images.setObject(image, forKey: key as NSString)
        return image
    }
    func reset() {
        info.removeAll()
        images.removeAllObjects()
        try? FileManager.default.removeItem(at: folder)
    }

    func load(_ entry: LibraryEntry, local: URL?) {
        let key = entry.id
        let defaults = UserDefaults.standard
        let online = defaults.object(forKey: "padtorrent.metadata") as? Bool ?? true
        if let known = info[key] {
            if known.hasPoster { return }
            if Date().timeIntervalSince(known.checked) < 21_600 && local == nil { return }
            if known.source == "none+frame" { return }
        }
        guard !running.contains(key) else { return }
        running.insert(key)
        let tmdb = (defaults.string(forKey: "padtorrent.tmdb") ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let folder = folder
        let target = posterURL(key)
        Task {
            var found: (MediaInfo, URL?)?
            if online { found = await MetaLookup.find(entry, tmdb: tmdb) }
            var value = found?.0 ?? MediaInfo(title: entry.title, overview: "", year: entry.year.map(String.init) ?? "", rating: nil, genres: [], hasPoster: false, source: "none", checked: Date())
            try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            if let link = found?.1, let (data, _) = try? await URLSession.shared.data(from: link), UIImage(data: data) != nil {
                value.hasPoster = (try? data.write(to: target, options: .atomic)) != nil
            }
            if !value.hasPoster, let local {
                if let frame = await FrameGrabber.grab(local), let data = frame.jpegData(compressionQuality: 0.8) {
                    value.hasPoster = (try? data.write(to: target, options: .atomic)) != nil
                }
                if !value.hasPoster { value.source = "none+frame" }
            }
            running.remove(key)
            info[key] = value
            try? JSONEncoder().encode(info).write(to: file, options: .atomic)
        }
    }
}

/// TMDB when the user adds a key, otherwise TVmaze for shows and the iTunes catalogue for films.
enum MetaLookup {
    static func find(_ entry: LibraryEntry, tmdb: String) async -> (MediaInfo, URL?)? {
        if !tmdb.isEmpty, let value = await fromTMDB(entry, key: tmdb) { return value }
        return entry.isShow ? await fromTVmaze(entry) : await fromITunes(entry)
    }
    private static func json(_ request: URLRequest) async -> Any? {
        var request = request
        request.timeoutInterval = 15
        guard let (data, response) = try? await URLSession.shared.data(for: request),
              (response as? HTTPURLResponse)?.statusCode == 200 else { return nil }
        return try? JSONSerialization.jsonObject(with: data)
    }
    private static func link(_ base: String, _ query: [String: String]) -> URL? {
        var parts = URLComponents(string: base)
        parts?.queryItems = query.map { URLQueryItem(name: $0.key, value: $0.value) }
        return parts?.url
    }
    private static func same(_ a: String, _ b: String) -> Bool {
        func plain(_ s: String) -> String {
            s.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil).filter { $0.isLetter || $0.isNumber }
        }
        return plain(a) == plain(b)
    }
    private static func fromTMDB(_ entry: LibraryEntry, key: String) async -> (MediaInfo, URL?)? {
        var query = ["query": entry.title, "language": Locale.preferredLanguages.first ?? "sk-SK"]
        if let year = entry.year { query[entry.isShow ? "first_air_date_year" : "year"] = String(year) }
        if !key.hasPrefix("ey") { query["api_key"] = key }
        guard let url = link("https://api.themoviedb.org/3/search/" + (entry.isShow ? "tv" : "movie"), query) else { return nil }
        var request = URLRequest(url: url)
        if key.hasPrefix("ey") { request.setValue("Bearer " + key, forHTTPHeaderField: "Authorization") }
        guard let root = await json(request) as? [String: Any], let hit = (root["results"] as? [[String: Any]])?.first else { return nil }
        let date = (hit["release_date"] as? String) ?? (hit["first_air_date"] as? String) ?? ""
        let poster = (hit["poster_path"] as? String).flatMap { URL(string: "https://image.tmdb.org/t/p/w500" + $0) }
        let value = MediaInfo(title: (hit["title"] as? String) ?? (hit["name"] as? String) ?? entry.title,
                              overview: hit["overview"] as? String ?? "", year: String(date.prefix(4)),
                              rating: hit["vote_average"] as? Double, genres: [], hasPoster: false, source: "TMDB", checked: Date())
        return (value, poster)
    }
    private static func fromTVmaze(_ entry: LibraryEntry) async -> (MediaInfo, URL?)? {
        guard let url = link("https://api.tvmaze.com/singlesearch/shows", ["q": entry.title]),
              let hit = await json(URLRequest(url: url)) as? [String: Any] else { return nil }
        let summary = (hit["summary"] as? String ?? "").replacingOccurrences(of: "<[^>]+>", with: "", options: .regularExpression)
        let image = hit["image"] as? [String: Any]
        let poster = ((image?["original"] as? String) ?? (image?["medium"] as? String)).flatMap { URL(string: $0) }
        let rating = (hit["rating"] as? [String: Any])?["average"] as? Double
        let value = MediaInfo(title: hit["name"] as? String ?? entry.title, overview: summary,
                              year: String((hit["premiered"] as? String ?? "").prefix(4)), rating: rating,
                              genres: hit["genres"] as? [String] ?? [], hasPoster: false, source: "TVmaze", checked: Date())
        return (value, poster)
    }
    private static func fromITunes(_ entry: LibraryEntry) async -> (MediaInfo, URL?)? {
        guard let url = link("https://itunes.apple.com/search", ["term": entry.title, "media": "movie", "entity": "movie", "limit": "15"]),
              let root = await json(URLRequest(url: url)) as? [String: Any], let hits = root["results"] as? [[String: Any]] else { return nil }
        let matches = hits.filter { same($0["trackName"] as? String ?? "", entry.title) }
        func year(_ hit: [String: Any]) -> Int { Int((hit["releaseDate"] as? String ?? "").prefix(4)) ?? 0 }
        var hit = matches.first
        if let wanted = entry.year { hit = matches.first { abs(year($0) - wanted) <= 1 } }
        guard let hit else { return nil }
        let art = (hit["artworkUrl100"] as? String)?.replacingOccurrences(of: "100x100bb", with: "600x900bb")
        let value = MediaInfo(title: hit["trackName"] as? String ?? entry.title, overview: hit["longDescription"] as? String ?? "",
                              year: String(year(hit)), rating: nil, genres: [hit["primaryGenreName"] as? String].compactMap { $0 },
                              hasPoster: false, source: "iTunes", checked: Date())
        return (value, art.flatMap { URL(string: $0) })
    }
}

/// One frame of a finished video, used when no poster is found.
final class FrameGrabber: NSObject, VLCMediaThumbnailerDelegate {
    private var continuation: CheckedContinuation<UIImage?, Never>?
    private var thumbnailer: VLCMediaThumbnailer?
    private var keep: FrameGrabber?

    @MainActor static func grab(_ url: URL) async -> UIImage? {
        await withCheckedContinuation { continuation in
            let grabber = FrameGrabber()
            grabber.continuation = continuation
            grabber.keep = grabber
            let tool = VLCMediaThumbnailer(media: VLCMedia(url: url), andDelegate: grabber)
            tool.thumbnailWidth = 480
            tool.thumbnailHeight = 270
            tool.snapshotPosition = 0.2
            grabber.thumbnailer = tool
            tool.fetchThumbnail()
        }
    }
    private func finish(_ image: UIImage?) {
        DispatchQueue.main.async {
            self.continuation?.resume(returning: image)
            self.continuation = nil
            self.thumbnailer = nil
            self.keep = nil
        }
    }
    func mediaThumbnailerDidTimeOut(_ mediaThumbnailer: VLCMediaThumbnailer) { finish(nil) }
    func mediaThumbnailer(_ mediaThumbnailer: VLCMediaThumbnailer, didFinishThumbnail thumbnail: CGImage) { finish(UIImage(cgImage: thumbnail)) }
}

// MARK: Spotlight and widget

@MainActor enum LibraryIndex {
    private static var lastIndexed: [String] = []
    private static var lastWidget: Data?
    static func update(_ model: DownloadModel) {
        let entries = LibraryEntry.group(model.media)
        let stamp = entries.map { $0.id + (MetaStore.shared.info[$0.id]?.title ?? "") }
        if stamp != lastIndexed {
            lastIndexed = stamp
            let items = entries.map { entry -> CSSearchableItem in
                let info = MetaStore.shared.info[entry.id]
                let set = CSSearchableItemAttributeSet(contentType: .movie)
                set.title = info?.title ?? entry.title
                set.contentDescription = info?.overview
                if info?.hasPoster == true { set.thumbnailURL = MetaStore.shared.posterURL(entry.id) }
                return CSSearchableItem(uniqueIdentifier: entry.id, domainIdentifier: "library", attributeSet: set)
            }
            CSSearchableIndex.default().deleteSearchableItems(withDomainIdentifiers: ["library"]) { _ in
                CSSearchableIndex.default().indexSearchableItems(items)
            }
        }
        guard let folder = SharedStore.folder else { return }
        var list: [WidgetItem] = []
        for (item, watch) in model.continueWatching.prefix(4) {
            let key = item.entryID
            var poster: String?
            if MetaStore.shared.info[key]?.hasPoster == true {
                poster = MetaStore.fileName(key)
                let target = folder.appending(path: MetaStore.fileName(key))
                if !FileManager.default.fileExists(atPath: target.path), let image = MetaStore.shared.poster(key) {
                    let small = image.preparingThumbnail(of: CGSize(width: 300, height: 300 * image.size.height / max(1, image.size.width)))
                    try? small?.jpegData(compressionQuality: 0.8)?.write(to: target)
                }
            }
            let percent = (watch.position * 50).rounded() / 50
            list.append(WidgetItem(id: item.id, title: MetaStore.shared.info[key]?.title ?? item.parsed.title, detail: item.parsed.code ?? "", progress: percent, poster: poster))
        }
        guard let data = try? JSONEncoder().encode(list), data != lastWidget else { return }
        lastWidget = data
        try? data.write(to: folder.appending(path: "widget.json"), options: .atomic)
        WidgetCenter.shared.reloadTimelines(ofKind: "ContinueWatching")
    }
}

// MARK: Views

struct PosterImage: View {
    let entryID: String
    let title: String
    var ratio: CGFloat = 2 / 3
    @ObservedObject private var meta = MetaStore.shared
    var body: some View {
        Color(.secondarySystemBackground)
            .aspectRatio(ratio, contentMode: .fit)
            .overlay {
                if let image = meta.poster(entryID) {
                    Image(uiImage: image).resizable().scaledToFill()
                } else {
                    VStack(spacing: 10) {
                        Image(systemName: "film").font(.largeTitle).foregroundStyle(.tertiary)
                        Text(title).font(.caption.weight(.medium)).multilineTextAlignment(.center).lineLimit(3).foregroundStyle(.secondary)
                    }.padding(12)
                }
            }
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .accessibilityHidden(true)
    }
}

struct LibraryScreen: View {
    @ObservedObject var model: DownloadModel
    @Binding var path: [String]
    let openVideo: () -> Void
    @ObservedObject private var watch = WatchStore.shared
    @ObservedObject private var meta = MetaStore.shared
    @State private var search = ""
    private let columns = [GridItem(.adaptive(minimum: 140, maximum: 200), spacing: 20, alignment: .top)]

    private func matching(_ entries: [LibraryEntry]) -> [LibraryEntry] {
        let query = search.trimmingCharacters(in: .whitespaces)
        if query.isEmpty { return entries }
        return entries.filter { $0.title.localizedStandardContains(query) || (meta.info[$0.id]?.title ?? "").localizedStandardContains(query) }
    }
    var body: some View {
        let all = LibraryEntry.group(model.media)
        let entries = matching(all)
        let films = entries.filter { !$0.isShow }
        let shows = entries.filter(\.isShow)
        let resume = search.isEmpty ? model.continueWatching : []
        NavigationStack(path: $path) {
            ScrollView {
                VStack(alignment: .leading, spacing: 32) {
                    if !resume.isEmpty {
                        header("Continue watching")
                        ScrollView(.horizontal, showsIndicators: false) {
                            LazyHStack(spacing: 16) {
                                ForEach(resume.prefix(12), id: \.0.id) { item, entry in resumeCard(item, entry) }
                            }.padding(.horizontal, 24)
                        }.padding(.top, -18)
                    }
                    if !films.isEmpty { header("Films"); grid(films) }
                    if !shows.isEmpty { header("Shows"); grid(shows) }
                }.padding(.vertical, 16)
            }
            .overlay {
                if all.isEmpty {
                    ContentUnavailableView("Your library is empty", systemImage: "film.stack", description: Text("Add a torrent in Downloads. Its videos appear here right away and you can watch them while they download."))
                } else if entries.isEmpty {
                    ContentUnavailableView.search(text: search)
                }
            }
            .navigationTitle("Library")
            .searchable(text: $search, prompt: "Films and shows")
            .toolbar { Button("Open video", systemImage: "folder", action: openVideo).keyboardShortcut("o") }
            .navigationDestination(for: String.self) { id in EntryScreen(id: id, model: model) }
        }
        .task(id: all.map { $0.id + String($0.items.contains(where: \.complete)) }) {
            for entry in all {
                var local: URL?
                if let item = entry.items.first(where: \.complete), let job = model.jobs.first(where: { $0.id == item.transferID }) {
                    let file = job.files?.first { $0.Index == item.index }
                    local = item.url ?? file.flatMap { model.location(job, $0) }
                }
                meta.load(entry, local: local)
            }
        }
        .task(id: meta.info) { LibraryIndex.update(model) }
        .onChange(of: model.playing) { _, now in if now == nil { LibraryIndex.update(model) } }
    }
    private func header(_ title: LocalizedStringKey) -> some View {
        Text(title).font(.title2.bold()).padding(.horizontal, 24).accessibilityAddTraits(.isHeader)
    }
    private func grid(_ entries: [LibraryEntry]) -> some View {
        LazyVGrid(columns: columns, alignment: .leading, spacing: 24) {
            ForEach(entries) { entry in
                NavigationLink(value: entry.id) { PosterCard(entry: entry) }.buttonStyle(.plain).hoverEffect(.lift)
            }
        }.padding(.horizontal, 24).padding(.top, -18)
    }
    private func resumeCard(_ item: MediaItem, _ entry: WatchEntry) -> some View {
        let title = meta.info[item.entryID]?.title ?? item.parsed.title
        let left = max(1, Int(Double(entry.lengthMs) * (1 - entry.position) / 60_000))
        return Button { model.play(item) } label: {
            VStack(alignment: .leading, spacing: 8) {
                PosterImage(entryID: item.entryID, title: title, ratio: 16 / 9)
                    .overlay { Image(systemName: "play.fill").font(.title2).foregroundStyle(.white).padding(14).background(.black.opacity(0.45), in: Circle()) }
                    .overlay(alignment: .bottom) { ProgressView(value: entry.position).tint(.teal).padding(10) }
                Text(title).font(.subheadline.weight(.semibold)).lineLimit(1)
                HStack(spacing: 6) {
                    if let code = item.parsed.code { Text(code) }
                    Text("\(left) min left")
                }.font(.caption).foregroundStyle(.secondary)
            }.frame(width: 260)
        }
        .buttonStyle(.plain).hoverEffect(.lift)
        .contextMenu {
            Button("Mark as watched", systemImage: "checkmark.circle") { watch.setWatched(item.id, true) }
            Button("Remove from Continue watching", systemImage: "xmark") { watch.setWatched(item.id, false) }
        }
    }
}

private struct PosterCard: View {
    let entry: LibraryEntry
    @ObservedObject private var meta = MetaStore.shared
    @ObservedObject private var watch = WatchStore.shared
    var body: some View {
        let info = meta.info[entry.id]
        VStack(alignment: .leading, spacing: 8) {
            PosterImage(entryID: entry.id, title: entry.title)
                .overlay(alignment: .topTrailing) {
                    if entry.items.allSatisfy({ watch.entry($0.id)?.finished == true }) {
                        Image(systemName: "checkmark.circle.fill").font(.title3).foregroundStyle(.white, .teal).padding(8)
                    }
                }
            Text(info?.title ?? entry.title).font(.subheadline.weight(.semibold)).lineLimit(1)
            if entry.fraction < 1 {
                Label("\(Int(entry.fraction * 100))%", systemImage: "arrow.down").font(.caption.monospacedDigit()).foregroundStyle(.teal)
            } else if entry.isShow {
                Text("\(entry.items.count) episodes").font(.caption).foregroundStyle(.secondary)
            } else {
                Text(info?.year ?? entry.year.map(String.init) ?? " ").font(.caption).foregroundStyle(.secondary)
            }
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

private struct EntryScreen: View {
    let id: String
    @ObservedObject var model: DownloadModel
    @ObservedObject private var meta = MetaStore.shared
    @ObservedObject private var watch = WatchStore.shared

    private func target(_ entry: LibraryEntry) -> MediaItem? {
        var latest: (MediaItem, Date)?
        for item in entry.items {
            if let seen = watch.entry(item.id), seen.position > 0.005, seen.updated > (latest?.1 ?? .distantPast) { latest = (item, seen.updated) }
        }
        if let latest {
            if watch.entry(latest.0.id)?.finished != true { return latest.0 }
            if let next = entry.items.first(where: { $0.order > latest.0.order }) { return next }
        }
        return entry.isShow ? entry.items.first : entry.items.max { $0.length < $1.length }
    }
    var body: some View {
        if let entry = LibraryEntry.group(model.media).first(where: { $0.id == id }) {
            let info = meta.info[id]
            ScrollView {
                VStack(alignment: .leading, spacing: 28) {
                    HStack(alignment: .top, spacing: 28) {
                        PosterImage(entryID: id, title: entry.title).frame(width: 200)
                        VStack(alignment: .leading, spacing: 14) {
                            Text(info?.title ?? entry.title).font(.largeTitle.bold()).fixedSize(horizontal: false, vertical: true)
                            facts(entry, info)
                            if let item = target(entry) { playButton(item) }
                            if let text = info?.overview, !text.isEmpty { Text(text).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true) }
                        }.frame(maxWidth: 720, alignment: .leading)
                    }
                    if entry.isShow || entry.items.count > 1 { episodes(entry) }
                }.padding(24).frame(maxWidth: .infinity, alignment: .leading)
            }
            .background {
                if let image = meta.poster(id) {
                    Color.clear.overlay { Image(uiImage: image).resizable().scaledToFill().blur(radius: 70).opacity(0.28) }.clipped().ignoresSafeArea()
                }
            }
            .navigationBarTitleDisplayMode(.inline)
        } else {
            ContentUnavailableView("No longer in the library", systemImage: "film")
        }
    }
    private func facts(_ entry: LibraryEntry, _ info: MediaInfo?) -> some View {
        var parts: [String] = []
        if let year = info?.year, !year.isEmpty, year != "0" { parts.append(year) } else if let year = entry.year { parts.append(String(year)) }
        if let genres = info?.genres.prefix(3), !genres.isEmpty { parts.append(genres.joined(separator: ", ")) }
        parts.append(bytes(Double(entry.items.reduce(Int64(0)) { $0 + $1.length })))
        return HStack(spacing: 12) {
            if let rating = info?.rating, rating > 0 { Label(String(format: "%.1f", rating), systemImage: "star.fill").foregroundStyle(.yellow) }
            Text(parts.joined(separator: " · ")).foregroundStyle(.secondary)
        }.font(.subheadline)
    }
    private func playButton(_ item: MediaItem) -> some View {
        let seen = watch.entry(item.id)
        let resuming = (seen?.position ?? 0) > 0.005 && seen?.finished != true
        return HStack(spacing: 14) {
            Button { model.play(item) } label: {
                Label(resuming ? "Resume" : item.complete ? "Play" : "Watch now", systemImage: "play.fill").font(.headline).padding(.horizontal, 12).padding(.vertical, 4)
            }.buttonStyle(.borderedProminent).keyboardShortcut(.defaultAction)
            if let code = item.parsed.code { Text(code).foregroundStyle(.secondary) }
            if !item.complete { Text("\(Int(item.fraction * 100))% downloaded").font(.callout.monospacedDigit()).foregroundStyle(.secondary) }
        }
    }
    private func episodes(_ entry: LibraryEntry) -> some View {
        let seasons = Dictionary(grouping: entry.items) { $0.parsed.season ?? 0 }
        return VStack(alignment: .leading, spacing: 20) {
            ForEach(seasons.keys.sorted(), id: \.self) { season in
                if season > 0 { Text("Season \(season)").font(.title3.bold()).accessibilityAddTraits(.isHeader) }
                VStack(spacing: 0) {
                    ForEach(seasons[season] ?? []) { item in
                        episodeRow(item)
                        Divider()
                    }
                }
            }
        }
    }
    private func episodeRow(_ item: MediaItem) -> some View {
        let seen = watch.entry(item.id)
        let done = seen?.finished == true
        return Button { model.play(item) } label: {
            HStack(spacing: 16) {
                Image(systemName: done ? "checkmark.circle.fill" : "play.circle").font(.title2).foregroundStyle(.teal)
                VStack(alignment: .leading, spacing: 5) {
                    if let number = item.parsed.episode { Text("Episode \(number)").font(.body.weight(.medium)) } else { Text(item.name).lineLimit(2) }
                    if let seen, !done, seen.position > 0.005 { ProgressView(value: seen.position).tint(.teal).frame(maxWidth: 220) }
                }
                Spacer()
                Text(item.complete ? bytes(Double(item.length)) : "\(Int(item.fraction * 100))%").font(.caption.monospacedDigit()).foregroundStyle(.secondary)
            }.padding(.vertical, 12).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .contextMenu {
            Button(done ? "Mark as unwatched" : "Mark as watched", systemImage: done ? "circle" : "checkmark.circle") { watch.setWatched(item.id, !done) }
        }
    }
}
