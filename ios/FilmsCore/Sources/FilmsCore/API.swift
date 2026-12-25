import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

public struct Snapshot: Codable, Sendable {
    public var movies: [Movie]
    public var suggestions: [Suggestion]
    public var providerNames: [String: String]
    public var savedAt: Date

    public init(movies: [Movie] = [], suggestions: [Suggestion] = [], providerNames: [String: String] = [:], savedAt: Date = .distantPast) {
        self.movies = movies
        self.suggestions = suggestions
        self.providerNames = providerNames
        self.savedAt = savedAt
    }
}

/// Respuesta de error del servidor. `status` 0: no hubo conexión.
public struct APIError: Error, Equatable, Sendable {
    public let status: Int
    /// Texto del servidor para enseñar tal cual, si lo trae.
    public var message: String?

    public init(status: Int, message: String? = nil) {
        self.status = status
        self.message = message
    }

    public var isOffline: Bool { status == 0 }
}

/// Lectura del catálogo público (rol `anon`, con RLS). La clave es la publicable, la misma que lleva la web.
public struct FilmsAPI: Sendable {
    public typealias Transport = @Sendable (URLRequest) async throws -> (Data, Int)

    public static let projectURL = URL(string: "https://dfqftitrqwylvuidkefz.supabase.co")!
    static let publishableKey = "sb_publishable_FAYwFk9vIbKY3uI7XjSyOw_hkL-JKkK"
    /// Tope de filas por respuesta de PostgREST: pedir más no sirve, recorta sin avisar.
    static let pageSize = 1000

    let transport: Transport

    public init(transport: @escaping Transport = FilmsAPI.network) {
        self.transport = transport
    }

    @Sendable public static func network(_ request: URLRequest) async throws -> (Data, Int) {
        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            return (data, (response as? HTTPURLResponse)?.statusCode ?? 0)
        } catch let error as URLError where error.code != .cancelled {
            throw APIError(status: 0)
        }
    }

    public func load(today: String = Format.today()) async throws -> Snapshot {
        async let movies = allMovies()
        async let suggestions = recentSuggestions(today: today)
        async let names = providerNames()
        return try await Snapshot(movies: movies, suggestions: suggestions, providerNames: names, savedAt: Date())
    }

    func allMovies() async throws -> [Movie] {
        var rows: [Movie] = []
        while true {
            let page: [Movie] = try await get("films_movies", [
                ("select", Movie.select), ("order", "created_at.desc,id.asc"),
                ("offset", String(rows.count)), ("limit", String(Self.pageSize)),
            ])
            rows += page
            if page.count < Self.pageSize { return rows }
        }
    }

    func recentSuggestions(today: String) async throws -> [Suggestion] {
        let columns = ("select", "date,movie_id,position,reason")
        let recent: [Suggestion] = try await get("films_daily_suggestions", [columns, ("date", "gte.\(Format.day(today, adding: -30))")])
        if !recent.isEmpty { return recent }
        return try await get("films_daily_suggestions", [columns, ("order", "date.desc"), ("limit", "12")])
    }

    /// Solo son etiquetas: si fallan, se usa el nombre que sale del identificador.
    func providerNames() async -> [String: String] {
        struct Row: Decodable { let slug: String; let name: String }
        let rows: [Row] = (try? await get("films_provider_names", [("select", "slug,name")])) ?? []
        return Dictionary(rows.map { ($0.slug, $0.name) }, uniquingKeysWith: { first, _ in first })
    }

    /// Lo que cambió en las plataformas del país, de lo más reciente a lo más antiguo.
    public func availabilityChanges(country: String) async throws -> [AvailabilityChange] {
        try await get("films_availability_changes", [
            ("select", "id,movie_id,provider,change"), ("country", "eq.\(country)"), ("order", "detected_at.desc"), ("limit", "40"),
        ])
    }

    static func request(_ path: String, _ query: [(String, String)] = []) -> URLRequest {
        var parts = URLComponents(url: projectURL.appendingPathComponent(path), resolvingAgainstBaseURL: false)!
        if !query.isEmpty { parts.queryItems = query.map { URLQueryItem(name: $0.0, value: $0.1) } }
        // En una query «+» es un espacio: las fechas con zona horaria lo llevan.
        parts.percentEncodedQuery = parts.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
        var request = URLRequest(url: parts.url!, timeoutInterval: 20)
        request.setValue(publishableKey, forHTTPHeaderField: "apikey")
        return request
    }

    private func get<Row: Decodable>(_ table: String, _ query: [(String, String)]) async throws -> [Row] {
        var request = Self.request("rest/v1/\(table)", query)
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        let (data, status) = try await transport(request)
        guard (200..<300).contains(status) else { throw APIError(status: status) }
        return try JSONDecoder().decode([Row].self, from: data)
    }
}

/// Un valor guardado en un archivo JSON: el último catálogo, la cuenta o lo pendiente de enviar.
public struct FileStore<Value: Codable & Sendable>: Sendable {
    let file: URL

    public init(directory: URL, name: String) {
        file = directory.appendingPathComponent("\(name).json")
    }

    public func read() -> Value? {
        guard let data = try? Data(contentsOf: file) else { return nil }
        return try? JSONDecoder().decode(Value.self, from: data)
    }

    public func write(_ value: Value) throws {
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try JSONEncoder().encode(value).write(to: file, options: .atomic)
    }

    public func clear() {
        try? FileManager.default.removeItem(at: file)
    }
}
