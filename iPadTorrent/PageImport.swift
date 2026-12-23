import SwiftUI
import WebKit

struct PageTorrent: Identifiable, Hashable {
    let id: String
    let name: String
    let magnet: Bool
}

/// Finds the magnet links and .torrent files on one web page the user gives us.
@MainActor enum PageReader {
    static func address(_ text: String) -> URL? {
        var value = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !value.isEmpty, !value.contains(" ") else { return nil }
        if !value.contains("://") { value = "https://" + value }
        guard let url = URL(string: value), ["http", "https"].contains(url.scheme?.lowercased() ?? ""), url.host()?.contains(".") == true else { return nil }
        return url
    }
    static func read(_ url: URL) async throws -> [PageTorrent] {
        var problem: Error?
        do {
            var request = URLRequest(url: url)
            request.timeoutInterval = 20
            let (data, response) = try await URLSession.shared.data(for: request)
            if data.count < 12_000_000, let text = String(data: data, encoding: .utf8) ?? String(data: data, encoding: .isoLatin2) {
                let found = torrents(in: text, base: response.url ?? url)
                if !found.isEmpty { return found }
            }
        } catch { problem = error }
        try Task.checkCancellation()
        // Many pages build their list with scripts, so let a web view render it.
        if let text = await PageRenderer.render(url) { return torrents(in: text, base: url) }
        if let problem { throw problem }
        return []
    }
    static func torrents(in html: String, base: URL) -> [PageTorrent] {
        var list: [PageTorrent] = []
        var seen = Set<String>()
        func matches(_ pattern: String) -> [String] {
            guard let regex = try? NSRegularExpression(pattern: pattern, options: .caseInsensitive) else { return [] }
            return regex.matches(in: html, range: NSRange(html.startIndex..., in: html)).compactMap { match in
                Range(match.range(at: 1), in: html).map { String(html[$0]) }
            }
        }
        func plain(_ text: String) -> String {
            text.replacingOccurrences(of: "&amp;", with: "&").replacingOccurrences(of: "&#38;", with: "&").replacingOccurrences(of: "&#x26;", with: "&")
        }
        for raw in matches("(magnet:\\?[^\"'<>\\s\\\\]+)") {
            let link = plain(raw)
            let items = URLComponents(string: link)?.queryItems ?? []
            guard let hash = items.first(where: { $0.name == "xt" })?.value?.lowercased(), seen.insert(hash).inserted else { continue }
            let name = items.first(where: { $0.name == "dn" })?.value?.replacingOccurrences(of: "+", with: " ") ?? hash
            list.append(PageTorrent(id: link, name: name, magnet: true))
        }
        for raw in matches("href\\s*=\\s*[\"']([^\"']+\\.torrent(?:\\?[^\"']*)?)[\"']") {
            guard let link = URL(string: plain(raw), relativeTo: base)?.absoluteURL, ["http", "https"].contains(link.scheme ?? ""),
                  seen.insert(link.absoluteString).inserted else { continue }
            list.append(PageTorrent(id: link.absoluteString, name: link.deletingPathExtension().lastPathComponent, magnet: false))
        }
        return Array(list.prefix(500))
    }
}

@MainActor private final class PageRenderer: NSObject, WKNavigationDelegate {
    private var continuation: CheckedContinuation<Bool, Never>?
    static func render(_ url: URL) async -> String? {
        let helper = PageRenderer()
        let setup = WKWebViewConfiguration()
        setup.mediaTypesRequiringUserActionForPlayback = .all
        let view = WKWebView(frame: CGRect(x: 0, y: 0, width: 1024, height: 1366), configuration: setup)
        view.navigationDelegate = helper
        let timeout = Task {
            try? await Task.sleep(nanoseconds: 25_000_000_000)
            if !Task.isCancelled { helper.finish(true) }
        }
        let loaded = await withCheckedContinuation { continuation in
            helper.continuation = continuation
            view.load(URLRequest(url: url))
        }
        timeout.cancel()
        guard loaded else { return nil }
        var text: String?
        for _ in 0..<4 {
            text = (try? await view.evaluateJavaScript("document.documentElement.outerHTML")) as? String
            if let text, text.range(of: "magnet:?", options: .caseInsensitive) != nil { break }
            try? await Task.sleep(nanoseconds: 1_200_000_000)
        }
        view.stopLoading()
        return text
    }
    private func finish(_ value: Bool) {
        continuation?.resume(returning: value)
        continuation = nil
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { finish(true) }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { finish(false) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { finish(false) }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        decisionHandler(["http", "https", "about"].contains(action.request.url?.scheme?.lowercased() ?? "") ? .allow : .cancel)
    }
}

struct PageImportSheet: View {
    @ObservedObject var model: DownloadModel
    var start = ""
    let finished: () -> Void
    @Environment(\.dismiss) private var dismiss
    @AppStorage("padtorrent.pages") private var savedText = ""
    @State private var address = ""
    @State private var found: [PageTorrent] = []
    @State private var chosen = Set<String>()
    @State private var page: URL?
    @State private var message: String?
    @State private var loading = false
    @State private var adding = false
    @State private var work: Task<Void, Never>?

