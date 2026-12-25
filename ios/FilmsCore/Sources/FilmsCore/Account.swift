import Foundation

// Lo que guarda cada cuenta: estados, listas, hogar y diario. Mismas tablas films_* que la web.

public enum WatchStatus: String, Codable, Sendable {
    case watched, watchlist
    case notInterested = "not_interested"
}

public enum Venue: String, Codable, Sendable, CaseIterable {
    case home, cinema
}

/// Nota personal: del 1 al 10 en pasos de 0,5.
public func clampRating(_ value: Double, fallback: Double = 7) -> Double {
    value.isFinite ? min(10, max(1, (value * 2).rounded() / 2)) : fallback
}

public struct UserStatus: Codable, Hashable, Identifiable, Sendable {
    public var id: String
    public var userId: String
    public var movieId: String
    public var status: WatchStatus
    public var rating: Double?
    public var watchedAt: String?
    public var createdAt: String

    enum CodingKeys: String, CodingKey {
        case id, status, rating
        case userId = "user_id"
        case movieId = "movie_id"
        case watchedAt = "watched_at"
        case createdAt = "created_at"
    }

    public init(id: String, userId: String, movieId: String, status: WatchStatus, rating: Double? = nil, watchedAt: String? = nil, createdAt: String) {
        self.id = id
        self.userId = userId
        self.movieId = movieId
        self.status = status
        self.rating = rating
        self.watchedAt = watchedAt
        self.createdAt = createdAt
    }

    public init(from decoder: Decoder) throws {
        let box = try decoder.container(keyedBy: CodingKeys.self)
        id = try box.decode(String.self, forKey: .id)
        userId = try box.decode(String.self, forKey: .userId)
        movieId = try box.decode(String.self, forKey: .movieId)
        status = try box.decode(WatchStatus.self, forKey: .status)
        rating = box.number(.rating).map { clampRating($0) }
        watchedAt = try box.decodeIfPresent(String.self, forKey: .watchedAt)
        createdAt = try box.decode(String.self, forKey: .createdAt)
    }

    /// Cuándo se vio o, si no consta, cuándo se marcó.
    public var moment: String { watchedAt ?? createdAt }
}

public struct FilmList: Codable, Hashable, Identifiable, Sendable {
    public var id: String
    public var name: String
    public var description: String?

    public init(id: String, name: String, description: String? = nil) {
        self.id = id
        self.name = name
        self.description = description
    }
}

public struct ListItem: Codable, Hashable, Identifiable, Sendable {
    public var id: String
    public var listId: String
    public var movieId: String
    public var position: Int

    enum CodingKeys: String, CodingKey {
        case id, position
        case listId = "list_id"
        case movieId = "movie_id"
    }

    public init(id: String, listId: String, movieId: String, position: Int) {
        self.id = id
        self.listId = listId
        self.movieId = movieId
        self.position = position
    }
}

/// Todo lo de la cuenta que se enseña, también sin conexión.
public struct Library: Codable, Equatable, Sendable {
    public var statuses: [UserStatus] = []
    public var partnerStatuses: [UserStatus] = []
    public var lists: [FilmList] = []
    public var items: [ListItem] = []

    public init() {}
}

public struct HouseholdMember: Codable, Hashable, Identifiable, Sendable {
    public var id: String
    public var name: String?
    public var avatarURL: String?
    /// Deja que otro miembro marque vistas por esta persona.
    public var canMark: Bool

    enum CodingKeys: String, CodingKey {
        case id = "user_id"
        case name = "display_name"
        case avatarURL = "avatar_url"
        case canMark = "household_can_mark"
    }

    public init(id: String, name: String?, avatarURL: String? = nil, canMark: Bool = true) {
        self.id = id
        self.name = name
        self.avatarURL = avatarURL
        self.canMark = canMark
    }

    public init(from decoder: Decoder) throws {
        let box = try decoder.container(keyedBy: CodingKeys.self)
        id = try box.decode(String.self, forKey: .id)
        name = (try? box.decode(String.self, forKey: .name))?.trimmed.nonEmpty
        avatarURL = try? box.decode(String.self, forKey: .avatarURL)
        canMark = (try? box.decode(Bool.self, forKey: .canMark)) ?? true
    }
}

public struct Household: Codable, Hashable, Sendable {
    public var id: String
    public var joinCode: String?
    public var members: [HouseholdMember]

    public init(id: String, joinCode: String?, members: [HouseholdMember] = []) {
        self.id = id
        self.joinCode = joinCode
        self.members = members
    }

    public func name(of userId: String) -> String? { members.first { $0.id == userId }?.name }
}

public struct NotifyPrefs: Codable, Equatable, Sendable {
    public var arrivals = true
    public var departures = true
    public var cinemaWeek = true
    public var dailyPicks = true
    public var cinemaOptIn = false

    public init() {}
}

/// Fila de films_profiles. Lo que falte se queda como estaba en el iPhone.
public struct Profile: Decodable, Sendable {
    public var country: String?
    public var accent: String?
    public var hideHorror: Bool?
    public var minIMDb: Double?
    public var minRT: Double?
    public var householdId: String?
    public var notify = NotifyPrefs()

    enum CodingKeys: String, CodingKey, CaseIterable {
        case country, accent
        case hideHorror = "hide_horror"
        case minIMDb = "min_imdb"
        case minRT = "min_rt"
        case householdId = "household_id"
        case arrivals = "notify_arrivals"
        case departures = "notify_departures"
        case cinemaWeek = "notify_cinema_week"
        case dailyPicks = "notify_daily_picks"
        case cinemaOptIn = "notify_cinema_opt_in"
    }

