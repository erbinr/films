import Foundation
import Testing
@testable import FilmsCore
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

private func status(_ movie: String, _ status: WatchStatus, user: String = "yo", rating: Double? = nil, at: String? = nil, created: String = "2026-01-01T10:00:00Z") -> UserStatus {
    UserStatus(id: "\(user)-\(movie)", userId: user, movieId: movie, status: status, rating: rating, watchedAt: at, createdAt: created)
}

private func film(_ id: String, genres: [String] = ["Drama"], runtime: Int? = 100, offer: OfferType? = .subscription, director: String? = nil) -> Movie {
    Movie(id: id, title: id, genres: genres, runtime: runtime, posterURL: "https://image.tmdb.org/t/p/w500/\(id).jpg", director: director,
          availability: offer.map { [Offer(id: "o\(id)", movieId: id, provider: "netflix", type: $0, country: "PT")] } ?? [])
}

/// Servidor de mentira: guarda lo que se pidió y contesta por orden de coincidencia.
private actor FakeServer {
    private(set) var requests: [URLRequest] = []
    private var replies: [(match: String, status: Int, body: String)]
    init(_ replies: [(match: String, status: Int, body: String)]) { self.replies = replies }

    func handle(_ request: URLRequest) -> (Data, Int) {
        requests.append(request)
        let reply = replies.first { request.url!.absoluteString.contains($0.match) }
        return (Data((reply?.body ?? "[]").utf8), reply?.status ?? 200)
    }

    func body(_ index: Int) -> sending [String: Any] {
        guard let data = requests[index].httpBody else { return [:] }
        return (try? JSONSerialization.jsonObject(with: data) as? [String: Any]) ?? [:]
    }
}

private final class Saved: @unchecked Sendable { var value: Session?; var count = 0 }

private let someone = SessionUser(id: "yo", email: "", name: "Yo")
private let tokenBody = #"{"access_token":"nuevo","refresh_token":"r2","expires_in":3600,"user":{"id":"yo","email":"a@b.c","user_metadata":{"full_name":"Ana María Pérez","picture":"https://x/y.png"}}}"#

@Suite struct AuthTests {
    @Test func laURLDeEntradaLlevaPKCEYVuelveALaApp() {
        let url = Auth.signInURL(challenge: "abc_-").absoluteString
        #expect(url.hasPrefix("https://dfqftitrqwylvuidkefz.supabase.co/auth/v1/authorize?provider=google"))
        #expect(url.contains("code_challenge=abc_-&code_challenge_method=s256"))
        #expect(url.contains("redirect_to=com.erbinr.films://login"))
    }

    @Test func canjeaElCodigoYGuardaLaSesion() async throws {
        let server = FakeServer([("grant_type=pkce", 200, tokenBody)])
        let saved = Saved()
        let auth = Auth(session: nil, transport: { await server.handle($0) }) { saved.value = $0 }
        let user = try await auth.finishSignIn(callback: URL(string: "com.erbinr.films://login?code=c1")!, verifier: "v1")
        #expect(user == SessionUser(id: "yo", email: "a@b.c", name: "Ana", avatarURL: "https://x/y.png"))
        #expect(saved.value?.refreshToken == "r2")
        let body = await server.body(0)
        #expect(body["auth_code"] as? String == "c1" && body["code_verifier"] as? String == "v1")
    }

