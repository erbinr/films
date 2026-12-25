import Foundation
import Testing
@testable import FilmsCore

private func offer(_ provider: String = "netflix", _ type: OfferType = .subscription, price: Double? = nil, url: String? = nil, country: String = "PT") -> Offer {
    Offer(id: "\(provider)-\(type)-\(price ?? 0)-\(country)", movieId: "m", provider: provider, type: type, priceEUR: price, url: url, country: country)
}

@Suite struct Textos {
    @Test func originalEnInglesMuestraESyPT() {
        let movie = Movie(id: "1", title: "Dune: Part Two", originalTitle: "Dune: Part Two", originalLanguage: "en",
                          titleES: "Dune: Parte dos", titlePT: "Duna: Parte Dois", titleEN: "Dune: Part Two")
        #expect(movie.primaryTitle == "Dune: Part Two")
        #expect(movie.secondaryTitles == [TitleLine(label: "ES", text: "Dune: Parte dos"), TitleLine(label: "PT", text: "Duna: Parte Dois")])
    }

    @Test func sinLetrasLatinasArribaVaElTituloLegible() {
        let movie = Movie(id: "1", title: "기생충", originalTitle: "기생충", originalLanguage: "ko", titleES: "Parásitos", titlePT: "Parasita", titleEN: "Parasite")
        #expect(movie.primaryTitle == "Parásitos")
        #expect(movie.secondaryTitles == [TitleLine(label: "KO", text: "기생충"), TitleLine(label: "EN", text: "Parasite")])
        let rrr = Movie(id: "2", title: "రౌద్రం రణం రుధిరం", originalLanguage: "te", titleES: "RRR", titleEN: "RRR")
        #expect(rrr.primaryTitle == "RRR" && rrr.secondaryTitles == [TitleLine(label: "TE", text: "రౌద్రం రణం రుధిరం")])
        #expect(Movie(id: "3", title: "రౌద్రం", originalLanguage: "te").primaryTitle == "రౌద్రం")
        #expect(Movie(id: "4", title: "1917", originalLanguage: "ja", titleES: "Otro").primaryTitle == "1917")
    }

    @Test func noRepiteTitulos() {
        let movie = Movie(id: "1", title: "F1", originalTitle: "F1", originalLanguage: "en", titleES: "F1", titlePT: "f1", titleEN: "F1")
        #expect(movie.secondaryTitles.isEmpty)
    }

    @Test func formatos() {
        #expect(Format.runtime(144) == "2 h 24")
        #expect(Format.runtime(125) == "2 h 05")
        #expect(Format.runtime(60) == "1 h")
        #expect(Format.runtime(45) == "45 min")
        #expect(Format.runtime(0) == nil)
        #expect(Format.score(8) == "8,0")
        #expect(Format.euro(3.99) == "3,99 €")
        #expect(Format.longDate("2026-12-24") == "24 de diciembre")
        #expect(Format.day("2027-01-05", adding: -30) == "2026-12-06")
        #expect(genreLabel("Suspense") == "Suspenso")
    }

    @Test func hoyEsElDiaDeLisboa() throws {
        // 23:30 UTC en julio ya es el día siguiente en Lisboa; en diciembre, no.
        let parser = ISO8601DateFormatter()
        #expect(Format.today(try #require(parser.date(from: "2026-07-10T23:30:00Z"))) == "2026-07-11")
        #expect(Format.today(try #require(parser.date(from: "2026-12-10T23:30:00Z"))) == "2026-12-10")
    }

    @Test func notas() {
        #expect(Movie(id: "1", title: "a", imdbRating: 8.2, rtScore: 95, tmdbVoteAverage: 7).scores().map(\.label) == ["IMDb", "RT"])
        #expect(Movie(id: "1", title: "a", imdbRating: 8.2, rtScore: 95).scores(short: true).map(\.label) == ["IMDb"])
        #expect(Movie(id: "1", title: "a", metascore: 71, tmdbVoteAverage: 7.4).scores() == [ScoreItem(label: "MC", value: "71")])
        #expect(Movie(id: "1", title: "a", tmdbVoteAverage: 7.4).scores() == [ScoreItem(label: "TMDB", value: "7,4")])
        #expect(Movie(id: "1", title: "a", tmdbVoteAverage: 0).scores().isEmpty)
    }

