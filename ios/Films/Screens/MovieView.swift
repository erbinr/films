import FilmsCore
import SwiftUI

/// Ficha, en el orden en que se decide: portada y datos, tráiler, dónde verla, sinopsis y reparto.
struct MovieView: View {
    let movieId: String
    @Environment(CatalogStore.self) private var catalog
    @Environment(Settings.self) private var settings
    @Environment(Router.self) private var router
    @Environment(AccountStore.self) private var account
    @Environment(\.accent) private var accent

    var body: some View {
        if let movie = catalog.movie(movieId) {
            content(movie)
        } else {
            Text("Esa película no está en Films.").font(.sans(17)).foregroundStyle(.acomodador)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }

    private func content(_ movie: Movie) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                backdrop(movie)
                VStack(alignment: .leading, spacing: 17) {
                    HStack(alignment: .bottom, spacing: 15) {
                        PosterZoom(url: movie.posterURL, title: movie.primaryTitle).frame(width: 144)
                        VStack(alignment: .leading, spacing: 7) {
                            MovieTitles(movie: movie)
                            FactsLine(movie: movie)
                            ScoresLine(movie: movie)
                            WatchTag(movie: movie, withProvider: true)
                        }
                        Spacer(minLength: 0)
                    }
                    VStack(spacing: 9) {
                        TrailerButton(movie: movie)
                        MarksRow(marks: Marks(movie: movie, account: account, router: router))
                    }
                    if let note = partnerNote(account.partnerRows(movie.id), name: account.name(of:)) {
                        Label(note, systemImage: "person.2").font(.sans(15)).foregroundStyle(.pantalla)
                    }
                    credits(movie)
                    offers(movie)
                    cinemaNote(movie)
                    if let overview = movie.overview, !overview.isEmpty { Synopsis(text: overview).padding(.top, 13) }
                    if !movie.mainCast.isEmpty { cast(movie.mainCast) }
                    similar(movie)
                    if let imdbId = movie.imdbId {
                        Link("Ficha en IMDb", destination: Links.imdb(imdbId)).font(.sans(15)).foregroundStyle(.acomodador).frame(minHeight: 44)
                    }
                    TMDBNotice()
                }
                .padding(.horizontal, Metrics.margin)
                .padding(.top, -128)
            }
        }
        .ignoresSafeArea(edges: .top)
        .overlay { StatusShade() }
        // La luz del cartel se derrama sobre el resto de la ficha.
        .background { ScreenLight(url: movie.posterURL, strength: 0.4) }
        .navigationTitle(movie.primaryTitle)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            // El título va en la ficha; en la barra solo quedan volver y compartir.
            ToolbarItem(placement: .principal) { Text("").accessibilityHidden(true) }
            ToolbarItem(placement: .topBarTrailing) {
                ShareLink(item: Links.movie(movie.id), subject: Text(movie.primaryTitle)) { Label("Compartir", systemImage: "square.and.arrow.up") }
            }
        }
        .toolbarBackgroundVisibility(.hidden, for: .navigationBar)
        .accessibilityIdentifier("ficha")
    }

    private func backdrop(_ movie: Movie) -> some View {
        RemoteImage(url: posterURL(movie.backdropURL ?? movie.posterURL, size: .hero)) { PosterFallback() }
            .frame(height: 340)
            .mask {
                LinearGradient(stops: [.init(color: .black, location: 0), .init(color: .black.opacity(0.75), location: 0.45), .init(color: .clear, location: 1)],
                               startPoint: .top, endPoint: .bottom)
            }
            .accessibilityHidden(true)
    }

    @ViewBuilder private func credits(_ movie: Movie) -> some View {
        if let director = movie.director, !director.isEmpty {
            Text("\(Text("Dirección").foregroundStyle(.acomodador)) \(Text(director).foregroundStyle(.pantalla))").font(.sans(15))
        }
        if !movie.genres.isEmpty {
            FlowLayout(spacing: 5) {
                ForEach(movie.genres, id: \.self) { genre in
                    Button(genreLabel(genre)) { router.showCatalog(genre: genre) }
                        .buttonStyle(.plain)
                        .font(.sans(12))
                        .foregroundStyle(.acomodador)
                        .padding(.horizontal, 10)
                        .frame(minHeight: 28)
                        .background(.butaca, in: .capsule)
                }
            }
        }
    }

    // MARK: Dónde verla

    private func offers(_ movie: Movie) -> some View {
        VStack(alignment: .leading, spacing: 13) {
            SectionTitle("Dónde verla")
            let offers = movie.offers(in: settings.country)
            if offers.isEmpty {
                Text("Todavía no está en ninguna plataforma de \(settings.countryName).").font(.sans(17)).foregroundStyle(.acomodador)
            } else {
                OfferList(offers: offers, title: movie.primaryTitle)
            }
        }
        .padding(.top, 13)
    }

    @ViewBuilder private func cinemaNote(_ movie: Movie) -> some View {
        let note: String? = if movie.inCinema {
            "En cartelera en NOS Forum Madeira."
        } else if movie.catalogVisible {
            movie.cinemaFirstSeenAt == nil ? nil : "Pasó por la cartelera de NOS."
        } else {
            (movie.cinemaLeftAt.map { "Salió de cartelera el \(Format.longDate($0))." } ?? "Ya no está en cartelera.")
                + " No aparece en la lista del catálogo hasta que llegue a una plataforma; la encuentras buscándola."
        }
        if let note { Text(note).font(.sans(15)).foregroundStyle(.acomodador) }
    }

    private func cast(_ members: [CastMember]) -> some View {
        VStack(alignment: .leading, spacing: 15) {
            SectionTitle("Reparto")
            ScrollView(.horizontal) {
                HStack(alignment: .top, spacing: 13) {
                    ForEach(members, id: \.self) { member in
                        if member.tmdbId != 0 {
                            NavigationLink(value: Route.person(member.tmdbId)) { CastFace(member: member) }.buttonStyle(.plain)
                        } else {
                            CastFace(member: member)
                        }
                    }
                }
            }
            .bleeding()
        }
        .padding(.top, 13)
    }

    @ViewBuilder private func similar(_ movie: Movie) -> some View {
        let picks = mixtape(for: movie, from: catalog.browseMovies, country: settings.country)
        if !picks.isEmpty {
            VStack(alignment: .leading, spacing: 17) {
                SectionTitle("Si te gustó, prueben estas")
                MovieGrid(items: picks) { MovieCard(movie: $0) }
            }
            .padding(.top, 17)
        }
    }
}

