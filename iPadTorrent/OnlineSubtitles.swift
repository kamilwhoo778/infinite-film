import SwiftUI
import AVKit

struct SubtitleHit: Identifiable {
    let id: Int
    let name: String
    let language: String
    let downloads: Int
    let exact: Bool
}

/// OpenSubtitles.com. Needs the user's own free API key.
enum OpenSubtitles {
    struct Failure: LocalizedError { let text: String; var errorDescription: String? { text } }
    static var key: String { (UserDefaults.standard.string(forKey: "padtorrent.opensubtitles") ?? "").trimmingCharacters(in: .whitespacesAndNewlines) }
    private static func call(_ request: URLRequest) async throws -> [String: Any] {
        var request = request
        request.timeoutInterval = 20
        request.setValue(key, forHTTPHeaderField: "Api-Key")
        request.setValue("PadTorrent v0.5.0", forHTTPHeaderField: "User-Agent")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        let (data, response) = try await URLSession.shared.data(for: request)
        let root = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        let code = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard code == 200 else {
            let text = (root["message"] as? String) ?? ((root["errors"] as? [String])?.first) ?? "HTTP \(code)"
            throw Failure(text: "OpenSubtitles: " + text)
        }
        return root
    }
    static func search(_ title: ParsedTitle, release: String) async throws -> [SubtitleHit] {
        var query = [URLQueryItem(name: "languages", value: "cs,en,sk"), URLQueryItem(name: "query", value: title.title.lowercased())]
        if let episode = title.episode, let season = title.season {
            query.insert(URLQueryItem(name: "episode_number", value: String(episode)), at: 0)
            query.append(URLQueryItem(name: "season_number", value: String(season)))
        } else if let year = title.year {
            query.append(URLQueryItem(name: "year", value: String(year)))
        }
        var parts = URLComponents(string: "https://api.opensubtitles.com/api/v1/subtitles")!
        parts.queryItems = query
        let root = try await call(URLRequest(url: parts.url!))
        let wanted = release.lowercased().filter { $0.isLetter || $0.isNumber }
        var hits: [SubtitleHit] = []
        for row in root["data"] as? [[String: Any]] ?? [] {
            guard let info = row["attributes"] as? [String: Any], let file = (info["files"] as? [[String: Any]])?.first,
                  let id = file["file_id"] as? Int else { continue }
            let name = (info["release"] as? String) ?? (file["file_name"] as? String) ?? "?"
            let plain = name.lowercased().filter { $0.isLetter || $0.isNumber }
            hits.append(SubtitleHit(id: id, name: name, language: info["language"] as? String ?? "?",
                                    downloads: info["download_count"] as? Int ?? 0, exact: !plain.isEmpty && (wanted.contains(plain) || plain.contains(wanted))))
        }
        let rank = ["sk": 0, "cs": 1, "en": 2]
        return hits.sorted { a, b in
            let left = rank[a.language] ?? 3, right = rank[b.language] ?? 3
            if left != right { return left < right }
            if a.exact != b.exact { return a.exact }
            return a.downloads > b.downloads
        }
    }
    static func download(_ hit: SubtitleHit) async throws -> URL {
        var request = URLRequest(url: URL(string: "https://api.opensubtitles.com/api/v1/download")!)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: ["file_id": hit.id])
        let root = try await call(request)
        guard let text = root["link"] as? String, let link = URL(string: text), link.scheme == "https" else { throw Failure(text: "OpenSubtitles") }
        let (data, _) = try await URLSession.shared.data(from: link)
        let target = FileManager.default.temporaryDirectory.appending(path: hit.language + "-\(hit.id).srt")
        try data.write(to: target, options: .atomic)
        return target
    }
}

