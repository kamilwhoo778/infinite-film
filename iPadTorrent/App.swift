import SwiftUI
import CoreSpotlight
import UniformTypeIdentifiers

@main struct PadTorrentApp: App {
    init() { BackgroundTransfers.shared.registerTasks() }
    var body: some Scene { WindowGroup { RootScreen() } }
}

enum AppTab: String { case library, downloads, settings }

struct RootScreen: View {
    @ObservedObject private var model = DownloadModel.shared
    @AppStorage("padtorrent.live") private var liveEnabled = true
    @AppStorage("padtorrent.tab") private var tab = AppTab.library
    @State private var libraryPath: [String] = []
    @State private var importing = false
    @State private var browser = false
    @State private var dropping = false
    @Environment(\.scenePhase) private var scene

    private var importTypes: [UTType] {
        var list: [UTType] = [.movie, .video, .audiovisualContent]
        for ext in ["torrent", "mkv", "avi", "webm", "wmv", "flv", "ts", "m2ts", "divx", "vob", "rmvb"] {
            if let type = UTType(filenameExtension: ext) { list.append(type) }
        }
        return list
    }
    var body: some View {
        TabView(selection: $tab) {
            Tab("Library", systemImage: "film.stack", value: AppTab.library) {
                LibraryScreen(model: model, path: $libraryPath, openVideo: { importing = true })
            }
            Tab("Downloads", systemImage: "arrow.down.circle", value: AppTab.downloads) {
                DownloadsScreen(model: model, importFile: { importing = true }, openBrowser: { browser = true }, openLibrary: { tab = .library })
            }.badge(model.jobs.filter { $0.snapshot.downloading }.count)
            Tab("Settings", systemImage: "gearshape", value: AppTab.settings) { SettingsScreen(model: model) }
        }
        .tabViewStyle(.sidebarAdaptable)
        .overlay { if model.preparing != nil { preparing } }
        .overlay { if dropping { RoundedRectangle(cornerRadius: 24).strokeBorder(.teal, lineWidth: 4).ignoresSafeArea().allowsHitTesting(false) } }
        .onDrop(of: [.fileURL, .url, .plainText], isTargeted: $dropping, perform: drop)
        .fileImporter(isPresented: $importing, allowedContentTypes: importTypes) { result in
            switch result {
            case let .success(url): open(url)
            case let .failure(error): model.banner = error.localizedDescription
            }
        }
        .fullScreenCover(item: $model.playing) { item in PlayerHost(model: model, first: item) }
        .sheet(item: $model.selectionRequest) { request in SelectionSheetHost(id: request.id, model: model) }
        .sheet(isPresented: $browser) {
            BrowserView(onMagnet: { model.addMagnet($0) }, onTorrent: { model.importTorrent($0, name: $1) }, onError: { model.banner = $0 })
        }
        .alert("PadTorrent", isPresented: Binding(get: { model.banner != nil }, set: { if !$0 { model.banner = nil } })) {
            Button("OK") { model.banner = nil }
        } message: { Text(model.banner ?? "") }
        .onOpenURL(perform: open)
        .onContinueUserActivity(CSSearchableItemActionType) { activity in
            guard let id = activity.userInfo?[CSSearchableItemActivityIdentifier] as? String else { return }
            tab = .library
            libraryPath = [id]
        }
        .task {
            model.updatePresentation(foreground: scene == .active, live: liveEnabled)
            model.run()
        }
        .onChange(of: liveEnabled) { _, enabled in model.updatePresentation(foreground: scene == .active, live: enabled) }
        .onChange(of: model.busy, initial: true) { _, value in
            UIApplication.shared.isIdleTimerDisabled = value && scene == .active
        }
        .onChange(of: scene) { _, phase in
            UIApplication.shared.isIdleTimerDisabled = phase == .active && (model.busy || model.playing != nil)
            model.updatePresentation(foreground: phase == .active, live: liveEnabled)
        }
        .tint(.teal)
    }
    private var preparing: some View {
        ZStack {
            Color.black.opacity(0.35).ignoresSafeArea()
            VStack(spacing: 16) {
                ProgressView().controlSize(.large)
                Text("Starting playback…").font(.headline)
                Text("Fetching the beginning of the video from peers.").font(.subheadline).foregroundStyle(.secondary).multilineTextAlignment(.center)
                Button("Cancel") { model.cancelPreparing() }.keyboardShortcut(.cancelAction)
            }.padding(28).frame(maxWidth: 360).background(.regularMaterial, in: RoundedRectangle(cornerRadius: 24))
        }
    }
    private func open(_ url: URL) {
        let scheme = url.scheme?.lowercased()
        if scheme == "magnet" {
            model.addMagnet(url.absoluteString)
            tab = .downloads
        } else if scheme == "padtorrent" {
            if url.host() == "play", let key = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "key" })?.value {
                tab = .library
                model.run()
                model.play(key: key)
            } else { tab = url.host() == "transfers" ? .downloads : .library }
        } else if url.isFileURL {
            if url.pathExtension.lowercased() == "torrent" {
                model.importTorrent(url)
                tab = .downloads
            } else if isVideo(url) { model.playFile(url) }
        }
    }
    private func drop(_ providers: [NSItemProvider]) -> Bool {
        for provider in providers {
            if let type = provider.registeredTypeIdentifiers.first(where: { UTType($0)?.preferredFilenameExtension == "torrent" }) ?? (provider.suggestedName?.hasSuffix(".torrent") == true ? provider.registeredTypeIdentifiers.first : nil) {
                let name = provider.suggestedName
                provider.loadFileRepresentation(forTypeIdentifier: type) { url, _ in
                    guard let url else { return }
                    let copy = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString + ".torrent")
                    guard (try? FileManager.default.copyItem(at: url, to: copy)) != nil else { return }
                    Task { @MainActor in
                        DownloadModel.shared.importTorrent(copy, name: name)
                        try? FileManager.default.removeItem(at: copy)
                    }
                }
            } else if provider.canLoadObject(ofClass: NSString.self) {
                _ = provider.loadObject(ofClass: NSString.self) { value, _ in
                    guard let text = value as? String else { return }
                    Task { @MainActor in if text.lowercased().contains("magnet:") { DownloadModel.shared.addMagnet(text) } }
                }
            }
        }
        return true
    }
}

