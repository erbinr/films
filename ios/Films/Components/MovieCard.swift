import FilmsCore
import SwiftUI

/// Tarjeta del catálogo: póster, título a dos líneas y la línea de datos, con filas de alto fijo.
struct MovieCard: View {
    let movie: Movie
    var note: String?

    var body: some View {
        NavigationLink(value: Route.movie(movie.id)) {
            VStack(alignment: .leading, spacing: 5) {
                Poster(url: movie.posterURL, title: movie.primaryTitle)
                Text(movie.primaryTitle)
                    .font(.serif(15))
                    .foregroundStyle(.pantalla)
                    .lineLimit(2, reservesSpace: true)
                    .multilineTextAlignment(.leading)
                    .padding(.top, 4)
                FactsLine(movie: movie)
                // Con letra grande o tarjetas estrechas, la etiqueta baja a su propia línea.
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 6) {
                        ScoresLine(movie: movie, short: true).fixedSize()
                        Spacer(minLength: 0)
                        WatchTag(movie: movie).fixedSize()
                    }
                    VStack(alignment: .leading, spacing: 4) {
                        ScoresLine(movie: movie, short: true)
                        WatchTag(movie: movie)
                    }
                }
                .frame(minHeight: 21)
                if let note {
                    Text(note).font(.sans(12)).foregroundStyle(.acomodador).lineLimit(2).multilineTextAlignment(.leading)
                }
            }
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("pelicula")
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