    @Test func sinCodigoDaElMotivo() async {
        let auth = Auth(session: nil, transport: { _ in (Data(), 200) }) { _ in }
        await #expect(throws: APIError(status: 400, message: "No")) {
            try await auth.finishSignIn(callback: URL(string: "com.erbinr.films://login?error_description=No")!, verifier: "v")
        }
    }

    @Test func variasLlamadasCompartenLaRenovacion() async throws {
        let server = FakeServer([("grant_type=refresh_token", 200, tokenBody)])
        let old = Session(accessToken: "viejo", refreshToken: "r1", expiresAt: Date(), user: someone)
        let auth = Auth(session: old, transport: { request in
            try await Task.sleep(for: .milliseconds(30))
            return await server.handle(request)
        }) { _ in }
        async let a = auth.accessToken()
        async let b = auth.accessToken()
        #expect(try await [a, b] == ["nuevo", "nuevo"])
        #expect(await server.requests.count == 1)
    }

    @Test func unTokenRechazadoCierraLaSesionPeroUnFalloDeRedNo() async {
        let old = Session(accessToken: "viejo", refreshToken: "r1", expiresAt: Date(), user: someone)
        let rejected = Auth(session: old, transport: { _ in (Data("{}".utf8), 400) }) { _ in }
        await #expect(throws: APIError(status: 401)) { try await rejected.accessToken() }
        #expect(await rejected.session == nil)
        let offline = Auth(session: old, transport: { _ in throw APIError(status: 0) }) { _ in }
        await #expect(throws: APIError(status: 0)) { try await offline.accessToken() }
        #expect(await offline.session != nil)
    }
}

@Suite struct AccountAPITests {
    private func api(_ server: FakeServer) -> AccountAPI {
        let session = Session(accessToken: "t", refreshToken: "r", expiresAt: .distantFuture, user: someone)
        return AccountAPI(userId: "yo", auth: Auth(session: session) { _ in }, transport: { await server.handle($0) })
    }