/// Keeps the player open while it moves from one episode to the next.
struct PlayerHost: View {
    @ObservedObject var model: DownloadModel
    let first: PlayItem
    @State private var current: PlayItem?
    @State private var loadingNext = false
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        let item = current ?? first
        ZStack {
            Color.black.ignoresSafeArea()
            VideoPlayerScreen(item: item, model: model, next: model.next(after: item), playNext: playNext)
                .id(item.id)
            if loadingNext { ProgressView().controlSize(.large).tint(.white) }
        }
    }
    private func playNext(_ item: MediaItem) {
        guard !loadingNext else { return }
        loadingNext = true
        Task {
            if let value = await model.prepare(item) { current = value } else { dismiss() }
            loadingNext = false
        }
    }
}

struct DownloadsScreen: View {
    @ObservedObject var model: DownloadModel
    let importFile: () -> Void
    let openBrowser: () -> Void
    let openLibrary: () -> Void
    @State private var magnet = ""
    @State private var removing: Transfer?
    @State private var pageImport = false
    @State private var pageStart = ""

    var body: some View {
        NavigationStack {
            List {
                Section {
                    HStack {
                        Label(bytes(speed(\.Down)) + "/s", systemImage: "arrow.down").accessibilityLabel("Download speed")
                        Spacer()
                        Label(bytes(speed(\.Up)) + "/s", systemImage: "arrow.up").accessibilityLabel("Upload speed")
                    }.font(.headline.monospacedDigit()).foregroundStyle(.teal)
                    HStack {
                        TextField("Magnet link or web page", text: $magnet).textInputAutocapitalization(.never).autocorrectionDisabled().onSubmit(add)
                        Button("Add", action: add).disabled(magnet.isEmpty)
                    }
                    Picker("Show", selection: $model.filtering) {
                        ForEach(["All", "Active", "Done"], id: \.self) { Text(LocalizedStringKey($0)) }
                    }.pickerStyle(.segmented)
                }
                Section("Your torrents") {
                    if model.visible.isEmpty {
                        ContentUnavailableView("No transfers", systemImage: "arrow.down.circle", description: Text("Paste a magnet, open a .torrent file or use the browser."))
                    }
                    ForEach(model.visible) { item in row(item) }
                }
            }
            .navigationTitle("Downloads")
            .sheet(isPresented: $pageImport) { PageImportSheet(model: model, start: pageStart, finished: openLibrary) }
            .toolbar {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    Button("Browser", systemImage: "safari", action: openBrowser).keyboardShortcut("b")
                    Menu("Add torrent", systemImage: "plus") {
                        Button("Add from web page…", systemImage: "globe") { pageStart = ""; pageImport = true }
                        Button("Import .torrent", systemImage: "doc.badge.plus", action: importFile)
                        Button("Paste magnet link", systemImage: "doc.on.clipboard") { model.addMagnet(UIPasteboard.general.string ?? "") }
                    }
                }
            }
            .background {
                Button("Import .torrent", action: importFile).keyboardShortcut("n").hidden()
            }
            .confirmationDialog("Remove this torrent?", isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }), titleVisibility: .visible, presenting: removing) { item in
                Button("Remove from list") { model.remove(item.id) }
                Button("Remove and delete files", role: .destructive) { model.remove(item.id, deleteFiles: true) }
            } message: { item in Text(item.title) }
        }
    }
    private func speed(_ path: KeyPath<Snapshot, Double>) -> Double {
        var sum = 0.0
        for job in model.jobs { sum += job.snapshot[keyPath: path] }
        return sum
    }
    private func add() {
        if !magnet.lowercased().hasPrefix("magnet:"), PageReader.address(magnet) != nil {
            pageStart = magnet
            magnet = ""
            pageImport = true
        } else if model.addMagnet(magnet) { magnet = "" }
    }
    private func playAction(_ item: Transfer) -> (() -> Void)? {
        guard let video = model.mainVideo(item) else { return nil }
        return { model.play(video) }
    }
    private func chooseAction(_ item: Transfer) -> (() -> Void)? {
        guard item.snapshot.Phase == "select" else { return nil }
        return { model.requestSelection(item.id) }
    }
    private func row(_ item: Transfer) -> some View {
        let play = playAction(item)
        return NavigationLink {
            Details(id: item.id, model: model)
        } label: {
            TransferRow(item: item, play: play, ready: model.mainVideo(item)?.complete ?? false, choose: chooseAction(item))
        }
        .swipeActions(edge: .leading, allowsFullSwipe: true) {
            if let play { Button("Play", systemImage: "play.fill", action: play).tint(.teal) }
        }
        .swipeActions(allowsFullSwipe: false) {
            Button("Remove", systemImage: "trash") { removing = item }.tint(.red)
            if item.snapshot.active || item.snapshot.Phase == "queued" {
                Button("Pause", systemImage: "pause") { model.pause(item.id) }.tint(.orange)
            } else if !item.snapshot.finished {
                Button("Resume", systemImage: "play") { model.resume(item.id) }.tint(.teal)
            }
        }
        .contextMenu {
            if let play { Button("Play", systemImage: "play.fill", action: play) }
            if let choose = chooseAction(item) { Button("Choose files", systemImage: "checklist", action: choose) }
            Button("Remove", systemImage: "trash", role: .destructive) { removing = item }
        }
    }
}