    @Test func enlaces() {
        #expect(youtubeId("https://www.youtube.com/watch?v=Way9Dexny3w") == "Way9Dexny3w")
        #expect(youtubeId("https://youtu.be/abc") == "abc")
        #expect(youtubeId("https://www.youtube-nocookie.com/embed/abc?rel=0") == "abc")
        #expect(youtubeId(nil) == nil)
        #expect(posterURL("https://image.tmdb.org/t/p/w500/a.jpg", size: .hero)?.absoluteString == "https://image.tmdb.org/t/p/w1280/a.jpg")
        #expect(posterURL("https://otro.com/w500/a.jpg")?.absoluteString == "https://otro.com/w500/a.jpg")
    }
}

@Suite struct Ofertas {
    @Test func suscripcionPrimeroYLuegoPorPrecio() {
        let movie = Movie(id: "m", title: "a", availability: [
            offer("a", .buy, price: 5), offer("b", .rent), offer("c", .rent, price: 2), offer("d"), offer("e", country: "VE"),
        ])
        #expect(movie.offers(in: "PT").map(\.provider) == ["d", "c", "b", "a"])
    }

    @Test func enlaceDeLaPlataforma() {
        let tmdb = "https://www.themoviedb.org/movie/1/watch"
        #expect(offer(url: "https://www.netflix.com/watch/80192026").watchURL(title: "x")?.absoluteString == "https://www.netflix.com/title/80192026")
        #expect(offer(url: tmdb).watchURL(title: "Dune")?.absoluteString == "https://www.netflix.com/search?q=Dune")
        #expect(offer("prime", url: tmdb).watchURL(title: "F1")?.absoluteString == "https://www.primevideo.com/search?phrase=F1")
        #expect(offer("prime", url: "https://www.primevideo.com/detail?gti=amzn1.dv.gti.abc").watchURL(title: "x")?.absoluteString == "https://www.primevideo.com/detail?gti=amzn1.dv.gti.abc")
        #expect(offer("appletv_plus", url: "https://tv.apple.com/pt/movie/foo/umc.cmc.123").watchURL(title: "x")?.absoluteString == "https://tv.apple.com/pt/movie/foo/umc.cmc.123")
        #expect(offer("appletv_store").watchURL(title: "Tom & Jerry + 1")?.absoluteString == "https://tv.apple.com/search?term=Tom%20%26%20Jerry%20%2B%201")
    }
}

@Suite struct Catalogo {
    let dune = Movie(id: "a", title: "Dune", genres: ["Ciencia ficción"], runtime: 166, imdbRating: 8.4, rtScore: 92, director: "Denis Villeneuve",
                     mainCast: [CastMember(tmdbId: 5, name: "Timothée Chalamet")], createdAt: "2026-01-01T00:00:00Z", availability: [offer("prime")])
    let f1 = Movie(id: "b", title: "F1", genres: ["Acción"], imdbRating: 7.6, rtScore: 82, createdAt: "2026-02-01T00:00:00Z", availability: [offer("appletv_plus")])
    let hidden = Movie(id: "c", title: "Vieja", createdAt: "2026-03-01T00:00:00Z", catalogVisible: false, catalogSource: "cinema")

    @Test func filtraYOrdena() {
        var filters = CatalogFilters()
        #expect(filterMovies([dune, f1], filters, country: "PT").map(\.id) == ["b", "a"])
        filters.sort = .imdb
        #expect(filterMovies([f1, dune], filters, country: "PT").map(\.id) == ["a", "b"])
        filters.query = "timothee"
        #expect(filterMovies([dune, f1], filters, country: "PT").map(\.id) == ["a"])
        filters.query = ""
        filters.maxRuntime = 200
        #expect(filterMovies([dune, f1], filters, country: "PT").map(\.id) == ["a"])
        filters.maxRuntime = nil
        filters.provider = "appletv_plus"
        #expect(filterMovies([dune, f1], filters, country: "PT").map(\.id) == ["b"])
    }