    @Test func separaLoMioDeLoDelHogar() async throws {
        let rows = """
        [{"id":"1","user_id":"yo","movie_id":"a","status":"watched","rating":"7.5","watched_at":null,"created_at":"2026-01-01"},
         {"id":"2","user_id":"ella","movie_id":"a","status":"not_interested","rating":null,"watched_at":null,"created_at":"2026-01-01"}]
        """
        let server = FakeServer([("films_user_status", 200, rows), ("films_lists", 200, #"[{"id":"l1","name":"Domingo","description":null}]"#),
                                 ("films_list_items", 200, #"[{"id":"i","list_id":"l1","movie_id":"a","position":1},{"id":"j","list_id":"ajena","movie_id":"a","position":1}]"#)])
        let library = try await api(server).library()
        #expect(library.statuses.map(\.rating) == [7.5])
        #expect(library.partnerStatuses.map(\.status) == [.notInterested])
        #expect(library.items.map(\.id) == ["i"])
        #expect(await server.requests.allSatisfy { $0.value(forHTTPHeaderField: "Authorization") == "Bearer t" })
    }

    @Test func guardaLaNotaConNullExplicito() async throws {
        let server = FakeServer([("films_user_status", 201, #"[{"id":"1","user_id":"yo","movie_id":"a","status":"watchlist","rating":null,"watched_at":null,"created_at":"2026-01-01"}]"#)])
        #expect(try await api(server).saveStatus(movieId: "a", DesiredStatus(status: .watchlist))?.status == .watchlist)
        let body = await server.body(0)
        #expect(body["rating"] is NSNull && body["watched_at"] is NSNull && body["user_id"] as? String == "yo")
        #expect(await server.requests[0].url!.query == "on_conflict=user_id,movie_id")
    }

    @Test func vistaJuntosUsaLaMismaSesion() async throws {
        let server = FakeServer([])
        let log = WatchLog(userId: "yo", movieId: "a", watchedOn: "2026-12-30", venue: .cinema, cinemaName: Cinema.name, members: ["ella", "yo", "ella"], today: "2026-12-24")
        #expect(log.watchedOn == "2026-12-24" && log.members == ["ella"])
        try await api(server).logWatch(log)
        let (event, together) = await (server.body(0), server.body(1))
        #expect(event["session_id"] as? String == together["p_session"] as? String)
        #expect(together["p_members"] as? [String] == ["ella"])
    }

    @Test func elErrorDelWorkerLlegaConSuTexto() async {
        let server = FakeServer([("api/search", 429, #"{"error":"Espera un poco."}"#)])
        await #expect(throws: APIError(status: 429, message: "Espera un poco.")) { try await api(server).search("tom & jerry") }
        #expect(await server.requests[0].url!.absoluteString.hasSuffix("q=tom%20%26%20jerry"))
    }

    @Test func elSorteoMandaSinLimiteComoNull() throws {
        var options = SorteoOptions()
        options.maxRuntime = nil
        let json = try JSONSerialization.jsonObject(with: JSONEncoder().encode(options)) as? [String: Any]
        #expect(json?["maxRuntime"] is NSNull)
    }
}

@Suite struct OutboxTests {
    @Test func soloCuentaLaUltimaIntencion() {
        var box = Outbox()
        box.add(PendingStatus(movieId: "a", desired: DesiredStatus(status: .watchlist), queuedAt: "1"))
        box.add(PendingStatus(movieId: "a", desired: DesiredStatus(status: .watched, rating: 8), queuedAt: "2"))
        box.add(PendingStatus(movieId: "b", desired: nil, queuedAt: "3"))
        #expect(box.count == 2)
        let rows = box.overlay(on: [status("a", .watchlist), status("b", .watched), status("c", .watched)], userId: "yo")
        #expect(rows.map(\.movieId) == ["c", "a"])
        #expect(rows[1].rating == 8 && rows[1].id == "yo-a")
    }
}

@Suite struct DiaryTests {
    @Test func agrupaPorMesEnHoraDeLisboa() {
        let rows = [status("a", .watched, at: "2026-07-31T23:30:00+00:00"), status("b", .watched, at: "2026-12-24T12:00:00.000Z"), status("c", .watched, at: "2025-12-01T12:00:00Z")]
        let months = Diary.months(rows, today: "2026-12-24")
        #expect(months.map(\.label) == ["Diciembre", "Agosto", "Diciembre 2025"])
        #expect(months[1].entries[0].day == "2026-08-01")
    }

    @Test func etiquetasYTopes() {
        #expect(Diary.label("2026-12-24", today: "2026-12-24") == "hoy")
        #expect(Diary.label("2026-12-23", today: "2026-12-24") == "ayer")
        #expect(Diary.label("2025-03-02", today: "2026-12-24") == "2 mar 2025")
        #expect(Diary.clampDay("2027-01-01", today: "2026-12-24") == "2026-12-24")
        #expect(Diary.clampDay("2026-02-30", today: "2026-12-24") == "2026-12-24")
    }

    @Test func elDiaAlAzarEsElMismoQueEnLaWeb() {
        // Calculados con src/lib/watch-review.ts.
        #expect(Diary.randomDay(movieId: "a1000000-0000-4000-8000-000000000002", year: 2026, today: "2026-12-24") == "2026-12-04")
        #expect(Diary.randomDay(movieId: "x", year: 2025, today: "2026-12-24") == "2025-07-04")
    }

    @Test func repasoSinDuplicar() {
        let marks = [DiaryMark(userId: "yo", movieId: "a"), DiaryMark(userId: "ella", movieId: "c")]
        let mine = [status("a", .watched), status("b", .watched), status("c", .watched, at: "2026-05-01"), status("d", .watchlist)]
        #expect(Diary.reviewCandidates(mine, marks: marks, userId: "yo").map(\.movieId) == ["c", "b"])
        let hers = [status("b", .watched, user: "ella"), status("c", .watched, user: "ella")]
        #expect(Diary.companions(movieId: "b", members: ["ella"], partner: hers, marks: marks) == ["ella"])
        #expect(Diary.companions(movieId: "c", members: ["ella"], partner: hers, marks: marks) == [])
    }
}

@Suite struct HouseholdTests {
    @Test func uneLasListasYDiceQuienLaQuiere() {
        let mine = [status("a", .watchlist, created: "2026-02-01"), status("b", .watched)]
        let hers = [status("a", .watchlist, user: "ella", created: "2026-03-01"), status("b", .watchlist, user: "ella", created: "2026-04-01")]
        let entries = householdWatchlist(mine: mine, partner: hers, me: "yo")
        #expect(entries.map(\.movieId) == ["b", "a"])
        #expect(entries[0].note(me: "yo") { _ in "Vane" } == "La quiere ver Vane, tú ya la viste")
        #expect(entries[1].note(me: "yo") { _ in nil } == "La quieren ver los dos")
        #expect(partnerNote([status("b", .watched, user: "ella", rating: 7.5)]) { _ in "Vane" } == "Vane la vio y le puso un 7,5.")
        #expect(partnerNote([status("b", .watched, user: "ella")]) { _ in nil } == "La otra persona ya la vio.")
    }

    @Test func estanterias() {
        let all = [film("a"), film("b"), film("c")]
        let marks = [status("a", .watched), status("b", .notInterested)]
        #expect(Shelf.allCases.map { moviesOnShelf(all, statuses: marks, shelf: $0).map(\.id) } == [["c"], ["a"], ["b"]])
    }
}

@Suite struct SorteoTests {
    @Test func dejaFueraVistasTerrorYCompras() {
        let all = [film("ok"), film("vista"), film("miedo", genres: ["Terror"]), film("compra", offer: .buy), film("larga", runtime: 200), film("nada", offer: nil)]
        let pooled = Sorteo.merge([status("vista", .watchlist)], [status("vista", .watched, user: "ella")])
        var options = SorteoOptions()
        #expect(Sorteo.candidates(all, statuses: pooled, options: options, country: "PT").map(\.id) == ["ok"])
        options.includeBuy = true
        options.maxRuntime = nil
        #expect(Sorteo.candidates(all, statuses: pooled, options: options, country: "PT").map(\.id) == ["ok", "compra", "larga"])
        options.genres = ["Comedia"]
        #expect(Sorteo.candidates(all, statuses: pooled, options: options, country: "PT").isEmpty)
    }

    @Test func laRuletaTerminaEnLaElegida() {
        let all = [film("a"), film("b")]
        #expect(Sorteo.draw(all, previous: "a")?.id == "b")
        #expect(Sorteo.reel(all, winner: all[0]).count == 15 && Sorteo.reel(all, winner: all[0]).last?.id == "a")
        #expect(Sorteo.delay(step: 1, of: 14) < Sorteo.delay(step: 13, of: 14))
    }

    @Test func leeLaRespuestaDeLaIA() throws {
        let json = #"{"sessionId":"s","candidates":9,"turn":{"role":"assistant","text":"Hola","picks":[{"id":"a","reason":"Sí","filled":true}],"provider":"gemini","model":"g"},"spend":{"total":{"gemini":0.01,"claude":0,"total":0.01},"month":{"gemini":0,"claude":0,"total":0},"calls":1}}"#
        let reply = try JSONDecoder().decode(AI.Reply.self, from: Data(json.utf8))
        #expect(reply.turn.picks?.first?.reason == "Sí" && !reply.turn.mine)
        #expect(AI.usd(0) == "0 $" && AI.usd(0.01234) == "0,0123 $" && AI.usd(2) == "2,00 $")
    }
}

@Suite struct CinemaTests {
    private let json = """
    {"theater":{"name":"Cinemas NOS Forum Madeira","city":"Funchal","source_url":"https://nos.pt"},"fetched_at":null,"films":[
     {"nos_id":"1","nos_title":"O Filme","nos_original_title":"The Film","nos_url":"https://nos.pt/1","nos_poster_url":"https://nos.pt/p.jpg","nos_synopsis":"Sinopse","year":2026,
      "sessions":[{"date":"2026-12-24","time":"14:00","version":"VP","format":"2D","room":"3"},{"date":"2026-12-25","time":"21:30","version":"VO","format":null,"room":"Sala 1"}],"movie":null},
     {"nos_id":"2","nos_title":"Outro","nos_original_title":null,"nos_url":"https://nos.pt/2","year":null,"sessions":[{"date":"2026-12-24","time":"18:00","version":null,"format":null,"room":null}],
      "movie":{"tmdb_id":77,"title":"Other","original_title":"Other","original_language":"en","title_es":"Otro","genres":["Drama"],"overview":null,"poster_url":null,"runtime":101,"imdb_rating":7.1}}]}
    """

    @Test func ordenaPorLaProximaFuncion() throws {
        let programme = try JSONDecoder().decode(CinemaProgramme.self, from: Data(json.utf8))
        #expect(programme.films.count == 2)
        #expect(programme.ordered(today: "2026-12-24", now: "13:00").map(\.id) == ["1", "2"])
        #expect(programme.ordered(today: "2026-12-24", now: "15:00").map(\.id) == ["2", "1"])
        #expect(programme.todayLine("2026-12-24") == "Hoy se proyectan 2 películas.")
        #expect(programme.todayLine("2026-12-23") == "Hoy no hay funciones. Próximo día: mañana.")
        let film = programme.films[0]
        #expect(film.movie.primaryTitle == "The Film" && film.movie.overview == "Sinopse" && film.tmdbId == nil)
        #expect(film.sessions[0].versionLabel == "Doblada" && film.sessions[0].place == "Sala 3, 2D")
        #expect(film.days(from: "2026-12-25").map(\.day) == ["2026-12-25"])
        #expect(programme.films[1].tmdbId == 77 && programme.films[1].movie.runtime == 101)
    }

    @Test func etiquetasDeDia() {
        #expect(["2026-12-24", "2026-12-25", "2026-12-27"].map { Cinema.dayLabel($0, today: "2026-12-24") } == ["Hoy", "Mañana", "dom 27"])
        #expect(["2026-12-31", "2027-01-01", "2027-01-06"].map { Cinema.dayLabel($0, today: "2026-12-25") } == ["jue 31", "1 de enero", "6 de enero"])
    }
}

@Suite struct WrappedTests {
    @Test func leeElRecuentoYArmaLasTarjetas() throws {
        let json = """
        {"year":2026,"movies":3,"home_movies":2,"cinema_movies":1,"minutes":3000,
         "top_genres":[{"genre":"Drama","movies":3,"avg_rating":7},{"genre":"Suspense","movies":1,"avg_rating":"9.0"}],
         "top_directors":[{"director":"Ana","movies":2,"avg_rating":null}],"by_month":[{"month":3,"views":1},{"month":12,"views":2}],
         "top_rated":[{"movie_id":"a","rating":9},{"movie_id":"borrada","rating":8}],"first":{"movie_id":"a","date":"2026-03-02"},"last":{"movie_id":"b","date":"2026-12-24"}}
        """
        let wrapped = try JSONDecoder().decode(Wrapped.self, from: Data(json.utf8))
        #expect(wrapped.genres.map(\.name) == ["Suspense", "Drama"])
        #expect(wrapped.months[11] == 2)
        let deck = Story.deck(wrapped, shared: true, movies: [film("a", director: "Ana"), film("b")], seen: ["a", "b"], seed: 0)
        #expect(deck.count == 7)
        #expect(deck[0] == .total(eyebrow: "Su 2026 en la sala", movies: 3, home: 2, cinema: 1))
        guard case .hours(_, let hours, let note, _) = deck[1], case .favorites(_, let genre, _, let posters) = deck[3],
              case .ends(let eyebrow, let first, let last) = deck[5], case .summary(let summary) = deck[6] else { Issue.record("Orden distinto"); return }
        #expect(hours == 50 && note == "2,1 días con las luces apagadas")
        #expect(genre?.name == "Suspenso" && posters.map(\.title) == ["a"])
        #expect(eyebrow == "Empezaron y terminaron con" && first.detail == "2 de marzo" && last?.title == "b")
        #expect(summary.month == "Diciembre" && summary.top.count == 1)
    }

    @Test func sinVistasNoHayTarjetas() {
        #expect(Story.deck(Wrapped(), shared: false, movies: [], seen: []).isEmpty)
        let local = Wrapped(statuses: [status("a", .watched, rating: 8, at: "2026-05-02T12:00:00Z"), status("b", .watched, at: "2025-05-02")], movies: [film("a"), film("b")], year: 2026)
        #expect(local.movies == 1 && local.minutes == 100 && local.months[4] == 1 && local.topRated.first?.rating == 8)
    }

    @Test func todaDuracionTieneEquivalencia() {
        #expect(Equivalence.pick(minutes: 45, seed: 0) == "Como escuchar 1 disco de vinilo entero.")
        for minutes in stride(from: 1, to: 60_000, by: 331) { #expect(!Equivalence.pick(minutes: minutes, seed: -minutes).contains("Todavía")) }
    }
}

@Suite struct SeasonTests {
    @Test func fechas() {
        #expect(["2026-11-23", "2026-11-24", "2026-12-31", "2027-01-05", "2027-01-06"].map(Season.snows) == [false, true, true, true, false])
        #expect(["2026-11-30", "2026-12-01", "2026-12-25", "2026-12-26", "2026-12-31", "2027-01-01"].map(Season.look) == [nil, .hat, .hat, .fireworks, .fireworks, nil])
    }

    @Test func fuegosDel26Al31() {
        let days = ["2026-11-23", "2026-11-24", "2026-12-25", "2026-12-26", "2026-12-31", "2027-01-01", "2027-01-05", "2027-01-06"]
        #expect(days.map(Season.show) == [nil, .santa, .santa, .fireworks, .fireworks, .santa, .santa, nil])
    }

    @Test func tandaDeFuegos() {
        for _ in 0..<200 {
            let show = FireworkShow.random()
            #expect((5...60).contains(show.gap) && (5...8).contains(show.fireworks.count))
            #expect(show.fireworks.allSatisfy { (0...1).contains($0.x) && (0...0.5).contains($0.y) && $0.end <= show.duration })
            #expect(zip(show.fireworks, show.fireworks.dropFirst()).allSatisfy { $0.launch < $1.launch })
        }
    }

    @Test func lasChispasFrenanYCaen() {
        let spark = Spark(vx: 1, vy: 0, life: 2)
        let style = Firework.Kind.peony.style
        let (a, b, c) = (spark.offset(0.3, style), spark.offset(0.6, style), spark.offset(0.9, style))
        #expect(spark.offset(0, style).x == 0 && spark.offset(0, style).y == 0)
        #expect(b.x - a.x > c.x - b.x && c.y - b.y > b.y - a.y)
    }

    @Test func filmyHablaPalabraAPalabra() {
        let text = "Para esta noche, algo que atrape."
        #expect(Speech.words(text) == 6 && Speech.seconds(String(repeating: "palabra ", count: 300)) == 4)
        #expect(text[..<Speech.spoken(text, elapsed: 0)].isEmpty)
        #expect(text[..<Speech.spoken(text, elapsed: 0.1)] == "Para esta")
        #expect(text[..<Speech.spoken(text, elapsed: 9)] == text[...])
        #expect(Speech.spoken("", elapsed: 0) == "".endIndex)
    }

    @Test func laRisaSuenaTresVecesYNoSatura() {
        let samples = HoHoHo.samples()
        #expect(samples.allSatisfy { $0.isFinite && abs($0) <= 0.81 })
        func loudness(_ from: Double) -> Float { samples[Int(from * 44_100)..<Int((from + 0.1) * 44_100)].map(abs).max() ?? 0 }
        for syllable in 0..<3 { #expect(loudness(Double(syllable) * 0.38 + 0.1) > 0.15) }
    }

    @Test func elWAVTieneCabeceraYDuracion() {
        let wav = HoHoHo.wav()
        #expect(wav.prefix(4) == Data("RIFF".utf8) && wav.count == 44 + Int(HoHoHo.duration * 44_100) * 2)
    }

    @Test func leeTrazosDeSVG() {
        typealias P = SVGPath.Point
        #expect(SVGPath.parse("M1 2l3-1 V9h2z") == [.move(P(1, 2)), .line(P(4, 1)), .line(P(4, 9)), .line(P(6, 9)), .close])
        #expect(SVGPath.parse("M24 56 q14 -6 28 0 t28 0") == [.move(P(24, 56)), .quad(P(52, 56), control: P(38, 50)), .quad(P(80, 56), control: P(66, 62))])
        #expect(SVGPath.parse("M0 0 c1 1 2 2 3 3") == [.move(P(0, 0)), .cubic(P(3, 3), P(1, 1), P(2, 2))])
    }
}
