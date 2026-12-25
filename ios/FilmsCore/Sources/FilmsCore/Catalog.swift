import Foundation

public enum SortKey: String, CaseIterable, Sendable {
    case added, title, imdb, rt, year, runtime

    public var label: String {
        switch self {
        case .added: "Recientes"
        case .title: "A–Z"
        case .imdb: "IMDb"
        case .rt: "Rotten Tomatoes"
        case .year: "Año"
        case .runtime: "Duración"
        }
    }
}

public enum CinemaFilter: String, CaseIterable, Sendable {
    case now, all

    public var label: String { self == .now ? "Solo en cines" : "Pasaron por el cine" }
}

public struct CatalogFilters: Equatable, Sendable {
    public var query = ""
    public var provider: String?
    public var genre: String?
    public var minIMDb: Double?
    public var minRT: Double?
    /// Las películas sin duración conocida no pasan el filtro.
    public var maxRuntime: Int?
    public var type: OfferType?
    public var cinema: CinemaFilter?
    public var sort: SortKey = .added

    public init() {}

    /// Las ocultas entran al buscar por nombre y con «Pasaron por el cine».
    public var wantsHidden: Bool { !query.trimmed.isEmpty || cinema == .all }

    public mutating func clear() {
        let kept = (query, sort)
        self = CatalogFilters()
        (query, sort) = kept
    }
}

public struct HousePrefs: Codable, Equatable, Sendable {
    public var hideHorror = true
    public var minIMDb: Double?
    public var minRT: Double?

    public init() {}

    public func allows(_ movie: Movie) -> Bool {
        if hideHorror && movie.isHorror { return false }
        if let minIMDb {
            guard let score = movie.imdbRating ?? movie.tmdbVoteAverage, score >= minIMDb else { return false }
        }
        if let minRT {
            guard let score = movie.rtScore, score >= minRT else { return false }
        }
        return true
    }
}

extension Movie {
    public var isHorror: Bool {
        genres.contains { fold($0).contains("terror") || fold($0).contains("horror") }
    }

    public var wasInCinema: Bool {
        inCinema || catalogSource == "cinema" || cinemaFirstSeenAt != nil || cinemaLeftAt != nil
    }

    var searchText: String {
        fold(([title, originalTitle, titleES, titlePT, titleEN, director].compactMap { $0 } + mainCast.map(\.name)).joined(separator: " "))
    }
}

/// Lo que se puede ver en casa en ese país y lo que está en cartelera, sin las ocultas.
public func shelfMovies(_ movies: [Movie], country: String, prefs: HousePrefs) -> [Movie] {
    movies.filter { $0.catalogVisible && ($0.isAvailable(in: country) || $0.inCinema) && prefs.allows($0) }
}

public func catalogPool(_ movies: [Movie], country: String, prefs: HousePrefs, includeHidden: Bool) -> [Movie] {
    let shelf = shelfMovies(movies, country: country, prefs: prefs)
    return includeHidden ? shelf + movies.filter { !$0.catalogVisible } : shelf
}

public func filterMovies(_ movies: [Movie], _ filters: CatalogFilters, country: String) -> [Movie] {
    let query = fold(filters.query.trimmed)
    return movies.filter { movie in
        if !query.isEmpty && !movie.searchText.contains(query) { return false }
        if filters.cinema == .now && !movie.inCinema { return false }
        if filters.cinema == .all && !movie.wasInCinema { return false }
        if let genre = filters.genre, !movie.genres.contains(genre) { return false }
        if let provider = filters.provider, !movie.availability.contains(where: { $0.country == country && $0.provider == provider }) { return false }
        if let type = filters.type, !movie.availability.contains(where: { $0.country == country && $0.type == type }) { return false }
        if let floor = filters.minIMDb, (movie.imdbRating ?? -1) < floor { return false }
        if let floor = filters.minRT, (movie.rtScore ?? -1) < floor { return false }
        if let limit = filters.maxRuntime, (movie.runtime ?? .max) > limit { return false }
        return true
    }.sorted { before($0, $1, sort: filters.sort) }
}

private func before(_ a: Movie, _ b: Movie, sort: SortKey) -> Bool {
    func descending<T: Comparable>(_ x: T, _ y: T) -> Bool { x == y ? titleBefore(a, b) : x > y }
    switch sort {
    case .title: return titleBefore(a, b)
    // created_at viene siempre en ISO y UTC: el orden del texto es el de las fechas.
    case .added: return descending(a.createdAt ?? "", b.createdAt ?? "")
    case .year: return descending(a.year ?? -1, b.year ?? -1)
    case .runtime: return descending(a.runtime ?? -1, b.runtime ?? -1)
    case .rt: return descending(a.rtScore ?? -1, b.rtScore ?? -1)
    case .imdb: return descending(a.imdbRating ?? -1, b.imdbRating ?? -1)
    }
}

