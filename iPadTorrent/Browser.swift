import SwiftUI
import WebKit

struct BrowserView:View {
    let onMagnet:(String)->Bool
    let onTorrent:(URL,String)->Void
    let onError:(String)->Void
    @Environment(\.dismiss) private var dismiss
    @StateObject private var page=BrowserState()
    @State private var address=""
    @FocusState private var typing:Bool

    var body:some View {
        NavigationStack{
            VStack(spacing:0){
                HStack(spacing:10){
                    Button("Back",systemImage:"chevron.left"){page.web.goBack()}.disabled(!page.canGoBack).labelStyle(.iconOnly)
                    Button("Forward",systemImage:"chevron.right"){page.web.goForward()}.disabled(!page.canGoForward).labelStyle(.iconOnly)
                    TextField("Search web or enter address",text:$address)
                        .autocorrectionDisabled().textInputAutocapitalization(.never).submitLabel(.go).focused($typing)
                        .padding(9).background(.quaternary,in:RoundedRectangle(cornerRadius:11))
                        .onSubmit(go)
                    Button("Go",systemImage:"arrow.right.circle.fill",action:go).labelStyle(.iconOnly)
                }.padding(12)
                if page.loading{ProgressView().frame(maxWidth:.infinity)}
                if page.url==nil{
                    ContentUnavailableView("Find a torrent",systemImage:"safari",description:Text("Search the web, paste a magnet link, or enter a website address."))
                }
                WebFrame(web:page.web)
                    .frame(maxWidth:.infinity,maxHeight:page.url==nil ? 0:.infinity)
                if let notice=page.notice{
                    Text(notice).font(.footnote.weight(.medium)).padding(10).frame(maxWidth:.infinity)
                }
            }.navigationTitle("Browser").navigationBarTitleDisplayMode(.inline)
                .toolbar{
                    ToolbarItem(placement:.topBarLeading){Button("Done"){dismiss()}}
                    ToolbarItem(placement:.topBarTrailing){
                        Button("Reload",systemImage:"arrow.clockwise"){page.web.reload()}.disabled(page.url==nil)
                    }
                }
                .onChange(of:page.url){_,url in if !typing,let url{address=url.absoluteString}}
                .task{
                    page.magnet={link in
                        page.notice=onMagnet(link) ? "Magnet sent to transfers.":"Invalid magnet link."
                    }
                    page.torrent={url,name in onTorrent(url,name);page.notice="Torrent file sent to transfers."}
                    page.failure={message in page.notice=message;onError(message)}
                }
        }
    }

    private func go(){
        typing=false
        let text=address.trimmingCharacters(in:.whitespacesAndNewlines)
        guard !text.isEmpty else{return}
        if text.lowercased().hasPrefix("magnet:") {page.magnet?(text);return}
        let url:URL?
        if let direct=URL(string:text),BrowserState.isWeb(direct),direct.host != nil{
            url=direct
        }else if !text.contains(" "),text.contains("."),let direct=URL(string:"https://"+text),direct.host != nil{
            url=direct
        }else{
            var search=URLComponents(string:"https://duckduckgo.com/")
            search?.queryItems=[URLQueryItem(name:"q",value:text)]
            url=search?.url
        }
        if let url {page.web.load(URLRequest(url:url));page.url=url;page.notice=nil}
    }
}
private struct WebFrame:UIViewRepresentable{
    let web:WKWebView
    func makeUIView(context:Context)->WKWebView{web}
    func updateUIView(_ uiView:WKWebView,context:Context){}
}
@MainActor private final class BrowserState:NSObject,ObservableObject,WKNavigationDelegate,WKUIDelegate,WKDownloadDelegate{
    let web:WKWebView
    @Published var url:URL?
    @Published var loading=false
    @Published var canGoBack=false
    @Published var canGoForward=false
    @Published var notice:String?
    var magnet:((String)->Void)?
    var torrent:((URL,String)->Void)?
    var failure:((String)->Void)?
    private var downloads:[ObjectIdentifier:(URL,String)]=[:]

