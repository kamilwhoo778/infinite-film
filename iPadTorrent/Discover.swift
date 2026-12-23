import SwiftUI

struct Title: Codable, Identifiable, Hashable {
    let tmdb: Int
    let show: Bool
    let name: String
    let year: String
    let overview: String
    let rating: Double
    let poster: String?
    let backdrop: String?
    var id: String { (show ? "tv/" : "movie/") + String(tmdb) }
    var posterURL: URL? { poster.flatMap { URL(string: "https://image.tmdb.org/t/p/w500" + $0) } }
    var backdropURL: URL? { backdrop.flatMap { URL(string: "https://image.tmdb.org/t/p/w1280" + $0) } }
}
struct VODService: Identifiable, Hashable {
    let id: String
    let name: String
    let logo: URL?
}
struct VODOffer: Identifiable {
    let country: String
    let link: URL?
    let subscription: [VODService]
    let free: [VODService]
    let paid: [VODService]
    var id: String { country }
}

enum TMDB {
    struct Failure: LocalizedError { let text: String; var errorDescription: String? { text } }
    static var key: String { (UserDefaults.standard.string(forKey: "padtorrent.tmdb") ?? "").trimmingCharacters(in: .whitespacesAndNewlines) }
    static func call(_ path: String, _ query: [String: String] = [:]) async throws -> [String: Any] {
        let key = key
        var items = query.map { URLQueryItem(name: $0.key, value: $0.value) }
        if !key.hasPrefix("ey") { items.append(URLQueryItem(name: "api_key", value: key)) }
        var parts = URLComponents(string: "https://api.themoviedb.org/3/" + path)!
        parts.queryItems = items
        var request = URLRequest(url: parts.url!)
        request.timeoutInterval = 20
        if key.hasPrefix("ey") { request.setValue("Bearer " + key, forHTTPHeaderField: "Authorization") }
        let (data, response) = try await URLSession.shared.data(for: request)
        let root = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw Failure(text: "TMDB: " + (root["status_message"] as? String ?? "?")) }
        return root
    }
    static var language: String { Locale.preferredLanguages.first ?? "sk-SK" }
    static func titles(_ path: String, show: Bool?, _ query: [String: String] = [:]) async throws -> [Title] {
        var query = query
        query["language"] = language
        let root = try await call(path, query)
        var list: [Title] = []
        for row in root["results"] as? [[String: Any]] ?? [] {
            let kind = row["media_type"] as? String
            guard let id = row["id"] as? Int, kind != "person" else { continue }
            let date = row["release_date"] as? String ?? row["first_air_date"] as? String ?? ""
            list.append(Title(tmdb: id, show: show ?? (kind == "tv"), name: row["title"] as? String ?? row["name"] as? String ?? "?",
                              year: String(date.prefix(4)), overview: row["overview"] as? String ?? "", rating: row["vote_average"] as? Double ?? 0,
                              poster: row["poster_path"] as? String, backdrop: row["backdrop_path"] as? String))
        }
        return list
    }
    static func offers(_ title: Title) async throws -> [VODOffer] {
        let root = try await call(title.id + "/watch/providers")
        let results = root["results"] as? [String: Any] ?? [:]
        var countries = ["CZ", "SK"]
        if let home = Locale.current.region?.identifier {
            countries.removeAll { $0 == home }
            countries.insert(home, at: 0)
        }
        func services(_ info: [String: Any], _ kinds: [String]) -> [VODService] {
            var seen = Set<String>()
            var list: [VODService] = []
            for kind in kinds {
                for row in info[kind] as? [[String: Any]] ?? [] {
                    guard let name = row["provider_name"] as? String, seen.insert(name).inserted else { continue }
                    list.append(VODService(id: name, name: name, logo: (row["logo_path"] as? String).flatMap { URL(string: "https://image.tmdb.org/t/p/w92" + $0) }))
                }
            }
            return list
        }
        return countries.compactMap { code in
            guard let info = results[code] as? [String: Any] else { return nil }
            return VODOffer(country: code, link: (info["link"] as? String).flatMap { URL(string: $0) }, subscription: services(info, ["flatrate"]),
                            free: services(info, ["free", "ads"]), paid: services(info, ["rent", "buy"]))
        }
    }
    static func trailer(_ title: Title) async -> URL? {
        guard let root = try? await call(title.id + "/videos") else { return nil }
        let rows = (root["results"] as? [[String: Any]] ?? []).filter { $0["site"] as? String == "YouTube" }
        let pick = rows.first { $0["type"] as? String == "Trailer" } ?? rows.first
        return (pick?["key"] as? String).flatMap { URL(string: "https://www.youtube.com/watch?v=" + $0) }
    }
}

