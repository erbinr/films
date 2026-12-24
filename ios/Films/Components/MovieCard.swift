import FilmsCore
import SwiftUI

/// Tarjeta del catálogo: póster con acciones, título a dos líneas y la línea de datos, con filas de alto fijo.
struct MovieCard: View {
    let movie: Movie
    var note: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            RevealPoster(movie: movie)
            NavigationLink(value: Route.movie(movie.id)) { details }
                .buttonStyle(.plain)
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("pelicula")
        }
    }

    private var details: some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(movie.primaryTitle)
                .font(.serif(15))
                .foregroundStyle(.pantalla)
                .lineLimit(2, reservesSpace: true)
                .multilineTextAlignment(.leading)
                .padding(.top, 4)
            FactsLine(movie: movie)
            // Con letra grande, la etiqueta baja a su propia línea.
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 4) {
                    ScoresLine(movie: movie, short: true).fixedSize()
                    Spacer(minLength: 0)
                    WatchTag(movie: movie, compact: true).fixedSize()
                }
                VStack(alignment: .leading, spacing: 4) {
                    ScoresLine(movie: movie, short: true)
                    WatchTag(movie: movie, compact: true)
                }
            }
            .frame(minHeight: 21)
            if let note {
                Text(note).font(.sans(12)).foregroundStyle(.acomodador).multilineTextAlignment(.leading)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(.rect)
    }
}

struct MovieGrid<Item: Identifiable, Card: View>: View {
    let items: [Item]
    @ViewBuilder var card: (Item) -> Card

    var body: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 104), spacing: 11, alignment: .top)], spacing: 25) {
            ForEach(items) { card($0) }
        }
    }
}
