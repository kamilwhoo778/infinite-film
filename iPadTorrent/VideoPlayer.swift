import SwiftUI
import AVFoundation
import MediaPlayer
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
    @Published var rate: Float = 1
    @Published var filling = false
    @Published var stalled = false
    @Published var buffer = StreamBufferState()
    @Published var resumed = false
    private var item: PlayItem?
    private var subtitleSource: () -> [URL] = { [] }
    private var knownSubtitles = Set<String>()
    private var ticks = 0
    private var lastMoved = Date()
    private var lastTime = -1
    private var retries = 0
    private var remote: [(MPRemoteCommand, Any)] = []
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

    func open(_ item: PlayItem, subtitles source: @escaping () -> [URL]) {
        guard url == nil else { return }
        self.item = item
        subtitleSource = source
        let movie = item.url
        url = movie
        scoped = movie.startAccessingSecurityScopedResource()
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .moviePlayback, options: [])
        try? session.setActive(true)
        if !item.streaming {
            for (index, candidate) in Self.sidecars(for: movie).enumerated() {
                knownSubtitles.insert(candidate.standardizedFileURL.path)
                if let converted = try? convert(candidate) { pending.append((converted, index == 0)) }
            }
        }
        addTorrentSubtitles()
        let seen = WatchStore.shared.entry(item.id)
        let saved = seen.flatMap { $0.position > 0.01 && !$0.finished ? $0.position : nil }
        resumed = saved != nil
        start(at: saved)
        connectRemote()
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
        if item?.streaming == true {
            media.addOption(":network-caching=2500")
            media.addOption(":http-reconnect")
        }
        player.media = media
        started = false
        ended = false
        reportedError = false
        loading = true
        pendingSeek = fraction
        lastMoved = Date()
        applySubtitleSize()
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
        if item?.streaming == true, !reportedError, state == .error || (state == .ended && position < 0.97 && lengthMs > 0) {
            // The connection dropped, for example after the iPad slept. Ask for a fresh address and carry on.
            reportedError = true
            reconnect()
            return
        }
        if state == .error && !reportedError {
            reportedError = true
            message = String(localized: "This file could not be played. It may be incomplete or damaged.")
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
        if newTime != lastTime || !isPlaying {
            lastTime = newTime
            lastMoved = Date()
            if newTime > 0 && isPlaying { retries = 0 }
        }
        let waiting = started && isPlaying && Date().timeIntervalSince(lastMoved) > 1.5
        if stalled != waiting { stalled = waiting }
        ticks += 1
        if ticks % 4 == 0 { everySecond() }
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

    private func everySecond() {
        UIApplication.shared.isIdleTimerDisabled = playing || loading || stalled
        guard let item else { return }
        if started && lengthMs > 0 {
            if ticks % 20 == 0 && playing { WatchStore.shared.save(item.id, position: position, lengthMs: lengthMs, flush: false) }
            updateNowPlaying()
        }
        guard item.streaming, let id = item.transferID, let index = item.index else { return }
        if ticks % 12 == 0 {
            DownloadModel.shared.refreshFiles(id)
            addTorrentSubtitles()
        }
        let place = position
        Task {
            let value = await Task.detached(priority: .utility) { Engine.buffer(id, index, place) }.value
            if value != buffer { buffer = value }
        }
    }

    private func reconnect() {
        guard let item, let id = item.transferID, let index = item.index, retries < 5 else {
            message = String(localized: "The connection to the torrent was lost.")
            return
        }
        retries += 1
        loading = true
        let place = position > 0.001 ? position : nil
        Task {
            for _ in 0..<20 {
                let fresh = await Task.detached(priority: .userInitiated) { Engine.stream(id, index) }.value
                if timer == nil { return }
                if let fresh { url = fresh; break }
                if DownloadModel.shared.jobs.first(where: { $0.id == id })?.snapshot.finished == true { break }
                try? await Task.sleep(nanoseconds: 500_000_000)
            }
            if timer != nil { start(at: place) }
        }
    }

    /// Adds subtitle files of this torrent as soon as they finish downloading.
    private func addTorrentSubtitles() {
        guard let item else { return }
        let fresh = subtitleSource().filter { !knownSubtitles.contains($0.standardizedFileURL.path) }
        for file in Self.ranked(fresh, movie: URL(fileURLWithPath: item.title)) {
            let first = knownSubtitles.isEmpty
            knownSubtitles.insert(file.standardizedFileURL.path)
            guard let converted = try? convert(file) else { continue }
            if started { _ = player.addPlaybackSlave(converted, type: .subtitle, enforce: first) } else { pending.append((converted, first)) }
        }
    }

    func setRate(_ value: Float) {
        rate = value
        player.rate = value
    }

    func toggleFill(_ size: CGSize) {
        filling.toggle()
        guard filling, size.height > 0 else {
            player.videoCropGeometry = nil
            return
        }
        let ratio = strdup("\(Int(size.width)):\(Int(size.height))")
        player.videoCropGeometry = ratio
        free(ratio)
    }

    /// VLC's own text size control. The value is a divisor of the video height, so smaller means larger text.
    func applySubtitleSize() {
        let size = UserDefaults.standard.object(forKey: "padtorrent.subtitleSize") as? Int ?? 20
        let selector = NSSelectorFromString("setTextRendererFontSize:")
        if player.responds(to: selector) { player.perform(selector, with: NSNumber(value: size)) }
    }

    var volume: Int32 {
        get { let unit: VLCAudio? = player.audio; return unit?.volume ?? 100 }
        set { let unit: VLCAudio? = player.audio; unit?.volume = min(150, max(0, newValue)) }
    }

    // MARK: Lock Screen and headphone controls

    private func connectRemote() {
        let center = MPRemoteCommandCenter.shared()
        func add(_ command: MPRemoteCommand, _ action: @escaping @MainActor (VideoSession, MPRemoteCommandEvent) -> Void) {
            command.isEnabled = true
            let token = command.addTarget { [weak self] event in
                Task { @MainActor in if let self { action(self, event) } }
                return .success
            }
            remote.append((command, token))
        }
        add(center.playCommand) { session, _ in if !session.player.isPlaying { session.toggle() } }
        add(center.pauseCommand) { session, _ in if session.player.isPlaying { session.player.pause() } }
        add(center.togglePlayPauseCommand) { session, _ in session.toggle() }
        center.skipForwardCommand.preferredIntervals = [10]
        center.skipBackwardCommand.preferredIntervals = [10]
        add(center.skipForwardCommand) { session, _ in session.jump(10) }
        add(center.skipBackwardCommand) { session, _ in session.jump(-10) }
        add(center.changePlaybackPositionCommand) { session, event in
            guard let event = event as? MPChangePlaybackPositionCommandEvent, session.lengthMs > 0 else { return }
            session.seek(event.positionTime * 1000 / Double(session.lengthMs))
        }
    }
    private func updateNowPlaying() {
        guard let item else { return }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = [
            MPMediaItemPropertyTitle: item.title,
            MPMediaItemPropertyPlaybackDuration: Double(lengthMs) / 1000,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: Double(timeMs) / 1000,
            MPNowPlayingInfoPropertyPlaybackRate: playing ? Double(rate) : 0,
        ]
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
        if let item, lengthMs > 0, started || ended {
            WatchStore.shared.save(item.id, position: ended ? 1 : position, lengthMs: lengthMs, flush: true)
        }
        for (command, token) in remote { command.removeTarget(token) }
        remote.removeAll()
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        timer?.invalidate()
        timer = nil
        player.stop()
        if scoped { url?.stopAccessingSecurityScopedResource() }
        scoped = false
        for file in temporary { try? FileManager.default.removeItem(at: file) }
        temporary.removeAll()
        UIApplication.shared.isIdleTimerDisabled = false
        DownloadModel.shared.tune()
    }

    // MARK: Subtitle discovery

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
        return ranked(candidates, movie: movie)
    }

    /// Slovak and Czech first, then names that match the video.
    static func ranked(_ candidates: [URL], movie: URL) -> [URL] {
        let base = movie.deletingPathExtension().lastPathComponent.lowercased()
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
    let item: PlayItem
    @ObservedObject var model: DownloadModel
    let next: MediaItem?
    let playNext: (MediaItem) -> Void
    @StateObject private var session = VideoSession()
    @Environment(\.dismiss) private var dismiss
    @AppStorage("padtorrent.autonext") private var autoNext = true
    @AppStorage("padtorrent.subtitleSize") private var subtitleSize = 20
    @State private var controls = true
    @State private var scrubbing = false
    @State private var draft: Double = 0
    @State private var importing = false
    @State private var searching = false
    @State private var panel: PlayerPanel?
    @State private var hideTask: Task<Void, Never>?
    @State private var countdown: Int?
    @State private var countdownCancelled = false
    @State private var hud: (symbol: String, value: Double)?
    @State private var dragStart: (left: Bool, value: Double)?
    @State private var hudTask: Task<Void, Never>?

    private var subtitleTypes: [UTType] {
        var list: [UTType] = []
        for ext in ["srt", "vtt", "ass", "ssa"] {
            if let type = UTType(filenameExtension: ext) { list.append(type) }
        }
        return list + [.plainText, .text, .data]
    }

    var body: some View {
        GeometryReader { area in
            ZStack {
                Color.black.ignoresSafeArea()
                VideoSurface(player: session.player).modifier(ColorLookModifier()).ignoresSafeArea()
                Color.clear.contentShape(Rectangle()).ignoresSafeArea()
                    .gesture(taps(area.size))
                    .simultaneousGesture(drags(area.size))
                    .accessibilityLabel("Video")
                    .accessibilityAction { toggleControls() }
                if (session.loading || session.stalled) && session.message == nil { waiting }
                if controls { overlay(area.size).transition(.opacity) }
                if let hud { hudView(hud.symbol, hud.value) }
                if let countdown, let next { nextCard(next, countdown) }
                shortcuts(area.size)
            }
        }
        .statusBarHidden(!controls)
        .persistentSystemOverlays(controls ? .automatic : .hidden)
        .preferredColorScheme(.dark)
        .onAppear {
            session.open(item) { [weak model] in model?.subtitleFiles(for: item) ?? [] }
            scheduleHide()
        }
        .onDisappear {
            hideTask?.cancel()
            session.close()
        }
        .onChange(of: session.playing) { _, playing in
            if playing { scheduleHide() } else { withAnimation { controls = true } }
        }
        .onChange(of: session.ended) { _, ended in
            guard ended else { return }
            if let next, autoNext, !countdownCancelled { playNext(next) }
        }
        .onChange(of: session.timeMs) { _, _ in updateCountdown() }
        .onChange(of: subtitleSize) { _, _ in session.applySubtitleSize() }
        .fileImporter(isPresented: $importing, allowedContentTypes: subtitleTypes) { result in
            switch result {
            case let .success(url): session.importSubtitle(url)
            case let .failure(error): session.message = error.localizedDescription
            }
        }
        .sheet(isPresented: $searching) {
            let media = model.media.first { $0.id == item.id }
            SubtitleSearchSheet(title: media?.parsed ?? ParsedTitle(item.url.lastPathComponent), release: media?.name ?? item.url.lastPathComponent) { session.importSubtitle($0) }
        }
        .alert("Playback", isPresented: Binding(get: { session.message != nil }, set: { if !$0 { session.message = nil } })) {
            Button("OK") { session.message = nil }
        } message: { Text(session.message ?? "") }
    }

    // MARK: Status

    private var waiting: some View {
        VStack(spacing: 12) {
            ProgressView().tint(.white).controlSize(.large)
            if item.streaming {
                Text("Buffering…").font(.headline)
                Text("\(bytes(session.buffer.Down))/s · \(session.buffer.Peers) peers").font(.caption.monospacedDigit()).foregroundStyle(.white.opacity(0.75))
            }
        }
        .foregroundStyle(.white).padding(20)
        .background(.black.opacity(item.streaming ? 0.5 : 0), in: RoundedRectangle(cornerRadius: 18))
        .allowsHitTesting(false)
    }
    private var bufferedEnd: Double {
        guard item.streaming, session.buffer.Live, session.buffer.Length > 0 else { return 0 }
        return min(1, session.position + Double(session.buffer.Ready) / Double(session.buffer.Length))
    }
    private var bufferText: String? {
        guard item.streaming, session.buffer.Live else { return nil }
        if session.buffer.Done >= session.buffer.Length { return String(localized: "Fully downloaded") }
        let seconds = Int((bufferedEnd - session.position) * Double(session.lengthMs) / 1000)
        return String(localized: "\(clock(seconds * 1000)) buffered · \(bytes(session.buffer.Down))/s")
    }
    private func hudView(_ symbol: String, _ value: Double) -> some View {
        HStack(spacing: 12) {
            Image(systemName: symbol).frame(width: 26)
            ProgressView(value: min(1, max(0, value))).tint(.white).frame(width: 150)
        }
        .font(.title3).foregroundStyle(.white).padding(.horizontal, 20).padding(.vertical, 14)
        .background(.black.opacity(0.6), in: Capsule())
        .frame(maxHeight: .infinity, alignment: .top).padding(.top, 90).allowsHitTesting(false)
    }
    private func showHUD(_ symbol: String, _ value: Double) {
        hud = (symbol, value)
        hudTask?.cancel()
        hudTask = Task {
            try? await Task.sleep(nanoseconds: 900_000_000)
            if !Task.isCancelled { hud = nil }
        }
    }
    private func updateCountdown() {
        guard next != nil, autoNext, !countdownCancelled, session.lengthMs > 300_000, session.timeMs > 0 else {
            if countdown != nil { countdown = nil }
            return
        }
        let left = (session.lengthMs - session.timeMs) / 1000
        let value: Int? = left <= 15 && left >= 0 ? left : nil
        if value != countdown { countdown = value }
    }
    private func nextCard(_ next: MediaItem, _ seconds: Int) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Next episode in \(seconds) s").font(.subheadline).foregroundStyle(.white.opacity(0.75))
            Text(next.parsed.display).font(.headline).lineLimit(2)
            HStack {
                Button("Play now", systemImage: "forward.end.fill") { playNext(next) }.buttonStyle(.borderedProminent)
                Button("Cancel") { countdownCancelled = true; countdown = nil }.buttonStyle(.bordered)
            }
        }
        .foregroundStyle(.white).padding(20).frame(width: 330, alignment: .leading)
        .background(.black.opacity(0.75), in: RoundedRectangle(cornerRadius: 20))
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomTrailing).padding(.trailing, 28).padding(.bottom, 170)
    }

    // MARK: Gestures and keys

    private func taps(_ size: CGSize) -> some Gesture {
        SpatialTapGesture(count: 2).onEnded { tap in
            if tap.location.x < size.width * 0.35 { skip(-10) }
            else if tap.location.x > size.width * 0.65 { skip(10) }
            else { session.toggleFill(size) }
        }.exclusively(before: SpatialTapGesture().onEnded { _ in toggleControls() })
    }
    private func drags(_ size: CGSize) -> some Gesture {
        DragGesture(minimumDistance: 24)
            .onChanged { drag in
                guard abs(drag.translation.height) > abs(drag.translation.width) || dragStart != nil, drag.startLocation.y > 60 else { return }
                if dragStart == nil {
                    let left = drag.startLocation.x < size.width / 2
                    dragStart = (left, left ? Double(UIScreen.main.brightness) : Double(session.volume) / 100)
                }
                guard let start = dragStart else { return }
                let value = start.value - Double(drag.translation.height / max(1, size.height)) * 1.4
                if start.left {
                    UIScreen.main.brightness = CGFloat(min(1, max(0, value)))
                    showHUD("sun.max.fill", value)
                } else {
                    let level = min(1.5, max(0, value))
                    session.volume = Int32(level * 100)
                    showHUD(level == 0 ? "speaker.slash.fill" : "speaker.wave.2.fill", level / 1.5)
                }
            }
            .onEnded { _ in dragStart = nil }
    }
    private func skip(_ seconds: Int32) {
        session.jump(seconds)
        showHUD(seconds > 0 ? "goforward.10" : "gobackward.10", session.position)
        scheduleHide()
    }
    private func shortcuts(_ size: CGSize) -> some View {
        Group {
            Button("Play or pause") { session.toggle() }.keyboardShortcut(.space, modifiers: [])
            Button("Back 10 seconds") { skip(-10) }.keyboardShortcut(.leftArrow, modifiers: [])
            Button("Forward 10 seconds") { skip(10) }.keyboardShortcut(.rightArrow, modifiers: [])
            Button("Louder") { session.volume += 10; showHUD("speaker.wave.2.fill", Double(session.volume) / 150) }.keyboardShortcut(.upArrow, modifiers: [])
            Button("Quieter") { session.volume -= 10; showHUD("speaker.wave.1.fill", Double(session.volume) / 150) }.keyboardShortcut(.downArrow, modifiers: [])
            Button("Fill the screen") { session.toggleFill(size) }.keyboardShortcut("f", modifiers: [])
            Button("Close") { dismiss() }.keyboardShortcut(.escape, modifiers: [])
        }.opacity(0).allowsHitTesting(false).accessibilityHidden(true)
    }

    // MARK: Controls

    private func overlay(_ size: CGSize) -> some View {
        VStack(spacing: 0) {
            HStack(spacing: 14) {
                Button { dismiss() } label: { icon("xmark") }.accessibilityLabel("Close")
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.title).font(.headline).lineLimit(1)
                    if let bufferText { Text(bufferText).font(.caption.monospacedDigit()).foregroundStyle(.white.opacity(0.75)) }
                }
                Spacer(minLength: 12)
                if NativePlayer.supports(item) {
                    Button(action: openNative) { icon("pip.enter") }.accessibilityLabel("Picture in Picture and AirPlay")
                }
                Button { session.toggleFill(size) } label: { icon(session.filling ? "arrow.down.right.and.arrow.up.left" : "arrow.up.left.and.arrow.down.right") }.accessibilityLabel("Fill the screen")
                colorMenu
                speedMenu
                audioMenu
                subtitleMenu
            }
            .padding(.horizontal, 16).padding(.top, 8).padding(.bottom, 24)
            .background(LinearGradient(colors: [.black.opacity(0.75), .clear], startPoint: .top, endPoint: .bottom).ignoresSafeArea())
            Spacer()
            VStack(spacing: 10) {
                HStack(spacing: 12) {
                    Text(clock(scrubbing ? Int(draft * Double(session.lengthMs)) : session.timeMs))
                    VStack(spacing: 2) {
                        Slider(value: Binding(get: { scrubbing ? draft : session.position }, set: { draft = $0 }), in: 0...1, onEditingChanged: scrub)
                            .tint(.white).accessibilityLabel("Playback position")
                        if item.streaming && session.buffer.Live {
                            ProgressView(value: bufferedEnd).tint(.teal).scaleEffect(y: 0.6).accessibilityHidden(true)
                        }
                    }
                    Text(session.lengthMs > 0 ? "-" + clock(max(0, session.lengthMs - session.timeMs)) : "--:--")
                }
                .font(.caption.monospacedDigit())
                HStack(spacing: 48) {
                    if session.resumed { Button { session.seek(0); session.resumed = false } label: { Image(systemName: "backward.end.fill") }.accessibilityLabel("Play from the beginning") }
                    Button { session.jump(-10); scheduleHide() } label: { Image(systemName: "gobackward.10") }.accessibilityLabel("Back 10 seconds")
                    Button { session.toggle(); scheduleHide() } label: {
                        Image(systemName: session.playing ? "pause.fill" : "play.fill").font(.system(size: 40)).frame(width: 52)
                    }.accessibilityLabel(session.playing ? "Pause" : "Play")
                    Button { session.jump(10); scheduleHide() } label: { Image(systemName: "goforward.10") }.accessibilityLabel("Forward 10 seconds")
                    if let next { Button { playNext(next) } label: { Image(systemName: "forward.end.fill") }.accessibilityLabel("Next episode") }
                }
                .font(.title)
            }
            .padding(.horizontal, 24).padding(.top, 28).padding(.bottom, 16)
            .background(LinearGradient(colors: [.clear, .black.opacity(0.8)], startPoint: .top, endPoint: .bottom).ignoresSafeArea())
        }
        .foregroundStyle(.white)
        .buttonStyle(.plain)
    }
    private func icon(_ name: String) -> some View {
        Image(systemName: name).font(.title3.weight(.medium)).frame(width: 44, height: 44).contentShape(Rectangle())
    }
    private func scrub(_ editing: Bool) {
        scrubbing = editing
        if editing {
            draft = session.position
            hideTask?.cancel()
        } else {
            session.seek(draft)
            scheduleHide()
        }
    }
    private func openNative() {
        let item = item
        let seconds = Double(session.timeMs) / 1000
        dismiss()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) { NativePlayer.shared.open(item, at: seconds) }
    }
    private func showing(_ value: PlayerPanel) -> Binding<Bool> {
        Binding(get: { panel == value }, set: { open in
            panel = open ? value : nil
            if !open { scheduleHide() }
        })
    }
    /// Another sheet can only open once the panel is gone.
    private func leavePanel(_ action: @escaping () -> Void) {
        panel = nil
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5, execute: action)
    }
    private var colorMenu: some View {
        Button { panel = .color } label: { icon("camera.filters") }
            .accessibilityLabel("Picture")
            .popover(isPresented: showing(.color)) { ColorPanel() }
    }
    private var speedMenu: some View {
        Button { panel = .speed } label: { icon("speedometer") }
            .accessibilityLabel("Speed")
            .popover(isPresented: showing(.speed)) {
                List {
                    Section("Speed") {
                        ForEach([0.5, 0.75, 1, 1.25, 1.5, 2] as [Float], id: \.self) { value in
                            Button { session.setRate(value) } label: {
                                HStack {
                                    Text(verbatim: String(format: "%g×", value)).foregroundStyle(Color.primary)
                                    Spacer()
                                    if session.rate == value { Image(systemName: "checkmark").foregroundStyle(.teal) }
                                }.contentShape(Rectangle())
                            }
                        }
                    }
                }.frame(minWidth: 260, minHeight: 380)
            }
    }
    private var subtitleMenu: some View {
        Button { panel = .subtitles } label: { icon(session.subtitle >= 0 ? "captions.bubble.fill" : "captions.bubble") }
            .accessibilityLabel("Subtitles")
            .popover(isPresented: showing(.subtitles)) {
                TrackPanel(heading: "Subtitles", tracks: session.subtitles, selected: session.subtitle, allowsOff: true,
                           stamp: "\(session.delay)|\(subtitleSize)", select: { session.selectSubtitle($0) }) {
                    Section {
                        Button { leavePanel { searching = true } } label: { Label("Find subtitles…", systemImage: "magnifyingglass") }
                        Button { leavePanel { importing = true } } label: { Label("Import from Files…", systemImage: "doc.badge.plus") }
                        Picker("Subtitle size", selection: $subtitleSize) {
                            Text("Small").tag(25)
                            Text("Medium").tag(20)
                            Text("Large").tag(16)
                            Text("Very large").tag(12)
                        }
                        Stepper("Timing \(String(format: "%+.1f s", session.delay))",
                                onIncrement: { session.shiftSubtitles(0.5) }, onDecrement: { session.shiftSubtitles(-0.5) })
                        if session.delay != 0 {
                            Button { session.shiftSubtitles(-session.delay) } label: { Label("Reset timing", systemImage: "arrow.counterclockwise") }
                        }
                    }
                }.equatable()
            }
    }
    private var audioMenu: some View {
        Button { panel = .audio } label: { icon("waveform") }
            .accessibilityLabel("Audio")
            .disabled(session.audio.count < 2)
            .opacity(session.audio.count < 2 ? 0.4 : 1)
            .popover(isPresented: showing(.audio)) {
                TrackPanel(heading: "Audio", tracks: session.audio, selected: session.audioTrack, allowsOff: false,
                           stamp: "", select: { session.selectAudio($0) }) { EmptyView() }.equatable()
            }
    }
    private func toggleControls() {
        withAnimation(.easeInOut(duration: 0.2)) { controls.toggle() }
        if controls { scheduleHide() }
    }
    private func scheduleHide() {
        hideTask?.cancel()
        hideTask = Task { @MainActor in
            try? await Task.sleep(nanoseconds: 4_000_000_000)
            guard !Task.isCancelled, session.playing, !scrubbing, panel == nil else { return }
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