@MainActor final class Watchlist: ObservableObject {
    static let shared = Watchlist()
    @Published private(set) var titles: [Title] = []
    private init() {
        if let data = UserDefaults.standard.data(forKey: "padtorrent.watchlist") { titles = (try? JSONDecoder().decode([Title].self, from: data)) ?? [] }
    }
    func contains(_ title: Title) -> Bool { titles.contains { $0.id == title.id } }
    func toggle(_ title: Title) {
        if contains(title) { titles.removeAll { $0.id == title.id } } else { titles.insert(title, at: 0) }
        UserDefaults.standard.set(try? JSONEncoder().encode(titles), forKey: "padtorrent.watchlist")
    }
}

struct DiscoverScreen: View {
    @AppStorage("padtorrent.tmdb") private var key = ""
    @ObservedObject private var watchlist = Watchlist.shared
    @State private var films: [Title] = []
    @State private var shows: [Title] = []
    @State private var cinema: [Title] = []
    @State private var results: [Title] = []
    @State private var search = ""
    @State private var error: String?
    private let columns = [GridItem(.adaptive(minimum: 140, maximum: 200), spacing: 20, alignment: .top)]
    private var query: String { search.trimmingCharacters(in: .whitespaces) }

    var body: some View {
        NavigationStack {
            Group {
                if TMDB.key.isEmpty { setup } else { content }
            }
            .navigationTitle("Discover")
            .navigationDestination(for: Title.self) { TitleScreen(title: $0) }
        }
        .task(id: key) { await load() }
        .task(id: query) { await find() }
    }
    private var setup: some View {
        Form {
            Section {
                SecureField("TMDB API key", text: $key)
                Link("Get a free key", destination: URL(string: "https://www.themoviedb.org/settings/api")!)
            } footer: { Text("Trending films and shows come from TMDB. Sign up there for free, copy the API key and paste it here once.") }
        }
    }
    private var content: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 30) {
                if let error { Text(error).foregroundStyle(.orange).padding(.horizontal, 24) }
                if query.isEmpty {
                    if !watchlist.titles.isEmpty { row("Watchlist", watchlist.titles) }
                    row("Trending films", films)
                    row("Trending shows", shows)
                    row("In cinemas", cinema)
                } else {
                    LazyVGrid(columns: columns, alignment: .leading, spacing: 24) { ForEach(results) { card($0) } }.padding(.horizontal, 24)
                }
                Text("Data from TMDB, streaming availability from JustWatch.").font(.caption).foregroundStyle(.secondary).padding(.horizontal, 24)
            }.padding(.vertical, 16)
        }
        .searchable(text: $search, prompt: "Films and shows")
        .refreshable { await load() }
        .overlay { if films.isEmpty && shows.isEmpty && error == nil && query.isEmpty { ProgressView() } }
    }
    @ViewBuilder private func row(_ heading: LocalizedStringKey, _ titles: [Title]) -> some View {
        if !titles.isEmpty {
            VStack(alignment: .leading, spacing: 14) {
                Text(heading).font(.title2.bold()).padding(.horizontal, 24).accessibilityAddTraits(.isHeader)
                ScrollView(.horizontal, showsIndicators: false) {
                    LazyHStack(alignment: .top, spacing: 18) { ForEach(titles) { title in card(title).frame(width: 150) } }.padding(.horizontal, 24)
                }
            }
        }
    }
    private func card(_ title: Title) -> some View {
        NavigationLink(value: title) {
            VStack(alignment: .leading, spacing: 8) {
                RemotePoster(url: title.posterURL)
                Text(verbatim: title.name).font(.subheadline.weight(.semibold)).lineLimit(1)
                HStack(spacing: 6) {
                    Text(verbatim: title.year)
                    if title.rating > 0 { Text(verbatim: "★ " + String(format: "%.1f", title.rating)) }
                }.font(.caption).foregroundStyle(.secondary)
            }.contentShape(Rectangle()).accessibilityElement(children: .combine)
        }.buttonStyle(.plain).hoverEffect(.lift)
    }
    private func load() async {
        guard !TMDB.key.isEmpty else { return }
        if !films.isEmpty { try? await Task.sleep(nanoseconds: 200_000_000) } else { try? await Task.sleep(nanoseconds: 500_000_000) }
        if Task.isCancelled { return }
        do {
            async let a = TMDB.titles("trending/movie/week", show: false)
            async let b = TMDB.titles("trending/tv/week", show: true)
            async let c = TMDB.titles("movie/now_playing", show: false, ["region": Locale.current.region?.identifier ?? "SK"])
            let (newFilms, newShows, newCinema) = try await (a, b, c)
            films = newFilms
            shows = newShows
            cinema = newCinema
            error = nil
        } catch { if !Task.isCancelled { self.error = error.localizedDescription } }
    }
    private func find() async {
        guard !query.isEmpty, !TMDB.key.isEmpty else { results = []; return }
        try? await Task.sleep(nanoseconds: 350_000_000)
        if Task.isCancelled { return }
        if let list = try? await TMDB.titles("search/multi", show: nil, ["query": query]) { results = list }
    }
}

