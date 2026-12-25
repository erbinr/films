import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

public struct ExternalHit: Codable, Hashable, Identifiable, Sendable {
    public var tmdb_id: Int
    public var title: String
    public var year: Int?
    public var overview: String?
    public var poster_url: String?
    public var tmdb_vote_average: Double?
    public var in_catalog: Bool
    public var movie_id: String?
    public var id: Int { tmdb_id }

    public init(tmdb_id: Int, title: String, year: Int?, overview: String?, poster_url: String?, tmdb_vote_average: Double?, in_catalog: Bool, movie_id: String?) {
        self.tmdb_id = tmdb_id
        self.title = title
        self.year = year
        self.overview = overview
        self.poster_url = poster_url
        self.tmdb_vote_average = tmdb_vote_average
        self.in_catalog = in_catalog
        self.movie_id = movie_id
    }
}

/// Lo que la app hace con una cuenta. La de verdad es `AccountAPI`; las pruebas usan una en memoria.
public protocol AccountService: Sendable {
    func library() async throws -> Library
    func profile() async throws -> Profile?
    func household(id: String) async throws -> Household?
    func saveStatus(movieId: String, _ desired: DesiredStatus?) async throws -> UserStatus?
    func logWatch(_ log: WatchLog) async throws
    func markWatchedTogether(movieId: String, watchedAt: String, members: [String]) async throws -> [String]
    func diaryMarks() async throws -> [DiaryMark]
    func createList(name: String, description: String?) async throws -> FilmList
    func updateList(_ list: FilmList) async throws
    func deleteList(id: String) async throws
    func addItem(listId: String, movieId: String, position: Int) async throws -> ListItem
    func removeItem(listId: String, movieId: String) async throws
    func saveProfile(_ patch: [String: JSONValue]) async throws
    func createHousehold() async throws -> Household
    func joinHousehold(code: String) async throws -> Household
    func leaveHousehold() async throws
    func wrapped(year: Int, household: Bool) async throws -> Wrapped
    func search(_ query: String) async throws -> [ExternalHit]
    func addMovie(tmdbId: Int) async throws -> String
    func aiStatus() async throws -> AI.Status
    func startSorteo(_ options: SorteoOptions, country: String) async throws -> AI.Reply
    func sendMessage(_ text: String, sessionId: String) async throws -> AI.Reply
    func registerDevice(token: String) async throws
    func removeDevice(token: String) async throws
    func testNotification() async throws
}

/// Valor suelto de JSON, para mandar solo las columnas que cambian (con null explícito).
public enum JSONValue: Encodable, Equatable, Sendable {
    case string(String), number(Double), int(Int), bool(Bool), strings([String]), null

    public init(_ value: String?) { self = value.map(JSONValue.string) ?? .null }
    public init(_ value: Double?) { self = value.map(JSONValue.number) ?? .null }

    public func encode(to encoder: Encoder) throws {
        var box = encoder.singleValueContainer()
        switch self {
        case .string(let value): try box.encode(value)
        case .number(let value): try box.encode(value)
        case .int(let value): try box.encode(value)
        case .bool(let value): try box.encode(value)
        case .strings(let value): try box.encode(value)
        case .null: try box.encodeNil()
        }
    }
}

public struct AccountAPI: AccountService {
    let userId: String
    let auth: Auth
    let transport: FilmsAPI.Transport
    static let worker = URL(string: "https://films.erbinr.com")!

    public init(userId: String, auth: Auth, transport: @escaping FilmsAPI.Transport = FilmsAPI.network) {
        self.userId = userId
        self.auth = auth
        self.transport = transport
    }

    // MARK: Lectura

    public func library() async throws -> Library {
        async let statuses: [UserStatus] = all("films_user_status", "id,user_id,movie_id,status,rating,watched_at,created_at")
        async let lists: [FilmList] = rows("films_lists", [("select", "id,name,description"), ("user_id", "eq.\(userId)"), ("order", "created_at")])
        var library = Library()
        let everyone = try await statuses
        library.statuses = everyone.filter { $0.userId == userId }
        library.partnerStatuses = everyone.filter { $0.userId != userId }
        library.lists = try await lists
        if !library.lists.isEmpty {
            let own = Set(library.lists.map(\.id))
            library.items = try await all("films_list_items", "id,list_id,movie_id,position").filter { (item: ListItem) in own.contains(item.listId) }
        }
        return library
    }

    public func profile() async throws -> Profile? {
        let found: [Profile] = try await rows("films_profiles", [("select", Profile.select), ("user_id", "eq.\(userId)")])
        return found.first
    }