struct SubtitleSearchSheet: View {
    let title: ParsedTitle
    let release: String
    let onPick: (URL) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var hits: [SubtitleHit] = []
    @State private var loading = true
    @State private var error: String?
    @AppStorage("padtorrent.opensubtitles") private var key = ""
    var body: some View {
        NavigationStack {
            List {
                if OpenSubtitles.key.isEmpty {
                    Section {
                        SecureField("OpenSubtitles API key", text: $key)
                        Link("Get a free key", destination: URL(string: "https://www.opensubtitles.com/consumers")!)
                    } footer: { Text("Searching needs your own free OpenSubtitles key. You enter it once.") }
                }
                if let error { Text(error).foregroundStyle(.orange) }
                ForEach(hits) { hit in
                    Button { pick(hit) } label: {
                        HStack(spacing: 12) {
                            Text(hit.language.uppercased()).font(.caption.bold()).frame(width: 34).foregroundStyle(.teal)
                            Text(hit.name).lineLimit(2).foregroundStyle(.primary)
                            Spacer()
                            if hit.exact { Image(systemName: "checkmark.seal.fill").foregroundStyle(.teal).accessibilityLabel("Matches this release") }
                        }
                    }
                }
            }
            .overlay {
                if loading { ProgressView() }
                else if hits.isEmpty && error == nil && !key.isEmpty { ContentUnavailableView("No subtitles found", systemImage: "captions.bubble") }
            }
            .navigationTitle("Find subtitles").navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("Close") { dismiss() } }
            .task(id: key) {
                guard !OpenSubtitles.key.isEmpty else { loading = false; return }
                try? await Task.sleep(nanoseconds: 400_000_000)
                if Task.isCancelled { return }
                loading = true
                error = nil
                do { hits = try await OpenSubtitles.search(title, release: release) }
                catch { if !Task.isCancelled { self.error = error.localizedDescription } }
                loading = false
            }
        }
    }
    private func pick(_ hit: SubtitleHit) {
        loading = true
        Task {
            do {
                let url = try await OpenSubtitles.download(hit)
                onPick(url)
                dismiss()
            } catch { self.error = error.localizedDescription }
            loading = false
        }
    }
}

/// Apple's player, for finished MP4 and MOV files. Adds Picture in Picture and AirPlay video.
@MainActor final class NativePlayer: NSObject, AVPlayerViewControllerDelegate {
    static let shared = NativePlayer()
    private var controller: AVPlayerViewController?
    private var observer: Any?
    private var inPicture = false
    static func supports(_ item: PlayItem) -> Bool {
        item.url.isFileURL && ["mp4", "m4v", "mov"].contains(item.url.pathExtension.lowercased())
    }
    private var top: UIViewController? {
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first { $0.activationState == .foregroundActive }
        var view = scene?.keyWindow?.rootViewController
        while let next = view?.presentedViewController { view = next }
        return view
    }
    func open(_ item: PlayItem, at seconds: Double) {
        stop()
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback)
        try? AVAudioSession.sharedInstance().setActive(true)
        let player = AVPlayer(url: item.url)
        player.allowsExternalPlayback = true
        let view = AVPlayerViewController()
        view.player = player
        view.delegate = self
        view.allowsPictureInPicturePlayback = true
        view.canStartPictureInPictureAutomaticallyFromInline = true
        controller = view
        if seconds > 1 { player.seek(to: CMTime(seconds: seconds, preferredTimescale: 600)) }
        observer = player.addPeriodicTimeObserver(forInterval: CMTime(seconds: 5, preferredTimescale: 1), queue: .main) { time in
            Task { @MainActor in
                guard let length = NativePlayer.shared.controller?.player?.currentItem?.duration.seconds, length.isFinite, length > 0 else { return }
                WatchStore.shared.save(item.id, position: time.seconds / length, lengthMs: Int(length * 1000), flush: false)
            }
        }
        top?.present(view, animated: true) { player.play() }
    }
    private func stop() {
        if let observer { controller?.player?.removeTimeObserver(observer) }
        observer = nil
        controller?.player?.pause()
        controller = nil
        inPicture = false
    }
    func playerViewControllerWillStartPictureInPicture(_ playerViewController: AVPlayerViewController) { inPicture = true }
    func playerViewControllerDidStopPictureInPicture(_ playerViewController: AVPlayerViewController) {
        inPicture = false
        if playerViewController.presentingViewController == nil { stop() }
    }
    func playerViewController(_ playerViewController: AVPlayerViewController, restoreUserInterfaceForPictureInPictureStopWithCompletionHandler completionHandler: @escaping (Bool) -> Void) {
        guard let top, playerViewController.presentingViewController == nil else { completionHandler(true); return }
        top.present(playerViewController, animated: true) { completionHandler(true) }
    }
    func playerViewController(_ playerViewController: AVPlayerViewController, willEndFullScreenPresentationWithAnimationCoordinator coordinator: UIViewControllerTransitionCoordinator) {
        coordinator.animate(alongsideTransition: nil) { context in
            Task { @MainActor in if !context.isCancelled && !NativePlayer.shared.inPicture { NativePlayer.shared.stop() } }
        }
    }
}
