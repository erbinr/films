import FilmsCore
import SwiftUI

/// Listas: Para ver, Vistas, Mis listas y Recuento.
struct ListsView: View {
    @Environment(CatalogStore.self) private var catalog
    @Environment(AccountStore.self) private var account
    @Environment(Router.self) private var router

    var body: some View {
        CatalogGate {
            ScrollView {
                VStack(alignment: .leading, spacing: 17) {
                    ScrollView(.horizontal) {
                        HStack(spacing: 7) {
                            ForEach(ListsSection.allCases, id: \.self) { section in
                                Chip(section.label, on: router.listsSection == section) { withAnimation(.easeOut(duration: 0.15)) { router.listsSection = section } }
                            }
                        }
                    }
                    .bleeding()
                    if account.user == nil {
                        VStack(alignment: .leading, spacing: 21) {
                            EmptyNote(text: "Inicia sesión para guardar lo que ves, lo que quieres ver y tus listas.")
                            SignInButton()
                        }
                    } else {
                        switch router.listsSection {
                        case .watchlist: WatchlistSection()
                        case .watched: DiarySection()
                        case .lists: OwnLists()
                        case .recap: RecapSection()
                        }
                    }
                    TMDBNotice()
                }
                .padding(.horizontal, Metrics.margin)
                .padding(.top, 13)
            }
            .rootScreen()
            .refreshable { await account.refresh() }
        }
    }
}

// MARK: Para ver

private struct WatchlistSection: View {
    @Environment(CatalogStore.self) private var catalog
    @Environment(AccountStore.self) private var account
    @Environment(Settings.self) private var settings
    @Environment(Router.self) private var router
    @AppStorage("para-ver-hogar") private var ours = true

    private struct Item: Identifiable {
        let movie: Movie
        let note: String?
        var id: String { movie.id }
    }

    var body: some View {
        let shared = account.household != nil
        let items = shared && ours ? together : mine
        if shared {
            Segmented("Qué lista ver", selection: $ours, options: [true, false]) { $0 ? "Del hogar" : "Solo la mía" }
        }
        if items.isEmpty {
            EmptyNote(text: shared && ours ? "Nadie del hogar tiene nada pendiente. Toca una portada y luego el marcalibros."
                : "Para ver está vacía. Toca una portada y luego el marcalibros.", action: "Ir al catálogo") { router.showCatalog() }
        } else {
            MovieGrid(items: items) { MovieCard(movie: $0.movie, note: $0.note) }
        }
    }

    private var mine: [Item] {
        account.library.statuses.filter { $0.status == .watchlist }.sorted { $0.moment > $1.moment }
            .compactMap { row in catalog.movie(row.movieId).map { Item(movie: $0, note: away($0)) } }
    }

    private var together: [Item] {
        guard let me = account.user?.id else { return [] }
        return householdWatchlist(mine: account.library.statuses, partner: account.library.partnerStatuses, me: me).compactMap { entry in
            catalog.movie(entry.movieId).map { movie in
                Item(movie: movie, note: [entry.note(me: me, name: account.name(of:)), away(movie)].compactMap { $0 }.joined(separator: ". "))
            }
        }
    }

    private func away(_ movie: Movie) -> String? {
        movie.isAvailable(in: settings.country) ? nil : "No está ahora mismo en \(settings.countryName)"
    }
}

// MARK: Vistas

private struct DiarySection: View {
    @Environment(CatalogStore.self) private var catalog
    @Environment(AccountStore.self) private var account
    @Environment(Router.self) private var router
    @Environment(\.accent) private var accent

    var body: some View {
        let today = Format.today()
        let months = Diary.months(account.library.statuses.filter { $0.status == .watched }, today: today)
        if months.isEmpty {
            EmptyNote(text: "Todavía no marcaste ninguna como vista.", action: "Ir al catálogo") { router.showCatalog() }
        } else {
            yearRow(months, year: String(today.prefix(4)))
            LazyVStack(alignment: .leading, spacing: 0) {
                ForEach(months) { month in
                    Text(month.label).font(.display(19)).foregroundStyle(.pantalla).padding(.top, 21).padding(.bottom, 4).accessibilityAddTraits(.isHeader)
                    ForEach(month.entries) { entry in
                        if let movie = catalog.movie(entry.status.movieId) { DiaryRow(movie: movie, entry: entry) }
                    }
                }
            }
        }
    }