    public func household(id: String) async throws -> Household? {
        struct Row: Decodable { let id: String; let join_code: String? }
        async let houses: [Row] = rows("films_households", [("select", "id,join_code"), ("id", "eq.\(id)")])
        async let members: [HouseholdMember] = rows("films_profiles", [
            ("select", "user_id,display_name,avatar_url,household_can_mark"), ("household_id", "eq.\(id)"),
        ])
        guard let house = try await houses.first else { return nil }
        return try await Household(id: house.id, joinCode: house.join_code, members: members)
    }

    public func diaryMarks() async throws -> [DiaryMark] { try await all("films_watch_events", "id,user_id,movie_id") }

    // MARK: Estados y diario

    public func saveStatus(movieId: String, _ desired: DesiredStatus?) async throws -> UserStatus? {
        guard let desired else {
            try await send("DELETE", "films_user_status", [("user_id", "eq.\(userId)"), ("movie_id", "eq.\(movieId)")])
            return nil
        }
        let saved: [UserStatus] = try await decode(rest("POST", "films_user_status", [("on_conflict", "user_id,movie_id")], body: [
            "user_id": .string(userId), "movie_id": .string(movieId), "status": .string(desired.status.rawValue),
            "rating": JSONValue(desired.rating), "watched_at": JSONValue(desired.watchedAt),
        ] as [String: JSONValue], prefer: "resolution=merge-duplicates,return=representation"))
        return saved.first
    }

    public func logWatch(_ log: WatchLog) async throws {
        _ = try await rest("POST", "films_watch_events", [("on_conflict", "id")], body: [
            "id": .string(log.id), "user_id": .string(userId), "movie_id": .string(log.movieId), "watched_on": .string(log.watchedOn),
            "venue": .string(log.venue.rawValue), "cinema_name": JSONValue(log.cinemaName), "session_id": JSONValue(log.sessionId),
        ] as [String: JSONValue], prefer: "resolution=ignore-duplicates,return=minimal")
        guard let session = log.sessionId, !log.members.isEmpty else { return }
        _ = try await rpc("films_log_watch_together", [
            "p_movie": .string(log.movieId), "p_watched_on": .string(log.watchedOn), "p_venue": .string(log.venue.rawValue),
            "p_cinema_name": JSONValue(log.cinemaName), "p_session": .string(session), "p_members": .strings(log.members),
        ])
    }

    public func markWatchedTogether(movieId: String, watchedAt: String, members: [String]) async throws -> [String] {
        let data = try await rpc("films_mark_watched_together", [
            "p_movie": .string(movieId), "p_watched_at": .string(watchedAt), "p_members": .strings(members),
        ])
        return try decode(data)
    }

    // MARK: Listas

    public func createList(name: String, description: String?) async throws -> FilmList {
        let made: [FilmList] = try await decode(rest("POST", "films_lists", body: [
            "user_id": .string(userId), "name": .string(name), "description": JSONValue(description),
        ] as [String: JSONValue], prefer: "return=representation"))
        return try first(made)
    }

    public func updateList(_ list: FilmList) async throws {
        try await send("PATCH", "films_lists", [("id", "eq.\(list.id)"), ("user_id", "eq.\(userId)")],
                       body: ["name": .string(list.name), "description": JSONValue(list.description)])
    }

    public func deleteList(id: String) async throws {
        try await send("DELETE", "films_lists", [("id", "eq.\(id)"), ("user_id", "eq.\(userId)")])
    }

    public func addItem(listId: String, movieId: String, position: Int) async throws -> ListItem {
        let made: [ListItem] = try await decode(rest("POST", "films_list_items", body: [
            "list_id": .string(listId), "movie_id": .string(movieId), "position": .int(position),
        ] as [String: JSONValue], prefer: "return=representation"))
        return try first(made)
    }

    public func removeItem(listId: String, movieId: String) async throws {
        try await send("DELETE", "films_list_items", [("list_id", "eq.\(listId)"), ("movie_id", "eq.\(movieId)")])
    }

    // MARK: Perfil y hogar

    public func saveProfile(_ patch: [String: JSONValue]) async throws {
        _ = try await rest("POST", "films_profiles", [("on_conflict", "user_id")],
                           body: patch.merging(["user_id": .string(userId)]) { _, own in own }, prefer: "resolution=merge-duplicates,return=minimal")
    }

    public func createHousehold() async throws -> Household { try await enter(rpc("films_create_household", [:])) }
    public func joinHousehold(code: String) async throws -> Household { try await enter(rpc("films_join_household", ["code": .string(code)])) }
    public func leaveHousehold() async throws { _ = try await rpc("films_leave_household", [:]) }

    private func enter(_ data: Data) async throws -> Household {
        struct Row: Decodable { let household_id: String; let join_code: String? }
        let row: Row = try decode(data)
        return try await household(id: row.household_id) ?? Household(id: row.household_id, joinCode: row.join_code)
    }

