import Foundation

struct SubtitleCue: Equatable {
    let start: Double
    let end: Double
    let text: String
}

struct SubtitleTrack {
    let cues: [SubtitleCue]

    /// Decodes subtitle text: UTF-16 with BOM, UTF-8, then Czech/Slovak legacy encodings.
    static func decodeText(_ data: Data) -> String? {
        let hasUTF16BOM = data.starts(with: [0xff, 0xfe]) || data.starts(with: [0xfe, 0xff])
        return (hasUTF16BOM ? String(data: data, encoding: .utf16) : nil)
            ?? String(data: data, encoding: .utf8)
            ?? String(data: data, encoding: .windowsCP1250)
            ?? String(data: data, encoding: .isoLatin2)
    }

    init(data: Data) throws {
        guard let raw = Self.decodeText(data) else { throw SubtitleError.unreadable }
        let text = raw.replacingOccurrences(of: "\u{FEFF}", with: "")
            .replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")
        var result: [SubtitleCue] = []
        let lines = text.components(separatedBy: "\n")
        var i = 0
        while i < lines.count {
            let time = lines[i].components(separatedBy: "-->")
            guard time.count == 2, let start = Self.seconds(time[0]), let end = Self.seconds(time[1]), end > start else {
                i += 1
                continue
            }
            i += 1
            var body: [String] = []
            while i < lines.count, !lines[i].trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                body.append(lines[i])
                i += 1
            }
            let caption = body.joined(separator: "\n")
                .replacingOccurrences(of: "<[^>]*>", with: "", options: .regularExpression)
                .replacingOccurrences(of: "&amp;", with: "&")
                .replacingOccurrences(of: "&lt;", with: "<")
                .replacingOccurrences(of: "&gt;", with: ">")
                .replacingOccurrences(of: "&nbsp;", with: " ")
                .trimmingCharacters(in: .whitespacesAndNewlines)
            if !caption.isEmpty { result.append(.init(start: start, end: end, text: caption)) }
        }
        guard !result.isEmpty else { throw SubtitleError.unreadable }
        cues = result.sorted { $0.start < $1.start }
    }

    private static func seconds(_ input: String) -> Double? {
        guard let token = input.split(whereSeparator: \.isWhitespace).first else { return nil }
        let values = token.replacingOccurrences(of: ",", with: ".").split(separator: ":")
        guard values.count == 2 || values.count == 3,
              let seconds = Double(values[values.count - 1]), seconds.isFinite, (0..<60).contains(seconds),
              let minutes = Int(values[values.count - 2]), (0..<60).contains(minutes) else { return nil }
        let hours = values.count == 3 ? Int(values[0]) : 0
        guard let hours, (0...100).contains(hours) else { return nil }
        return Double(hours * 3600 + minutes * 60) + seconds
    }

    func caption(at time: Double) -> String {
        var low = 0
        var high = cues.count
        while low < high {
            let middle = (low + high) / 2
            if cues[middle].start <= time { low = middle + 1 } else { high = middle }
        }
        guard low > 0 else { return "" }
        let cue = cues[low - 1]
        return time < cue.end ? cue.text : ""
    }
}

enum SubtitleError: LocalizedError {
    case unreadable, tooLarge
    var errorDescription: String? {
        switch self {
        case .unreadable: return "No readable SRT or WebVTT subtitles were found."
        case .tooLarge: return "The subtitle file must be 4 MB or smaller."
        }
    }
}
