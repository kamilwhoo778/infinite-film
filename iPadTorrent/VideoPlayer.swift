import SwiftUI
import AVFoundation
import UniformTypeIdentifiers

struct MediaTrack: Identifiable, Hashable {
    let id: Int32
    let name: String
}

/// Plays any format VLC supports (MKV, AVI, MP4, …) with embedded and external subtitles.
@MainActor final class VideoSession: ObservableObject {
    let player = VLCMediaPlayer()
    @Published var position: Double = 0
    @Published var timeMs = 0
    @Published var lengthMs = 0
    @Published var playing = false
    @Published var loading = true
    @Published var ended = false
    @Published var subtitles: [MediaTrack] = []
    @Published var audio: [MediaTrack] = []
    @Published var subtitle: Int32 = -1
    @Published var audioTrack: Int32 = -1
    @Published var delay: Double = 0
    @Published var message: String?
    @Published var externalName: String?
    private var timer: Timer?
    private var url: URL?
    private var scoped = false
    private var pending: [(URL, Bool)] = []
    private var temporary: [URL] = []
    private var started = false
    private var pendingSeek: Double?
    private var reportedError = false

    private static var tempFolder: URL {
        FileManager.default.temporaryDirectory.appending(path: "PadTorrentSubtitles", directoryHint: .isDirectory)
    }

