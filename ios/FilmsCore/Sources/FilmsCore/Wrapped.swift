import Foundation

// Recuento del año (films_wrapped). Se lee de forma defensiva: la función devuelve jsonb.

public struct WrappedFavorite: Hashable, Sendable {
    public var name: String
    public var movies: Int
    public var average: Double?

    /// Cruza cuántas vieron con la nota, y manda la nota.
    var score: Double {
        guard let average, movies > 0 else { return -1 }
        return average + log2(Double(movies)) * 0.45
    }

    static func sorted(_ rows: [WrappedFavorite]) -> [WrappedFavorite] {
        rows.sorted { a, b in
            if abs(a.score - b.score) > 1e-9 { return a.score > b.score }
            return a.movies == b.movies ? fold(a.name) < fold(b.name) : a.movies > b.movies
        }
    }
}

public struct Wrapped: Decodable, Equatable, Sendable {
    public struct Rated: Hashable, Sendable { public var movieId: String; public var rating: Double }
    public struct Moment: Hashable, Sendable { public var movieId: String; public var day: String }

    public var year = 0
    public var movies = 0
    public var homeMovies = 0
    public var cinemaMovies = 0
    public var minutes = 0
    public var genres: [WrappedFavorite] = []
    public var directors: [WrappedFavorite] = []
    public var topRated: [Rated] = []
    /// Visionados de cada mes, de enero a diciembre.
    public var months = Array(repeating: 0, count: 12)
    public var first: Moment?
    public var last: Moment?

    private enum Key: String, CodingKey {
        case year, movies, minutes, genre, director, rating, month, views, date, first, last
        case home = "home_movies", cinema = "cinema_movies", genres = "top_genres", directors = "top_directors"
        case rated = "top_rated", byMonth = "by_month", average = "avg_rating", movieId = "movie_id"
    }

    private struct Row: Decodable {
        var favorite: WrappedFavorite?
        var movieId: String?
        var rating: Double?
        var day: String?
        var month = 0
        var views = 0

        init(from decoder: Decoder) throws {
            let box = try decoder.container(keyedBy: Key.self)
            func text(_ key: Key) -> String? { (try? box.decode(String.self, forKey: key))?.nonEmpty }
            movieId = text(.movieId)
            rating = box.number(.rating)
            day = text(.date)
            month = box.integer(.month) ?? 0
            views = box.integer(.views) ?? 0
            if let name = text(.genre) ?? text(.director) {
                favorite = WrappedFavorite(name: name, movies: box.integer(.movies) ?? 0, average: box.number(.average))
            }
        }

        var moment: Moment? {
            guard let movieId, let day else { return nil }
            return Moment(movieId: movieId, day: day)
        }
    }

    public init() {}

    public init(from decoder: Decoder) throws {
        let box = try decoder.container(keyedBy: Key.self)
        func rows(_ key: Key) -> [Row] { ((try? box.decode([Lossy<Row>].self, forKey: key)) ?? []).compactMap(\.value) }
        year = box.integer(.year) ?? 0
        movies = box.integer(.movies) ?? 0
        cinemaMovies = box.integer(.cinema) ?? 0
        homeMovies = box.integer(.home) ?? max(0, movies - cinemaMovies)
        minutes = box.integer(.minutes) ?? 0
        genres = WrappedFavorite.sorted(rows(.genres).compactMap(\.favorite))
        directors = WrappedFavorite.sorted(rows(.directors).compactMap(\.favorite))
        topRated = rows(.rated).compactMap { row in
            guard let id = row.movieId, let rating = row.rating, rating > 0 else { return nil }
            return Rated(movieId: id, rating: rating)
        }
        for row in rows(.byMonth) where (1...12).contains(row.month) { months[row.month - 1] = row.views }
        first = (try? box.decode(Row.self, forKey: .first))?.moment
        last = (try? box.decode(Row.self, forKey: .last))?.moment
    }

    /// El mismo resumen a partir de los estados guardados en memoria (datos de ejemplo).
    public init(statuses: [UserStatus], movies all: [Movie], year: Int) {
        let known = Dictionary(all.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        let seen = statuses.filter { $0.status == .watched && $0.moment.hasPrefix(String(year)) }
            .compactMap { row in known[row.movieId].map { (movie: $0, rating: row.rating, day: String(row.moment.prefix(10))) } }
            .sorted { $0.day < $1.day }
        func favorites(_ names: (Movie) -> [String]) -> [WrappedFavorite] {
            var groups: [String: (count: Int, ratings: [Double])] = [:]
            for row in seen {
                for name in names(row.movie) {
                    groups[name, default: (0, [])].count += 1
                    if let rating = row.rating { groups[name]?.ratings.append(rating) }
                }
            }
            return Array(WrappedFavorite.sorted(groups.map { name, group in
                let average = group.ratings.isEmpty ? nil : (group.ratings.reduce(0, +) / Double(group.ratings.count) * 10).rounded() / 10
                return WrappedFavorite(name: name, movies: group.count, average: average)
            }).prefix(5))
        }
        self.year = year
        movies = seen.count
        homeMovies = seen.count
        minutes = seen.reduce(0) { $0 + ($1.movie.runtime ?? 0) }
        genres = favorites(\.genres)
        directors = favorites { $0.director.map { [$0] } ?? [] }
        topRated = seen.compactMap { row in row.rating.map { Rated(movieId: row.movie.id, rating: $0) } }.sorted { $0.rating > $1.rating }
        for row in seen { months[(Int(row.day.dropFirst(5).prefix(2)) ?? 1) - 1] += 1 }
        first = seen.first.map { Moment(movieId: $0.movie.id, day: $0.day) }
        last = seen.last.map { Moment(movieId: $0.movie.id, day: $0.day) }
    }
}

// MARK: Equivalencias

public enum Equivalence {
    private struct Rule: Sendable {
        let from: Int
        let to: Int
        let text: @Sendable (Double) -> String
    }

