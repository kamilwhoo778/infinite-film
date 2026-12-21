import ActivityKit
import Foundation

/// App-driven Live Activity. Used when the system background task (iPadOS 26+) isn't running.
@MainActor final class LiveTransfer {
    private var activity: Activity<TransferActivity>?
    private var lastUpdate = Date.distantPast
    private var desired: TransferActivity.ContentState?
    private var revision = 0

    /// - Parameters:
    ///   - visible: the app is on screen (a new activity can only be requested then).
    ///   - running: the engine keeps working (foreground or kept alive in the background).
    func update(_ jobs: [Transfer], visible: Bool, running: Bool, enabled: Bool) {
        let active = jobs.filter { $0.snapshot.downloading || ($0.snapshot.Phase == "queued") }
        let measured = active.filter { $0.snapshot.Total > 0 }
        var doneBytes: Double = 0
        var totalBytes: Double = 0
        for item in measured {
            doneBytes += Double(item.snapshot.Done)
            totalBytes += Double(item.snapshot.Total)
        }
        let fraction: Double = totalBytes > 0 ? min(1, doneBytes / totalBytes) : 0
        let percentage: Int? = measured.isEmpty ? nil : Int(fraction * 100)
        var rateSum: Double = 0
        for item in active { rateSum += max(0, item.snapshot.Down) }
        let summary: TransferActivity.ContentState? = active.isEmpty || !enabled ? nil : .init(
            title: active.count == 1 ? active[0].title : "\(active.count) downloads",
            transfers: active.count,
            percent: percentage,
            rate: running ? Int64(rateSum) : 0,
            paused: !running
        )

        if activity == nil, enabled { activity = Activity<TransferActivity>.activities.first }
        if let current = activity, current.activityState == .dismissed || current.activityState == .ended {
            activity = nil
            if summary == desired && !visible { return }
        }
        let externalChange = summary?.paused != desired?.paused || summary?.transfers != desired?.transfers
        if summary != nil, !externalChange, Date().timeIntervalSince(lastUpdate) < (activity == nil ? 10 : 3) { return }
        guard summary != desired || (summary == nil && activity != nil) || (summary != nil && visible && activity == nil) else { return }
        desired = summary
        revision += 1
        let cycle = revision
        lastUpdate = Date()

        guard let summary else {
            let previous = Activity<TransferActivity>.activities
            activity = nil
            Task {
                for item in previous {
                    await item.end(nil, dismissalPolicy: .immediate)
                }
            }
            return
        }
        let content = ActivityContent(state: summary, staleDate: running ? Date().addingTimeInterval(60) : nil)
        if let current = activity {
            Task {
                guard cycle == self.revision else { return }
                await current.update(content)
            }
        } else if visible, ActivityAuthorizationInfo().areActivitiesEnabled {
            do {
                activity = try Activity<TransferActivity>.request(
                    attributes: TransferActivity(name: "PadTorrent"), content: content, pushType: nil
                )
            } catch {
                // Transfers continue if Live Activities are disabled by the device or signer.
            }
        }
    }
}
