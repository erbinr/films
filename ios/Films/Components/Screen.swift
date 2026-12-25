import FilmsCore
import SwiftUI

/// La luz de la pantalla sobre la sala: los colores de la portada, desenfocados, detrás del contenido.
struct ScreenLight: View {
    let url: String?
    var strength = 0.55

    var body: some View {
        RemoteImage(url: posterURL(url, size: .thumb)) { Color.clear }
            .frame(height: 460)
            .blur(radius: 70, opaque: true)
            .saturation(1.25)
            .opacity(strength)
            .mask { LinearGradient(colors: [.black, .black.opacity(0.7), .clear], startPoint: .top, endPoint: .bottom) }
            .id(url)
            .transition(.opacity)
            .frame(maxHeight: .infinity, alignment: .top)
            .background(Color.sala)
            .ignoresSafeArea()
            .overlay { StatusShade() }
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }
}

/// Sombra detrás de la hora y la batería, para que se lean aunque la imagen sea clara.
struct StatusShade: View {
    var body: some View {
        LinearGradient(stops: [.init(color: .sala.opacity(0.8), location: 0), .init(color: .sala.opacity(0.55), location: 0.55), .init(color: .clear, location: 1)],
                       startPoint: .top, endPoint: .bottom)
            .frame(height: 105)
            .frame(maxHeight: .infinity, alignment: .top)
            .ignoresSafeArea()
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }
}

/// Pantalla principal de una pestaña, sin cabecera: al desplazarse, una franja evita que el contenido pase por debajo de la hora.
private struct RootScreen: ViewModifier {
    @Environment(Router.self) private var router
    @State private var scrolled = false

    func body(content: Content) -> some View {
        content
            .scrollIndicators(.hidden)
            .onScrollGeometryChange(for: Bool.self) { $0.contentOffset.y + $0.contentInsets.top > 6 } action: { _, now in scrolled = now }
            .onScrollPhaseChange { _, phase in if phase == .interacting { router.revealed = nil } }
            .overlay(alignment: .top) {
                Color.clear.frame(height: 0)
                    .background(Color.sala, ignoresSafeAreaEdges: .top)
                    .opacity(scrolled ? 1 : 0)
                    .animation(.easeOut(duration: 0.15), value: scrolled)
                    .allowsHitTesting(false)
            }
    }
}

extension View {
    func rootScreen() -> some View { modifier(RootScreen()) }
}

/// Superficie agrupada, como las listas de Ajustes de iOS con los colores de la sala.
struct Panel<Content: View>: View {
    var title: String?
    var note: String?
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            if let title { Text(title).font(.display(21)).foregroundStyle(.pantalla).accessibilityAddTraits(.isHeader) }
            VStack(spacing: 0) {
                Group(subviews: content) { rows in
                    ForEach(rows) { row in
                        row.padding(.horizontal, 15)
                        if row.id != rows.last?.id { Rectangle().fill(Color.borde.opacity(0.7)).frame(height: 1).padding(.leading, 15) }
                    }
                }
            }
            .background(.butaca, in: .rect(cornerRadius: 16))
            if let note { Text(note).font(.sans(13)).foregroundStyle(.acomodador).padding(.horizontal, 4) }
        }
    }
}

/// Vacío con una salida: qué falta y qué hacer.
struct EmptyNote: View {
    let text: String
    var action: String?
    var run: () -> Void = {}
    @Environment(\.accent) private var accent

    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            Text(text).font(.serifRegular(19)).lineSpacing(3).foregroundStyle(.pantalla)
            if let action {
                Button(action, action: run).font(.sans(17, .medium)).foregroundStyle(accent).frame(minHeight: 44).buttonStyle(.plain)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.top, 25)
    }
}

/// Un día que se cambia tocándolo.
struct DayButton: View {
    let day: String
    var label: String?
    var from: String?
    let onPick: (String) -> Void
    @State private var open = false
    @Environment(\.accent) private var accent

    var body: some View {
        let today = Format.today()
        let first = from.flatMap(Format.date) ?? .distantPast
        Button { open = true } label: {
            Text(label ?? Diary.label(day, today: today)).foregroundStyle(accent).frame(minHeight: 32).contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityHint("Cambia el día")
        .popover(isPresented: $open) {
            DatePicker("Día", selection: Binding(get: { Format.date(day) ?? .now }, set: { onPick(Diary.clampDay(Format.today($0), today: today)); open = false }),
                       in: first...max(first, Format.date(today) ?? .now), displayedComponents: .date)
                .datePickerStyle(.graphical)
                .environment(\.timeZone, Format.lisbon)
                .environment(\.locale, Locale(identifier: "es"))
                .frame(width: 320, height: 330)
                .padding(9)
                .presentationCompactAdaptation(.popover)
                .presentationBackground(Color.palco)
        }
    }
}

struct ToastView: View {
    @Environment(AccountStore.self) private var account
    @Environment(\.accent) private var accent

    var body: some View {
        if let toast = account.toast {
            HStack(spacing: 13) {
                Text(toast.text).font(.sans(15)).foregroundStyle(.pantalla).fixedSize(horizontal: false, vertical: true)
                if let undo = toast.undo {
                    Button("Deshacer", action: undo).font(.sans(15, .semibold)).foregroundStyle(accent).frame(minHeight: 44).buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 17)
            .frame(minHeight: 48)
            .background(.palco, in: .rect(cornerRadius: 16))
            .overlay { RoundedRectangle(cornerRadius: 16).strokeBorder(toast.failed ? Color(hex: 0xE07A5F).opacity(0.7) : .borde) }
            .shadow(color: .black.opacity(0.4), radius: 14, y: 6)
            .padding(.horizontal, Metrics.margin)
            .padding(.bottom, 62)
            .transition(.move(edge: .bottom).combined(with: .opacity))
            .onTapGesture { account.toast = nil }
            .task(id: toast.id) {
                AccessibilityNotification.Announcement(toast.text).post()
                try? await Task.sleep(for: .seconds(toast.undo == nil ? 3 : 5))
                if !Task.isCancelled { account.toast = nil }
            }
        }
    }
}
