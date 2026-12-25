import FilmsCore
import Foundation
import Observation

nonisolated enum AppTab: Hashable { case today, catalog, lists, profile }

nonisolated enum Route: Hashable {
    case movie(String)
    case person(Int)
    case list(String)
    case review
}

/// Hojas que se abren desde cualquier pantalla.
nonisolated enum AppSheet: Identifiable, Hashable {
    case welcome
    case signIn
    case rate(RateRequest)
    case lists(movieId: String)
    case search(String)

    var id: Self { self }
}

/// Qué se está puntuando. Desde Cine la película puede no estar todavía en el catálogo: entonces solo hay `tmdbId`.
nonisolated struct RateRequest: Hashable {
    var movie: Movie
    var known = true
    var venue = Venue.home
}

nonisolated enum ListsSection: String, CaseIterable {
    case watchlist, watched, lists, recap

    var label: String {
        switch self {
        case .watchlist: "Para ver"
        case .watched: "Vistas"
        case .lists: "Mis listas"
        case .recap: "Recuento"
        }
    }
}

@Observable
final class Router {
    var tab: AppTab = .today
    var todayPath: [Route] = []
    var catalogPath: [Route] = []
    var listsPath: [Route] = []
    var profilePath: [Route] = []
    var filters = CatalogFilters()
    var shelf = Shelf.room
    var listsSection = ListsSection.watchlist
    var sheet: AppSheet?
    var sorteoOpen = false
    /// Póster oscurecido con sus acciones a la vista. Solo hay uno a la vez.
    var revealed: UUID?
    /// Un aviso de cartelera pide abrir Hoy en modo Cine.
    var showCinema = false

    func open(_ route: Route) {
        switch tab {
        case .today: todayPath.append(route)
        case .catalog: catalogPath.append(route)
        case .lists: listsPath.append(route)
        case .profile: profilePath.append(route)
        }
    }

    /// Abre el catálogo filtrado por un género, como los chips de la ficha en la web.
    func showCatalog(genre: String? = nil) {
        if let genre {
            filters.query = ""
            filters.clear()
            filters.genre = genre
        }
        shelf = .room
        catalogPath = []
        tab = .catalog
    }

    func showLists(_ section: ListsSection) {
        listsSection = section
        listsPath = []
        tab = .lists
    }

    /// Direcciones de la web que traen los avisos: /pelicula/…, /cinema, /ajustes o /.
    func open(path: String) {
        sheet = nil
        sorteoOpen = false
        let parts = path.split(separator: "/").map(String.init)
        switch parts.first {
        case "pelicula" where parts.count > 1:
            tab = .today
            todayPath = [.movie(parts[1])]
        case "cinema":
            tab = .today
            todayPath = []
            showCinema = true
        case "ajustes":
            tab = .profile
            profilePath = []
        default:
            tab = .today
            todayPath = []
        }
    }
}
