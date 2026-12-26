import FilmsCore
import SwiftUI

/// El ícono de la pantalla de inicio: el color de la cámara se elige en Perfil y la temporada le pone el gorro o los fuegos.
/// Los dibuja `ios/tools/iconos.cjs`. iOS solo deja cambiarlo con la app abierta, y avisa cada vez.
enum AppIcon {
    /// Sin nombre, el principal: cámara crema y sin temporada.
    static func name(_ color: Accent, _ look: Season.Look?) -> String? {
        if color == .cream && look == nil { return nil }
        return ["Icono", color.rawValue, look?.rawValue].compactMap { $0 }.joined(separator: "-")
    }

    static func apply(_ color: Accent) async throws {
        let app = UIApplication.shared
        let wanted = name(color, Season.look(Format.today()))
        guard app.supportsAlternateIcons, app.alternateIconName != wanted else { return }
        do { try await app.setAlternateIconName(wanted) } catch {
            // iOS contesta a veces «no disponible por ahora» si acaba de cambiarlo: se intenta una vez más.
            try await Task.sleep(for: .seconds(1))
            try await app.setAlternateIconName(wanted)
        }
    }
}

/// Pone el ícono de temporada al abrir la app, cuando ya no hay nada encima que el aviso de iOS pueda tapar.
struct SeasonalIcon: ViewModifier {
    let ready: Bool
    @Environment(Settings.self) private var settings
    @Environment(\.scenePhase) private var scenePhase

    func body(content: Content) -> some View {
        content.task(id: ready && scenePhase == .active) {
            // En las pruebas (`-temporada …`) el aviso de iOS cortaría el recorrido.
            guard ready, scenePhase == .active, UserDefaults.standard.string(forKey: "temporada") == nil else { return }
            try? await Task.sleep(for: .seconds(0.6))
            if Task.isCancelled { return }
            // Si falla, se vuelve a intentar la próxima vez que se abra.
            try? await AppIcon.apply(settings.icon)
        }
    }
}

/// Muestra del ícono con un color, con las mismas proporciones que el de verdad.
struct IconTile: View {
    let color: Accent
    var side: CGFloat = 58

    var body: some View {
        Logo(ground: Color(hex: 0x242424))
            .environment(\.accent, color.color)
            .frame(width: side * 0.535)
            .position(x: side * 0.492, y: side * 0.472)
            .frame(width: side, height: side)
            .background(Color(hex: 0x242424))
            .clipShape(.rect(cornerRadius: side * 0.225))
    }
}
