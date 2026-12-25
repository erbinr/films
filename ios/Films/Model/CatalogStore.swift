import FilmsCore
import Foundation
import Observation

/// Catálogo en memoria: primero lo guardado en el iPhone y, por detrás, lo que diga la red.
@Observable
final class CatalogStore {
    private(set) var movies: [Movie] = []
    private(set) var providerNames: [String: String] = [:]
    private(set) var loading = false
    /// La última carga falló: con datos guardados se avisa de su fecha; sin ellos, se ofrece reintentar.
    private(set) var failed = false
    private(set) var savedAt: Date?
    private(set) var region: RegionStatus?

    private var suggestions: [Suggestion] = []
    private var byId: [String: Movie] = [:]
    @ObservationIgnored private let settings: Settings
    @ObservationIgnored private let api = FilmsAPI()
    @ObservationIgnored private let store = FileStore<Snapshot>(directory: .cachesDirectory.appending(path: "films"), name: "catalogo-v1")
    private static let maxAge: TimeInterval = 10 * 60

    init(settings: Settings) {
        self.settings = settings
    }

    var isEmpty: Bool { movies.isEmpty }

    func picks(statuses: [UserStatus]) -> [Pick] {
        todayPicks(suggestions, movies: movies, statuses: statuses, today: Format.today(), country: settings.country, prefs: settings.prefs)
    }

    /// Se pueden ver en casa en el país elegido.
    var browseMovies: [Movie] {
        shelfMovies(movies, country: settings.country, prefs: settings.prefs).filter { $0.isAvailable(in: settings.country) }
    }

    func pool(includeHidden: Bool) -> [Movie] {
        catalogPool(movies, country: settings.country, prefs: settings.prefs, includeHidden: includeHidden)
    }

    func movie(_ id: String) -> Movie? { byId[id] }
    func movie(tmdbId: Int) -> Movie? { movies.first { $0.tmdbId == tmdbId } }

    func start() async {
        guard movies.isEmpty else { return }
        let store = store
        if let saved = await Task.detached(operation: { store.read() }).value, !saved.movies.isEmpty { apply(saved) }
        await refresh()
    }

    func refreshIfOld() async {
        guard let savedAt, Date().timeIntervalSince(savedAt) > Self.maxAge else { return }
        await refresh()
    }

    func refresh() async {
        guard !loading else { return }
        loading = true
        defer { loading = false }
        do {
            let fresh = try await api.load()
            apply(fresh)
            failed = false
            let store = store
            Task.detached(priority: .utility) { try? store.write(fresh) }
        } catch {
            failed = true
        }
    }

    /// Descarga completa aunque haya otra en marcha: la que ya corría no trae lo que se acaba de agregar.
    func reload() async {
        while loading { try? await Task.sleep(for: .milliseconds(100)) }
        await refresh()
    }

    /// Lo que cambió en las plataformas del país, para la campana del Perfil.
    func changes() async -> [AvailabilityChange] {
        (try? await api.availabilityChanges(country: settings.country)) ?? []
    }

    private func apply(_ snapshot: Snapshot) {
        movies = snapshot.movies
        suggestions = snapshot.suggestions
        providerNames = snapshot.providerNames
        savedAt = snapshot.savedAt
        byId = Dictionary(snapshot.movies.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
    }

    // MARK: Países fuera de Portugal

    /// Pide al Worker que prepare la disponibilidad del país y espera a que termine, igual que la web.
    func prepareRegion() async {
        let country = settings.country
        region = nil
        guard country != "PT" else { return }
        while !Task.isCancelled {
            do {
                let url = Links.web.appending(path: "api/region/\(country)")
                let (data, response) = try await URLSession.shared.data(from: url)
                guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
                let status = try JSONDecoder().decode(RegionStatus.self, from: data)
                let wasPending = region?.status == "pending"
                region = status
                if status.status != "pending" {
                    if wasPending { await refresh() }
                    return
                }
                try await Task.sleep(for: .seconds(4))
            } catch {
                if !Task.isCancelled { region = RegionStatus(status: "error", movies_done: 0, movies_total: 0) }
                return
            }
        }
    }
}

nonisolated struct RegionStatus: Decodable {
    let status: String
    let movies_done: Int
    let movies_total: Int
}

nonisolated enum Links {
    static let web = URL(string: "https://films.erbinr.com")!
    static let privacy = web.appending(path: "privacy")
    static let terms = web.appending(path: "terms")

    static func movie(_ id: String) -> URL { web.appending(path: "pelicula/\(id)") }
    static func imdb(_ id: String) -> URL { URL(string: "https://www.imdb.com/title")!.appending(path: id) }
}
