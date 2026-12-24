import SwiftUI

@main
struct FilmsApp: App {
    @State private var settings: Settings
    @State private var catalog: CatalogStore
    @State private var router = Router()

    init() {
        let settings = Settings()
        _settings = State(initialValue: settings)
        _catalog = State(initialValue: CatalogStore(settings: settings))
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(settings)
                .environment(catalog)
                .environment(router)
                .environment(\.accent, settings.accent.color)
                .tint(settings.accent.color)
                .preferredColorScheme(.dark)
                .environment(\.locale, Locale(identifier: "es"))
        }
    }
}

struct RootView: View {
    @Environment(CatalogStore.self) private var catalog
    @Environment(Settings.self) private var settings
    @Environment(Router.self) private var router
    @Environment(\.scenePhase) private var scenePhase
    @State private var splash = true

    var body: some View {
        @Bindable var router = router
        ZStack {
            TabView(selection: $router.tab) {
                Tab("Hoy", systemImage: "house", value: AppTab.today) {
                    Stack(path: $router.todayPath) { TodayView() }
                }
                Tab("Catálogo", systemImage: "square.grid.2x2", value: AppTab.catalog) {
                    Stack(path: $router.catalogPath) { CatalogView() }
                }
                Tab("Perfil", systemImage: "person.crop.circle", value: AppTab.profile) {
                    Stack(path: $router.profilePath) { ProfileView() }
                }
            }
            if splash { SplashView(ready: !catalog.isEmpty) { splash = false } }
        }
        .task { await catalog.start() }
        .task(id: settings.country) { await catalog.prepareRegion() }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { Task { await catalog.refreshIfOld() } }
        }
    }
}

/// Pila de navegación de una pestaña, con los destinos comunes.
private struct Stack<Root: View>: View {
    @Binding var path: [Route]
    @ViewBuilder var root: Root

    var body: some View {
        NavigationStack(path: $path) {
            root
                .toolbar(.hidden, for: .navigationBar)
                // Sin cabecera: una franja opaca para que el contenido no pase por debajo de la hora.
                .safeAreaInset(edge: .top, spacing: 0) {
                    Color.clear.frame(height: 0).background(Color.sala, ignoresSafeAreaEdges: .top)
                }
                .background(Color.sala)
                .navigationDestination(for: Route.self) { route in
                    Group {
                        switch route {
                        case .movie(let id): MovieView(movieId: id)
                        case .person(let id): PersonView(personId: id)
                        }
                    }
                    .background(Color.sala)
                }
        }
    }
}
