import FilmsCore
import SwiftUI

@main
struct FilmsApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @State private var settings: Settings
    @State private var catalog: CatalogStore
    @State private var account: AccountStore
    @State private var router = Router()

    init() {
        let settings = Settings()
        let catalog = CatalogStore(settings: settings)
        _settings = State(initialValue: settings)
        _catalog = State(initialValue: catalog)
        _account = State(initialValue: AccountStore(settings: settings, catalog: catalog))
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(settings)
                .environment(catalog)
                .environment(account)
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
    @Environment(AccountStore.self) private var account
    @Environment(Router.self) private var router
    @Environment(\.scenePhase) private var scenePhase
    @State private var splash = true

    /// La bienvenida espera a que acabe el arranque y a saber si ya hay sesión.
    private var offersWelcome: Bool { !splash && account.ready && account.user == nil && !settings.welcomed }

    /// Las pantallas con lo que arranca al abrir: catálogo, sesión y bienvenida.
    private var started: some View {
        screens
            .sensoryFeedback(trigger: account.toast?.id) { _, id in id == nil ? nil : account.toast?.failed == true ? .error : .success }
            .task { await catalog.start() }
            .task { await account.start() }
            .modifier(SeasonalIcon(ready: !splash && account.ready && !offersWelcome && router.sheet == nil && !router.sorteoOpen))
            .onChange(of: offersWelcome) { if offersWelcome { router.sheet = .welcome } }
            .onChange(of: account.user?.id) { _, id in if id != nil { settings.welcomed = true } }
    }

    // Partido en trozos: junto, el compilador de Swift no llega a resolver los tipos.
    var body: some View {
        started
            .task(id: settings.country) { await catalog.prepareRegion() }
            .onChange(of: settings.country) { account.settingsChanged() }
            .onChange(of: settings.accent) { account.settingsChanged() }
            .onChange(of: settings.prefs) { account.settingsChanged() }
            .onChange(of: router.tab) { router.revealed = nil }
            .onChange(of: Push.shared.opened, initial: true) { _, path in
                guard let path else { return }
                router.open(path: path)
                Push.shared.opened = nil
            }
            .onChange(of: scenePhase) { _, phase in
                guard phase == .active else { return }
                Task { await catalog.refreshIfOld() }
                Task { await account.refreshIfOld() }
            }
    }

    /// Las pestañas y todo lo que se abre encima.
    private var screens: some View {
        @Bindable var router = router
        return ZStack {
            tabs
            SeasonLayer()
            if splash { SplashView(ready: !catalog.isEmpty) { splash = false } }
        }
        .overlay(alignment: .bottom) { ToastView().animation(.snappy(duration: 0.3), value: account.toast?.id) }
        .sheet(item: $router.sheet) { sheet in
            switch sheet {
            case .welcome: WelcomeSheet()
            case .signIn: SignInSheet()
            case .rate(let request): RateSheet(request: request, status: account.status(request.movie.id))
            case .lists(let movieId): ListsSheet(movieId: movieId)
            case .search(let query): SearchSheet(query: query)
            }
        }
        .fullScreenCover(isPresented: $router.sorteoOpen) { SorteoView() }
    }

    private var tabs: some View {
        @Bindable var router = router
        return TabView(selection: $router.tab) {
            Tab("Hoy", systemImage: "house", value: AppTab.today) {
                Stack(path: \.todayPath) { TodayView() }
            }
            Tab("Catálogo", systemImage: "square.grid.2x2", value: AppTab.catalog) {
                Stack(path: \.catalogPath) { CatalogView() }
            }
            Tab("Listas", systemImage: "bookmark", value: AppTab.lists) {
                Stack(path: \.listsPath) { ListsView() }
            }
            Tab("Perfil", systemImage: "person.crop.circle", value: AppTab.profile) {
                Stack(path: \.profilePath) { ProfileView() }
            }
        }
    }
}

/// Pila de navegación de una pestaña, con los destinos comunes.
private struct Stack<Root: View>: View {
    let path: ReferenceWritableKeyPath<Router, [Route]>
    @ViewBuilder var root: Root
    @Environment(Router.self) private var router

    var body: some View {
        // Se lee aquí para que la pila se entere también cuando la ruta cambia desde el código, no solo desde un enlace.
        let _ = router[keyPath: path]
        NavigationStack(path: Binding(get: { router[keyPath: path] }, set: { router[keyPath: path] = $0 })) {
            root
                .toolbar(.hidden, for: .navigationBar)
                .background(Color.sala)
                .navigationDestination(for: Route.self) { route in
                    Group {
                        switch route {
                        case .movie(let id): MovieView(movieId: id)
                        case .person(let id): PersonView(personId: id)
                        case .list(let id): ListView(listId: id)
                        case .review: ReviewView()
                        }
                    }
                    .background(Color.sala)
                }
        }
        // Al volver, las portadas están como siempre.
        .onChange(of: router[keyPath: path]) { router.revealed = nil }
    }
}
