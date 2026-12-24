import FilmsCore
import SwiftUI

/// Sugerencias del día: se elige arriba y la elegida se ve debajo.
struct TodayView: View {
    @Environment(CatalogStore.self) private var catalog
    @Environment(Router.self) private var router
    @Environment(\.accent) private var accent
    @State private var selected: String?

    var body: some View {
        CatalogGate {
            let picks = catalog.picks
            ScrollView {
                VStack(alignment: .leading, spacing: 17) {
                    StaleNotice()
                    if let current = picks.first(where: { $0.id == selected }) ?? picks.first {
                        if picks.count > 1 { strip(picks, current: current.id) }
                        feature(current)
                    } else {
                        Text("Hoy todavía no hay sugerencias. El catálogo sigue disponible.").font(.sans(17)).foregroundStyle(.acomodador).padding(.top, 34)
                        Button("Ir al catálogo") { router.showCatalog() }.font(.sans(17)).foregroundStyle(accent).frame(minHeight: 44)
                    }
                    TMDBNotice()
                }
                .padding(.horizontal, Metrics.margin)
                .padding(.top, 13)
            }
            .refreshable { await catalog.refresh() }
        }
    }

    private func strip(_ picks: [Pick], current: String) -> some View {
        ScrollView(.horizontal) {
            HStack(spacing: 9) {
                ForEach(picks) { pick in
                    let on = pick.id == current
                    Button { selected = pick.id } label: {
                        Poster(url: pick.movie.posterURL, title: pick.movie.primaryTitle, size: .thumb)
                            .frame(width: 72)
                            .opacity(on ? 1 : 0.5)
                            .padding(4)
                            .overlay { if on { RoundedRectangle(cornerRadius: 12).strokeBorder(accent, lineWidth: 2) } }
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(pick.movie.primaryTitle)
                    .accessibilityAddTraits(on ? .isSelected : [])
                    .accessibilityIdentifier("sugerencia")
                }
            }
            .frame(maxWidth: .infinity)
        }
        .scrollIndicators(.hidden)
        .defaultScrollAnchor(.center, for: .alignment)
        .contentMargins(.horizontal, Metrics.margin, for: .scrollContent)
        .padding(.horizontal, -Metrics.margin)
    }

    @ViewBuilder private func feature(_ pick: Pick) -> some View {
        let movie = pick.movie
        HStack(alignment: .top, spacing: 15) {
            NavigationLink(value: Route.movie(movie.id)) {
                Poster(url: movie.posterURL, title: movie.primaryTitle).shadow(color: .black.opacity(0.4), radius: 15, y: 10)
            }
            .buttonStyle(.plain)
            .frame(width: 161)
            .accessibilityLabel("Ver la ficha de \(movie.primaryTitle)")
            .accessibilityIdentifier("portada-hoy")
            VStack(alignment: .leading, spacing: 7) {
                MovieTitles(movie: movie, font: .display(20))
                FactsLine(movie: movie)
                ScoresLine(movie: movie)
                WatchTag(movie: movie, withProvider: true)
            }
            Spacer(minLength: 0)
        }
        if youtubeId(movie.trailerURL) != nil {
            TrailerButton(movie: movie)
        } else {
            Button("Ver ficha") { router.open(.movie(movie.id)) }.buttonStyle(PrimaryButtonStyle())
        }
        if let reason = pick.reason {
            Text(reason).font(.serif(19)).lineSpacing(3).foregroundStyle(.pantalla)
        }
        if let overview = movie.overview, !overview.isEmpty {
            Synopsis(text: overview).id(movie.id)
        }
    }
}