    public func wrapped(year: Int, household: Bool) async throws -> Wrapped {
        let data = try await rpc("films_wrapped", ["p_year": .int(year), "p_scope": .string(household ? "household" : "me")])
        return try decode(data)
    }

    // MARK: Worker

    public func search(_ query: String) async throws -> [ExternalHit] {
        struct Reply: Decodable { let results: [ExternalHit] }
        let reply: Reply = try await decode(worker("GET", "api/search", [("q", query)]))
        return reply.results
    }

    public func addMovie(tmdbId: Int) async throws -> String {
        struct Reply: Decodable { struct Movie: Decodable { let id: String }; let movie: Movie }
        let reply: Reply = try await decode(worker("POST", "api/movies", body: ["tmdb_id": JSONValue.int(tmdbId)]))
        return reply.movie.id
    }

    public func aiStatus() async throws -> AI.Status { try await decode(worker("GET", "api/ai/status")) }

    public func startSorteo(_ options: SorteoOptions, country: String) async throws -> AI.Reply {
        struct Body: Encodable { let options: SorteoOptions; let country: String }
        return try await decode(worker("POST", "api/ai/sorteo", body: Body(options: options, country: country), timeout: 45))
    }

    public func sendMessage(_ text: String, sessionId: String) async throws -> AI.Reply {
        try await decode(worker("POST", "api/ai/sorteo/\(sessionId)", body: ["text": text], timeout: 45))
    }

    // MARK: Avisos

    public func registerDevice(token: String) async throws {
        _ = try await rpc("films_register_apns_device", ["p_token": .string(token)])
    }

    public func removeDevice(token: String) async throws {
        try await send("DELETE", "films_apns_devices", [("token", "eq.\(token)"), ("user_id", "eq.\(userId)")])
    }

    public func testNotification() async throws { _ = try await worker("POST", "api/notifications/test") }

    // MARK: Red

    private func rows<Row: Decodable>(_ table: String, _ query: [(String, String)]) async throws -> [Row] {
        try await decode(rest("GET", table, query))
    }

    /// Tabla entera, en páginas: PostgREST recorta cada respuesta a 1.000 filas sin avisar.
    private func all<Row: Decodable>(_ table: String, _ columns: String) async throws -> [Row] {
        var found: [Row] = []
        while true {
            let page: [Row] = try await rows(table, [
                ("select", columns), ("order", "id"), ("offset", String(found.count)), ("limit", String(FilmsAPI.pageSize)),
            ])
            found += page
            if page.count < FilmsAPI.pageSize { return found }
        }
    }

    private func send(_ method: String, _ table: String, _ query: [(String, String)], body: [String: JSONValue]? = nil) async throws {
        _ = try await rest(method, table, query, body: body, prefer: "return=minimal")
    }

    private func rest(_ method: String, _ table: String, _ query: [(String, String)] = [], body: (any Encodable)? = nil, prefer: String? = nil) async throws -> Data {
        var request = FilmsAPI.request("rest/v1/\(table)", query)
        if let prefer { request.setValue(prefer, forHTTPHeaderField: "Prefer") }
        return try await perform(request, method, body)
    }

    private func rpc(_ name: String, _ arguments: [String: JSONValue]) async throws -> Data {
        try await perform(FilmsAPI.request("rest/v1/rpc/\(name)"), "POST", arguments)
    }

    private func worker(_ method: String, _ path: String, _ query: [(String, String)] = [], body: (any Encodable)? = nil, timeout: TimeInterval = 20) async throws -> Data {
        var parts = URLComponents(url: Self.worker.appendingPathComponent(path), resolvingAgainstBaseURL: false)!
        if !query.isEmpty { parts.queryItems = query.map { URLQueryItem(name: $0.0, value: $0.1) } }
        parts.percentEncodedQuery = parts.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
        return try await perform(URLRequest(url: parts.url!, timeoutInterval: timeout), method, body)
    }

    private func perform(_ base: URLRequest, _ method: String, _ body: (any Encodable)?) async throws -> Data {
        var request = base
        request.httpMethod = method
        request.setValue("Bearer \(try await auth.accessToken())", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONEncoder().encode(body)
        }
        let (data, status) = try await transport(request)
        guard (200..<300).contains(status) else {
            struct Failure: Decodable { var error: String?; var message: String? }
            let failure = try? JSONDecoder().decode(Failure.self, from: data)
            throw APIError(status: status, message: failure?.error ?? failure?.message)
        }
        return data
    }

    private func decode<Value: Decodable>(_ data: Data) throws -> Value { try JSONDecoder().decode(Value.self, from: data) }

    private func first<Value>(_ values: [Value]) throws -> Value {
        guard let value = values.first else { throw APIError(status: 500) }
        return value
    }
}