private func titleBefore(_ a: Movie, _ b: Movie) -> Bool {
    let (x, y) = (fold(a.primaryTitle), fold(b.primaryTitle))
    return x == y ? a.id < b.id : x < y
}

// MARK: Sugerencias

/// Hoy, o la última fecha anterior; si solo hay futuras, la más lejana.
public func suggestionDate(_ dates: [String], today: String) -> String? {
    let ordered = Set(dates).sorted()
    return ordered.last { $0 <= today } ?? ordered.last
}

public struct Pick: Hashable, Identifiable, Sendable {
    public let movie: Movie
    public let reason: String?
    public var id: String { movie.id }
}

/// Las sugerencias de hoy, sin las que esta persona ya vio u ocultó.
public func todayPicks(_ suggestions: [Suggestion], movies: [Movie], statuses: [UserStatus], today: String, country: String, prefs: HousePrefs) -> [Pick] {
    guard let date = suggestionDate(suggestions.map(\.date), today: today) else { return [] }
    let byId = Dictionary(movies.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
    let out = Set(statuses.filter { $0.status != .watchlist }.map(\.movieId))
    return suggestions.filter { $0.date == date && !out.contains($0.movieId) }.sorted { $0.position < $1.position }.compactMap { item in
        guard let movie = byId[item.movieId], movie.isAvailable(in: country), prefs.allows(movie) else { return nil }
        return Pick(movie: movie, reason: item.reason?.trimmed.nonEmpty)
    }
}

// MARK: Personas y parecidas

public struct PersonRole: Hashable, Identifiable, Sendable {
    public let movie: Movie
    public let member: CastMember
    public var id: String { movie.id }
}

public func moviesWithPerson(_ movies: [Movie], tmdbId: Int) -> [PersonRole] {
    guard tmdbId != 0 else { return [] }
    return movies.compactMap { movie in
        movie.mainCast.first { $0.tmdbId == tmdbId }.map { PersonRole(movie: movie, member: $0) }
    }.sorted { a, b in
        let years = (a.movie.year ?? 0, b.movie.year ?? 0)
        return years.0 == years.1 ? a.movie.id < b.movie.id : years.0 > years.1
    }
}

public struct PersonMatch: Hashable, Identifiable, Sendable {
    public let id: Int
    public let name: String
    public var profileURL: String?
    public var count: Int
}

public func matchPeople(_ movies: [Movie], query: String, limit: Int = 6) -> [PersonMatch] {
    let needle = fold(query.trimmed)
    guard needle.count >= 3 else { return [] }
    var people: [Int: PersonMatch] = [:]
    for member in movies.flatMap(\.mainCast) where member.tmdbId != 0 && fold(member.name).contains(needle) {
        if var known = people[member.tmdbId] {
            known.count += 1
            known.profileURL = known.profileURL ?? member.profileURL
            people[member.tmdbId] = known
        } else {
            people[member.tmdbId] = PersonMatch(id: member.tmdbId, name: member.name, profileURL: member.profileURL, count: 1)
        }
    }
    let ordered = people.values.sorted { $0.count == $1.count ? fold($0.name) < fold($1.name) : $0.count > $1.count }
    return Array(ordered.prefix(limit))
}

/// «Si te gustó, prueben estas»: género en común, nota y cercanía en el tiempo. Sin terror.
public func mixtape(for movie: Movie, from movies: [Movie], country: String, limit: Int = 3) -> [Movie] {
    let genres = Set(movie.genres)
    let scored: [(movie: Movie, score: Double)] = movies.compactMap { item in
        guard item.id != movie.id, !item.isHorror, item.isAvailable(in: country) else { return nil }
        let overlap = item.genres.filter(genres.contains).count
        guard overlap > 0 else { return nil }
        let rating = item.imdbRating ?? item.tmdbVoteAverage ?? 0
        var gap = 20
        if let a = movie.year, let b = item.year { gap = abs(a - b) }
        return (item, Double(overlap * 8) + rating - Double(gap) / 8)
    }
    return scored.sorted { $0.score == $1.score ? $0.movie.id < $1.movie.id : $0.score > $1.score }.prefix(limit).map(\.movie)
}
