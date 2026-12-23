import SwiftUI
import UIKit
import WidgetKit

struct ContinueEntry: TimelineEntry {
    let date: Date
    let items: [WidgetItem]
}

struct ContinueProvider: TimelineProvider {
    func placeholder(in context: Context) -> ContinueEntry { ContinueEntry(date: Date(), items: []) }
    func getSnapshot(in context: Context, completion: @escaping (ContinueEntry) -> Void) {
        completion(ContinueEntry(date: Date(), items: SharedStore.read()))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<ContinueEntry>) -> Void) {
        completion(Timeline(entries: [ContinueEntry(date: Date(), items: SharedStore.read())], policy: .never))
    }
}

struct ContinueCard: View {
    let item: WidgetItem
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            poster.frame(maxWidth: .infinity, maxHeight: .infinity).clipShape(RoundedRectangle(cornerRadius: 10))
            Text(item.title).font(.caption.weight(.semibold)).lineLimit(1)
            ProgressView(value: item.progress).tint(.teal)
        }
    }
    @ViewBuilder private var poster: some View {
        if let name = item.poster, let url = SharedStore.folder?.appending(path: name), let image = UIImage(contentsOfFile: url.path) {
            Color.clear.overlay { Image(uiImage: image).resizable().scaledToFill() }.clipped()
        } else {
            ZStack { Color.teal.opacity(0.2); Image(systemName: "film").font(.title2).foregroundStyle(.teal) }
        }
    }
}

struct ContinueWatchingView: View {
    @Environment(\.widgetFamily) private var family
    let entry: ContinueEntry
    var body: some View {
        if entry.items.isEmpty {
            VStack(spacing: 8) {
                Image(systemName: "play.rectangle").font(.title2).foregroundStyle(.teal)
                Text("Nothing in progress").font(.caption).foregroundStyle(.secondary)
            }
        } else if family == .systemSmall {
            ContinueCard(item: entry.items[0]).widgetURL(SharedStore.link(entry.items[0].id))
        } else {
            HStack(spacing: 12) {
                ForEach(entry.items.prefix(family == .systemMedium ? 3 : 4)) { item in
                    Link(destination: SharedStore.link(item.id) ?? URL(string: "padtorrent://library")!) { ContinueCard(item: item) }
                }
            }
        }
    }
}

struct ContinueWatchingWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ContinueWatching", provider: ContinueProvider()) { entry in
            ContinueWatchingView(entry: entry).containerBackground(.background, for: .widget)
        }
        .configurationDisplayName("Continue watching")
        .description("Pick up where you left off.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

@main struct PadTorrentWidgets: WidgetBundle {
    var body: some Widget {
        PadTorrentActivityWidget()
        ContinueWatchingWidget()
    }
}
