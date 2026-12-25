import SwiftUI

/// Al abrir Films por primera vez sin sesión: sugiere entrar, cuenta qué se pierde y deja seguir sin cuenta. Mismos textos que `welcome.tsx` en la web.
struct WelcomeSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.accent) private var accent
    @Environment(Settings.self) private var settings

    private static let missing = [
        ("star", "Tus vistas con nota y el recuento del año"),
        ("bookmark", "Para ver y tus listas"),
        ("dice", "Sugerencias y sorteo sin lo que ya viste"),
        ("person.2", "Tu hogar: lo que vio y quiere ver cada uno"),
        ("bell", "Avisos cuando llega una que quieres ver"),
    ]

    var body: some View {
        ScrollView {
            VStack(spacing: 17) {
                Logo().frame(width: 84)
                Text("Films es mejor con tu cuenta").font(.display(29)).foregroundStyle(.pantalla).accessibilityAddTraits(.isHeader)
                Text("Sin sesión tienes las sugerencias del día, el catálogo, la cartelera y el sorteo. Te pierdes:")
                    .font(.sans(17)).foregroundStyle(.acomodador).lineSpacing(3)
                VStack(alignment: .leading, spacing: 17) {
                    ForEach(Self.missing, id: \.1) { icon, text in
                        HStack(spacing: 15) {
                            Image(systemName: icon).font(.system(size: 20)).foregroundStyle(accent).frame(width: 28).accessibilityHidden(true)
                            Text(text).font(.sans(17)).foregroundStyle(.pantalla).multilineTextAlignment(.leading)
                        }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.top, 8)
            }
            .multilineTextAlignment(.center)
            .padding(21)
            .padding(.top, 21)
        }
        .scrollBounceBehavior(.basedOnSize)
        // Las dos salidas quedan siempre a la vista, también con la letra grande.
        .safeAreaInset(edge: .bottom) {
            VStack(spacing: 5) {
                SignInButton { dismiss() }
                Button("Continuar sin sesión") { dismiss() }
                    .buttonStyle(.plain).font(.sans(17)).foregroundStyle(.pantalla).frame(maxWidth: .infinity, minHeight: 44)
                    .contentShape(.rect)
                    .accessibilityIdentifier("continuar-sin-sesion")
                Text("Puedes entrar cuando quieras desde Perfil.").font(.sans(14)).foregroundStyle(.acomodador).multilineTextAlignment(.center)
            }
            .padding(.horizontal, 21)
            .padding(.vertical, 13)
            .background(.butaca)
        }
        // La hoja tapa los avisos de la pantalla de abajo, y aquí hay que ver si Google falla.
        .overlay(alignment: .top) { ToastView().padding(.top, 13) }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
        .presentationBackground(Color.butaca)
        .onDisappear { settings.welcomed = true }
    }
}
