import ActivityKit
import Foundation

struct TransferActivity: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var title: String
        var transfers: Int
        var percent: Int?
        var rate: Int64
        var paused: Bool

        var detail: String {
            if paused { return "Open PadTorrent to continue" }
            if rate > 0 {
                return ByteCountFormatter.string(fromByteCount: rate, countStyle: .file) + "/s"
            }
            return percent == nil ? "Finding peers" : "Downloading"
        }
    }
    var name: String
}