private struct RemotePoster: View {
    let url: URL?
    var body: some View {
        Color(.secondarySystemBackground).aspectRatio(2 / 3, contentMode: .fit)
            .overlay {
                AsyncImage(url: url) { image in image.resizable().scaledToFill() } placeholder: { Image(systemName: "film").font(.largeTitle).foregroundStyle(.tertiary) }
            }
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous)).accessibilityHidden(true)
    }
}

private struct TitleScreen: View {
    let title: Title
    @ObservedObject private var watchlist = Watchlist.shared
    @State private var offers: [VODOffer]?
    @State private var trailer: URL?
    @State private var error: String?
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 28) {
                HStack(alignment: .top, spacing: 28) {
                    RemotePoster(url: title.posterURL).frame(width: 200)
                    VStack(alignment: .leading, spacing: 14) {
                        Text(verbatim: title.name).font(.largeTitle.bold()).fixedSize(horizontal: false, vertical: true)
                        HStack(spacing: 12) {
                            if title.rating > 0 { Label(String(format: "%.1f", title.rating), systemImage: "star.fill").foregroundStyle(.yellow) }
                            Text(verbatim: title.year).foregroundStyle(.secondary)
                        }.font(.subheadline)
                        HStack(spacing: 12) {
                            let saved = watchlist.contains(title)
                            Button { watchlist.toggle(title) } label: { Label(saved ? "On your watchlist" : "Add to watchlist", systemImage: saved ? "checkmark" : "plus") }.buttonStyle(.bordered)
                            if let trailer { Link(destination: trailer) { Label("Trailer", systemImage: "play.rectangle") }.buttonStyle(.bordered) }
                        }
                        Text(verbatim: title.overview).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                    }.frame(maxWidth: 720, alignment: .leading)
                }
                Text("Where to watch").font(.title2.bold()).accessibilityAddTraits(.isHeader)
                if let error { Text(error).foregroundStyle(.orange) }
                else if let offers {
                    if offers.isEmpty { Text("Not on any streaming service in your region yet.").foregroundStyle(.secondary) }
                    ForEach(offers) { offer in country(offer) }
                } else { ProgressView() }
            }.padding(24).frame(maxWidth: .infinity, alignment: .leading)
        }
        .background {
            AsyncImage(url: title.backdropURL) { image in
                Color.clear.overlay { image.resizable().scaledToFill().blur(radius: 50).opacity(0.25) }.clipped()
            } placeholder: { Color.clear }.ignoresSafeArea()
        }
        .navigationBarTitleDisplayMode(.inline)
        .task {
            do { offers = try await TMDB.offers(title) } catch { if !Task.isCancelled { self.error = error.localizedDescription } }
            trailer = await TMDB.trailer(title)
        }
    }
    private func country(_ offer: VODOffer) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(verbatim: Locale.current.localizedString(forRegionCode: offer.country) ?? offer.country).font(.headline)
            services("Subscription", offer.subscription)
            services("Free", offer.free)
            services("Rent or buy", offer.paid)
            if let link = offer.link { Link("Open the offers", destination: link) }
        }.padding(20).frame(maxWidth: 720, alignment: .leading).background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    }
    @ViewBuilder private func services(_ heading: LocalizedStringKey, _ list: [VODService]) -> some View {
        if !list.isEmpty {
            VStack(alignment: .leading, spacing: 8) {
                Text(heading).font(.subheadline).foregroundStyle(.secondary)
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(alignment: .top, spacing: 14) {
                        ForEach(list) { service in
                            VStack(spacing: 6) {
                                AsyncImage(url: service.logo) { image in image.resizable() } placeholder: { Color(.tertiarySystemFill) }
                                    .frame(width: 52, height: 52).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                                Text(verbatim: service.name).font(.caption2).multilineTextAlignment(.center).lineLimit(2).frame(width: 76)
                            }
                        }
                    }
                }
            }
        }
    }
}
