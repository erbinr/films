import FilmsCore
import SwiftUI

/// Una persona del reparto y sus películas que están en Films.
struct PersonView: View {
    let personId: Int
    @Environment(CatalogStore.self) private var catalog

    var body: some View {
        let roles = moviesWithPerson(catalog.movies, tmdbId: personId)
        ScrollView {
            if let person = roles.first?.member {
                VStack(spacing: 5) {
                    Portrait(name: person.name, url: person.profileURL).frame(width: 119).clipShape(.circle)
                    Text(person.name).font(.display(32)).foregroundStyle(.pantalla).multilineTextAlignment(.center).padding(.top, 8)
                    Text(roles.count == 1 ? "1 película en Films" : "\(roles.count) películas en Films").font(.sans(15)).foregroundStyle(.acomodador)
                    MovieGrid(items: roles) { role in
                        MovieCard(movie: role.movie, note: role.member.character.map { "Como \($0)" })
                    }
                    .padding(.top, 30)
                    TMDBNotice()
                }
                .padding(.horizontal, Metrics.margin)
            } else {
                Text("No hay películas de esa persona en Films.").font(.sans(17)).foregroundStyle(.acomodador).padding(.top, 60)
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackgroundVisibility(.hidden, for: .navigationBar)
        .accessibilityIdentifier("pantalla-persona")
    }
}
