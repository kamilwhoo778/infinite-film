import AVFoundation
import BackgroundTasks
import UIKit
import UserNotifications

/// Keeps transfers alive after the app leaves the screen.
///
/// * iPadOS 26+: a BGContinuedProcessingTask, which the system shows as a Live Activity with progress.
/// * Any version: a silent, mixable audio session (UIBackgroundModes `audio`) so the engine is not suspended.
@MainActor final class BackgroundTransfers {
    static let shared = BackgroundTransfers()

    private(set) var isKeepingAlive = false
    var hasSystemTask: Bool { systemTask != nil }

    private let engine = AVAudioEngine()
    private var node: AVAudioPlayerNode?
    private var observers: [NSObjectProtocol] = []
    private var systemTask: AnyObject?
    private var registered = false
    private var submitted = false
    private var notificationsRequested = false
    private var lastSubtitle = ""
    private var lastProgress: Int64 = -1
    private var wantKeepAlive = false

    private init() {}

    private var permittedIdentifiers: [String] {
        Bundle.main.object(forInfoDictionaryKey: "BGTaskSchedulerPermittedIdentifiers") as? [String] ?? []
    }
    private var taskIdentifier: String? {
        let permitted = permittedIdentifiers
        let preferred = (Bundle.main.bundleIdentifier ?? "local.kamil.padtorrent") + ".transfers"
        if permitted.contains(preferred) { return preferred }
        return permitted.first
    }