struct SelectionSheetHost: View {
    let id: String
    @ObservedObject var model: DownloadModel
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        if let item = model.jobs.first(where: { $0.id == id }), let files = item.files, !files.isEmpty {
            FileSelectionSheet(title: item.title, files: files, initial: Set(item.selection ?? files.map(\.Index)),
                               onConfirm: { model.applySelection(id, $0); dismiss() },
                               onWatch: item.snapshot.Phase == "select" ? watch(item) : nil,
                               onCancel: { dismiss() })
        } else {
            NavigationStack {
                VStack(spacing: 14) {
                    ProgressView()
                    Text("Loading the file list…").foregroundStyle(.secondary)
                }.frame(maxWidth: .infinity, maxHeight: .infinity).toolbar { Button("Close") { dismiss() } }
            }.onAppear { model.refreshFiles(id) }
        }
    }
    private func watch(_ item: Transfer) -> ((Set<Int>) -> Void)? {
        guard !model.media(of: item).isEmpty else { return nil }
        return { chosen in
            let candidates = model.media(of: item).filter { chosen.isEmpty || chosen.contains($0.index) }
            let pick = candidates.filter(\.isEpisode).min { $0.order < $1.order } ?? candidates.max { $0.length < $1.length } ?? model.mainVideo(item)
            if !chosen.isEmpty { model.applySelection(id, chosen) }
            dismiss()
            guard let pick else { return }
            // The player can only appear once this sheet is gone.
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { model.play(pick) }
        }
    }
}