    private static func times(_ minutes: Double, _ each: Double, _ one: String, _ many: String) -> String {
        let count = max(1, Int((minutes / each).rounded()))
        return count == 1 ? "1 \(one)" : "\(count) \(many)"
    }

    private static func again(_ minutes: Double, _ each: Double, _ once: String) -> String {
        let count = max(1, Int((minutes / each).rounded()))
        return count == 1 ? once : "\(count) veces"
    }

    private static let rules = [
        Rule(from: 1, to: 360) { "Como escuchar \(times($0, 45, "disco de vinilo entero", "discos de vinilo seguidos"))." },
        Rule(from: 60, to: 480) { "Equivale a \(times($0, 90, "partido de fútbol", "partidos de fútbol")) sin descuento." },
        Rule(from: 90, to: 600) { "Lo mismo que \(times($0, 180, "viaje en tren de Lisboa a Oporto", "viajes en tren entre Lisboa y Oporto"))." },
        Rule(from: 60, to: 720) { "Como \(times($0, 120, "tarde de domingo con manta", "tardes de domingo con manta y cotufas"))." },
        Rule(from: 300, to: 3600) { "Como \(times($0, 480, "vuelo directo de Lisboa a Nueva York", "vuelos directos de Lisboa a Nueva York"))." },
        Rule(from: 480, to: 6000) { "Como ver la trilogía extendida de El Señor de los Anillos \(again($0, 684, "entera"))." },
        Rule(from: 480, to: 4800) { "Equivale a \(times($0, 480, "jornada laboral completa", "jornadas laborales completas")) viendo cine." },
        Rule(from: 600, to: 9000) { "Lo mismo que maratonear toda la saga de Harry Potter \(again($0, 1179, "de principio a fin"))." },
        Rule(from: 1200, to: .max) { "Casi \(times($0, 1440, "día entero", "días enteros")) sin apagar el proyector." },
        Rule(from: 1500, to: .max) { "Como dar \(times($0, 2400, "vuelta completa al mundo en avión", "vueltas al mundo en avión"))." },
        Rule(from: 1800, to: .max) { "Equivale a \(times($0, 600, "temporada entera", "temporadas enteras")) de una serie larga." },
        Rule(from: 2400, to: .max) { "Como \(times($0, 2880, "fin de semana completo", "fines de semana completos")) dentro de la sala." },
    ]

    /// Una por duración; con otra semilla sale otra.
    public static func pick(minutes: Int, seed: Int) -> String {
        let options = rules.filter { ($0.from...$0.to).contains(minutes) }
        guard !options.isEmpty else { return "Todavía sin minutos acumulados frente a la pantalla." }
        return options[Int(seed.magnitude % UInt(options.count))].text(Double(minutes))
    }
}

// MARK: Tarjetas

public struct StoryPoster: Hashable, Sendable {
    public var title: String
    public var poster: String?
    /// Nota o fecha, según la tarjeta.
    public var detail: String

    public init(title: String, poster: String?, detail: String = "") {
        self.title = title
        self.poster = poster
        self.detail = detail
    }
}

public struct StorySummary: Hashable, Sendable {
    public var year: Int
    public var movies: Int
    public var homeMovies: Int
    public var cinemaMovies: Int
    public var hours: Int
    public var top: [StoryPoster]
    public var genre: WrappedFavorite?
    public var director: WrappedFavorite?
    public var month: String?
    public var monthViews: Int
    public var first: StoryPoster?
    public var last: StoryPoster?
}

/// Tarjetas del recuento: el mismo modelo pinta la pantalla, el video y la foto.
public enum Story: Hashable, Sendable {
    case total(eyebrow: String, movies: Int, home: Int, cinema: Int)
    case hours(eyebrow: String, hours: Int, note: String, equivalence: String)
    case top(eyebrow: String, items: [StoryPoster])
    case favorites(eyebrow: String, genre: WrappedFavorite?, director: WrappedFavorite?, posters: [StoryPoster])
    case months(headline: String, views: [Int], top: Int)
    case ends(eyebrow: String, first: StoryPoster, last: StoryPoster?)
    case summary(StorySummary)

