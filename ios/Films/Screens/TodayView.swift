import FilmsCore
import SwiftUI

/// Hoy: en casa, las sugerencias del día; en el cine, la cartelera. Se elige arriba y la elegida se ve debajo, con su luz.
struct TodayView: View {
    @Environment(CatalogStore.self) private var catalog
    @Environment(AccountStore.self) private var account
    @Environment(Settings.self) private var settings
    @Environment(Router.self) private var router
    @Environment(\.accent) private var accent
    @State private var cinema = CinemaStore()
    @State private var pick: String?
    @State private var film: String?
    @AppStorage("hoy-cine") private var atCinema = false

    private var showsCinema: Bool { atCinema && settings.country == "PT" }

    var body: some View {
        CatalogGate {
            let picks = catalog.picks(statuses: account.library.statuses)
            let current = picks.first { $0.id == pick } ?? picks.first
            let films = cinema.programme?.ordered(today: Format.today(), now: Format.time()) ?? []
            let chosen = films.first { $0.id == film } ?? films.first
            ScrollView {
                VStack(alignment: .leading, spacing: 17) {
                    StaleNotice()
                    if settings.country == "PT" {
                        Segmented("Dónde", selection: $atCinema, options: [false, true]) { $0 ? "Cine" : "Casa" }.frame(maxWidth: 220).frame(maxWidth: .infinity)
                    }
                    if showsCinema {
                        CinemaSection(store: cinema, films: films, chosen: chosen) { id in withAnimation(.easeInOut(duration: 0.35)) { film = id } }
                    } else if let current {
                        if picks.count > 1 {
                            PosterStrip(items: picks.map { .init(id: $0.id, title: $0.movie.primaryTitle, poster: $0.movie.posterURL) }, selected: current.id, centered: true) { id in
                                withAnimation(.easeInOut(duration: 0.35)) { pick = id }
                            }
                        }
                        feature(current)
                    } else {
                        EmptyNote(text: "Hoy todavía no hay sugerencias. El catálogo sigue disponible.", action: "Ir al catálogo") { router.showCatalog() }
                    }
                    TMDBNotice()
                }
                .padding(.horizontal, Metrics.margin)
                .padding(.top, 13)
            }
            .rootScreen()
            .refreshable { if showsCinema { await cinema.load(force: true) } else { await catalog.refresh() } }
            .background { ScreenLight(url: showsCinema ? chosen?.movie.posterURL : current?.movie.posterURL) }
        }
        .task(id: showsCinema) { if showsCinema { await cinema.load() } }
        .onChange(of: router.showCinema, initial: true) { _, asked in
            guard asked else { return }
            atCinema = true
            router.showCinema = false
        }
    }

    @ViewBuilder private func feature(_ pick: Pick) -> some View {
        let movie = pick.movie
        FeatureHeader(movie: movie) { RevealPoster(movie: movie) } details: { WatchTag(movie: movie, withProvider: true) }
        if youtubeId(movie.trailerURL) != nil {
            TrailerButton(movie: movie)
        } else {
            Button("Ver ficha") { router.open(.movie(movie.id)) }.buttonStyle(PrimaryButtonStyle())
        }
        if let reason = pick.reason {
            Text(reason).font(.serifRegular(19)).lineSpacing(3).foregroundStyle(.pantalla)
        }
        if let overview = movie.overview, !overview.isEmpty {
            Synopsis(text: overview).id(movie.id)
        }
    }
}

/// Portada grande y, al lado, los datos con los que se decide.
struct FeatureHeader<Cover: View, Details: View>: View {
    let movie: Movie
    @ViewBuilder var cover: Cover
    @ViewBuilder var details: Details

    var body: some View {
        HStack(alignment: .top, spacing: 15) {
            cover.frame(width: 161).shadow(color: .black.opacity(0.45), radius: 17, y: 10)
            VStack(alignment: .leading, spacing: 7) {
                MovieTitles(movie: movie, font: .display(20))
                FactsLine(movie: movie)
                ScoresLine(movie: movie)
                details
            }
            Spacer(minLength: 0)
        }
    }
}

/// Tira de portadas de Hoy: la elegida, encendida; las demás, en penumbra.
struct PosterStrip: View {
    struct Item: Identifiable {
        let id: String
        let title: String
        let poster: String?
        var badge: String?
    }

    let items: [Item]
    let selected: String
    var centered = false
    let onSelect: (String) -> Void
    @Environment(\.accent) private var accent

    var body: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 5) {
                ForEach(items) { item in
                    let on = item.id == selected
                    Button { onSelect(item.id) } label: {
                        Poster(url: item.poster, title: item.title, size: .thumb)
                            .overlay(alignment: .bottom) {
                                if let badge = item.badge {
                                    Text(badge).font(.sans(11, .semibold)).monospacedDigit().foregroundStyle(.pantalla).lineLimit(1).minimumScaleFactor(0.7)
                                        .padding(.horizontal, 3).frame(maxWidth: .infinity, minHeight: 21).background(Color.sala.opacity(0.85))
                                        .clipShape(.rect(bottomLeadingRadius: 9, bottomTrailingRadius: 9))
                                }
                            }
                            .frame(width: 72)
                            .opacity(on ? 1 : 0.5)
                            .padding(4)
                            .overlay { if on { RoundedRectangle(cornerRadius: 12).strokeBorder(accent, lineWidth: 2) } }
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel([item.title, item.badge].compactMap { $0 }.joined(separator: ", "))
                    .accessibilityAddTraits(on ? .isSelected : [])
                    .accessibilityIdentifier("sugerencia")
                }
            }
            .padding(.horizontal, Metrics.margin)
        }
        .scrollIndicators(.hidden)
        .defaultScrollAnchor(centered ? .center : .leading, for: .alignment)
        .padding(.horizontal, -Metrics.margin)
        .sensoryFeedback(.selection, trigger: selected)
    }
}