struct TransferRow: View {
    let item: Transfer
    var play: (() -> Void)? = nil
    var ready = true
    var choose: (() -> Void)? = nil
    private var s: Snapshot { item.snapshot }
    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            HStack(alignment: .firstTextBaseline) {
                Text(item.title).font(.headline).lineLimit(2)
                Spacer(minLength: 12)
                Text(phaseLabel(s.Phase)).font(.caption.weight(.medium)).foregroundStyle(s.Phase == "select" ? Color.orange : Color.secondary)
            }
            if s.Total > 0 && s.Phase != "select" {
                ProgressView(value: s.progress)
                HStack {
                    Text("\(bytes(Double(s.Done))) of \(bytes(Double(s.Total)))")
                    if let chosen = s.Chosen, let total = s.Files, total > 1, chosen < total { Text("· \(chosen) of \(total) files") }
                    Spacer()
                    Text("\(Int(s.progress * 100))%")
                }.font(.caption.monospacedDigit()).foregroundStyle(.secondary)
            }
            if s.downloading {
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 16) { speed; peers; eta }
                    VStack(alignment: .leading, spacing: 5) { speed; peers; eta }
                }.font(.caption.monospacedDigit())
            }
            if choose != nil || play != nil {
                HStack(spacing: 12) {
                    if let play {
                        Button(action: play) {
                            // A Label inside a List tints its icon with the accent color, which hides it on this button.
                            HStack(spacing: 7) { Image(systemName: "play.fill"); Text(ready ? "Play" : "Watch now") }.foregroundStyle(.white)
                        }.buttonStyle(.borderedProminent)
                    }
                    if let choose { Button(action: choose) { HStack(spacing: 7) { Image(systemName: "checklist"); Text("Choose files") }.foregroundStyle(.orange) }.buttonStyle(.bordered).tint(.orange) }
                }.controlSize(.small)
            }
            if !s.Message.isEmpty { Text(LocalizedStringKey(s.Message)).font(.caption).foregroundStyle(.orange) }
        }.padding(.vertical, 6)
    }
    private var speed: some View {
        HStack(spacing: 12) {
            Label(bytes(s.Down) + "/s", systemImage: "arrow.down")
            Label(bytes(s.Up) + "/s", systemImage: "arrow.up")
        }.foregroundStyle(.teal)
    }
    private var peers: some View { Text("\(s.Seeds) seeds · \(s.Peers) peers").foregroundStyle(.secondary) }
    @ViewBuilder private var eta: some View {
        if s.Total > s.Done, s.Down > 1024 {
            let seconds = min(8_640_000, Double(s.Total - s.Done) / s.Down)
            let text = Duration.seconds(Int(seconds)).formatted(.units(allowed: [.hours, .minutes, .seconds], width: .narrow, maximumUnitCount: 2))
            Text("\(text) left").foregroundStyle(.secondary)
        }
    }
}