/// Tres acciones del mismo peso bajo el tráiler: Para ver, Vista y el resto en un menú.
private struct MarksRow: View {
    let marks: Marks

    var body: some View {
        let watched = marks.isWatched
        HStack(spacing: 9) {
            // Una vista no se ofrece como Para ver: su único estado es la nota.
            if !watched {
                Button { marks.toggleWatchlist() } label: { Label("Para ver", systemImage: marks.isListed ? "bookmark.fill" : "bookmark") }
                    .buttonStyle(QuietButtonStyle(on: marks.isListed))
                    .accessibilityAddTraits(marks.isListed ? .isSelected : [])
            }
            Button { marks.rate() } label: {
                Label(watched ? marks.status?.rating.map { "Vista, \(Format.rating($0))" } ?? "Vista" : "Vista", systemImage: watched ? "checkmark.circle.fill" : "checkmark")
            }
            .buttonStyle(QuietButtonStyle(on: watched))
            .accessibilityIdentifier("marcar-vista")
            Menu { MarksMenu(marks: marks, full: false) } label: {
                Image(systemName: "ellipsis").font(.system(size: 17, weight: .semibold)).foregroundStyle(.pantalla)
                    .frame(width: 51, height: 46).background(.palco, in: .rect(cornerRadius: 13))
            }
            .accessibilityLabel("Más acciones")
        }
        .contentTransition(.symbolEffect(.replace))
    }
}

struct SectionTitle: View {
    let text: String
    init(_ text: String) { self.text = text }

    var body: some View {
        Text(text).font(.serifRegular(25)).foregroundStyle(.pantalla).accessibilityAddTraits(.isHeader)
    }
}

private struct CastFace: View {
    let member: CastMember

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Portrait(name: member.name, url: member.profileURL).clipShape(.rect(cornerRadius: 14)).padding(.bottom, 6)
            Text(member.name).font(.sans(15, .medium)).foregroundStyle(.pantalla).lineLimit(1)
            if let character = member.character {
                Text(character).font(.sans(13)).foregroundStyle(.acomodador).lineLimit(2).multilineTextAlignment(.leading)
            }
        }
        .frame(width: 119)
        .accessibilityElement(children: .combine)
    }
}

/// Más de tres opciones se pliegan.
private struct OfferList: View {
    let offers: [Offer]
    let title: String
    @State private var all = false
    @Environment(CatalogStore.self) private var catalog
    @Environment(\.accent) private var accent
    private static let limit = 3

    var body: some View {
        VStack(spacing: 0) {
            ForEach(all ? offers : Array(offers.prefix(Self.limit))) { offer in
                if let url = offer.watchURL(title: title) {
                    Link(destination: url) { row(offer) }
                } else {
                    row(offer)
                }
                if offer.id != offers.last?.id { Rectangle().fill(Color.sala.opacity(0.7)).frame(height: 1) }
            }
            if offers.count > Self.limit {
                let hidden = offers.count - Self.limit
                Button(all ? "Mostrar menos" : hidden == 1 ? "1 opción más" : "\(hidden) opciones más") { all.toggle() }
                    .font(.sans(15))
                    .foregroundStyle(.acomodador)
                    .frame(maxWidth: .infinity, minHeight: 47)
            }
        }
        .background(Color.butaca.opacity(0.85), in: .rect(cornerRadius: 16))
    }

    private func row(_ offer: Offer) -> some View {
        let included = offer.type == .subscription
        return HStack(spacing: 13) {
            VStack(alignment: .leading, spacing: 1) {
                Text(providerLabel(offer.provider, names: catalog.providerNames)).font(.sans(17)).foregroundStyle(.pantalla).lineLimit(1)
                Text(offer.priceEUR.map { "\(offer.type.label), \(Format.euro($0))" } ?? offer.type.label).font(.sans(13)).foregroundStyle(.acomodador)
            }
            Spacer(minLength: 0)
            Text(offer.type.action)
                .font(.sans(13, .semibold))
                .foregroundStyle(included ? .tinta : .pantalla)
                .padding(.horizontal, 9)
                .frame(minHeight: 26)
                .background(included ? accent : .clear, in: .rect(cornerRadius: 8))
                .overlay { RoundedRectangle(cornerRadius: 8).strokeBorder(included ? .clear : .acomodador) }
        }
        .padding(.horizontal, 17)
        .padding(.vertical, 10)
        .frame(minHeight: 60)
        .contentShape(.rect)
    }
}
