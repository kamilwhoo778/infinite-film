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
    var popularity: Double?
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
                              poster: row["poster_path"] as? String, backdrop: row["backdrop_path"] as? String, popularity: row["popularity"] as? Double))
        }
        return list
    }
    /// TMDB lists availability per country, so the biggest catalogues are merged into one worldwide list.
    static func onVOD(show: Bool, since: String? = nil) async throws -> [Title] {
        var query = ["sort_by": "popularity.desc", "with_watch_monetization_types": "flatrate|free|ads|rent|buy"]
        if let since { query[show ? "first_air_date.gte" : "primary_release_date.gte"] = since }
        let base = query
        let path = show ? "discover/tv" : "discover/movie"
        return try await withThrowingTaskGroup(of: [Title].self) { group in
            for region in ["US", "GB", "DE", "FR", "CZ", "SK", "KR", "IN"] {
                group.addTask {
                    var query = base
                    query["watch_region"] = region
                    return try await titles(path, show: show, query)
                }
            }
            var map: [String: Title] = [:]
            var problem: Error?
            while let next = await group.nextResult() {
                switch next {
                case let .success(list): for title in list { map[title.id] = title }
                case let .failure(error): problem = error
                }
            }
            if map.isEmpty, let problem { throw problem }
            return Array(map.values.sorted { ($0.popularity ?? 0) > ($1.popularity ?? 0) }.prefix(40))
        }
    }
    /// Keeps only titles that a streaming service offers in at least one country.
    static func available(_ list: [Title]) async -> [Title] {
        await withTaskGroup(of: String?.self) { group in
            for title in list { group.addTask { ((try? await offers(title)) ?? []).isEmpty ? nil : title.id } }
            var found = Set<String>()
            for await id in group { if let id { found.insert(id) } }
            return list.filter { found.contains($0.id) }
        }
    }
    static func offers(_ title: Title) async throws -> [VODOffer] {
        let root = try await call(title.id + "/watch/providers")
        let results = root["results"] as? [String: Any] ?? [:]
        let near = ["CZ", "SK"]
        let countries = near + results.keys.filter { !near.contains($0) }.sorted {
            (Locale.current.localizedString(forRegionCode: $0) ?? $0).localizedStandardCompare(Locale.current.localizedString(forRegionCode: $1) ?? $1) == .orderedAscending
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
            let offer = VODOffer(country: code, link: (info["link"] as? String).flatMap { URL(string: $0) }, subscription: services(info, ["flatrate"]),
                            free: services(info, ["free", "ads"]), paid: services(info, ["rent", "buy"]))
            return offer.subscription.isEmpty && offer.free.isEmpty && offer.paid.isEmpty ? nil : offer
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
    @State private var fresh: [Title] = []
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
                    row("New on VOD", fresh)
                    row("Trending shows", shows)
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
            async let a = TMDB.onVOD(show: false)
            async let b = TMDB.onVOD(show: true)
            async let c = TMDB.onVOD(show: false, since: Date().addingTimeInterval(-150 * 86_400).formatted(.iso8601.year().month().day()))
            let (newFilms, newShows, newFresh) = try await (a, b, c)
            films = newFilms
            shows = newShows
            fresh = newFresh
            error = nil
        } catch { if !Task.isCancelled { self.error = error.localizedDescription } }
    }
    private func find() async {
        guard !query.isEmpty, !TMDB.key.isEmpty else { results = []; return }
        try? await Task.sleep(nanoseconds: 350_000_000)
        if Task.isCancelled { return }
        if let list = try? await TMDB.titles("search/multi", show: nil, ["query": query]) {
            let ready = await TMDB.available(list)
            if !Task.isCancelled { results = ready }
        }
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
    @State private var showAll = false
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
                    let near = offers.filter { $0.country == "CZ" || $0.country == "SK" }
                    let rest = offers.filter { $0.country != "CZ" && $0.country != "SK" }
                    if offers.isEmpty { Text("Not on any streaming service yet.").foregroundStyle(.secondary) }
                    ForEach(near) { offer in country(offer) }
                    if !rest.isEmpty {
                        DisclosureGroup(isExpanded: $showAll) {
                            LazyVStack(alignment: .leading, spacing: 16) { ForEach(rest) { offer in country(offer) } }.padding(.top, 14)
                        } label: { Text("Other countries: \(rest.count)").font(.headline) }.frame(maxWidth: 720)
                    }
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
            do {
                let list = try await TMDB.offers(title)
                offers = list
                showAll = !list.contains { $0.country == "CZ" || $0.country == "SK" }
            } catch { if !Task.isCancelled { self.error = error.localizedDescription } }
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
