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

struct StreamBufferState: Codable, Sendable, Equatable {
    var Ready: Int64 = 0, Done: Int64 = 0, Length: Int64 = 0
    var Down: Double = 0
    var Peers = 0
    var Live = false
}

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
    /// Local address the player can read while the file is still downloading, or nil when it isn't ready yet.
    static func stream(_ id:String,_ index:Int)->URL?{
        let text=id.withCString{decode(StreamFile(UnsafeMutablePointer(mutating:$0),Int32(clamping:index)),as:String.self)} ?? ""
        return text.isEmpty ? nil : URL(string:text)
    }
    static func buffer(_ id:String,_ index:Int,_ position:Double)->StreamBufferState{
        id.withCString{decode(StreamBuffer(UnsafeMutablePointer(mutating:$0),Int32(clamping:index),position),as:StreamBufferState.self)} ?? StreamBufferState()
    }
    static func pause(_ id:String){id.withCString{PauseJob(UnsafeMutablePointer(mutating:$0))}}
}
@MainActor final class DownloadModel: ObservableObject{
    @Published private(set) var jobs:[Transfer]=[]
    @Published var banner:String?
    @Published var filtering="All"
    @Published var selectionRequest:SelectionRequest?
    static let shared=DownloadModel()
    @Published var playing:PlayItem? {didSet{refreshBackground()}}
    @Published var preparing:String?
    private var playerActive:Bool{playing != nil}
    private var prepareTask:Task<Void,Never>?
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
                    background.notify(title:String(localized:"Choose files"),body:next[index].title)
                }
            }
        }
        if !snapshots.isEmpty {jobs=next}
        if checkpoint{persist()}
        for id in needsFiles {refreshFiles(id)}
        if notify {for title in finishedNow {background.notify(title:String(localized:"Download finished"),body:title)}}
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
            let changed=jobs[index].files?.count != list.count || jobs[index].selection==nil
            jobs[index].files=list
            if jobs[index].selection==nil && jobs[index].snapshot.Phase != "select" {
                jobs[index].selection=list.filter(\.Selected).map(\.Index)
            }
            if changed {persist()}
            presentPendingSelection()
        }
    }
    private func presentPendingSelection(){
        guard foreground,selectionRequest==nil,playing==nil,preparing==nil else{return}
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
        guard jobs.count<30 else{banner=String(localized:"Remove a transfer before adding another.");return false}
        if jobs.contains(where:{$0.source==item.source}){banner=String(localized:"This torrent is already in your list.");return false}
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
            banner=String(localized:"Paste a valid magnet link.");return false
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
                banner=String(localized:"The .torrent file must be 4 MB or smaller.");return
            }
            append(Transfer(source:data.base64EncodedString(),magnet:false,label:name ?? url.lastPathComponent))
        }catch{banner=error.localizedDescription}
    }
    /// Torrents from a web page go straight to the library. Files are chosen there, without a sheet for each one.
    func addFromPage(magnet:String)->Bool{
        let title=URLComponents(string:magnet)?.queryItems?.first(where:{$0.name=="dn"})?.value ?? "Magnet link"
        return addQuietly(Transfer(source:magnet,magnet:true,label:title))
    }
    func addFromPage(torrent:Data,name:String)->Bool{
        guard torrent.count<=4*1024*1024 else{return false}
        return addQuietly(Transfer(source:torrent.base64EncodedString(),magnet:false,label:name))
    }
    private func addQuietly(_ item:Transfer)->Bool{
        guard jobs.count<30,!jobs.contains(where:{$0.source==item.source}) else{return false}
        prompted.insert(item.id)
        return append(item)
    }
    func schedule(force:String?=nil){
        let limit=min(4,max(1,maxActive))
        var slots=limit-jobs.filter{$0.snapshot.active && $0.snapshot.Phase != "seeding" && $0.snapshot.Phase != "select"}.count
        let up=Int32(clamping:upload),down=Int32(clamping:download),base=root.path,shouldSeed=seed
        for i in jobs.indices.reversed() where (slots>0 || jobs[i].id==force) && jobs[i].snapshot.Phase=="queued" && !changing.contains(jobs[i].id) {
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
    func remove(_ id:String,deleteFiles:Bool=false){
        guard !changing.contains(id),let target=jobs.first(where:{$0.id==id}) else{return}
        let doomed=deleteFiles ? folder(target) : nil
        changing.insert(id)
        Task{
            await Task.detached(priority:.utility){Engine.pause(id)}.value
            changing.remove(id)
            if let doomed {try? FileManager.default.removeItem(at:doomed)}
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
    // MARK: Library

    /// Every selected video of every torrent, including ones still downloading.
    var media:[MediaItem]{
        var list:[MediaItem]=[]
        for job in jobs {list.append(contentsOf:media(of:job))}
        return list
    }
    func media(of job:Transfer)->[MediaItem]{
        let folderName=job.snapshot.Folder
        guard !folderName.isEmpty else{return []}
        let finished=job.snapshot.finished
        guard let files=job.files,!files.isEmpty else{
            return self.files(job).filter(isVideo).enumerated().map{offset,url in
                MediaItem(id:folderName+"#"+url.lastPathComponent,transferID:job.id,index:-1-offset,name:url.lastPathComponent,
                          torrent:job.title,length:0,fraction:1,complete:true,url:url)
            }
        }
        let choosing=job.snapshot.Phase=="select"
        var list:[MediaItem]=[]
        for file in files where (file.Selected || choosing) && file.Length>0 {
            guard videoExtensions.contains((file.Path as NSString).pathExtension.lowercased()) else{continue}
            if file.Length<200_000_000,file.name.lowercased().contains("sample"),files.count>1 {continue}
            let done=finished || (file.Selected && file.complete)
            let fraction=done ? 1.0 : min(1.0,Double(file.Done)/Double(file.Length))
            list.append(MediaItem(id:folderName+"#\(file.Index)",transferID:job.id,index:file.Index,name:file.name,
                                  torrent:job.title,length:file.Length,fraction:fraction,complete:done,url:nil))
        }
        return list
    }
    /// The video a torrent's Play button should open: what was being watched, else the first episode or the largest file.
    func mainVideo(_ job:Transfer)->MediaItem?{
        let list=media(of:job)
        if let last=list.compactMap({item in WatchStore.shared.entry(item.id).map{(item,$0)}}).filter({!$0.1.finished}).max(by:{$0.1.updated<$1.1.updated}) {return last.0}
        if let first=list.filter({$0.parsed.episode != nil}).min(by:{$0.order<$1.order}) {return first}
        return list.max{$0.length<$1.length}
    }
    func play(_ item:MediaItem){
        prepareTask?.cancel()
        preparing=nil
        if let local=localItem(item) {playing=local;return}
        guard item.index>=0,!item.complete else{banner=String(localized:"The file is no longer on this iPad.");return}
        preparing=item.transferID
        prepareTask=Task{
            let value=await prepare(item)
            if Task.isCancelled {return}
            preparing=nil
            if let value {playing=value}
            else{banner=String(localized:"The video could not be started. Check that the torrent has active seeds.")}
        }
    }
    func localURL(_ item:MediaItem)->URL?{localItem(item)?.url}
    private func localItem(_ item:MediaItem)->PlayItem?{
        guard item.complete,let job=jobs.first(where:{$0.id==item.transferID}) else{return nil}
        let file=job.files?.first{$0.Index==item.index}
        guard let url=item.url ?? file.flatMap({location(job,$0)}) else{return nil}
        return PlayItem(item,url:url,streaming:false)
    }
    /// Starts the torrent if needed and waits until the engine can serve the file while it downloads.
    func prepare(_ item:MediaItem) async->PlayItem?{
        if let local=localItem(item) {return local}
        let id=item.transferID
        guard item.index>=0,let index=jobs.firstIndex(where:{$0.id==id}) else{return nil}
        prompted.insert(id)
        var wanted=Set(jobs[index].selection ?? [])
        let known = !wanted.isEmpty
        if jobs[index].snapshot.Phase=="select" {
            for file in jobs[index].files ?? [] where subtitleExtensions.contains((file.Path as NSString).pathExtension.lowercased()) {wanted.insert(file.Index)}
            wanted.insert(item.index)
            applySelection(id,wanted)
        }else if known,!wanted.contains(item.index) {
            wanted.insert(item.index)
            applySelection(id,wanted)
        }
        if let row=jobs.firstIndex(where:{$0.id==id}),!jobs[row].snapshot.active,!changing.contains(id) {
            jobs[row].snapshot.Phase="queued";jobs[row].snapshot.Message=""
            persist()
        }
        schedule(force:id)
        background.userStarted(jobs)
        let file=item.index
        for _ in 0..<80 {
            let url=await Task.detached(priority:.userInitiated){Engine.stream(id,file)}.value
            if Task.isCancelled {return nil}
            if let url {return PlayItem(item,url:url,streaming:true)}
            guard let job=jobs.first(where:{$0.id==id}),job.snapshot.Phase != "error" else{return nil}
            try? await Task.sleep(nanoseconds:500_000_000)
            if Task.isCancelled {return nil}
        }
        return nil
    }
    func cancelPreparing(){prepareTask?.cancel();preparing=nil}
    func playFile(_ url:URL){
        let size=(try? url.resourceValues(forKeys:[.fileSizeKey]).fileSize) ?? 0
        playing=PlayItem(id:"file:\(url.lastPathComponent):\(size)",url:url,title:ParsedTitle(url.lastPathComponent).display,
                         transferID:nil,index:nil,streaming:false)
    }
    func play(key:String){
        if let item=media.first(where:{$0.id==key}) {play(item)}
    }
    /// The following episode of the same show.
    func next(after item:PlayItem)->MediaItem?{
        guard let current=media.first(where:{$0.id==item.id}),current.parsed.episode != nil else{return nil}
        return media.filter{$0.entryID==current.entryID && $0.order>current.order}.min{$0.order<$1.order}
    }
    var continueWatching:[(MediaItem,WatchEntry)]{
        var list:[(MediaItem,WatchEntry)]=[]
        for item in media {
            if let entry=WatchStore.shared.entry(item.id),!entry.finished,entry.position>0.005 {list.append((item,entry))}
        }
        return list.sorted{$0.1.updated>$1.1.updated}
    }
    /// Subtitle files of the same torrent that are completely downloaded.
    func subtitleFiles(for item:PlayItem)->[URL]{
        guard let id=item.transferID,let job=jobs.first(where:{$0.id==id}),let files=job.files else{return []}
        guard let video=files.first(where:{$0.Index==item.index}) else{return []}
        let single=files.filter{videoExtensions.contains(($0.Path as NSString).pathExtension.lowercased()) && $0.Selected}.count<=1
        let base=((video.name as NSString).deletingPathExtension).lowercased()
        var list:[URL]=[]
        for file in files where file.Selected && (file.complete || job.snapshot.finished) && file.Length>0 {
            guard subtitleExtensions.contains((file.Path as NSString).pathExtension.lowercased()) else{continue}
            guard single || file.Path.lowercased().contains(base) else{continue}
            if let url=location(job,file) {list.append(url)}
        }
        return list
    }
}
let subtitleExtensions:Set<String>=["srt","vtt","ass","ssa"]
