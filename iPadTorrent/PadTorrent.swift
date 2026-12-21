import SwiftUI
import UniformTypeIdentifiers
import Darwin

struct Snapshot: Codable, Sendable {
    var ID = "", Phase = "queued", Name = "", Folder = "", Message = ""
    var Done: Int64 = 0, Total: Int64 = 0, Uploaded: Int64 = 0
    var Peers = 0, Seeds = 0, Known = 0, Pending = 0
    var Down: Double = 0, Up: Double = 0
    var Files: Int?
    var Chosen: Int?
    var active: Bool { ["starting","metadata","select","download","seeding"].contains(Phase) }
    var downloading: Bool { ["starting","metadata","download"].contains(Phase) }
    var finished: Bool { ["complete","seeding"].contains(Phase) }
    var progress: Double { Total > 0 ? min(1, Double(Done) / Double(Total)) : 0 }
}
struct TorrentFile: Codable, Sendable, Hashable {
    var Index: Int
    var Path: String
    var Length: Int64
    var Done: Int64
    var Selected: Bool
    var complete: Bool { Length == 0 || Done >= Length }
    var name: String { Path.split(separator: "/").last.map(String.init) ?? Path }
}
struct Transfer: Identifiable, Codable, Sendable {
    var id = UUID().uuidString
    var source: String
    var magnet: Bool
    var label: String
    var snapshot = Snapshot()
    var selection: [Int]?
    var files: [TorrentFile]?
    var title: String { snapshot.Name.isEmpty ? label : snapshot.Name }
}
struct SelectionRequest: Identifiable, Equatable {
    let id: String
}
let videoExtensions: Set<String> = ["mp4","m4v","mov","mkv","avi","webm","wmv","flv","ts","m2ts","mts","mpg","mpeg","ogv","3gp","divx","vob","f4v","rmvb"]
func isVideo(_ url: URL) -> Bool { videoExtensions.contains(url.pathExtension.lowercased()) }

enum Engine {
    static func decode<T:Decodable>(_ pointer:UnsafeMutablePointer<CChar>?,as: T.Type)->T?{
        guard let pointer else{return nil}
        defer{FreeDownloadResponse(pointer)}
        return try? JSONDecoder().decode(T.self,from:Data(String(cString:pointer).utf8))
    }
    static func selectionArgument(_ selection:[Int]?)->String{
        guard let selection else{return ""}
        guard let data=try? JSONEncoder().encode(selection),let text=String(data:data,encoding:.utf8) else{return "*"}
        return text
    }
    static func start(_ item:Transfer,path:String,seed:Bool,up:Int32,down:Int32)->Snapshot{
        let chosen=selectionArgument(item.selection)
        return item.id.withCString{id in
            item.source.withCString{input in
                path.withCString{base in
                    chosen.withCString{pick in
                        decode(StartJob(UnsafeMutablePointer(mutating:id),UnsafeMutablePointer(mutating:input),item.magnet ? 1:0,UnsafeMutablePointer(mutating:base),seed ? 1:0,up,down,UnsafeMutablePointer(mutating:pick)),as:Snapshot.self)
                            ?? Snapshot(ID:item.id,Phase:"error",Message:"Could not start transfer.")
                    }
                }
            }
        }
    }
    static func files(_ id:String)->[TorrentFile]{
        id.withCString{decode(JobFiles(UnsafeMutablePointer(mutating:$0)),as:[TorrentFile].self)} ?? []
    }
    @discardableResult static func select(_ id:String,_ selection:[Int])->Bool{
        let chosen=selectionArgument(selection)
        return id.withCString{key in chosen.withCString{SelectFiles(UnsafeMutablePointer(mutating:key),UnsafeMutablePointer(mutating:$0)) != 0}}
    }
    static func pause(_ id:String){id.withCString{PauseJob(UnsafeMutablePointer(mutating:$0))}}
}
@MainActor final class DownloadModel: ObservableObject{
    @Published private(set) var jobs:[Transfer]=[]
    @Published var banner:String?
    @Published var filtering="All"
    @Published var selectionRequest:SelectionRequest?
    @Published var playerActive=false {didSet{refreshBackground()}}
    private let liveTransfer = LiveTransfer()
    let background = BackgroundTransfers.shared
    private var foreground = true
    private var activityEnabled = true
    private var prompted=Set<String>()
    private var fetching=Set<String>()