    override init(){
        let configuration=WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        web=WKWebView(frame:.zero,configuration:configuration)
        super.init()
        web.navigationDelegate=self
        web.uiDelegate=self
        web.allowsBackForwardNavigationGestures=true
    }
    static func isWeb(_ url:URL)->Bool{
        ["http","https"].contains(url.scheme?.lowercased() ?? "")
    }
    func webView(_ view:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping(WKNavigationActionPolicy)->Void){
        guard let link=action.request.url else{decisionHandler(.cancel);return}
        if link.scheme?.lowercased()=="magnet"{
            if action.navigationType == .linkActivated {magnet?(link.absoluteString)}
            else{notice="Open the magnet link by tapping it directly."}
            decisionHandler(.cancel)
            return
        }
        guard Self.isWeb(link) else {decisionHandler(.cancel);return}
        if link.pathExtension.lowercased()=="torrent", action.navigationType == .linkActivated{
            decisionHandler(.download);return
        }
        decisionHandler(.allow)
    }
    func webView(_ view:WKWebView,decidePolicyFor response:WKNavigationResponse,decisionHandler:@escaping(WKNavigationResponsePolicy)->Void){
        let response=response.response
        let torrentType=response.mimeType?.lowercased()=="application/x-bittorrent"
        let torrentFilename=response.suggestedFilename?.lowercased().hasSuffix(".torrent")==true ||
            response.url?.pathExtension.lowercased()=="torrent"
        if torrentType || torrentFilename {
            guard response.expectedContentLength < 0 || response.expectedContentLength<=4*1024*1024 else{
                notice="The .torrent file must be 4 MB or smaller."
                decisionHandler(.cancel);return
            }
            decisionHandler(.download);return
        }
        decisionHandler(response.url.map(Self.isWeb)==true ? .allow:.cancel)
    }
    func webView(_ webView:WKWebView,navigationAction:WKNavigationAction,didBecome download:WKDownload){download.delegate=self}
    func webView(_ webView:WKWebView,navigationResponse:WKNavigationResponse,didBecome download:WKDownload){download.delegate=self}
    func download(_ download:WKDownload,decideDestinationUsing response:URLResponse,suggestedFilename:String,completionHandler:@escaping(URL?)->Void){
        guard response.url.map(Self.isWeb)==true,
              response.expectedContentLength >= 0,response.expectedContentLength<=4*1024*1024 else{
            completionHandler(nil)
            notice="This site did not provide a supported torrent download. Import the file from Files instead."
            return
        }
        let location=FileManager.default.temporaryDirectory.appending(path:UUID().uuidString+".torrent")
        downloads[ObjectIdentifier(download)]=(location,suggestedFilename)
        completionHandler(location)
    }
    func downloadDidFinish(_ download:WKDownload){
        guard let entry=downloads.removeValue(forKey:ObjectIdentifier(download)) else{return}
        defer{try? FileManager.default.removeItem(at:entry.0)}
        torrent?(entry.0,entry.1)
    }
    func download(_ download:WKDownload,didFailWithError error:Error,resumeData:Data?){
        if let entry=downloads.removeValue(forKey:ObjectIdentifier(download)){try? FileManager.default.removeItem(at:entry.0)}
        notice=error.localizedDescription
    }
    func webView(_ view:WKWebView,didStartProvisionalNavigation navigation:WKNavigation!){loading=true;refresh(view)}
    func webView(_ view:WKWebView,didFinish navigation:WKNavigation!){loading=false;refresh(view)}
    func webView(_ view:WKWebView,didFailProvisionalNavigation navigation:WKNavigation!,withError error:Error){
        loading=false
        if (error as NSError).code != NSURLErrorCancelled {notice=error.localizedDescription}
    }
    func webView(_ view:WKWebView,didFail navigation:WKNavigation!,withError error:Error){loading=false;notice=error.localizedDescription}
    func webView(_ view:WKWebView,createWebViewWith configuration:WKWebViewConfiguration,for action:WKNavigationAction,windowFeatures:WKWindowFeatures)->WKWebView?{
        if action.targetFrame==nil,action.navigationType == .linkActivated,let target=action.request.url,Self.isWeb(target){view.load(action.request)}
        return nil
    }
    private func refresh(_ view:WKWebView){
        if let current=view.url{url=current}
        canGoBack=view.canGoBack;canGoForward=view.canGoForward
    }
}