    static var select: String { CodingKeys.allCases.map(\.rawValue).joined(separator: ",") }

    public init(from decoder: Decoder) throws {
        let box = try decoder.container(keyedBy: CodingKeys.self)
        country = try? box.decode(String.self, forKey: .country)
        accent = try? box.decode(String.self, forKey: .accent)
        hideHorror = try? box.decode(Bool.self, forKey: .hideHorror)
        minIMDb = box.number(.minIMDb)
        minRT = box.number(.minRT)
        householdId = try? box.decode(String.self, forKey: .householdId)
        func flag(_ key: CodingKeys, _ fallback: Bool) -> Bool { (try? box.decode(Bool.self, forKey: key)) ?? fallback }
        notify.arrivals = flag(.arrivals, true)
        notify.departures = flag(.departures, true)
        notify.cinemaWeek = flag(.cinemaWeek, true)
        notify.dailyPicks = flag(.dailyPicks, true)
        notify.cinemaOptIn = flag(.cinemaOptIn, false)
    }

    public var prefs: HousePrefs {
        var prefs = HousePrefs()
        prefs.hideHorror = hideHorror ?? true
        prefs.minIMDb = minIMDb
        prefs.minRT = minRT
        return prefs
    }
}

public struct AvailabilityChange: Codable, Hashable, Identifiable, Sendable {
    public var id: String
    public var movieId: String
    public var provider: String
    public var change: String

    enum CodingKeys: String, CodingKey {
        case id, provider, change
        case movieId = "movie_id"
    }

    public var arrived: Bool { change == "arrived" }
}

// MARK: Diario

/// Un visionado del diario (films_watch_events): de aquí sale el recuento del año.
public struct WatchLog: Codable, Hashable, Identifiable, Sendable {
    /// Lo genera el iPhone: así reenviarlo tras un corte de red no lo duplica.
    public var id: String
    public var userId: String
    public var movieId: String
    public var watchedOn: String
    public var venue: Venue
    public var cinemaName: String?
    /// Mismo valor para quienes la vieron juntos.
    public var sessionId: String?
    public var members: [String]

    public init(userId: String, movieId: String, watchedOn: String, venue: Venue, cinemaName: String? = nil, members: [String] = [],
                today: String = Format.today(), newId: () -> String = { UUID().uuidString.lowercased() }) {
        let others = members.reduce(into: [String]()) { if $1 != userId && !$1.isEmpty && !$0.contains($1) { $0.append($1) } }
        id = newId()
        self.userId = userId
        self.movieId = movieId
        self.watchedOn = Diary.clampDay(watchedOn, today: today)
        self.venue = venue
        self.cinemaName = venue == .cinema ? cinemaName?.trimmed.nonEmpty : nil
        sessionId = others.isEmpty ? nil : newId()
        self.members = others
    }
}

public struct DiaryMark: Codable, Hashable, Sendable {
    public var userId: String
    public var movieId: String

    enum CodingKeys: String, CodingKey {
        case userId = "user_id"
        case movieId = "movie_id"
    }

    public init(userId: String, movieId: String) {
        self.userId = userId
        self.movieId = movieId
    }
}

// MARK: Cola sin conexión

/// Estado que se quiere dejar guardado; sin `status`, quitarla de las listas.
public struct DesiredStatus: Codable, Hashable, Sendable {
    public var status: WatchStatus
    public var rating: Double?
    public var watchedAt: String?

    public init(status: WatchStatus, rating: Double? = nil, watchedAt: String? = nil) {
        self.status = status
        self.rating = rating
        self.watchedAt = watchedAt
    }

    public func row(userId: String, movieId: String, current: UserStatus?, now: String) -> UserStatus {
        UserStatus(id: current?.id ?? "pending-\(movieId)", userId: userId, movieId: movieId, status: status, rating: rating,
                   watchedAt: watchedAt, createdAt: current?.createdAt ?? now)
    }
}

public struct PendingStatus: Codable, Hashable, Sendable {
    public var movieId: String
    public var desired: DesiredStatus?
    public var queuedAt: String

    public init(movieId: String, desired: DesiredStatus?, queuedAt: String) {
        self.movieId = movieId
        self.desired = desired
        self.queuedAt = queuedAt
    }
}

/// Lo que se marcó sin red. Es de una sola cuenta: cada una guarda la suya.
public struct Outbox: Codable, Equatable, Sendable {
    public var statuses: [PendingStatus] = []
    public var watches: [WatchLog] = []

    public init() {}

    public var count: Int { statuses.count + watches.count }

    /// Solo cuenta la última intención por película.
    public mutating func add(_ status: PendingStatus) {
        statuses.removeAll { $0.movieId == status.movieId }
        statuses.append(status)
    }

    public mutating func add(_ watch: WatchLog) {
        watches.removeAll { $0.id == watch.id }
        watches.append(watch)
    }

    /// Lo pendiente sobre lo que devolvió el servidor, para no «deshacer» lo marcado sin conexión.
    public func overlay(on rows: [UserStatus], userId: String) -> [UserStatus] {
        let touched = Set(statuses.map(\.movieId))
        let known = Dictionary(rows.map { ($0.movieId, $0) }, uniquingKeysWith: { first, _ in first })
        return rows.filter { !touched.contains($0.movieId) } + statuses.compactMap { item in
            item.desired?.row(userId: userId, movieId: item.movieId, current: known[item.movieId], now: item.queuedAt)
        }
    }
}