    func updatePresentation(foreground: Bool, live: Bool) {
        let wasForeground=self.foreground
        self.foreground = foreground
        activityEnabled = live
        if foreground && !wasForeground {
            background.userStarted(jobs)
            presentPendingSelection()
        }
        refreshBackground()
    }

    private func refreshBackground() {
        background.update(jobs, keepAlive: keepAlive && !playerActive, foreground: foreground)
        let hasExtension = Bundle.main.object(forInfoDictionaryKey: "NSSupportsLiveActivities") as? Bool == true
        let running = foreground || background.isKeepingAlive || background.hasSystemTask
        if hasExtension {
            liveTransfer.update(jobs, visible: foreground, running: running, enabled: activityEnabled && !background.hasSystemTask)
        }
    }
    @AppStorage("padtorrent.maxActive") var maxActive=2
    @AppStorage("padtorrent.upload") var upload=512
    @AppStorage("padtorrent.download") var download=0
    @AppStorage("padtorrent.seed") var seed=false
    @AppStorage("padtorrent.background") var keepAlive=true
    @AppStorage("padtorrent.notify") var notify=true
    private var didLoad=false
    private var changing=Set<String>()
    private var polling:Task<Void,Never>?
    var root:URL{URL.documentsDirectory.appending(path:"Torrents",directoryHint:.isDirectory)}
    private var store:URL{
        URL.applicationSupportDirectory.appending(path:"PadTorrent",directoryHint:.isDirectory).appending(path:"Queue.json")
    }
    var busy:Bool{jobs.contains{$0.snapshot.active}}
    var active:Int{jobs.filter{$0.snapshot.active}.count}
    var visible:[Transfer]{
        switch filtering {
        case "Active":return jobs.filter{$0.snapshot.active || $0.snapshot.Phase=="queued"}
        case "Done":return jobs.filter{$0.snapshot.finished}
        default:return jobs
        }
    }

