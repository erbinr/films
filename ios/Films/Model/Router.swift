import FilmsCore
import Observation

nonisolated enum AppTab: Hashable { case today, catalog, profile }

nonisolated enum Route: Hashable {
    case movie(String)
    case person(Int)
}

@Observable
final class Router {
    var tab: AppTab = .today
    var todayPath: [Route] = []
    var catalogPath: [Route] = []
    var profilePath: [Route] = []
    var filters = CatalogFilters()

    func open(_ route: Route) {
        switch tab {
        case .today: todayPath.append(route)
        case .catalog: catalogPath.append(route)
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
        catalogPath = []
        tab = .catalog
    }
}