    private var saved: [String] { savedText.split(separator: "\n").map(String.init) }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    HStack {
                        TextField("Web page address", text: $address).keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled().submitLabel(.go).onSubmit(load)
                        if loading { ProgressView() } else { Button("Find", action: load).disabled(address.isEmpty) }
                    }
                    if let message { Text(message).foregroundStyle(.orange) }
                } footer: { Text("PadTorrent reads this one page and lists the magnet links and .torrent files on it.") }
                if !found.isEmpty {
                    Section {
                        Button(chosen.count == found.count ? "None" : "All") { chosen = chosen.count == found.count ? [] : Set(found.map(\.id)) }
                        ForEach(found) { item in
                            Button { if chosen.remove(item.id) == nil { chosen.insert(item.id) } } label: {
                                HStack(spacing: 14) {
                                    Image(systemName: chosen.contains(item.id) ? "checkmark.circle.fill" : "circle").font(.title3).foregroundStyle(chosen.contains(item.id) ? Color.teal : Color.secondary)
                                    Text(verbatim: item.name).foregroundStyle(Color.primary).lineLimit(3)
                                    Spacer(minLength: 0)
                                }.contentShape(Rectangle())
                            }.accessibilityAddTraits(chosen.contains(item.id) ? .isSelected : [])
                        }
                    } header: { Text("Found: \(found.count)") }
                }
                if !saved.isEmpty {
                    Section("Recent pages") {
                        ForEach(saved, id: \.self) { text in
                            Button { address = text; load() } label: { Text(verbatim: text).foregroundStyle(Color.primary).lineLimit(1) }
                        }.onDelete { offsets in
                            var list = saved
                            list.remove(atOffsets: offsets)
                            savedText = list.joined(separator: "\n")
                        }
                    }
                }
            }
            .navigationTitle("Add from web page").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Add (\(chosen.count))", action: add).disabled(chosen.isEmpty || adding) }
            }
        }
        .onAppear { if address.isEmpty && !start.isEmpty { address = start; load() } }
        .onDisappear { work?.cancel() }
    }
    private func load() {
        guard let url = PageReader.address(address) else { message = String(localized: "Enter a valid web address."); return }
        work?.cancel()
        loading = true
        message = nil
        found = []
        chosen = []
        work = Task {
            do {
                let list = try await PageReader.read(url)
                if Task.isCancelled { return }
                found = list
                if list.count == 1 { chosen = Set(list.map(\.id)) }
                if list.isEmpty { message = String(localized: "No magnet links on this page. Try the page of one specific torrent, or open it in the browser.") }
                else {
                    let text = url.absoluteString
                    savedText = ([text] + saved.filter { $0 != text }).prefix(10).joined(separator: "\n")
                }
            } catch {
                if Task.isCancelled { return }
                message = error.localizedDescription
            }
            loading = false
        }
    }
    private func add() {
        adding = true
        let picks = found.filter { chosen.contains($0.id) }
        Task {
            var count = 0
            for item in picks {
                if item.magnet {
                    if model.addFromPage(magnet: item.id) { count += 1 }
                } else if let url = URL(string: item.id), let (data, _) = try? await URLSession.shared.data(from: url), data.first == UInt8(ascii: "d") {
                    if model.addFromPage(torrent: data, name: item.name) { count += 1 }
                }
            }
            adding = false
            if count > 0 {
                dismiss()
                finished()
            } else { message = String(localized: "Nothing was added. These torrents may already be in your list.") }
        }
    }
}