    func open(_ movie: URL) {
        guard url == nil else { return }
        url = movie
        scoped = movie.startAccessingSecurityScopedResource()
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .moviePlayback, options: [])
        try? session.setActive(true)
        for (index, candidate) in Self.sidecars(for: movie).enumerated() {
            if let converted = try? convert(candidate) { pending.append((converted, index == 0)) }
        }
        start(at: nil)
        timer = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.tick() }
        }
        UIApplication.shared.isIdleTimerDisabled = true
    }

    private func start(at fraction: Double?) {
        guard let url else { return }
        let media = VLCMedia(url: url)
        // External subtitles are converted to UTF-8 and added by us, so VLC must not load them in a legacy encoding.
        media.addOption(":no-sub-autodetect-file")
        player.media = media
        started = false
        ended = false
        reportedError = false
        loading = true
        pendingSeek = fraction
        player.play()
    }

    private func tick() {
        let state = player.state
        let isPlaying = player.isPlaying
        if !started && (isPlaying || state == .playing) {
            started = true
            for (slave, enforce) in pending {
                _ = player.addPlaybackSlave(slave, type: .subtitle, enforce: enforce)
            }
            if pending.isEmpty == false && externalName == nil, let first = pending.first {
                externalName = first.0.lastPathComponent
            }
            pending.removeAll()
            if let seek = pendingSeek {
                player.position = Float(seek)
                pendingSeek = nil
            }
        }
        if state == .error && !reportedError {
            reportedError = true
            message = "This file could not be played. It may be incomplete or damaged."
        }
        if state == .ended && !ended {
            ended = true
            position = 1
        }
        if playing != isPlaying { playing = isPlaying }
        let busy = !started || state == .opening
        if loading != busy { loading = busy }
        let now: VLCTime? = player.time
        let media: VLCMedia? = player.media
        let length: VLCTime? = media?.length
        let newTime = Int(now?.intValue ?? 0)
        let newLength = Int(length?.intValue ?? 0)
        if timeMs != newTime { timeMs = newTime }
        if lengthMs != newLength && newLength > 0 { lengthMs = newLength }
        if !ended {
            let value = Double(player.position)
            if value.isFinite, abs(value - position) > 0.0005 { position = min(1, max(0, value)) }
        }
        let newSubtitles = Self.tracks(names: player.videoSubTitlesNames, indexes: player.videoSubTitlesIndexes)
            .filter { $0.id >= 0 }
        if newSubtitles != subtitles { subtitles = newSubtitles }
        let newAudio = Self.tracks(names: player.audioTrackNames, indexes: player.audioTrackIndexes)
            .filter { $0.id >= 0 }
        if newAudio != audio { audio = newAudio }
        let currentSubtitle = player.currentVideoSubTitleIndex
        if currentSubtitle != subtitle { subtitle = currentSubtitle }
        let currentAudio = player.currentAudioTrackIndex
        if currentAudio != audioTrack { audioTrack = currentAudio }
    }

    private static func tracks(names: [Any]?, indexes: [Any]?) -> [MediaTrack] {
        let labels = (names ?? []).map { ($0 as? String) ?? String(describing: $0) }
        let ids = (indexes ?? []).compactMap { ($0 as? NSNumber)?.int32Value }
        return zip(ids, labels).map { MediaTrack(id: $0.0, name: $0.1) }
    }

    func toggle() {
        if ended || player.state == .ended || player.state == .stopped {
            start(at: nil)
            return
        }
        if player.isPlaying { player.pause() } else { player.play() }
    }

    func jump(_ seconds: Int32) {
        if ended { return }
        if seconds >= 0 { player.jumpForward(seconds) } else { player.jumpBackward(-seconds) }
    }

    func seek(_ fraction: Double) {
        let target = min(0.999, max(0, fraction))
        if ended || player.state == .ended || player.state == .stopped {
            start(at: target)
            return
        }
        player.position = Float(target)
        position = target
    }

    func selectSubtitle(_ id: Int32) {
        player.currentVideoSubTitleIndex = id
        subtitle = id
    }

    func selectAudio(_ id: Int32) {
        player.currentAudioTrackIndex = id
        audioTrack = id
    }

    func shiftSubtitles(_ change: Double) {
        let value = ((delay + change) * 10).rounded() / 10
        delay = min(600, max(-600, value))
        player.currentVideoSubTitleDelay = Int(delay * 1_000_000)
    }

    func importSubtitle(_ file: URL) {
        let access = file.startAccessingSecurityScopedResource()
        defer { if access { file.stopAccessingSecurityScopedResource() } }
        do {
            let converted = try convert(file)
            if started {
                _ = player.addPlaybackSlave(converted, type: .subtitle, enforce: true)
            } else {
                pending.insert((converted, true), at: 0)
            }
            externalName = file.lastPathComponent
            delay = 0
            player.currentVideoSubTitleDelay = 0
        } catch {
            message = error.localizedDescription
        }
    }

    /// Re-encodes a subtitle file as UTF-8 in a temporary folder so Czech and Slovak characters show correctly.
    private func convert(_ file: URL) throws -> URL {
        let handle = try FileHandle(forReadingFrom: file)
        defer { try? handle.close() }
        guard let data = try handle.read(upToCount: 4 * 1024 * 1024 + 1), !data.isEmpty else { throw SubtitleError.unreadable }
        guard data.count <= 4 * 1024 * 1024 else { throw SubtitleError.tooLarge }
        let ext = file.pathExtension.lowercased()
        if ext == "srt" || ext == "vtt" { _ = try SubtitleTrack(data: data) }
        guard let text = SubtitleTrack.decodeText(data) else { throw SubtitleError.unreadable }
        let folder = Self.tempFolder
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let name = UUID().uuidString + "-" + file.deletingPathExtension().lastPathComponent
        let target = folder.appending(path: name).appendingPathExtension(["srt", "vtt", "ass", "ssa"].contains(ext) ? ext : "srt")
        try Data(text.replacingOccurrences(of: "\u{FEFF}", with: "").utf8).write(to: target, options: .atomic)
        temporary.append(target)
        return target
    }

    func close() {
        timer?.invalidate()
        timer = nil
        player.stop()
        if scoped { url?.stopAccessingSecurityScopedResource() }
        scoped = false
        for file in temporary { try? FileManager.default.removeItem(at: file) }
        temporary.removeAll()
        UIApplication.shared.isIdleTimerDisabled = false
    }

    // MARK: Subtitle discovery

    private static let subtitleExtensions: Set<String> = ["srt", "vtt", "ass", "ssa"]
    private static let preferredLanguages: Set<String> = ["cs", "cz", "cze", "ces", "czech", "cesky", "ceske", "titulky",
                                                          "sk", "slo", "slk", "slovak", "slovensky", "slovenske"]

    static func sidecars(for movie: URL) -> [URL] {
        let manager = FileManager.default
        let folder = movie.deletingLastPathComponent()
        let base = movie.deletingPathExtension().lastPathComponent.lowercased()
        func list(_ directory: URL) -> [URL] {
            (try? manager.contentsOfDirectory(at: directory, includingPropertiesForKeys: [.isDirectoryKey], options: [.skipsHiddenFiles])) ?? []
        }
        let items = list(folder)
        let videoCount = items.filter(isVideo).count
        var candidates: [URL] = []
        for item in items where subtitleExtensions.contains(item.pathExtension.lowercased()) {
            if videoCount <= 1 || item.lastPathComponent.lowercased().hasPrefix(base) { candidates.append(item) }
        }
        for directory in items where ["subs", "sub", "subtitles", "titulky"].contains(directory.lastPathComponent.lowercased()) {
            let inner = list(directory)
            if let matching = inner.first(where: { $0.lastPathComponent.lowercased() == base }) {
                candidates += list(matching).filter { subtitleExtensions.contains($0.pathExtension.lowercased()) }
            }
            for item in inner where subtitleExtensions.contains(item.pathExtension.lowercased()) {
                if videoCount <= 1 || item.lastPathComponent.lowercased().contains(base) { candidates.append(item) }
            }
        }
        func score(_ url: URL) -> Int {
            let name = url.deletingPathExtension().lastPathComponent.lowercased()
            let tokens = Set(name.split(whereSeparator: { !$0.isLetter }).map(String.init))
            var value = 0
            if name.hasPrefix(base) { value += 4 }
            if !tokens.isDisjoint(with: preferredLanguages) { value += 10 }
            if tokens.contains("forced") { value -= 3 }
            return value
        }
        var seen = Set<String>()
        return candidates.filter { seen.insert($0.standardizedFileURL.path).inserted }
            .sorted { score($0) > score($1) }
            .prefix(8)
            .map { $0 }
    }
}

