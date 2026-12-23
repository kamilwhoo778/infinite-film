import SwiftUI

enum PlayerPanel { case subtitles, audio, speed, color }

/// A VLC track name such as "SDH - [Czech]" split into a language in the user's own language and a note.
struct TrackLabel {
    let title: String
    let note: String?
    let code: String?

    private static let codes: [String: String] = {
        let english = Locale(identifier: "en")
        var map: [String: String] = ["greek, modern": "el", "slovenian": "sl", "norwegian": "no", "malay": "ms"]
        for language in Locale.LanguageCode.isoLanguageCodes {
            let code = language.identifier
            if code.count == 2, let name = english.localizedString(forLanguageCode: code) { map[name.lowercased()] = code }
        }
        return map
    }()

    init(_ raw: String) {
        guard raw.hasSuffix("]"), let open = raw.range(of: "[", options: .backwards) else {
            title = raw
            note = nil
            code = nil
            return
        }
        let language = String(raw[open.upperBound...].dropLast())
        let found = Self.codes[language.lowercased()]
        let localized = found.flatMap { Locale.current.localizedString(forLanguageCode: $0) } ?? language
        let rest = String(raw[..<open.lowerBound]).trimmingCharacters(in: CharacterSet(charactersIn: " -"))
        title = localized.prefix(1).uppercased() + localized.dropFirst()
        code = found
        note = rest.isEmpty || rest.range(of: "^Track \\d+$", options: .regularExpression) != nil ? nil : rest
    }
}

/// Values are passed in instead of observing the player, so the running clock never rebuilds the list.
struct TrackPanel<Footer: View>: View, Equatable {
    let heading: LocalizedStringKey
    let tracks: [MediaTrack]
    let selected: Int32
    let allowsOff: Bool
    let stamp: String
    let select: (Int32) -> Void
    @ViewBuilder let footer: () -> Footer

    nonisolated static func == (a: Self, b: Self) -> Bool {
        a.tracks == b.tracks && a.selected == b.selected && a.stamp == b.stamp
    }
    private func preferred(_ track: MediaTrack) -> Bool {
        let code = TrackLabel(track.name).code
        return code == "sk" || code == "cs"
    }
    var body: some View {
        let first = tracks.filter(preferred)
        let rest = tracks.filter { !preferred($0) }
        List {
            Section(heading) {
                if allowsOff { row(String(localized: "Off"), nil, selected < 0) { select(-1) } }
                ForEach(first) { track in trackRow(track) }
                if first.isEmpty { ForEach(rest) { track in trackRow(track) } }
            }
            footer()
            if !first.isEmpty && !rest.isEmpty {
                Section("Other languages") { ForEach(rest) { track in trackRow(track) } }
            }
        }
        .listStyle(.insetGrouped)
        .frame(minWidth: 340, idealWidth: 360, minHeight: 320, idealHeight: 560)
        .tint(.teal)
    }
    private func trackRow(_ track: MediaTrack) -> some View {
        let label = TrackLabel(track.name)
        return row(label.title, label.note, track.id == selected) { select(track.id) }
    }
    private func row(_ title: String, _ note: String?, _ on: Bool, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).foregroundStyle(Color.primary)
                    if let note { Text(note).font(.caption).foregroundStyle(Color.secondary) }
                }
                Spacer()
                if on { Image(systemName: "checkmark").fontWeight(.semibold).foregroundStyle(.teal) }
            }.contentShape(Rectangle())
        }.accessibilityAddTraits(on ? .isSelected : [])
    }
}
