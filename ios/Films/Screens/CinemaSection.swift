import FilmsCore
import SwiftUI

struct CinemaSection: View {
    let store: CinemaStore
    let films: [CinemaFilm]
    let chosen: CinemaFilm?
    let choose: (String) -> Void

    var body: some View {
        if let chosen, let programme = store.programme {
            Text(programme.todayLine(Format.today())).font(.sans(15)).foregroundStyle(.acomodador)
            PosterStrip(items: films.map { .init(id: $0.id, title: $0.movie.primaryTitle, poster: $0.movie.posterURL, badge: badge($0)) }, selected: chosen.id, onSelect: choose)
            CinemaFeature(film: chosen).id(chosen.id)
            Text(credit(programme)).font(.sans(13)).foregroundStyle(.acomodador).padding(.top, 13)
        } else if store.programme != nil {
            EmptyNote(text: store.programme?.pending ?? 0 > 0 ? "Armando la cartelera de Forum Madeira. En unos minutos aparecen las funciones." : "Hoy no hay funciones en la cartelera.")
        } else if store.failed {
            EmptyNote(text: "No se pudo leer la cartelera.", action: "Reintentar") { Task { await store.load(force: true) } }
        } else {
            ProgressView("Mirando la cartelera de Forum Madeira…").font(.sans(15)).foregroundStyle(.acomodador).frame(maxWidth: .infinity).padding(.vertical, 85)
        }
    }

    private func badge(_ film: CinemaFilm) -> String? {
        let today = Format.today()
        return film.next(today: today, now: Format.time()).map { $0.date == today ? $0.time : Cinema.dayLabel($0.date, today: today) }
    }

    private func credit(_ programme: CinemaProgramme) -> AttributedString {
        var text = "\(programme.theater.name), Funchal. Horarios de Google"
        if let date = programme.fetchedAt.flatMap(Format.date) { text += ", actualizados \(Format.age(since: date))" }
        return (try? AttributedString(markdown: text + ". Confírmalos en [Cinemas NOS](\(programme.theater.source_url)).")) ?? AttributedString(text)
    }
}

private struct CinemaFeature: View {
    let film: CinemaFilm
    @Environment(CatalogStore.self) private var catalog
    @Environment(AccountStore.self) private var account
    @Environment(Router.self) private var router

    var body: some View {
        // Si ya está en Films, la portada se comporta igual que en Casa.
        let known = film.tmdbId.flatMap(catalog.movie(tmdbId:))
        let movie = merged(known)
        FeatureHeader(movie: movie) {
            if let known { RevealPoster(movie: known) } else { Poster(url: movie.posterURL, title: movie.primaryTitle) }
        } details: { EmptyView() }
        TrailerButton(movie: movie)
        if let overview = movie.overview { Synopsis(text: overview) }
        Sessions(film: film)
        VStack(spacing: 9) {
            if let url = film.url {
                Link(destination: url) { Label("Comprar entradas en NOS", systemImage: "ticket") }.buttonStyle(QuietButtonStyle())
            }
            if film.tmdbId != nil {
                let seen = known.flatMap { account.status($0.id) }?.status == .watched
                Button {
                    if account.user == nil { router.sheet = .signIn } else { router.sheet = .rate(RateRequest(movie: known ?? movie, known: known != nil, venue: .cinema)) }
                } label: { Label(seen ? "Vista, apuntar otra vez" : "La vi en el cine", systemImage: "checkmark") }
                    .buttonStyle(QuietButtonStyle(on: seen))
            }
        }
    }

    private func merged(_ known: Movie?) -> Movie {
        guard let known else { return film.movie }
        var movie = film.movie
        movie.year = movie.year ?? known.year
        movie.runtime = movie.runtime ?? known.runtime
        movie.countryCode = movie.countryCode ?? known.countryCode
        movie.imdbRating = movie.imdbRating ?? known.imdbRating
        movie.rtScore = movie.rtScore ?? known.rtScore
        movie.metascore = movie.metascore ?? known.metascore
        movie.tmdbVoteAverage = movie.tmdbVoteAverage ?? known.tmdbVoteAverage
        return movie
    }
}

/// Funciones por día. Tocar una abre la compra en NOS.
private struct Sessions: View {
    let film: CinemaFilm
    @State private var day: String?
    @Environment(\.accent) private var accent

    var body: some View {
        let today = Format.today()
        let now = Format.time()
        let days = film.days(from: today)
        // Si las de hoy ya empezaron, se abre el próximo día con funciones.
        let start = day ?? film.next(today: today, now: now)?.date
        if let shown = days.first(where: { $0.day == start }) ?? days.first {
            VStack(alignment: .leading, spacing: 9) {
                SectionTitle("Funciones")
                ScrollView(.horizontal) {
                    HStack(spacing: 7) {
                        ForEach(days, id: \.day) { item in Chip(Cinema.dayLabel(item.day, today: today), on: item.day == shown.day) { day = item.day } }
                    }
                }
                .bleeding()
                VStack(spacing: 0) {
                    ForEach(Array(shown.sessions.enumerated()), id: \.offset) { at, session in
                        let past = session.date == today && session.time < now
                        if at > 0 { Rectangle().fill(Color.borde.opacity(0.7)).frame(height: 1).padding(.leading, 15) }
                        if let url = film.url { Link(destination: url) { row(session) }.opacity(past ? 0.45 : 1) } else { row(session).opacity(past ? 0.45 : 1) }
                    }
                }
                .background(Color.butaca.opacity(0.85), in: .rect(cornerRadius: 16))
            }
            .padding(.top, 9)
        }
    }

    private func row(_ session: CinemaSession) -> some View {
        HStack(spacing: 15) {
            Text(session.time).font(.sans(19, .semibold)).monospacedDigit().foregroundStyle(.pantalla)
            Text(session.place).font(.sans(14)).foregroundStyle(.acomodador).lineLimit(1)
            Spacer(minLength: 0)
            if let version = session.versionLabel {
                Text(version).font(.sans(12, .semibold)).foregroundStyle(session.isOriginal ? accent : .pantalla)
                    .padding(.horizontal, 7).frame(minHeight: 23)
                    .background(session.isOriginal ? accent.opacity(0.16) : .palco, in: .rect(cornerRadius: 7))
            }
        }
        .padding(.horizontal, 15)
        .frame(minHeight: 51)
        .contentShape(.rect)
        .accessibilityElement(children: .combine)
    }
}
