import Foundation

public struct SorteoOptions: Codable, Equatable, Sendable {
    public var forTwo = true
    public var genres: [String] = []
    /// Minutos como máximo; nil = sin límite.
    public var maxRuntime: Int? = 150
    public var includeBuy = false
    /// Cuántas películas elige la IA (1 a 4). Al azar sale siempre una.
    public var count = 1
    public var ai = true

    public init() {}

    enum CodingKeys: String, CodingKey { case forTwo, genres, maxRuntime, includeBuy, count, ai }

    public func encode(to encoder: Encoder) throws {
        var box = encoder.container(keyedBy: CodingKeys.self)
        try box.encode(forTwo, forKey: .forTwo)
        try box.encode(genres, forKey: .genres)
        // El Worker distingue «sin límite» (null) de «no lo mandó».
        try box.encode(maxRuntime, forKey: .maxRuntime)
        try box.encode(includeBuy, forKey: .includeBuy)
        try box.encode(count, forKey: .count)
        try box.encode(ai, forKey: .ai)
    }

    public var runtimeLabel: String { Format.runtime(maxRuntime).map { "Hasta \($0)" } ?? "Sin límite" }
}

public enum Sorteo {
    /// Una sola lista de estados para los dos: manda «no me interesa», luego vista, luego para ver.
    public static func merge(_ mine: [UserStatus], _ partner: [UserStatus]) -> [UserStatus] {
        func rank(_ status: WatchStatus) -> Int { status == .notInterested ? 3 : status == .watched ? 2 : 1 }
        return Array(Dictionary((mine + partner).map { ($0.movieId, $0) }, uniquingKeysWith: { rank($1.status) > rank($0.status) ? $1 : $0 }).values)
    }

    /// Siempre fuera: lo ya visto, lo oculto y el terror.
    public static func candidates(_ movies: [Movie], statuses: [UserStatus], options: SorteoOptions, country: String) -> [Movie] {
        let out = Set(statuses.filter { $0.status != .watchlist }.map(\.movieId))
        let genres = Set(options.genres)
        return movies.filter { movie in
            if movie.isHorror || out.contains(movie.id) { return false }
            if !genres.isEmpty && genres.isDisjoint(with: movie.genres) { return false }
            if let limit = options.maxRuntime, (movie.runtime ?? .max) > limit { return false }
            let offers = movie.availability.filter { $0.country == country }
            return options.includeBuy ? !offers.isEmpty : offers.contains { $0.type == .subscription }
        }
    }

    public static func genres(_ candidates: [Movie], limit: Int = 8) -> [String] {
        let counts = candidates.flatMap(\.genres).reduce(into: [String: Int]()) { $0[$1, default: 0] += 1 }
        return Array(counts.sorted { $0.value == $1.value ? fold($0.key) < fold($1.key) : $0.value > $1.value }.prefix(limit).map(\.key))
    }

    public static func draw(_ candidates: [Movie], previous: String?) -> Movie? {
        let pool = candidates.count > 1 ? candidates.filter { $0.id != previous } : candidates
        return pool.randomElement()
    }

    /// Ruleta: catorce pósters que pasan y, al final, la elegida.
    public static func reel(_ candidates: [Movie], winner: Movie) -> [Movie] {
        var others = Array(candidates.filter { $0.id != winner.id }.shuffled().prefix(11))
        if others.isEmpty { others = [winner] }
        return (0..<14).map { others[$0 % others.count] } + [winner]
    }

    /// Lo que espera la ruleta antes de cada paso: cada vez más despacio.
    public static func delay(step: Int, of total: Int) -> Double {
        0.05 + pow(Double(step) / Double(max(1, total)), 2.4) * 0.3
    }
}

// MARK: Sorteo con IA (el Worker lo decide todo; aquí solo viaja el token de sesión)

public enum AI {
    public static let messageLimit = 400
    private static let users: Set<String> = ["7783d59f-dc24-4224-b6af-0ad15941890b", "2a8ec8e3-a369-4771-8e06-6dee8208c7ec"]
    /// Solo Erbin y Vane. El Worker lo vuelve a comprobar y responde 403 al resto.
    public static func allowed(_ userId: String?) -> Bool { userId.map { users.contains($0.lowercased()) } ?? false }

    public enum Provider: String, Codable, CaseIterable, Sendable {
        case gemini, claude
        public var label: String { self == .gemini ? "Gemini" : "Claude" }
    }

    public struct Bucket: Codable, Equatable, Sendable {
        public var gemini: Double
        public var claude: Double
        public var total: Double
        public init(gemini: Double = 0, claude: Double = 0, total: Double = 0) {
            self.gemini = gemini
            self.claude = claude
            self.total = total
        }
    }

    public struct Spend: Codable, Equatable, Sendable {
        public var total: Bucket
        public var month: Bucket
        public init(total: Bucket, month: Bucket) {
            self.total = total
            self.month = month
        }
    }

    public struct Available: Codable, Equatable, Sendable {
        public var gemini: Bool
        public var claude: Bool
        public init(gemini: Bool, claude: Bool) {
            self.gemini = gemini
            self.claude = claude
        }
        public func has(_ provider: Provider) -> Bool { provider == .gemini ? gemini : claude }
    }

    public struct Status: Codable, Equatable, Sendable {
        public var available: Available
        public var preferred: Provider?
        public var active: Provider?
        public var spend: Spend
        public init(available: Available, preferred: Provider?, active: Provider?, spend: Spend) {
            self.available = available
            self.preferred = preferred
            self.active = active
            self.spend = spend
        }
    }

    public struct Choice: Codable, Hashable, Identifiable, Sendable {
        public var id: String
        public var reason: String
        public init(id: String, reason: String) {
            self.id = id
            self.reason = reason
        }
    }

    public struct Turn: Codable, Hashable, Sendable {
        public var role: String
        public var text: String
        public var picks: [Choice]?
        public var provider: Provider?
        public var model: String?
        public init(role: String, text: String, picks: [Choice]? = nil, provider: Provider? = nil, model: String? = nil) {
            self.role = role
            self.text = text
            self.picks = picks
            self.provider = provider
            self.model = model
        }
        public var mine: Bool { role == "user" }
    }

    public struct Reply: Codable, Sendable {
        public var sessionId: String
        public var turn: Turn
        public var spend: Spend
        public init(sessionId: String, turn: Turn, spend: Spend) {
            self.sessionId = sessionId
            self.turn = turn
            self.spend = spend
        }
    }

    public static func usd(_ value: Double) -> String {
        value == 0 ? "0 $" : String(format: value < 1 ? "%.4f" : "%.2f", value).replacingOccurrences(of: ".", with: ",") + " $"
    }
}