struct Details: View {
    let id: String
    @ObservedObject var model: DownloadModel
    @Environment(\.dismiss) private var dismiss
    @State private var removing = false
    var body: some View {
        if let item = model.jobs.first(where: { $0.id == id }) {
            let s = item.snapshot
            let videos = Dictionary(model.media(of: item).map { ($0.index, $0) }, uniquingKeysWith: { a, _ in a })
            List {
                Section { TransferRow(item: item) }
                Section {
                    if s.Phase == "select" || item.files != nil {
                        Button(s.Phase == "select" ? "Choose files to download" : "Change file selection", systemImage: "checklist") { model.requestSelection(id) }
                    }
                    if s.active || s.Phase == "queued" { Button("Pause", systemImage: "pause") { model.pause(id) } }
                    else if !s.finished { Button("Resume", systemImage: "play") { model.resume(id) } }
                    Button("Remove…", systemImage: "trash", role: .destructive) { removing = true }
                        .confirmationDialog("Remove this torrent?", isPresented: $removing, titleVisibility: .visible) {
                            Button("Remove from list") { model.remove(id); dismiss() }
                            Button("Remove and delete files", role: .destructive) { model.remove(id, deleteFiles: true); dismiss() }
                        }
                }
                if let files = item.files?.filter(\.Selected), !files.isEmpty {
                    Section("Files") {
                        ForEach(files.prefix(500), id: \.Index) { file in
                            let done = s.finished || file.complete
                            FileLine(name: file.name, ready: done, progress: file.Length > 0 ? Double(file.Done) / Double(file.Length) : 1,
                                     url: done ? model.location(item, file) : nil, play: action(videos[file.Index]))
                        }
                    }
                } else if s.finished {
                    Section("Files") {
                        ForEach(model.files(item).prefix(500), id: \.self) { url in
                            FileLine(name: url.lastPathComponent, ready: true, progress: 1, url: url, play: isVideo(url) ? { model.playFile(url) } : nil)
                        }
                    }
                }
                Section("Connections") {
                    LabeledContent("Connected peers", value: String(s.Peers))
                    LabeledContent("Connected seeds", value: String(s.Seeds))
                    LabeledContent("Known peers", value: String(s.Known))
                    LabeledContent("Uploaded", value: bytes(Double(s.Uploaded)))
                }
            }
            .navigationTitle(item.title).navigationBarTitleDisplayMode(.inline)
            .task(id: id) {
                while !Task.isCancelled {
                    if let current = model.jobs.first(where: { $0.id == id }), current.snapshot.active { model.refreshFiles(id) }
                    try? await Task.sleep(nanoseconds: 2_000_000_000)
                }
            }
        }
    }
    private func action(_ video: MediaItem?) -> (() -> Void)? {
        guard let video else { return nil }
        return { model.play(video) }
    }
}

private struct FileLine: View {
    let name: String
    let ready: Bool
    let progress: Double
    let url: URL?
    let play: (() -> Void)?
    var body: some View {
        HStack(spacing: 12) {
            if let play {
                Button(action: play) { Label(name, systemImage: ready ? "play.circle.fill" : "play.circle") }.buttonStyle(.borderless)
            } else {
                Label(name, systemImage: ready ? "doc" : "arrow.down.circle").foregroundStyle(ready ? Color.primary : Color.secondary)
            }
            Spacer()
            if let url { ShareLink(item: url).labelStyle(.iconOnly).buttonStyle(.borderless) }
            else { Text("\(Int(min(1, max(0, progress)) * 100))%").font(.caption.monospacedDigit()).foregroundStyle(.secondary) }
        }.lineLimit(2)
    }
}

