import Foundation

// Mismas columnas que src/data/movie-columns.ts en la web.

public enum OfferType: String, Codable, Sendable, CaseIterable {
    case subscription, rent, buy
}

public struct CastMember: Codable, Hashable, Sendable {
    public var tmdbId: Int
    public var name: String
    public var character: String?
    public var profileURL: String?
    public var order: Int

    enum CodingKeys: String, CodingKey {
        case tmdbId = "tmdb_id"
        case name, character, order
        case profileURL = "profile_url"
    }

    public init(tmdbId: Int, name: String, character: String? = nil, profileURL: String? = nil, order: Int = 0) {
        self.tmdbId = tmdbId
        self.name = name
        self.character = character
        self.profileURL = profileURL
        self.order = order
    }

    public init(from decoder: Decoder) throws {
        let box = try decoder.container(keyedBy: CodingKeys.self)
        name = (try box.decode(String.self, forKey: .name)).trimmed
        tmdbId = (try? box.decode(Int.self, forKey: .tmdbId)) ?? 0
        character = (try? box.decode(String.self, forKey: .character))?.trimmed.nonEmpty
        profileURL = (try? box.decode(String.self, forKey: .profileURL))?.trimmed.nonEmpty
        order = (try? box.decode(Int.self, forKey: .order)) ?? 0
    }
}

public struct Offer: Codable, Hashable, Identifiable, Sendable {
    public var id: String
    public var movieId: String
    public var provider: String
    public var type: OfferType
    public var priceEUR: Double?
    public var url: String?
    public var country: String

    enum CodingKeys: String, CodingKey {
        case id, provider, type, url, country
        case movieId = "movie_id"
        case priceEUR = "price_eur"
    }

    public init(id: String, movieId: String, provider: String, type: OfferType, priceEUR: Double? = nil, url: String? = nil, country: String) {
        self.id = id
        self.movieId = movieId
        self.provider = provider
        self.type = type
        self.priceEUR = priceEUR
        self.url = url
        self.country = country
    }

    public init(from decoder: Decoder) throws {
        let box = try decoder.container(keyedBy: CodingKeys.self)
        id = try box.decode(String.self, forKey: .id)
        movieId = try box.decode(String.self, forKey: .movieId)
        provider = try box.decode(String.self, forKey: .provider)
        type = try box.decode(OfferType.self, forKey: .type)
        priceEUR = box.number(.priceEUR)
        url = try box.decodeIfPresent(String.self, forKey: .url)
        country = try box.decode(String.self, forKey: .country)
    }
}

public struct Movie: Codable, Hashable, Identifiable, Sendable {
    public var id: String
    public var tmdbId: Int?
    public var imdbId: String?
    public var title: String
    public var originalTitle: String?
    public var originalLanguage: String?
    public var titleES: String?
    public var titlePT: String?
    public var titleEN: String?
    public var year: Int?
    public var countryCode: String?
    public var genres: [String]
    public var runtime: Int?
    public var overview: String?
    public var posterURL: String?
    public var backdropURL: String?
    public var trailerURL: String?
    public var imdbRating: Double?
    public var rtScore: Double?
    public var metascore: Double?
    public var tmdbVoteAverage: Double?
    public var director: String?
    public var mainCast: [CastMember]
    public var createdAt: String?
    /// false: salió de la cartelera de NOS sin plataforma. Se encuentra buscándola, no en la lista.
    public var catalogVisible: Bool
    public var catalogSource: String
    public var inCinema: Bool
    public var cinemaLeftAt: String?
    public var cinemaFirstSeenAt: String?
    public var availability: [Offer]

    enum CodingKeys: String, CodingKey, CaseIterable {
        case id, title, year, genres, runtime, overview, metascore, director
        case tmdbId = "tmdb_id"
        case imdbId = "imdb_id"
        case originalTitle = "original_title"
        case originalLanguage = "original_language"
        case titleES = "title_es"
        case titlePT = "title_pt"
        case titleEN = "title_en"
        case countryCode = "country_code"
        case posterURL = "poster_url"
        case backdropURL = "backdrop_url"
        case trailerURL = "trailer_url"
        case imdbRating = "imdb_rating"
        case rtScore = "rt_score"
        case tmdbVoteAverage = "tmdb_vote_average"
        case mainCast = "main_cast"
        case createdAt = "created_at"
        case catalogVisible = "catalog_visible"
        case catalogSource = "catalog_source"
        case inCinema = "in_cinema"
        case cinemaLeftAt = "cinema_left_at"
        case cinemaFirstSeenAt = "cinema_first_seen_at"
        case availability = "films_availability"
    }

    /// Lo que se pide a PostgREST: las columnas de la ficha y, embebidas, sus ofertas.
    public static var select: String {
        let columns = CodingKeys.allCases.filter { $0 != .availability }.map(\.rawValue)
        return (columns + ["films_availability(id,movie_id,provider,type,price_eur,url,country)"]).joined(separator: ",")
    }

