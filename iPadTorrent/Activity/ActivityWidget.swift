import SwiftUI
import WidgetKit
import ActivityKit

@main struct PadTorrentActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: TransferActivity.self) { context in
            let status = context.state
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Label("PadTorrent", systemImage: "arrow.down.circle.fill")
                        .foregroundStyle(.teal)
                        .font(.subheadline.weight(.semibold))
                    Spacer()
                    if let progress = status.percent { Text("\(progress)%").monospacedDigit() }
                }
                Text(status.title).font(.headline).lineLimit(1)
                if let progress = status.percent {
                    ProgressView(value: Double(progress), total: 100).tint(.teal)
                }
                Text(status.detail).font(.caption).foregroundStyle(.secondary)
            }
            .padding(16)
            .activitySystemActionForegroundColor(.teal)
            .widgetURL(URL(string:"padtorrent://transfers"))
        } dynamicIsland: { context in
            let status = context.state
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Image(systemName: "arrow.down.circle.fill").foregroundStyle(.teal)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    if let progress = status.percent { Text("\(progress)%").monospacedDigit() }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading) {
                        Text(status.title).lineLimit(1)
                        Text(status.detail).font(.caption).foregroundStyle(.secondary)
                        if let progress = status.percent {
                            ProgressView(value: Double(progress), total: 100).tint(.teal)
                        }
                    }
                }
            } compactLeading: {
                Image(systemName: "arrow.down.circle.fill").foregroundStyle(.teal)
            } compactTrailing: {
                if let progress = status.percent { Text("\(progress)%").monospacedDigit() }
                else { Text("\(status.transfers)") }
            } minimal: {
                Image(systemName: "arrow.down.circle").foregroundStyle(.teal)
            }.widgetURL(URL(string:"padtorrent://transfers"))
        }
    }
}