    private func yearRow(_ months: [Diary.Month], year: String) -> some View {
        let entries = months.flatMap(\.entries).filter { $0.day.hasPrefix(year) }
        let hours = Int((Double(entries.reduce(0) { $0 + (catalog.movie($1.status.movieId)?.runtime ?? 0) }) / 60).rounded())
        return Button { router.listsSection = .recap } label: {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(account.household == nil ? "Tu \(year)" : "Su \(year)").font(.display(19)).foregroundStyle(.pantalla)
                    Text("\(entries.count == 1 ? "1 película" : "\(entries.count) películas"), \(hours == 1 ? "1 hora" : "\(hours) horas")")
                        .font(.sans(13)).monospacedDigit().foregroundStyle(.acomodador)
                }
                Spacer()
                Text("Recuento").font(.sans(15)).foregroundStyle(accent)
                Image(systemName: "chevron.right").font(.system(size: 12, weight: .semibold)).foregroundStyle(accent)
            }
            .padding(.horizontal, 17)
            .padding(.vertical, 13)
            .background(.butaca, in: .rect(cornerRadius: 16))
        }
        .buttonStyle(.plain)
    }
}

private struct DiaryRow: View {
    let movie: Movie
    let entry: Diary.Entry
    @Environment(AccountStore.self) private var account
    @Environment(Router.self) private var router
    @Environment(\.accent) private var accent

    var body: some View {
        let marks = Marks(movie: movie, account: account, router: router)
        VStack(spacing: 0) {
            HStack(spacing: 13) {
                Button { router.open(.movie(movie.id)) } label: {
                    Poster(url: movie.posterURL, title: movie.primaryTitle, size: .thumb).frame(width: 48)
                }
                .buttonStyle(.plain)
                .zoomSource(movie.id)
                .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 0) {
                    Button { router.open(.movie(movie.id)) } label: {
                        Text(movie.primaryTitle).font(.serif(16)).foregroundStyle(.pantalla).lineLimit(2).multilineTextAlignment(.leading)
                    }
                    .buttonStyle(.plain)
                    HStack(spacing: 0) {
                        DayButton(day: entry.day) { account.setDay(movie.id, $0) }
                        if let partner { Text(", también \(partner)").foregroundStyle(.acomodador).lineLimit(1) }
                    }
                    .font(.sans(13))
                }
                Spacer(minLength: 0)
                Button { marks.rate() } label: {
                    Group {
                        if let rating = entry.status.rating {
                            Text(Format.rating(rating)).font(.display(23)).monospacedDigit().foregroundStyle(accent)
                        } else {
                            Text("Nota").font(.sans(13)).foregroundStyle(.acomodador)
                        }
                    }
                    .frame(minWidth: 44, minHeight: 44, alignment: .trailing)
                    .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(entry.status.rating.map { "Tu nota: \(Format.rating($0)). Cambiarla" } ?? "Poner nota")
            }
            .padding(.vertical, 9)
            Rectangle().fill(Color.butaca).frame(height: 1).padding(.leading, 61)
        }
        .contentShape(.rect)
        .contextMenu { MarksMenu(marks: marks) }
        .accessibilityIdentifier("vista")
    }

    private var partner: String? {
        account.partnerRows(movie.id).first { $0.status == .watched }.map { account.name(of: $0.userId) ?? "la otra persona" }
    }
}

// MARK: Mis listas

private struct OwnLists: View {
    @Environment(AccountStore.self) private var account
    @State private var creating = false

