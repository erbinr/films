import Foundation

// Cartelera de NOS Forum Madeira, tal como la sirve /api/cinema.

public struct CinemaSession: Codable, Hashable, Sendable {
    public var date: String
    public var time: String
    public var version: String?
    public var format: String?
    public var room: String?

    public init(date: String, time: String, version: String? = nil, format: String? = nil, room: String? = nil) {
        self.date = date
        self.time = time
        self.version = version
        self.format = format
        self.room = room
    }

    /// NOS marca VO (original subtitulada) y VP o Dob (doblada).
    public var versionLabel: String? {
        guard let value = version?.trimmed.nonEmpty else { return nil }
        switch value.lowercased() {
        case "vo": return "VO"
        case "vp", "dob", "dobrada", "dobrado": return "Doblada"
        default: return value
        }
    }

    public var isOriginal: Bool { versionLabel == "VO" }

    /// «Sala 3, 2D». La sala llega como «Sala 3» o solo «3».
    public var place: String {
        let named = room?.trimmed.nonEmpty.map { $0.allSatisfy(\.isNumber) ? "Sala \($0)" : $0 }
        return [named, format?.trimmed.nonEmpty].compactMap { $0 }.joined(separator: ", ")
    }

    var key: String { date + time }
}

public struct CinemaFilm: Decodable, Hashable, Identifiable, Sendable {
    public let id: String
    public let url: URL?
    public let sessions: [CinemaSession]
    public let tmdbId: Int?
    /// Ficha con los datos de TMDB y, donde falten, los de NOS.
    public var movie: Movie

    enum CodingKeys: String, CodingKey {
        case year, sessions, movie
        case id = "nos_id"
        case title = "nos_title"
        case originalTitle = "nos_original_title"
        case url = "nos_url"
        case poster = "nos_poster_url"
        case synopsis = "nos_synopsis"
    }

    private struct Details: Decodable {
        var movie: Movie
        init(from decoder: Decoder) throws {
            // El Worker no manda id (la ficha puede no estar en el catálogo), así que se arma campo a campo.
            let box = try decoder.container(keyedBy: Movie.CodingKeys.self)
            func text(_ key: Movie.CodingKeys) -> String? { (try? box.decode(String.self, forKey: key))?.trimmed.nonEmpty }
            movie = Movie(
                id: "", tmdbId: box.integer(.tmdbId), title: try box.decode(String.self, forKey: .title), originalTitle: text(.originalTitle),
                originalLanguage: text(.originalLanguage), titleES: text(.titleES), titlePT: text(.titlePT), titleEN: text(.titleEN),
                countryCode: text(.countryCode), genres: (try? box.decode([String].self, forKey: .genres)) ?? [], runtime: box.integer(.runtime),
                overview: text(.overview), posterURL: text(.posterURL), trailerURL: text(.trailerURL), imdbRating: box.number(.imdbRating),
                rtScore: box.number(.rtScore), metascore: box.number(.metascore), tmdbVoteAverage: box.number(.tmdbVoteAverage), inCinema: true)
        }
    }

    public init(from decoder: Decoder) throws {
        let box = try decoder.container(keyedBy: CodingKeys.self)
        id = try box.decode(String.self, forKey: .id)
        url = (try? box.decode(String.self, forKey: .url)).flatMap { URL(string: $0) }
        sessions = ((try? box.decode([Lossy<CinemaSession>].self, forKey: .sessions)) ?? []).compactMap(\.value)
        func text(_ key: CodingKeys) -> String? { (try? box.decode(String.self, forKey: key))?.trimmed.nonEmpty }
        let local = text(.title) ?? ""
        let original = text(.originalTitle) ?? local
        let same = fold(original) == fold(local)
        var movie = (try? box.decode(Details.self, forKey: .movie))?.movie
            ?? Movie(id: "", title: original, originalTitle: original, originalLanguage: same ? nil : "en", titlePT: same ? nil : local, inCinema: true)
        movie.id = "nos-\(id)"
        movie.year = box.integer(.year)
        movie.posterURL = movie.posterURL ?? text(.poster)
        movie.overview = movie.overview ?? text(.synopsis)
        tmdbId = movie.tmdbId
        self.movie = movie
    }

    /// Próxima función; las de hoy que ya empezaron no cuentan.
    public func next(today: String, now: String) -> CinemaSession? {
        sessions.filter { $0.key >= today + now }.min { $0.key < $1.key }
    }

    /// Días con funciones desde hoy; si no queda ninguna, todos.
    public func days(from today: String) -> [(day: String, sessions: [CinemaSession])] {
        let all = Dictionary(grouping: sessions, by: \.date).sorted { $0.key < $1.key }.map { (day: $0.key, sessions: $0.value.sorted { $0.time < $1.time }) }
        let upcoming = all.filter { $0.day >= today }
        return upcoming.isEmpty ? all : upcoming
    }
}

public struct CinemaProgramme: Decodable, Sendable {
    public struct Theater: Decodable, Sendable {
        public let name: String
        public let source_url: String
    }

    public let theater: Theater
    public let fetchedAt: String?
    public let pending: Int
    public let films: [CinemaFilm]

    enum CodingKeys: String, CodingKey {
        case theater, pending, films
        case fetchedAt = "fetched_at"
    }

    public init(from decoder: Decoder) throws {
        let box = try decoder.container(keyedBy: CodingKeys.self)
        theater = try box.decode(Theater.self, forKey: .theater)
        fetchedAt = try? box.decode(String.self, forKey: .fetchedAt)
        pending = box.integer(.pending) ?? 0
        films = ((try? box.decode([Lossy<CinemaFilm>].self, forKey: .films)) ?? []).compactMap(\.value)
    }

    /// Qué hay hoy y, si no hay nada, cuándo vuelve a haber.
    public func todayLine(_ today: String) -> String {
        let count = films.filter { film in film.sessions.contains { $0.date == today } }.count
        if count > 0 { return count == 1 ? "Hoy se proyecta 1 película." : "Hoy se proyectan \(count) películas." }
        guard let next = films.flatMap(\.sessions).map(\.date).filter({ $0 > today }).min() else { return "Hoy no hay funciones." }
        return "Hoy no hay funciones. Próximo día: \(Cinema.dayLabel(next, today: today).lowercased())."
    }

    /// Primero lo que tiene función más pronto; lo que ya no tiene, al final.
    public func ordered(today: String, now: String) -> [CinemaFilm] {
        films.sorted { a, b in
            let keys = (a.next(today: today, now: now)?.key ?? "9999", b.next(today: today, now: now)?.key ?? "9999")
            return keys.0 == keys.1 ? a.id < b.id : keys.0 < keys.1
        }
    }
}

public enum Cinema {
    /// El único cine que sigue Films, con el nombre que guarda el Worker.
    public static let name = "Cinemas NOS Forum Madeira"
    private static let weekdays = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"]

    /// «Hoy», «Mañana», «dom 14» y, desde una semana, con el mes: «6 de enero».
    public static func dayLabel(_ day: String, today: String) -> String {
        if day == today { return "Hoy" }
        if day == Format.day(today, adding: 1) { return "Mañana" }
        guard let date = Format.date(day) else { return day }
        if day >= Format.day(today, adding: 7) { return Format.longDate(day) }
        // El 1 de enero de 1970 fue jueves.
        let index = (Int((date.timeIntervalSince1970 / 86_400).rounded(.down)) + 4) % 7
        return "\(weekdays[index]) \(Int(day.suffix(2)) ?? 0)"
    }
}
