import SwiftUI

/// Picture settings applied to the finished video image by the system compositor,
/// so they work for every format and don't slow down decoding.
struct ColorLook: Equatable {
    var saturation = 1.0
    var contrast = 1.0
    var brightness = 0.0
    /// -1 cool … 1 warm
    var warmth = 0.0

    var tint: Color {
        let amount = min(1, max(-1, warmth))
        if amount >= 0 { return Color(red: 1, green: 1 - 0.07 * amount, blue: 1 - 0.22 * amount) }
        return Color(red: 1 + 0.18 * amount, green: 1 + 0.05 * amount, blue: 1)
    }
}

enum ColorProfile: String, CaseIterable, Identifiable {
    case original, vivid, pop, cinema, warm, cool, night, noir, custom
    var id: String { rawValue }
    var name: LocalizedStringKey {
        switch self {
        case .original: return "Original"
        case .vivid: return "Vivid"
        case .pop: return "Pop"
        case .cinema: return "Cinema"
        case .warm: return "Warm"
        case .cool: return "Cool"
        case .night: return "Night"
        case .noir: return "Noir"
        case .custom: return "Custom"
        }
    }
    var note: LocalizedStringKey {
        switch self {
        case .original: return "The picture as it was made"
        case .vivid: return "Slightly richer colors"
        case .pop: return "Strong colors and contrast"
        case .cinema: return "Deeper shadows, softer colors"
        case .warm: return "Golden, cozy tone"
        case .cool: return "Clean, bluish tone"
        case .night: return "Darker and warmer for evenings"
        case .noir: return "Black and white"
        case .custom: return "Your own settings"
        }
    }
    var look: ColorLook {
        switch self {
        case .original, .custom: return ColorLook()
        case .vivid: return ColorLook(saturation: 1.18, contrast: 1.05)
        case .pop: return ColorLook(saturation: 1.38, contrast: 1.13, brightness: 0.015)
        case .cinema: return ColorLook(saturation: 0.92, contrast: 1.12, brightness: -0.01, warmth: 0.25)
        case .warm: return ColorLook(saturation: 1.08, contrast: 1.03, warmth: 0.6)
        case .cool: return ColorLook(saturation: 1.05, contrast: 1.06, warmth: -0.5)
        case .night: return ColorLook(saturation: 0.95, contrast: 0.97, brightness: -0.06, warmth: 0.8)
        case .noir: return ColorLook(saturation: 0, contrast: 1.18)
        }
    }
}

/// Keeps the choice between videos. Reading it here keeps the rest of the player from redrawing.
struct ColorLookModifier: ViewModifier {
    @AppStorage("padtorrent.color") private var profile = ColorProfile.original
    @AppStorage("padtorrent.color.saturation") private var saturation = 1.0
    @AppStorage("padtorrent.color.contrast") private var contrast = 1.0
    @AppStorage("padtorrent.color.brightness") private var brightness = 0.0
    @AppStorage("padtorrent.color.warmth") private var warmth = 0.0
    func body(content: Content) -> some View {
        let look = profile == .custom ? ColorLook(saturation: saturation, contrast: contrast, brightness: brightness, warmth: warmth) : profile.look
        content
            .saturation(look.saturation)
            .contrast(look.contrast)
            .brightness(look.brightness)
            .colorMultiply(look.tint)
    }
}

struct ColorPanel: View {
    @AppStorage("padtorrent.color") private var profile = ColorProfile.original
    @AppStorage("padtorrent.color.saturation") private var saturation = 1.0
    @AppStorage("padtorrent.color.contrast") private var contrast = 1.0
    @AppStorage("padtorrent.color.brightness") private var brightness = 0.0
    @AppStorage("padtorrent.color.warmth") private var warmth = 0.0

    var body: some View {
        List {
            Section("Picture") {
                ForEach(ColorProfile.allCases) { item in
                    Button { pick(item) } label: {
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(item.name).foregroundStyle(Color.primary)
                                Text(item.note).font(.caption).foregroundStyle(Color.secondary)
                            }
                            Spacer()
                            if profile == item { Image(systemName: "checkmark").fontWeight(.semibold).foregroundStyle(.teal) }
                        }.contentShape(Rectangle())
                    }.accessibilityAddTraits(profile == item ? .isSelected : [])
                }
            }
            if profile == .custom {
                Section("Custom") {
                    slider("Colors", $saturation, 0...2)
                    slider("Contrast", $contrast, 0.7...1.5)
                    slider("Brightness", $brightness, -0.25...0.25)
                    slider("Temperature", $warmth, -1...1)
                    Button("Reset") { set(ColorLook()) }
                }
            }
        }
        .frame(minWidth: 340, idealWidth: 360, minHeight: 320, idealHeight: 620)
        .tint(.teal)
    }
    private func slider(_ name: LocalizedStringKey, _ value: Binding<Double>, _ range: ClosedRange<Double>) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(name).font(.subheadline)
            Slider(value: value, in: range).accessibilityLabel(Text(name))
        }.padding(.vertical, 4)
    }
    private func pick(_ item: ColorProfile) {
        // Fine-tuning starts from the profile that was on the screen.
        if item == .custom && profile != .custom && profile != .original { set(profile.look) }
        profile = item
    }
    private func set(_ look: ColorLook) {
        saturation = look.saturation
        contrast = look.contrast
        brightness = look.brightness
        warmth = look.warmth
    }
}
