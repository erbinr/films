#if DEBUG
import FilmsCore
import Foundation

/// Cuenta de ejemplo en memoria (argumento `-demo`): sirve para recorrer las pantallas con sesión sin tocar datos de nadie.
actor DemoAccount: AccountService {
    static let user = SessionUser(id: "demo", email: "", name: "Alex")
    private let movies: [Movie]
    private var data = Library()
    private var home: Household? = Household(id: "casa", joinCode: "SALA24", members: [
        HouseholdMember(id: "demo", name: "Alex"), HouseholdMember(id: "sam", name: "Sam"),
    ])

    init(movies: [Movie]) {
        self.movies = movies
        let today = Format.today()
        func row(_ movie: Movie, _ user: String, _ status: WatchStatus, _ rating: Double? = nil, ago days: Int) -> UserStatus {
            let moment = "\(Format.day(today, adding: -days))T12:00:00.000Z"
            return UserStatus(id: "\(user)-\(movie.id)", userId: user, movieId: movie.id, status: status, rating: rating,
                              watchedAt: status == .watched ? moment : nil, createdAt: moment)
        }
        for (at, movie) in movies.prefix(30).enumerated() {
            switch at {
            case 0..<16:
                data.statuses.append(row(movie, "demo", .watched, [9, 7.5, 8, 6.5, 8.5, 10, 7][at % 7], ago: at * at + at))
                if at % 2 == 0 { data.partnerStatuses.append(row(movie, "sam", .watched, [8, 9.5, 7][at % 3], ago: at * at + at)) }
            case 16..<23:
                data.statuses.append(row(movie, "demo", .watchlist, ago: at))
                if at % 3 == 0 { data.partnerStatuses.append(row(movie, "sam", .watchlist, ago: at)) }
            case 23..<28:
                data.partnerStatuses.append(row(movie, "sam", .watchlist, ago: at))
            default:
                data.statuses.append(row(movie, "demo", .notInterested, ago: at))
            }
        }
        data.lists = [FilmList(id: "l1", name: "Domingo en el sofá", description: "Nada que haga pensar mucho."), FilmList(id: "l2", name: "Para ver con mamá")]
        data.items = movies.suffix(5).enumerated().map { ListItem(id: "i\($0)", listId: "l1", movieId: $1.id, position: $0) }
    }

    func library() -> Library { data }
    func profile() throws -> Profile? {
        try JSONDecoder().decode(Profile.self, from: Data(#"{"household_id":"casa","country":"PT","accent":"gold","hide_horror":true}"#.utf8))
    }
    func household(id: String) -> Household? { home }

    func saveStatus(movieId: String, _ desired: DesiredStatus?) -> UserStatus? {
        let old = data.statuses.first { $0.movieId == movieId }
        data.statuses.removeAll { $0.movieId == movieId }
        guard let row = desired?.row(userId: "demo", movieId: movieId, current: old, now: Format.timestamp()) else { return nil }
        data.statuses.append(row)
        return row
    }

    func logWatch(_ log: WatchLog) {}
    func markWatchedTogether(movieId: String, watchedAt: String, members: [String]) -> [String] { members }
    func diaryMarks() -> [DiaryMark] { data.statuses.dropFirst(4).map { DiaryMark(userId: "demo", movieId: $0.movieId) } }

    func createList(name: String, description: String?) -> FilmList {
        let list = FilmList(id: UUID().uuidString, name: name, description: description)
        data.lists.append(list)
        return list
    }
    func updateList(_ list: FilmList) {}
    func deleteList(id: String) { data.lists.removeAll { $0.id == id } }
    func addItem(listId: String, movieId: String, position: Int) -> ListItem {
        ListItem(id: UUID().uuidString, listId: listId, movieId: movieId, position: position)
    }
    func removeItem(listId: String, movieId: String) {}

    func saveProfile(_ patch: [String: JSONValue]) {}
    func createHousehold() -> Household { Household(id: "casa", joinCode: "SALA24", members: [HouseholdMember(id: "demo", name: "Alex")]) }
    func joinHousehold(code: String) -> Household { createHousehold() }
    func leaveHousehold() { home = nil }

    func wrapped(year: Int, household: Bool) -> Wrapped {
        Wrapped(statuses: household ? Sorteo.merge(data.statuses, data.partnerStatuses) : data.statuses, movies: movies, year: year)
    }

    func search(_ query: String) -> [ExternalHit] {
        movies.prefix(4).map {
            ExternalHit(tmdb_id: $0.tmdbId ?? 0, title: $0.title, year: $0.year, overview: $0.overview, poster_url: $0.posterURL,
                        tmdb_vote_average: $0.tmdbVoteAverage, in_catalog: true, movie_id: $0.id)
        }
    }
    func addMovie(tmdbId: Int) throws -> String { throw APIError(status: 400, message: "En el ejemplo no se agregan películas.") }

    private let spend = AI.Spend(total: AI.Bucket(gemini: 0.0123, claude: 0.21, total: 0.2223), month: AI.Bucket(gemini: 0.004, claude: 0.08, total: 0.084))
    func aiStatus() -> AI.Status { AI.Status(available: AI.Available(gemini: true, claude: true), preferred: .gemini, active: .gemini, spend: spend) }
    func startSorteo(_ options: SorteoOptions, country: String) -> AI.Reply { reply("Para esta noche, algo que atrape desde el principio.", options.count) }
    func sendMessage(_ text: String, sessionId: String) -> AI.Reply { reply("Con ese cambio, me quedo con esta.", 1) }

    private func reply(_ text: String, _ count: Int) -> AI.Reply {
        let picks = movies.dropFirst(30).shuffled().prefix(count).map { AI.Choice(id: $0.id, reason: "Tiene el tono que les gusta y cabe en una noche.") }
        return AI.Reply(sessionId: "demo", turn: AI.Turn(role: "assistant", text: text, picks: picks, provider: .gemini, model: "ejemplo"), spend: spend)
    }

    func registerDevice(token: String) {}
    func removeDevice(token: String) {}
    func testNotification() {}
}
#endif