    func run(){
        guard !didLoad else{return}
        didLoad=true
        if let data=try? Data(contentsOf:store),let saved=try? JSONDecoder().decode([Transfer].self,from:data){
            jobs=saved
            for index in jobs.indices where jobs[index].snapshot.active {
                let wasSeed=jobs[index].snapshot.Phase=="seeding"
                jobs[index].snapshot.Phase=wasSeed ? "complete":"queued"
                jobs[index].snapshot.Down=0;jobs[index].snapshot.Up=0
            }
        }
        let older=UserDefaults.standard.stringArray(forKey:"completed") ?? []
        for folder in older where !jobs.contains(where:{$0.snapshot.Folder==folder}){
            let done=Snapshot(Phase:"complete",Folder:folder)
            let item=Transfer(source:"",magnet:false,label:"",snapshot:done)
            if let file=files(item).first {
                jobs.append(Transfer(source:"",magnet:false,label:file.lastPathComponent,snapshot:done))
            }
        }
        if !older.isEmpty{persist();UserDefaults.standard.removeObject(forKey:"completed")}
        background.prepare()
        schedule()
        background.userStarted(jobs)
        polling=Task{[weak self] in
            while !Task.isCancelled {
                let snapshots=await Task.detached(priority:.utility){Engine.decode(JobStatuses(),as:[Snapshot].self)}.value
                guard let self,!Task.isCancelled else{return}
                if let snapshots{self.merge(snapshots)}
                try? await Task.sleep(nanoseconds:1_000_000_000)
            }
        }
    }
    private func persist(){
        do{
            try FileManager.default.createDirectory(at:store.deletingLastPathComponent(),withIntermediateDirectories:true)
            try JSONEncoder().encode(jobs).write(to:store,options:.atomic)
        }catch{banner="Could not save queue: "+error.localizedDescription}
    }
    private func merge(_ snapshots:[Snapshot]){
        var checkpoint=false
        var next=jobs
        var finishedNow:[String]=[]
        var needsFiles:[String]=[]
        for snapshot in snapshots where !changing.contains(snapshot.ID){
            if let index=next.firstIndex(where:{$0.id==snapshot.ID}),next[index].snapshot.active{
                let old=next[index].snapshot
                if snapshot.Phase != old.Phase {checkpoint=true}
                if snapshot.finished && old.Phase=="download" {finishedNow.append(next[index].title)}
                next[index].snapshot=snapshot
                let count=snapshot.Files ?? 0
                if count>0 && (next[index].files?.count ?? 0) != count {needsFiles.append(snapshot.ID)}
                if snapshot.Phase=="select" && old.Phase != "select" && !foreground {
                    background.notify(title:"Choose files",body:next[index].title)
                }
            }
        }
        if !snapshots.isEmpty {jobs=next}
        if checkpoint{persist()}
        for id in needsFiles {refreshFiles(id)}
        if notify {for title in finishedNow {background.notify(title:"Download finished",body:title)}}
        schedule()
        presentPendingSelection()
        refreshBackground()
    }
    func refreshFiles(_ id:String){
        guard !fetching.contains(id) else{return}
        fetching.insert(id)
        Task{
            let list=await Task.detached(priority:.utility){Engine.files(id)}.value
            fetching.remove(id)
            guard !list.isEmpty,let index=jobs.firstIndex(where:{$0.id==id}) else{return}
            jobs[index].files=list
            if jobs[index].selection==nil && jobs[index].snapshot.Phase != "select" {
                jobs[index].selection=list.filter(\.Selected).map(\.Index)
            }
            persist()
            presentPendingSelection()
        }
    }
    private func presentPendingSelection(){
        guard foreground,selectionRequest==nil else{return}
        if let item=jobs.first(where:{$0.snapshot.Phase=="select" && $0.files != nil && !prompted.contains($0.id)}){
            prompted.insert(item.id)
            selectionRequest=SelectionRequest(id:item.id)
        }
    }
    func requestSelection(_ id:String){
        guard let index=jobs.firstIndex(where:{$0.id==id}) else{return}
        prompted.insert(id)
        if jobs[index].files==nil {refreshFiles(id)}
        selectionRequest=SelectionRequest(id:id)
    }
    func applySelection(_ id:String,_ chosen:Set<Int>){
        guard let index=jobs.firstIndex(where:{$0.id==id}),!chosen.isEmpty else{return}
        let list=chosen.sorted()
        let previous=Set(jobs[index].selection ?? (jobs[index].files ?? []).filter(\.Selected).map(\.Index))
        jobs[index].selection=list
        if var files=jobs[index].files {
            for i in files.indices {files[i].Selected=chosen.contains(files[i].Index)}
            jobs[index].files=files
        }
        let phase=jobs[index].snapshot.Phase
        if jobs[index].snapshot.active {
            Task.detached(priority:.userInitiated){Engine.select(id,list)}
        }else if phase=="complete" || phase=="paused" || phase=="error" {
            let missing = !chosen.isSubset(of:previous)
            if missing || phase != "complete" {
                jobs[index].snapshot.Phase="queued";jobs[index].snapshot.Message=""
            }
        }
        persist()
        schedule()
        background.userStarted(jobs)
    }
    @discardableResult private func append(_ item:Transfer)->Bool{
        guard jobs.count<30 else{banner="Remove a transfer before adding another.";return false}
        if jobs.contains(where:{$0.source==item.source}){banner="This torrent is already in your list.";return false}
        jobs.insert(item,at:0)
        persist()
        schedule()
        background.requestNotifications()
        background.userStarted(jobs)
        return true
    }
    @discardableResult func addMagnet(_ value:String)->Bool{
        let text=value.trimmingCharacters(in:.whitespacesAndNewlines)
        guard text.lowercased().hasPrefix("magnet:"),text.count<=32000,let url=URLComponents(string:text),url.queryItems?.contains(where:{$0.name=="xt"})==true else {
            banner="Paste a valid magnet link.";return false
        }
        let title=url.queryItems?.first(where:{$0.name=="dn"})?.value ?? "Magnet link"
        return append(Transfer(source:text,magnet:true,label:title))
    }
    func importTorrent(_ url:URL,name:String?=nil){
        let access=url.startAccessingSecurityScopedResource()
        defer{if access{url.stopAccessingSecurityScopedResource()}}
        do {
            let file=try FileHandle(forReadingFrom:url)
            defer{try? file.close()}
            guard let data=try file.read(upToCount:4*1024*1024+1),!data.isEmpty,data.count<=4*1024*1024 else{
                banner="The .torrent file must be 4 MB or smaller.";return
            }
            append(Transfer(source:data.base64EncodedString(),magnet:false,label:name ?? url.lastPathComponent))
        }catch{banner=error.localizedDescription}
    }
    func schedule(){
        let limit=min(4,max(1,maxActive))
        var slots=limit-jobs.filter{$0.snapshot.active && $0.snapshot.Phase != "seeding"}.count
        let up=Int32(clamping:upload),down=Int32(clamping:download),base=root.path,shouldSeed=seed
        for i in jobs.indices.reversed() where slots>0 && jobs[i].snapshot.Phase=="queued" && !changing.contains(jobs[i].id) {
            let item=jobs[i],id=item.id
            jobs[i].snapshot.Phase="starting"
            changing.insert(id);slots-=1
            Task{
                let result=await Task.detached(priority:.userInitiated){Engine.start(item,path:base,seed:shouldSeed,up:up,down:down)}.value
                changing.remove(id)
                if let index=jobs.firstIndex(where:{$0.id==id}) {
                    var value=result
                    if value.Name.isEmpty {value.Name=jobs[index].snapshot.Name}
                    jobs[index].snapshot=value
                }
                persist()
                schedule()
            }
        }
    }
    func tune(){
        objectWillChange.send()
        let up=Int32(clamping:upload),down=Int32(clamping:download)
        Task.detached(priority:.utility){ChangeLimits(up,down)}
        schedule()
        refreshBackground()
    }
    func pause(_ id:String){
        guard !changing.contains(id),let i=jobs.firstIndex(where:{$0.id==id}) else{return}
        let value=jobs[i].snapshot
        let end=value.finished ? "complete":"paused"
        if !value.active{
            jobs[i].snapshot.Phase=end;persist();return
        }
        changing.insert(id)
        Task{
            await Task.detached(priority:.utility){Engine.pause(id)}.value
            changing.remove(id)
            if let j=jobs.firstIndex(where:{$0.id==id}){
                jobs[j].snapshot.Phase=end
                jobs[j].snapshot.Down=0;jobs[j].snapshot.Up=0
            }
            persist();schedule();refreshBackground()
        }
    }
    func resume(_ id:String){
        guard !changing.contains(id),let i=jobs.firstIndex(where:{$0.id==id}) else{return}
        jobs[i].snapshot.Phase="queued";jobs[i].snapshot.Message=""
        persist();schedule()
        background.userStarted(jobs)
    }
    func remove(_ id:String){
        guard !changing.contains(id),jobs.contains(where:{$0.id==id}) else{return}
        changing.insert(id)
        Task{
            await Task.detached(priority:.utility){Engine.pause(id)}.value
            changing.remove(id)
            jobs.removeAll{$0.id==id};persist();schedule();refreshBackground()
        }
    }
    func folder(_ item:Transfer)->URL?{
        let value=item.snapshot.Folder
        guard value.count==40,value.allSatisfy(\.isHexDigit) else{return nil}
        return root.appending(path:value,directoryHint:.isDirectory)
    }
    /// Location of one torrent file on disk, if it exists.
    func location(_ item:Transfer,_ file:TorrentFile)->URL?{
        guard let folder=folder(item) else{return nil}
        let url=file.Path.split(separator:"/").reduce(folder){$0.appending(path:String($1))}
        return FileManager.default.fileExists(atPath:url.path) ? url : nil
    }
    func files(_ item:Transfer)->[URL]{
        guard item.snapshot.finished,let folder=folder(item) else{return []}
        if let list=item.files,!list.isEmpty {
            return list.filter(\.Selected).compactMap{location(item,$0)}
                .sorted{$0.lastPathComponent.localizedStandardCompare($1.lastPathComponent) == .orderedAscending}
        }
        guard let scan=FileManager.default.enumerator(at:folder,includingPropertiesForKeys:[.isRegularFileKey],options:[.skipsHiddenFiles]) else{return []}
        var list:[URL]=[]
        for case let file as URL in scan where (try? file.resourceValues(forKeys:[.isRegularFileKey]).isRegularFile)==true {list.append(file)}
        return list.sorted{$0.lastPathComponent.localizedStandardCompare($1.lastPathComponent) == .orderedAscending}
    }
    /// Playable video files that are fully downloaded, largest first.
    func videos(_ item:Transfer)->[URL]{
        if let list=item.files,!list.isEmpty {
            let ready=item.snapshot.finished
            let candidates=list.filter{file in
                file.Selected && file.Length>0 && (ready || file.complete)
                    && videoExtensions.contains((file.Path as NSString).pathExtension.lowercased())
            }
            return candidates.sorted{$0.Length>$1.Length}.prefix(50).compactMap{location(item,$0)}
        }
        guard item.snapshot.finished else{return []}
        func size(_ url:URL)->Int{(try? url.resourceValues(forKeys:[.fileSizeKey]).fileSize) ?? 0}
        return files(item).filter(isVideo).sorted{size($0)>size($1)}
    }
}
@main struct PadTorrentApp:App{
    init(){BackgroundTransfers.shared.registerTasks()}
    var body:some Scene{WindowGroup{TransferHome()}}
}
struct TransferHome:View{
    @StateObject private var model=DownloadModel()
    @State private var magnet=""
    @State private var importing=false
    @State private var importingMovie=false
    @State private var movie:MovieSelection?
    @AppStorage("padtorrent.live") private var liveEnabled=true
    @State private var browser=false
    @State private var settings=false
    @Environment(\.scenePhase) private var scene
    private let torrentType=UTType(filenameExtension:"torrent") ?? .data
    private var movieTypes:[UTType]{
        var list:[UTType]=[.movie,.video,.audiovisualContent]
        for ext in ["mkv","avi","webm","wmv","flv","ts","m2ts","divx","vob","rmvb"] {
            if let type=UTType(filenameExtension:ext) {list.append(type)}
        }
        return list
    }
    private func playAction(_ item:Transfer)->(()->Void)?{
        guard let url=model.videos(item).first else{return nil}
        return {movie=MovieSelection(url:url)}
    }
    private func chooseAction(_ item:Transfer)->(()->Void)?{
        guard item.snapshot.Phase=="select" else{return nil}
        let id=item.id
        return {model.requestSelection(id)}
    }
    var body:some View {
        NavigationStack{
            List{
                Section{
                    LabeledContent("Transfers",value:"\(model.active) active")
                    HStack{
                        Label(bytes(model.jobs.reduce(0){$0+$1.snapshot.Down})+"/s",systemImage:"arrow.down")
                        Spacer()
                        Label(bytes(model.jobs.reduce(0){$0+$1.snapshot.Up})+"/s",systemImage:"arrow.up")
                    }.font(.headline.monospacedDigit()).foregroundStyle(.teal)
                    Picker("Show",selection:$model.filtering){
                        ForEach(["All","Active","Done"],id:\.self){Text($0)}
                    }.pickerStyle(.segmented)
                }
                Section("Your torrents"){
                    if model.visible.isEmpty{
                        ContentUnavailableView("No transfers",systemImage:"arrow.down.circle",description:Text("Paste a magnet, open a .torrent file or use the browser."))
                    }
                    ForEach(model.visible){item in
                        NavigationLink{
                            Details(id:item.id,model:model,play:{movie=MovieSelection(url:$0)})
                        } label:{
                            TransferRow(item:item,play:playAction(item),choose:chooseAction(item))
                        }.swipeActions(edge:.leading,allowsFullSwipe:true){
                            if let play=playAction(item){
                                Button("Play",systemImage:"play.fill",action:play).tint(.teal)
                            }
                        }.contextMenu{
                            if let play=playAction(item){Button("Play",systemImage:"play.fill",action:play)}
                            if let choose=chooseAction(item){Button("Choose files",systemImage:"checklist",action:choose)}
                        }.swipeActions(allowsFullSwipe:false){
                            if item.snapshot.active || item.snapshot.Phase=="queued" {
                                Button("Pause",systemImage:"pause"){model.pause(item.id)}.tint(.orange)
                            }else if !item.snapshot.finished {
                                Button("Resume",systemImage:"play"){model.resume(item.id)}.tint(.teal)
                            }
                        }
                    }
                }
                Section("Add torrent"){
                    TextField("Paste a magnet link",text:$magnet,axis:.vertical)
                        .lineLimit(1...3).textInputAutocapitalization(.never).autocorrectionDisabled()
                    Button("Add magnet",systemImage:"link"){
                        if model.addMagnet(magnet){magnet=""}
                    }.disabled(magnet.isEmpty)
                    Button("Import .torrent",systemImage:"doc.badge.plus"){importing=true}
                }
            }.navigationTitle("PadTorrent")
                .toolbar{
                    ToolbarItemGroup(placement:.topBarTrailing){
                        Button("Open video",systemImage:"play.rectangle"){importingMovie=true}
                        Button("Browser",systemImage:"safari"){browser=true}
                        Button("Settings",systemImage:"gearshape"){settings=true}
                    }
                }
                .fileImporter(isPresented:$importing,allowedContentTypes:[torrentType]){result in
                    switch result {
                    case let .success(url):model.importTorrent(url)
                    case let .failure(error):model.banner=error.localizedDescription
                    }
                }
                .fileImporter(isPresented:$importingMovie,allowedContentTypes:movieTypes){result in
                    switch result {
                    case let .success(url):movie=MovieSelection(url:url)
                    case let .failure(error):model.banner=error.localizedDescription
                    }
                }
                .fullScreenCover(item:$movie){selection in
                    VideoPlayerScreen(movie:selection.url)
                        .onAppear{model.playerActive=true}
                        .onDisappear{model.playerActive=false}
                }
                .sheet(item:$model.selectionRequest){request in
                    SelectionSheetHost(id:request.id,model:model)
                }
                .sheet(isPresented:$browser){
                    BrowserView(onMagnet:{model.addMagnet($0)},onTorrent:{model.importTorrent($0,name:$1)},onError:{model.banner=$0})
                }
                .sheet(isPresented:$settings){SettingsScreen(model:model)}
                .alert("PadTorrent",isPresented:Binding(get:{model.banner != nil},set:{if !$0{model.banner=nil}})){
                    Button("OK"){model.banner=nil}
                }message:{Text(model.banner ?? "")}
                .onOpenURL{url in
                    if url.scheme?.lowercased()=="magnet"{model.addMagnet(url.absoluteString)}
                    else if url.isFileURL,url.pathExtension.lowercased()=="torrent"{model.importTorrent(url)}
                    else if url.isFileURL,isVideo(url){movie=MovieSelection(url:url)}
                }
                .task{
                    model.updatePresentation(foreground:scene == .active,live:liveEnabled)
                    model.run()
                }
                .onChange(of:liveEnabled){_,enabled in model.updatePresentation(foreground:scene == .active,live:enabled)}
                .onChange(of:model.busy,initial:true){_,value in UIApplication.shared.isIdleTimerDisabled=value && scene == .active}
                .onChange(of:scene){_,phase in
                    UIApplication.shared.isIdleTimerDisabled=phase == .active && (model.busy || model.playerActive)
                    model.updatePresentation(foreground:phase == .active,live:liveEnabled)
                }
        }.tint(.teal)
    }
}
private struct SelectionSheetHost:View{
    let id:String
    @ObservedObject var model:DownloadModel
    @Environment(\.dismiss) private var dismiss
    var body:some View{
        if let item=model.jobs.first(where:{$0.id==id}),let files=item.files,!files.isEmpty{
            FileSelectionSheet(title:item.title,files:files,
                               initial:Set(item.selection ?? files.map(\.Index)),
                               onConfirm:{model.applySelection(id,$0);dismiss()},
                               onCancel:{dismiss()})
        }else{
            NavigationStack{
                VStack(spacing:14){
                    ProgressView()
                    Text("Loading the file list…").foregroundStyle(.secondary)
                }.frame(maxWidth:.infinity,maxHeight:.infinity)
                    .toolbar{Button("Close"){dismiss()}}
            }.onAppear{model.refreshFiles(id)}
        }
    }
}
private struct TransferRow:View{
    let item:Transfer
    var play:(()->Void)?=nil
    var choose:(()->Void)?=nil
    private var s:Snapshot{item.snapshot}
    var body:some View{
        VStack(alignment:.leading,spacing:9){
            HStack(alignment:.firstTextBaseline){
                Text(item.title).font(.headline).lineLimit(2)
                Spacer(minLength:12)
                Text(label(s.Phase)).font(.caption.weight(.medium)).foregroundStyle(s.Phase=="select" ? Color.orange : Color.secondary)
            }
            if s.Total>0 && s.Phase != "select"{
                ProgressView(value:s.progress)
                HStack{
                    Text(bytes(Double(s.Done))+" of "+bytes(Double(s.Total)))
                    if let chosen=s.Chosen,let total=s.Files,total>1,chosen<total {
                        Text("· \(chosen) of \(total) files")
                    }
                    Spacer()
                    Text("\(Int(s.progress * 100))%")
                }.font(.caption.monospacedDigit()).foregroundStyle(.secondary)
            }
            if s.downloading {
                ViewThatFits(in:.horizontal){
                    HStack(spacing:16){speed;peers;eta}
                    VStack(alignment:.leading,spacing:5){speed;peers;eta}
                }.font(.caption.monospacedDigit())
            }
            if choose != nil || play != nil {
                HStack(spacing:12){
                    if let choose {
                        Button(action:choose){Label("Choose files",systemImage:"checklist")}
                            .buttonStyle(.borderedProminent).tint(.orange)
                    }
                    if let play {
                        Button(action:play){Label("Play",systemImage:"play.fill")}
                            .buttonStyle(.borderedProminent)
                    }
                }.controlSize(.small)
            }
            if !s.Message.isEmpty {Text(s.Message).font(.caption).foregroundStyle(.orange)}
        }.padding(.vertical,6)
    }
    private var speed:some View {
        HStack(spacing:12){Label(bytes(s.Down)+"/s",systemImage:"arrow.down");Label(bytes(s.Up)+"/s",systemImage:"arrow.up")}.foregroundStyle(.teal)
    }
    private var peers:some View{Text("\(s.Seeds) seeds · \(s.Peers) peers").foregroundStyle(.secondary)}
    @ViewBuilder private var eta:some View{
        if s.Total>s.Done,s.Down>1024{
            let seconds=min(8_640_000,Double(s.Total-s.Done)/s.Down)
            Text("ETA "+Duration.seconds(Int(seconds)).formatted(.units(allowed:[.hours,.minutes,.seconds],width:.narrow,maximumUnitCount:2))).foregroundStyle(.secondary)
        }
    }
}
private struct MovieSelection: Identifiable {
    let url: URL
    var id: URL { url }
}
private struct Details:View{
    let id:String
    @ObservedObject var model:DownloadModel
    let play:(URL)->Void
    @Environment(\.dismiss) private var dismiss
    var body:some View{
        if let item=model.jobs.first(where:{$0.id==id}){
            let s=item.snapshot
            List{
                Section{TransferRow(item:item)}
                Section("Connections"){
                    LabeledContent("Connected peers",value:String(s.Peers))
                    LabeledContent("Connected seeds",value:String(s.Seeds))
                    LabeledContent("Known peers",value:String(s.Known))
                    LabeledContent("Pending",value:String(s.Pending))
                    LabeledContent("Uploaded",value:bytes(Double(s.Uploaded)))
                }
                Section{
                    if s.Phase=="select" || item.files != nil {
                        Button(s.Phase=="select" ? "Choose files to download" : "Change file selection",systemImage:"checklist"){model.requestSelection(id)}
                    }
                    if s.active || s.Phase=="queued"{Button("Pause",systemImage:"pause"){model.pause(id)}}
                    else if !s.finished{Button("Resume",systemImage:"play"){model.resume(id)}}
                    Button("Remove from list",systemImage:"trash",role:.destructive){model.remove(id);dismiss()}
                }footer:{Text("Removing a transfer keeps its files on your iPad.")}
                if s.finished{
                    Section("Files"){
                        ForEach(model.files(item).prefix(1000),id:\.self){url in
                            FileLine(url:url,ready:true,progress:1,play:play)
                        }
                    }
                }else if let files=item.files?.filter(\.Selected),!files.isEmpty{
                    Section("Files"){
                        ForEach(files.prefix(400),id:\.Index){file in
                            let url=model.location(item,file)
                            FileLine(url:url ?? URL(fileURLWithPath:file.name),name:file.name,
                                     ready:url != nil && file.complete && file.Length>0,
                                     progress:file.Length>0 ? Double(file.Done)/Double(file.Length) : 1,play:play)
                        }
                    }
                }
            }.navigationTitle(item.title).navigationBarTitleDisplayMode(.inline)
                .task(id:id){
                    while !Task.isCancelled {
                        if let current=model.jobs.first(where:{$0.id==id}),current.snapshot.active {model.refreshFiles(id)}
                        try? await Task.sleep(nanoseconds:2_000_000_000)
                    }
                }
        }
    }
}
private struct FileLine:View{
    let url:URL
    var name:String?=nil
    let ready:Bool
    let progress:Double
    let play:(URL)->Void
    var body:some View{
        HStack(spacing:12){
            if ready && isVideo(url){
                Button{play(url)}label:{Label(name ?? url.lastPathComponent,systemImage:"play.circle.fill")}
                    .buttonStyle(.borderless)
            }else{
                Label(name ?? url.lastPathComponent,systemImage:ready ? "doc" : "arrow.down.circle")
                    .foregroundStyle(ready ? Color.primary : Color.secondary)
            }
            Spacer()
            if ready{
                ShareLink(item:url).labelStyle(.iconOnly).buttonStyle(.borderless)
            }else{
                Text("\(Int(min(1,max(0,progress))*100))%").font(.caption.monospacedDigit()).foregroundStyle(.secondary)
            }
        }.lineLimit(2)
    }
}
private struct SettingsScreen:View {
    @ObservedObject var model:DownloadModel
    @AppStorage("padtorrent.live") private var liveEnabled=true
    @Environment(\.dismiss) private var dismiss
    var body:some View{
        NavigationStack{
            Form{
                Section {
                    Toggle("Download in background",isOn:Binding(get:{model.keepAlive},set:{model.keepAlive=$0;model.tune()}))
                    Toggle("Notify when finished",isOn:Binding(get:{model.notify},set:{model.notify=$0;if $0{model.background.requestNotifications()};model.objectWillChange.send()}))
                } footer: {
                    Text("Transfers keep running after you leave PadTorrent. On iPadOS 26 the system shows their progress as a Live Activity. Closing PadTorrent in the app switcher stops all transfers.")
                }
                if Bundle.main.object(forInfoDictionaryKey:"NSSupportsLiveActivities") as? Bool == true {
                    Section {
                        Toggle("Live Activity",isOn:$liveEnabled)
                    } footer: {
                        Text("Shows overall download progress on the Lock Screen when the system background task isn't available.")
                    }
                }
                Section("Transfer limits"){
                    Stepper("Active downloads \(model.maxActive)",value:Binding(get:{model.maxActive},set:{model.maxActive=$0;model.tune()}),in:1...4)
                    Picker("Upload limit",selection:Binding(get:{model.upload},set:{model.upload=$0;model.tune()})){
                        ForEach([128,256,512,1024,2048,0],id:\.self){Text($0==0 ? "Unlimited":"\($0) KiB/s")}
                    }
                    Picker("Download limit",selection:Binding(get:{model.download},set:{model.download=$0;model.tune()})){
                        ForEach([0,1024,4096,8192,16384],id:\.self){Text($0==0 ? "Unlimited":"\($0) KiB/s")}
                    }
                }
                Section{
                    Toggle("Seed after completion",isOn:Binding(get:{model.seed},set:{model.seed=$0;model.objectWillChange.send()}))
                }footer:{Text("Applies to new transfers. Active transfers can upload pieces to peers.")}
            }.navigationTitle("Settings").toolbar{Button("Done"){dismiss()}}
        }
    }
}
func bytes(_ value:Double)->String{
    ByteCountFormatter.string(fromByteCount:Int64(max(0,min(value,9e15))),countStyle:.file)
}
private func label(_ phase:String)->String{
    ["queued":"Queued","starting":"Starting","metadata":"Finding metadata","select":"Choose files","download":"Downloading","seeding":"Seeding","complete":"Finished","paused":"Paused","error":"Error"][phase] ?? phase
}