struct VideoPlayerScreen: View {
    let movie: URL
    @StateObject private var session = VideoSession()
    @Environment(\.dismiss) private var dismiss
    @State private var controls = true
    @State private var scrubbing = false
    @State private var draft: Double = 0
    @State private var importing = false
    @State private var hideTask: Task<Void, Never>?

    private var subtitleTypes: [UTType] {
        var list: [UTType] = []
        for ext in ["srt", "vtt", "ass", "ssa"] {
            if let type = UTType(filenameExtension: ext) { list.append(type) }
        }
        return list + [.plainText, .text, .data]
    }

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            VideoSurface(player: session.player).ignoresSafeArea()
            Color.clear.contentShape(Rectangle()).ignoresSafeArea()
                .onTapGesture { toggleControls() }
            if session.loading && session.message == nil {
                ProgressView().tint(.white).controlSize(.large).allowsHitTesting(false)
            }
            if controls { overlay.transition(.opacity) }
        }
        .statusBarHidden(!controls)
        .persistentSystemOverlays(controls ? .automatic : .hidden)
        .preferredColorScheme(.dark)
        .onAppear {
            session.open(movie)
            scheduleHide()
        }
        .onDisappear {
            hideTask?.cancel()
            session.close()
        }
        .onChange(of: session.playing) { _, playing in
            if playing { scheduleHide() } else { withAnimation { controls = true } }
        }
        .fileImporter(isPresented: $importing, allowedContentTypes: subtitleTypes) { result in
            switch result {
            case let .success(url): session.importSubtitle(url)
            case let .failure(error): session.message = error.localizedDescription
            }
        }
        .alert("Playback", isPresented: Binding(get: { session.message != nil }, set: { if !$0 { session.message = nil } })) {
            Button("OK") { session.message = nil }
        } message: { Text(session.message ?? "") }
    }

    private var overlay: some View {
        VStack(spacing: 0) {
            HStack(spacing: 18) {
                Button { dismiss() } label: {
                    Image(systemName: "xmark").font(.title3.weight(.semibold)).frame(width: 44, height: 44)
                }
                Text(movie.deletingPathExtension().lastPathComponent).font(.headline).lineLimit(1)
                Spacer(minLength: 12)
                audioMenu
                subtitleMenu
                ShareLink(item: movie) {
                    Image(systemName: "square.and.arrow.up").font(.title3).frame(width: 44, height: 44)
                }
            }
            .padding(.horizontal, 16).padding(.top, 8).padding(.bottom, 24)
            .background(LinearGradient(colors: [.black.opacity(0.75), .clear], startPoint: .top, endPoint: .bottom).ignoresSafeArea())
            Spacer()
            VStack(spacing: 10) {
                HStack(spacing: 12) {
                    Text(clock(scrubbing ? Int(draft * Double(session.lengthMs)) : session.timeMs))
                    Slider(value: Binding(get: { scrubbing ? draft : session.position }, set: { draft = $0 }),
                           in: 0...1,
                           onEditingChanged: { editing in
                               scrubbing = editing
                               if editing {
                                   draft = session.position
                                   hideTask?.cancel()
                               } else {
                                   session.seek(draft)
                                   scheduleHide()
                               }
                           })
                        .tint(.white)
                        .accessibilityLabel("Playback position")
                    Text(session.lengthMs > 0 ? clock(session.lengthMs) : "--:--")
                }
                .font(.caption.monospacedDigit())
                HStack(spacing: 48) {
                    Button { session.jump(-10); scheduleHide() } label: { Image(systemName: "gobackward.10") }
                    Button { session.toggle(); scheduleHide() } label: {
                        Image(systemName: session.playing ? "pause.fill" : "play.fill").font(.system(size: 40))
                    }
                    Button { session.jump(10); scheduleHide() } label: { Image(systemName: "goforward.10") }
                }
                .font(.title)
            }
            .padding(.horizontal, 24).padding(.top, 28).padding(.bottom, 16)
            .background(LinearGradient(colors: [.clear, .black.opacity(0.8)], startPoint: .top, endPoint: .bottom).ignoresSafeArea())
        }
        .foregroundStyle(.white)
        .buttonStyle(.plain)
    }

    private var subtitleMenu: some View {
        Menu {
            Section("Subtitles") {
                Button { session.selectSubtitle(-1) } label: { check("Off", session.subtitle < 0) }
                ForEach(session.subtitles) { track in
                    Button { session.selectSubtitle(track.id) } label: { check(track.name, session.subtitle == track.id) }
                }
            }
            Button { importing = true } label: { Label("Import SRT or VTT…", systemImage: "doc.badge.plus") }
            Section("Timing " + String(format: "%+.1f s", session.delay)) {
                Button { session.shiftSubtitles(-0.5) } label: { Label("Earlier by 0.5 s", systemImage: "minus") }
                Button { session.shiftSubtitles(0.5) } label: { Label("Later by 0.5 s", systemImage: "plus") }
                Button { session.shiftSubtitles(-session.delay) } label: { Label("Reset timing", systemImage: "arrow.counterclockwise") }
            }
        } label: {
            Image(systemName: session.subtitle >= 0 ? "captions.bubble.fill" : "captions.bubble")
                .font(.title3).frame(width: 44, height: 44)
        }
    }

    private var audioMenu: some View {
        Menu {
            Section("Audio") {
                ForEach(session.audio) { track in
                    Button { session.selectAudio(track.id) } label: { check(track.name, session.audioTrack == track.id) }
                }
            }
        } label: {
            Image(systemName: "speaker.wave.2").font(.title3).frame(width: 44, height: 44)
        }
        .disabled(session.audio.count < 2)
        .opacity(session.audio.count < 2 ? 0.4 : 1)
    }

    @ViewBuilder private func check(_ title: String, _ selected: Bool) -> some View {
        if selected { Label(title, systemImage: "checkmark") } else { Text(title) }
    }

    private func toggleControls() {
        withAnimation(.easeInOut(duration: 0.2)) { controls.toggle() }
        if controls { scheduleHide() }
    }

    private func scheduleHide() {
        hideTask?.cancel()
        hideTask = Task { @MainActor in
            try? await Task.sleep(nanoseconds: 4_000_000_000)
            guard !Task.isCancelled, session.playing, !scrubbing else { return }
            withAnimation(.easeInOut(duration: 0.3)) { controls = false }
        }
    }

    private func clock(_ milliseconds: Int) -> String {
        let seconds = max(0, min(milliseconds / 1000, 8_640_000))
        return seconds >= 3600
            ? String(format: "%d:%02d:%02d", seconds / 3600, seconds / 60 % 60, seconds % 60)
            : String(format: "%d:%02d", seconds / 60, seconds % 60)
    }
}

private struct VideoSurface: UIViewRepresentable {
    let player: VLCMediaPlayer
    func makeUIView(context: Context) -> UIView {
        let view = UIView()
        view.backgroundColor = .black
        view.isUserInteractionEnabled = false
        player.drawable = view
        return view
    }
    func updateUIView(_ uiView: UIView, context: Context) {}
}