    /// Pósters que hay que tener cargados antes de dibujarla.
    public var posters: [String] {
        switch self {
        case .total, .hours, .months: []
        case .top(_, let items): items.compactMap(\.poster)
        case .favorites(_, _, _, let posters): posters.compactMap(\.poster)
        case .ends(_, let first, let last): [first.poster, last?.poster].compactMap { $0 }
        case .summary(let summary): summary.top.compactMap(\.poster)
        }
    }

    public static func deck(_ wrapped: Wrapped, shared: Bool, movies: [Movie], seen: Set<String>, seed: Int? = nil) -> [Story] {
        guard wrapped.movies > 0 else { return [] }
        let known = Dictionary(movies.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        func poster(_ id: String, _ detail: String) -> StoryPoster? {
            known[id].map { StoryPoster(title: $0.primaryTitle, poster: $0.posterURL, detail: detail) }
        }
        let hours = Int((Double(wrapped.minutes) / 60).rounded())
        var deck: [Story] = [.total(eyebrow: "\(shared ? "Su" : "Tu") \(wrapped.year) en la sala", movies: wrapped.movies, home: wrapped.homeMovies, cinema: wrapped.cinemaMovies)]

        if wrapped.minutes > 0 {
            let days = Double(wrapped.minutes) / 1440
            deck.append(.hours(
                eyebrow: shared ? "Tiempo en la sala" : "Tu tiempo en la sala", hours: max(1, hours),
                note: days >= 1 ? "\(Format.rating((days * 10).rounded() / 10)) días con las luces apagadas" : "\(wrapped.minutes) minutos frente a la pantalla",
                equivalence: Equivalence.pick(minutes: wrapped.minutes, seed: seed ?? wrapped.year + wrapped.movies * 7 + wrapped.minutes)))
        }

        let top = Array(wrapped.topRated.sorted { $0.rating > $1.rating }.compactMap { poster($0.movieId, Format.rating($0.rating)) }.prefix(4))
        if !top.isEmpty { deck.append(.top(eyebrow: shared ? "Sus favoritas del año" : "Tus favoritas del año", items: top)) }

        let genre = wrapped.genres.first.map { WrappedFavorite(name: genreLabel($0.name), movies: $0.movies, average: $0.average) }
        let director = wrapped.directors.first
        if genre != nil || director != nil {
            let theirs = director.map { favorite in
                movies.filter { movie in
                    seen.contains(movie.id) && (movie.director?.split(separator: ",").contains { favorite.name.contains(String($0).trimmed) } ?? false)
                }
            } ?? []
            deck.append(.favorites(eyebrow: shared ? "Sus favoritos por nota y veces" : "Tus favoritos por nota y veces", genre: genre, director: director,
                                   posters: theirs.prefix(3).map { StoryPoster(title: $0.primaryTitle, poster: $0.posterURL) }))
        }

        let most = wrapped.months.max() ?? 0
        let busiest = most > 0 ? wrapped.months.firstIndex(of: most) : nil
        let month = busiest.map { Format.months[$0].capitalizedFirst }
        if let busiest, let month { deck.append(.months(headline: "\(month) fue el mes más cinéfilo", views: wrapped.months, top: busiest)) }

        let first = wrapped.first.flatMap { poster($0.movieId, Format.longDate($0.day)) }
        let last = wrapped.last.flatMap { $0.movieId == wrapped.first?.movieId ? nil : poster($0.movieId, Format.longDate($0.day)) }
        if let first {
            let who = shared ? "Empezaron" : "Empezaste"
            deck.append(.ends(eyebrow: last == nil ? "\(who) con" : "\(who) y \(shared ? "terminaron" : "terminaste") con", first: first, last: last))
        }
        deck.append(.summary(StorySummary(
            year: wrapped.year, movies: wrapped.movies, homeMovies: wrapped.homeMovies, cinemaMovies: wrapped.cinemaMovies, hours: hours, top: top,
            genre: genre, director: director, month: month, monthViews: most, first: first, last: last)))
        return deck
    }
}

/// Las mejores notas del año, de más a menos.
public func bestRated(_ statuses: [UserStatus], movies: [Movie], year: Int, limit: Int = 5) -> [(movie: Movie, rating: Double)] {
    let known = Dictionary(movies.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
    let rated: [(movie: Movie, rating: Double, moment: String)] = statuses.compactMap { row in
        guard row.status == .watched, row.moment.hasPrefix(String(year)), let rating = row.rating, let movie = known[row.movieId] else { return nil }
        return (movie, rating, row.moment)
    }
    return rated.sorted { $0.rating == $1.rating ? $0.moment > $1.moment : $0.rating > $1.rating }.prefix(limit).map { ($0.movie, $0.rating) }
}