    /// Call once while the app is launching.
    func registerTasks() {
        guard !registered else { return }
        #if compiler(>=6.2)
        if #available(iOS 26.0, *), let identifier = taskIdentifier {
            registered = BGTaskScheduler.shared.register(forTaskWithIdentifier: identifier, using: nil) { task in
                guard let task = task as? BGContinuedProcessingTask else {
                    task.setTaskCompleted(success: false)
                    return
                }
                Task { @MainActor in BackgroundTransfers.shared.attach(task) }
            }
        }
        #endif
    }

    func prepare() {
        guard observers.isEmpty else { return }
        let center = NotificationCenter.default
        observers.append(center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { note in
            let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
            let ended = raw.flatMap(AVAudioSession.InterruptionType.init(rawValue:)) == .ended
            Task { @MainActor in if ended { BackgroundTransfers.shared.restartAudio() } }
        })
        observers.append(center.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) { _ in
            Task { @MainActor in BackgroundTransfers.shared.restartAudio() }
        })
        observers.append(center.addObserver(forName: AVAudioSession.mediaServicesWereResetNotification, object: nil, queue: .main) { _ in
            Task { @MainActor in BackgroundTransfers.shared.resetAudio() }
        })
        observers.append(center.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { _ in
            Task { @MainActor in BackgroundTransfers.shared.restartAudio() }
        })
    }

    // MARK: State updates

    func update(_ jobs: [Transfer], keepAlive: Bool, foreground: Bool) {
        let downloading = jobs.filter { $0.snapshot.downloading }
        let working = !downloading.isEmpty || jobs.contains { $0.snapshot.Phase == "queued" }
        wantKeepAlive = keepAlive && working
        if wantKeepAlive { startKeepAlive() } else { stopKeepAlive() }

        #if compiler(>=6.2)
        if #available(iOS 26.0, *), let task = systemTask as? BGContinuedProcessingTask {
            guard working else {
                finishSystemTask(success: true)
                return
            }
            var total: Int64 = 0
            var done: Int64 = 0
            var rate: Double = 0
            for item in downloading {
                let size = max(Int64(0), item.snapshot.Total)
                total += size
                done += max(Int64(0), min(item.snapshot.Done, size))
                rate += max(0.0, item.snapshot.Down)
            }
            var permille: Int64 = 0
            if total > 0 { permille = Int64(Double(done) / Double(total) * 1000) }
            if task.progress.totalUnitCount != 1000 { task.progress.totalUnitCount = 1000 }
            if permille != lastProgress {
                task.progress.completedUnitCount = permille
                lastProgress = permille
            }
            var title = "PadTorrent"
            if downloading.count == 1 { title = downloading[0].title }
            else if downloading.count > 1 { title = "\(downloading.count) downloads" }
            var subtitle = "Waiting in queue"
            if !downloading.isEmpty {
                let speed = bytes(rate)
                subtitle = "\(permille / 10)% · \(speed)/s"
            }
            if subtitle != lastSubtitle {
                task.updateTitle(title, subtitle: subtitle)
                lastSubtitle = subtitle
            }
        }
        #endif
    }

    /// Call right after the user starts or resumes a transfer (the system requires a user action).
    func userStarted(_ jobs: [Transfer]) {
        #if compiler(>=6.2)
        guard #available(iOS 26.0, *), registered, systemTask == nil, !submitted, let identifier = taskIdentifier else { return }
        let pending = jobs.contains { $0.snapshot.downloading || $0.snapshot.Phase == "queued" }
        guard pending else { return }
        let request = BGContinuedProcessingTaskRequest(identifier: identifier, title: "PadTorrent", subtitle: "Starting downloads")
        request.strategy = .queue
        do {
            try BGTaskScheduler.shared.submit(request)
            submitted = true
        } catch {
            submitted = false
        }
        #endif
    }

    #if compiler(>=6.2)
    @available(iOS 26.0, *)
    private func attach(_ task: BGContinuedProcessingTask) {
        submitted = false
        systemTask = task
        lastSubtitle = ""
        lastProgress = -1
        task.progress.totalUnitCount = 1000
        task.expirationHandler = {
            Task { @MainActor in BackgroundTransfers.shared.finishSystemTask(success: false) }
        }
    }
    #endif

    private func finishSystemTask(success: Bool) {
        #if compiler(>=6.2)
        if #available(iOS 26.0, *), let task = systemTask as? BGContinuedProcessingTask {
            task.setTaskCompleted(success: success)
        }
        #endif
        systemTask = nil
        submitted = false
    }

    // MARK: Silent audio

    private func startKeepAlive() {
        guard !isKeepingAlive else { return }
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
            try session.setActive(true)
            guard let format = AVAudioFormat(standardFormatWithSampleRate: 44_100, channels: 1),
                  let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 44_100) else { return }
            buffer.frameLength = buffer.frameCapacity
            if let channels = buffer.floatChannelData {
                for channel in 0..<Int(format.channelCount) {
                    channels[channel].update(repeating: 0, count: Int(buffer.frameLength))
                }
            }
            let player = AVAudioPlayerNode()
            engine.attach(player)
            engine.connect(player, to: engine.mainMixerNode, format: format)
            engine.prepare()
            try engine.start()
            player.scheduleBuffer(buffer, at: nil, options: .loops, completionHandler: nil)
            player.play()
            node = player
            isKeepingAlive = true
        } catch {
            teardownAudio()
        }
    }

    private func stopKeepAlive() {
        guard isKeepingAlive || node != nil else { return }
        teardownAudio()
    }

    private func teardownAudio() {
        if let node {
            node.stop()
            if engine.isRunning { engine.stop() }
            engine.detach(node)
        } else if engine.isRunning {
            engine.stop()
        }
        node = nil
        isKeepingAlive = false
    }

    private func restartAudio() {
        guard wantKeepAlive else { return }
        if isKeepingAlive, engine.isRunning, node?.isPlaying == true { return }
        teardownAudio()
        startKeepAlive()
    }

    private func resetAudio() {
        teardownAudio()
        if wantKeepAlive { startKeepAlive() }
    }

    // MARK: Notifications

    func requestNotifications() {
        guard !notificationsRequested else { return }
        notificationsRequested = true
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
    }

    func notify(title: String, body: String) {
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = .default
        let request = UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil)
        UNUserNotificationCenter.current().add(request, withCompletionHandler: nil)
    }
}