    @Test func lasOcultasSoloAlBuscar() {
        let all = [dune, f1, hidden]
        #expect(!catalogPool(all, country: "PT", prefs: HousePrefs(), includeHidden: false).contains(hidden))
        #expect(catalogPool(all, country: "PT", prefs: HousePrefs(), includeHidden: true).contains(hidden))
        var filters = CatalogFilters()
        #expect(!filters.wantsHidden)
        filters.query = "vieja"
        #expect(filters.wantsHidden)
    }

    @Test func enCartelaSinPlataformaSiSale() {
        let playing = Movie(id: "d", title: "Estreno", inCinema: true)
        #expect(shelfMovies([playing, Movie(id: "e", title: "Nada")], country: "PT", prefs: HousePrefs()) == [playing])
    }

    @Test func fechaDeSugerencias() {
        #expect(suggestionDate(["2026-11-01", "2026-11-14", "2026-12-01"], today: "2026-11-14") == "2026-11-14")
        #expect(suggestionDate(["2026-11-01", "2026-12-01"], today: "2026-11-14") == "2026-11-01")
        #expect(suggestionDate(["2026-12-01"], today: "2026-11-14") == "2026-12-01")
        #expect(suggestionDate([], today: "2026-11-14") == nil)
    }

    @Test func sugerenciasDeHoySinTerrorNiFueraDelPais() {
        let horror = Movie(id: "h", title: "Susto", genres: ["Terror"], availability: [offer()])
        let away = Movie(id: "v", title: "Lejos", availability: [offer(country: "VE")])
        let picks = todayPicks([
            Suggestion(date: "2026-12-24", movieId: "b", position: 2, reason: " "), Suggestion(date: "2026-12-24", movieId: "a", position: 1, reason: "Épica"),
            Suggestion(date: "2026-12-24", movieId: "h", position: 3), Suggestion(date: "2026-12-24", movieId: "v", position: 4),
            Suggestion(date: "2026-12-23", movieId: "a", position: 1),
        ], movies: [dune, f1, horror, away], statuses: [], today: "2026-12-24", country: "PT", prefs: HousePrefs())
        #expect(picks.map(\.id) == ["a", "b"])
        #expect(picks.map(\.reason) == ["Épica", nil])
    }

    @Test func sugerenciasDeHoySinVistasNiOcultas() {
        let ids = ["vista", "oculta", "para-ver", "nueva"]
        let marks: [(String, WatchStatus)] = [("vista", .watched), ("oculta", .notInterested), ("para-ver", .watchlist)]
        let picks = todayPicks(
            ids.enumerated().map { Suggestion(date: "2026-12-24", movieId: $1, position: $0) },
            movies: ids.map { Movie(id: $0, title: $0, availability: [offer()]) },
            statuses: marks.map { UserStatus(id: $0.0, userId: "yo", movieId: $0.0, status: $0.1, createdAt: "2026-12-01") },
            today: "2026-12-24", country: "PT", prefs: HousePrefs())
        #expect(picks.map(\.id) == ["para-ver", "nueva"])
    }

    @Test func personas() {
        let craig = CastMember(tmdbId: 8784, name: "Daniel Craig")
        let films = [
            Movie(id: "a", title: "a", year: 2006, mainCast: [craig]), Movie(id: "b", title: "b", year: 2019, mainCast: [craig]),
            Movie(id: "c", title: "c", year: 2001, mainCast: [CastMember(tmdbId: 3, name: "Penélope Cruz")]),
        ]
        #expect(moviesWithPerson(films, tmdbId: 8784).map(\.id) == ["b", "a"])
        #expect(moviesWithPerson(films, tmdbId: 0).isEmpty)
        #expect(matchPeople(films, query: "craig").first?.count == 2)
        #expect(matchPeople(films, query: "penelope").map(\.name) == ["Penélope Cruz"])
        #expect(matchPeople(films, query: "da").isEmpty)
    }