struct SettingsScreen: View {
    @ObservedObject var model: DownloadModel
    @AppStorage("padtorrent.live") private var liveEnabled = true
    @AppStorage("padtorrent.metadata") private var metadata = true
    @AppStorage("padtorrent.tmdb") private var tmdb = ""
    @AppStorage("padtorrent.opensubtitles") private var subtitles = ""
    @AppStorage("padtorrent.autonext") private var autoNext = true
    @AppStorage("padtorrent.subtitleSize") private var subtitleSize = 20
    var body: some View {
        NavigationStack {
            Form {
                Section("Playback") {
                    Toggle("Play the next episode automatically", isOn: $autoNext)
                    Picker("Subtitle size", selection: $subtitleSize) {
                        Text("Small").tag(25)
                        Text("Medium").tag(20)
                        Text("Large").tag(16)
                        Text("Very large").tag(12)
                    }
                }
                Section {
                    Toggle("Find posters and descriptions online", isOn: $metadata)
                    SecureField("TMDB API key (optional)", text: $tmdb)
                    Link("Get a free key", destination: URL(string: "https://www.themoviedb.org/settings/api")!)
                    Button("Reload posters") { MetaStore.shared.reset(); EpisodeStore.shared.reset() }
                } header: { Text("Library") } footer: {
                    Text("Titles from your library are sent to TVmaze and Apple's iTunes catalogue, or to TMDB when you add a key. TMDB also has Slovak and Czech descriptions. This product uses the TMDB API but is not endorsed or certified by TMDB.")
                }
                Section {
                    SecureField("OpenSubtitles API key", text: $subtitles)
                    Link("Get a free key", destination: URL(string: "https://www.opensubtitles.com/consumers")!)
                } header: { Text("Subtitles") } footer: { Text("Needed for finding subtitles inside the player.") }
                Section {
                    Toggle("Download in background", isOn: Binding(get: { model.keepAlive }, set: { model.keepAlive = $0; model.tune() }))
                    Toggle("Notify when finished", isOn: Binding(get: { model.notify }, set: { model.notify = $0; if $0 { model.background.requestNotifications() }; model.objectWillChange.send() }))
                    if Bundle.main.object(forInfoDictionaryKey: "NSSupportsLiveActivities") as? Bool == true { Toggle("Live Activity", isOn: $liveEnabled) }
                } header: { Text("Background") } footer: {
                    Text("Closing PadTorrent in the app switcher stops all transfers.")
                }
                Section {
                    Stepper("Active downloads: \(model.maxActive)", value: Binding(get: { model.maxActive }, set: { model.maxActive = $0; model.tune() }), in: 1...4)
                    Picker("Upload limit", selection: Binding(get: { model.upload }, set: { model.upload = $0; model.tune() })) {
                        ForEach([128, 256, 512, 1024, 2048, 0], id: \.self) { limit($0) }
                    }
                    Picker("Download limit", selection: Binding(get: { model.download }, set: { model.download = $0; model.tune() })) {
                        ForEach([0, 1024, 4096, 8192, 16384], id: \.self) { limit($0) }
                    }
                    Toggle("Seed after completion", isOn: Binding(get: { model.seed }, set: { model.seed = $0; model.objectWillChange.send() }))
                } header: { Text("Transfer limits") } footer: { Text("Applies to new transfers. Active transfers can upload pieces to peers.") }
            }.navigationTitle("Settings")
        }
    }
    private func limit(_ value: Int) -> some View {
        value == 0 ? Text("Unlimited") : Text(verbatim: "\(value) KiB/s")
    }
}

func bytes(_ value: Double) -> String {
    ByteCountFormatter.string(fromByteCount: Int64(max(0, min(value, 9e15))), countStyle: .file)
}
func phaseLabel(_ phase: String) -> LocalizedStringKey {
    switch phase {
    case "queued": return "Queued"
    case "starting": return "Starting"
    case "metadata": return "Finding metadata"
    case "select": return "Choose files"
    case "download": return "Downloading"
    case "seeding": return "Seeding"
    case "complete": return "Finished"
    case "paused": return "Paused"
    case "error": return "Error"
    default: return LocalizedStringKey(phase)
    }
}