    public init(
        id: String, tmdbId: Int? = nil, imdbId: String? = nil, title: String, originalTitle: String? = nil,
        originalLanguage: String? = nil, titleES: String? = nil, titlePT: String? = nil, titleEN: String? = nil,
        year: Int? = nil, countryCode: String? = nil, genres: [String] = [], runtime: Int? = nil, overview: String? = nil,
        posterURL: String? = nil, backdropURL: String? = nil, trailerURL: String? = nil, imdbRating: Double? = nil,
        rtScore: Double? = nil, metascore: Double? = nil, tmdbVoteAverage: Double? = nil, director: String? = nil,
        mainCast: [CastMember] = [], createdAt: String? = nil, catalogVisible: Bool = true, catalogSource: String = "catalog",
        inCinema: Bool = false, cinemaLeftAt: String? = nil, cinemaFirstSeenAt: String? = nil, availability: [Offer] = []
    ) {
        self.id = id
        self.tmdbId = tmdbId
        self.imdbId = imdbId
        self.title = title
        self.originalTitle = originalTitle
        self.originalLanguage = originalLanguage
        self.titleES = titleES
        self.titlePT = titlePT
        self.titleEN = titleEN
        self.year = year
        self.countryCode = countryCode
        self.genres = genres
        self.runtime = runtime
        self.overview = overview
        self.posterURL = posterURL
        self.backdropURL = backdropURL
        self.trailerURL = trailerURL
        self.imdbRating = imdbRating
        self.rtScore = rtScore
        self.metascore = metascore
        self.tmdbVoteAverage = tmdbVoteAverage
        self.director = director
        self.mainCast = mainCast
        self.createdAt = createdAt
        self.catalogVisible = catalogVisible
        self.catalogSource = catalogSource
        self.inCinema = inCinema
        self.cinemaLeftAt = cinemaLeftAt
        self.cinemaFirstSeenAt = cinemaFirstSeenAt
        self.availability = availability
    }

    public init(from decoder: Decoder) throws {
        let box = try decoder.container(keyedBy: CodingKeys.self)
        func text(_ key: CodingKeys) -> String? { try? box.decode(String.self, forKey: key) }
        id = try box.decode(String.self, forKey: .id)
        title = try box.decode(String.self, forKey: .title)
        tmdbId = box.integer(.tmdbId)
        imdbId = text(.imdbId)
        originalTitle = text(.originalTitle)
        originalLanguage = text(.originalLanguage)
        titleES = text(.titleES)
        titlePT = text(.titlePT)
        titleEN = text(.titleEN)
        year = box.integer(.year)
        countryCode = text(.countryCode).flatMap { $0.count == 2 ? $0.uppercased() : nil }
        genres = (try? box.decode([String].self, forKey: .genres)) ?? []
        runtime = box.integer(.runtime)
        overview = text(.overview)
        posterURL = text(.posterURL)
        backdropURL = text(.backdropURL)
        trailerURL = text(.trailerURL)
        imdbRating = box.number(.imdbRating)
        rtScore = box.number(.rtScore)
        metascore = box.number(.metascore)
        tmdbVoteAverage = box.number(.tmdbVoteAverage)
        director = text(.director)
        // Una entrada rota del reparto no tira la ficha entera.
        mainCast = ((try? box.decode([Lossy<CastMember>].self, forKey: .mainCast)) ?? [])
            .compactMap(\.value)
            .filter { !$0.name.isEmpty }
        createdAt = text(.createdAt)
        catalogVisible = (try? box.decode(Bool.self, forKey: .catalogVisible)) ?? true
        catalogSource = text(.catalogSource) ?? "catalog"
        inCinema = (try? box.decode(Bool.self, forKey: .inCinema)) ?? false
        cinemaLeftAt = text(.cinemaLeftAt)
        cinemaFirstSeenAt = text(.cinemaFirstSeenAt)
        availability = ((try? box.decode([Lossy<Offer>].self, forKey: .availability)) ?? []).compactMap(\.value)
    }
}

public struct Suggestion: Codable, Hashable, Sendable {
    public var date: String
    public var movieId: String
    public var position: Int
    public var reason: String?

    enum CodingKeys: String, CodingKey {
        case date, position, reason
        case movieId = "movie_id"
    }

    public init(date: String, movieId: String, position: Int, reason: String? = nil) {
        self.date = date
        self.movieId = movieId
        self.position = position
        self.reason = reason
    }
}

struct Lossy<Value: Decodable>: Decodable {
    let value: Value?
    init(from decoder: Decoder) throws { value = try? Value(from: decoder) }
}

extension KeyedDecodingContainer {
    /// PostgREST puede mandar los `numeric` como número o como texto.
    func number(_ key: Key) -> Double? {
        if let value = try? decode(Double.self, forKey: key) { return value.isFinite ? value : nil }
        guard let text = try? decode(String.self, forKey: key), let value = Double(text), value.isFinite else { return nil }
        return value
    }

    func integer(_ key: Key) -> Int? {
        number(key).flatMap { Int(exactly: $0.rounded()) }
    }
}
