import SwiftUI

// Lenguaje Sala: marrón muy oscuro para el fondo, butaca y palco para las superficies, pantalla para el texto.
nonisolated extension Color {
    static let sala = Color("Sala")
    static let butaca = Color(hex: 0x241D18)
    static let palco = Color(hex: 0x2E251E)
    static let pantalla = Color(hex: 0xF1EADC)
    static let acomodador = Color(hex: 0xA99D8B)
    /// Texto sobre el color de acento.
    static let tinta = Color(hex: 0x24180A)
    static let borde = Color(hex: 0x39312C)

    init(hex: UInt32) {
        self.init(red: Double(hex >> 16 & 0xFF) / 255, green: Double(hex >> 8 & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }
}

nonisolated extension ShapeStyle where Self == Color {
    static var sala: Color { .sala }
    static var butaca: Color { .butaca }
    static var palco: Color { .palco }
    static var pantalla: Color { .pantalla }
    static var acomodador: Color { .acomodador }
    static var tinta: Color { .tinta }
    static var borde: Color { .borde }
}

nonisolated enum Accent: String, CaseIterable, Identifiable {
    case gold, amber, coral, rose, sage, sky, violet, cream

    var id: String { rawValue }

    var label: String {
        switch self {
        case .gold: "Ámbar"
        case .amber: "Naranja"
        case .coral: "Coral"
        case .rose: "Rosa"
        case .sage: "Salvia"
        case .sky: "Cielo"
        case .violet: "Violeta"
        case .cream: "Crema"
        }
    }

    var color: Color {
        switch self {
        case .gold: Color(hex: 0xE4C07A)
        case .amber: Color(hex: 0xE3944A)
        case .coral: Color(hex: 0xE07A5F)
        case .rose: Color(hex: 0xD9899D)
        case .sage: Color(hex: 0x8FBF9F)
        case .sky: Color(hex: 0x7EB6D6)
        case .violet: Color(hex: 0xB7A0E0)
        case .cream: Color(hex: 0xF4EEE3)
        }
    }
}

nonisolated extension EnvironmentValues {
    @Entry var accent: Color = Accent.gold.color
    /// Espacio en el que la portada se convierte en ficha.
    @Entry var zoomSpace: Namespace.ID?
}

// Fraunces para títulos y Outfit para el resto. Escalan con el tamaño de texto del sistema.
nonisolated extension Font {
    static func display(_ size: CGFloat) -> Font { .custom("FilmsFraunces-Display", size: size, relativeTo: .title) }
    /// Títulos de sección y frases: Fraunces sin negrita.
    static func serifRegular(_ size: CGFloat) -> Font { .custom("FilmsFraunces-Regular", size: size, relativeTo: .body) }
    static func serif(_ size: CGFloat) -> Font { .custom("FilmsFraunces-Text", size: size, relativeTo: .body) }

    static func sans(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font {
        let name = switch weight {
        case .medium: "FilmsOutfit-Medium"
        case .semibold: "FilmsOutfit-SemiBold"
        default: "FilmsOutfit-Regular"
        }
        return .custom(name, size: size, relativeTo: .body)
    }
}

nonisolated enum Metrics {
    static let margin: CGFloat = 13
    static let posterRadius: CGFloat = 10
}

/// Botón grande de la app: «Ver tráiler».
struct PrimaryButtonStyle: ButtonStyle {
    @Environment(\.accent) private var accent

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.sans(17, .semibold))
            .foregroundStyle(.tinta)
            .frame(maxWidth: .infinity, minHeight: 51)
            .background(accent, in: .rect(cornerRadius: 15))
            .opacity(configuration.isPressed ? 0.85 : 1)
    }
}

/// Acción secundaria: misma altura que la principal, sin competir con ella.
struct QuietButtonStyle: ButtonStyle {
    var on = false
    @Environment(\.accent) private var accent
    @Environment(\.isEnabled) private var enabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.sans(15, .medium))
            .lineLimit(1)
            .foregroundStyle(on ? accent : .pantalla)
            .padding(.horizontal, 13)
            .frame(maxWidth: .infinity, minHeight: 46)
            .background(.palco, in: .rect(cornerRadius: 13))
            .opacity(!enabled ? 0.45 : configuration.isPressed ? 0.75 : 1)
    }
}

/// Selector de dos a cuatro opciones del mismo peso: Casa/Cine, Los dos/Solo yo…
struct Segmented<Value: Hashable>: View {
    let title: String
    @Binding var selection: Value
    let options: [Value]
    let label: (Value) -> String
    @Namespace private var space
    @Environment(\.accent) private var accent

    init(_ title: String, selection: Binding<Value>, options: [Value], label: @escaping (Value) -> String) {
        self.title = title
        _selection = selection
        self.options = options
        self.label = label
    }

    var body: some View {
        HStack(spacing: 0) {
            ForEach(options, id: \.self) { option in
                let on = option == selection
                Button { withAnimation(.snappy(duration: 0.22)) { selection = option } } label: {
                    Text(label(option))
                        .font(.sans(15, on ? .semibold : .regular))
                        .foregroundStyle(on ? .tinta : .acomodador)
                        .lineLimit(1)
                        .padding(.horizontal, 13)
                        .frame(maxWidth: .infinity, minHeight: 38)
                        .background { if on { Capsule().fill(accent).matchedGeometryEffect(id: "elegida", in: space) } }
                        .contentShape(.capsule)
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .padding(3)
        .background(.butaca, in: .capsule)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(title)
        .sensoryFeedback(.selection, trigger: selection)
    }
}

/// Pastilla de una tira de opciones (géneros, días, secciones).
struct Chip: View {
    let text: String
    let on: Bool
    let action: () -> Void

    init(_ text: String, on: Bool, action: @escaping () -> Void) {
        self.text = text
        self.on = on
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            Text(text)
                .font(.sans(14, on ? .medium : .regular))
                .foregroundStyle(on ? .sala : .acomodador)
                .padding(.horizontal, 15)
                .frame(minHeight: 38)
                .background(on ? .pantalla : .butaca, in: .capsule)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}