    @Test func parecidas() {
        func film(_ id: String, _ genres: [String], _ rating: Double, _ year: Int = 2020, country: String = "PT") -> Movie {
            Movie(id: id, title: id, year: year, genres: genres, imdbRating: rating, availability: [offer(country: country)])
        }
        let loved = film("loved", ["Drama", "Ciencia ficción"], 7, 2021)
        let picks = mixtape(for: loved, from: [
            loved, film("close", ["Drama", "Ciencia ficción"], 8, 2022), film("drama", ["Drama"], 7.5, 2019),
            film("also", ["Ciencia ficción"], 7.2, 2018), film("horror", ["Terror", "Drama"], 9), film("ve-only", ["Drama"], 7, country: "VE"),
        ], country: "PT")
        #expect(picks.map(\.id) == ["close", "drama", "also"])
    }
}

@Suite struct Datos {
    static let row = """
    {"id":"m1","tmdb_id":693134,"imdb_id":"tt1","title":"Dune","original_title":null,"original_language":"en","title_es":null,
     "title_pt":null,"title_en":null,"year":2024,"country_code":"US","genres":null,"runtime":166,"overview":null,"poster_url":null,
     "backdrop_url":null,"trailer_url":null,"imdb_rating":"8.4","rt_score":92,"metascore":null,"tmdb_vote_average":8.1,"director":null,
     "main_cast":[{"tmdb_id":1,"name":" Ana ","character":"  ","profile_url":null,"order":0},{"tmdb_id":2},{"name":""}],
     "created_at":"2026-01-01T00:00:00Z","catalog_visible":true,"catalog_source":"catalog","in_cinema":false,"cinema_left_at":null,
     "cinema_first_seen_at":null,
     "films_availability":[{"id":"o1","movie_id":"m1","provider":"prime","type":"rent","price_eur":"3.99","url":null,"country":"PT"},
                           {"id":"o2","movie_id":"m1","provider":"x","type":"desconocido","price_eur":null,"url":null,"country":"PT"}]}
    """

    @Test func leeUnaFichaConDatosRaros() throws {
        let movie = try JSONDecoder().decode(Movie.self, from: Data(Self.row.utf8))
        #expect(movie.imdbRating == 8.4)
        #expect(movie.genres.isEmpty)
        #expect(movie.mainCast == [CastMember(tmdbId: 1, name: "Ana")])
        #expect(movie.availability.map(\.priceEUR) == [3.99])
    }

    @Test func pideTodasLasPaginas() async throws {
        let api = FilmsAPI { request in
            let url = request.url!.absoluteString
            #expect(request.value(forHTTPHeaderField: "apikey")?.hasPrefix("sb_publishable_") == true)
            if url.contains("offset=0&") {
                return (Data("[\(Array(repeating: Self.row, count: 1000).joined(separator: ","))]".utf8), 200)
            }
            #expect(url.contains("offset=1000&"))
            return (Data("[\(Self.row)]".utf8), 200)
        }
        #expect(try await api.allMovies().count == 1001)
    }

    @Test func siNoHayRecientesUsaLaUltimaFecha() async throws {
        let api = FilmsAPI { request in
            let url = request.url!.absoluteString
            if url.contains("gte.") { #expect(url.contains("date=gte.2026-11-24")); return (Data("[]".utf8), 200) }
            return (Data(#"[{"date":"2026-10-01","movie_id":"m1","position":1,"reason":null}]"#.utf8), 200)
        }
        #expect(try await api.recentSuggestions(today: "2026-12-24").map(\.date) == ["2026-10-01"])
    }

    @Test func unErrorDelServidorSeNota() async {
        let api = FilmsAPI { _ in (Data(), 503) }
        await #expect(throws: APIError(status: 503)) { try await api.load(today: "2026-12-24") }
    }

    @Test func guardaYRecuperaElCatalogo() throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: folder) }
        let store = FileStore<Snapshot>(directory: folder, name: "catalogo-v1")
        #expect(store.read() == nil)
        let movie = try JSONDecoder().decode(Movie.self, from: Data(Self.row.utf8))
        try store.write(Snapshot(movies: [movie], suggestions: [], providerNames: ["x": "X"], savedAt: Date(timeIntervalSince1970: 0)))
        #expect(store.read()?.movies == [movie])
        #expect(store.read()?.providerNames == ["x": "X"])
    }
}