    var body: some View {
        if account.library.lists.isEmpty {
            EmptyNote(text: "Aquí van tus listas con nombre: la del domingo, la de ver con mamá, lo que no entra en Para ver.")
        } else {
            VStack(spacing: 9) {
                ForEach(account.library.lists) { list in
                    NavigationLink(value: Route.list(list.id)) { row(list) }.buttonStyle(.plain).accessibilityIdentifier("lista")
                }
            }
        }
        Button { creating = true } label: { Label("Nueva lista", systemImage: "plus") }
            .buttonStyle(QuietButtonStyle())
            .sheet(isPresented: $creating) { ListEditor() }
    }

    private func row(_ list: FilmList) -> some View {
        let movies = account.movies(in: list.id)
        return HStack(spacing: 15) {
            // Las primeras portadas de la lista, como entradas en abanico.
            ZStack(alignment: .leading) {
                ForEach(Array(movies.prefix(3).enumerated().reversed()), id: \.element.id) { at, movie in
                    Poster(url: movie.posterURL, title: movie.primaryTitle, size: .thumb)
                        .frame(width: 46)
                        .overlay { RoundedRectangle(cornerRadius: 9).strokeBorder(Color.butaca, lineWidth: 1.5) }
                        .offset(x: CGFloat(at) * 17)
                }
                if movies.isEmpty { PosterFallback().frame(width: 46, height: 69).clipShape(.rect(cornerRadius: 9)) }
            }
            .frame(width: 80, alignment: .leading)
            .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 3) {
                Text(list.name).font(.display(19)).foregroundStyle(.pantalla).lineLimit(2)
                Text(list.description ?? (movies.count == 1 ? "1 película" : "\(movies.count) películas")).font(.sans(13)).foregroundStyle(.acomodador).lineLimit(2)
            }
            .multilineTextAlignment(.leading)
            Spacer(minLength: 0)
            Image(systemName: "chevron.right").font(.system(size: 13, weight: .semibold)).foregroundStyle(.acomodador)
        }
        .padding(13)
        .background(.butaca, in: .rect(cornerRadius: 16))
        .contentShape(.rect)
    }
}

struct ListView: View {
    let listId: String
    @Environment(AccountStore.self) private var account
    @Environment(\.dismiss) private var dismiss
    @State private var editing = false
    @State private var confirming = false

    var body: some View {
        if let list = account.library.lists.first(where: { $0.id == listId }) {
            let movies = account.movies(in: listId)
            ScrollView {
                VStack(alignment: .leading, spacing: 17) {
                    VStack(alignment: .leading, spacing: 5) {
                        Text(list.name).font(.display(32)).foregroundStyle(.pantalla).accessibilityAddTraits(.isHeader)
                        if let description = list.description { Text(description).font(.sans(17)).foregroundStyle(.acomodador) }
                    }
                    if movies.isEmpty {
                        EmptyNote(text: "La lista está vacía. Mantén pulsada una portada y elige «Agregar a una lista».")
                    } else {
                        MovieGrid(items: movies) { movie in
                            VStack(alignment: .leading, spacing: 0) {
                                MovieCard(movie: movie)
                                Button("Quitar") { Task { await account.toggle(movie.id, in: listId) } }
                                    .buttonStyle(.plain).font(.sans(13)).foregroundStyle(.acomodador).frame(minHeight: 38)
                                    .accessibilityLabel("Quitar \(movie.primaryTitle) de la lista")
                            }
                        }
                    }
                }
                .padding(.horizontal, Metrics.margin)
                .padding(.bottom, 34)
            }
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Menu {
                        Button("Renombrar", systemImage: "pencil") { editing = true }
                        Button("Eliminar", systemImage: "trash", role: .destructive) { confirming = true }
                    } label: { Label("Opciones de la lista", systemImage: "ellipsis") }
                }
            }
            .sheet(isPresented: $editing) { ListEditor(list: list) }
            .confirmationDialog("¿Eliminar «\(list.name)»?", isPresented: $confirming, titleVisibility: .visible) {
                Button("Eliminar lista", role: .destructive) { Task { if await account.deleteList(listId) { dismiss() } } }
            } message: { Text("Las películas del catálogo no se borran.") }
        } else {
            Text("Esa lista ya no existe.").font(.sans(17)).foregroundStyle(.acomodador).frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}
