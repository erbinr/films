import FilmsCore
import SwiftUI

struct CatalogView: View {
    @Environment(CatalogStore.self) private var catalog
    @Environment(Settings.self) private var settings
    @Environment(Router.self) private var router
    @Environment(AccountStore.self) private var account
    @Environment(\.accent) private var accent
    @AppStorage("sort") private var storedSort = SortKey.added.rawValue
    @State private var filtersOpen = false
    @FocusState private var searching: Bool

    var body: some View {
        CatalogGate {
            let filters = router.filters
            let source = router.shelf == .watched ? catalog.movies : catalog.pool(includeHidden: filters.wantsHidden)
            let pool = moviesOnShelf(source, statuses: account.library.statuses, shelf: router.shelf)
            let visible = filterMovies(pool, filters, country: settings.country)
            let people = matchPeople(catalog.movies, query: filters.query)
            ScrollView {
                VStack(alignment: .leading, spacing: 13) {
                    StaleNotice()
                    searchBar
                    shelves
                    if !activeFilters.isEmpty { activeChips }
                    if !people.isEmpty { peopleRow(people) }
                    if catalog.region?.status == "pending" {
                        Text("Estamos cargando la disponibilidad en \(settings.countryName). Algunas fichas pueden faltar todavía.")
                            .font(.sans(14)).foregroundStyle(.acomodador)
                    }
                    if visible.isEmpty {
                        empty(pool)
                    } else {
                        MovieGrid(items: visible) { MovieCard(movie: $0) }.padding(.top, 8)
                    }
                    if !filters.query.trimmed.isEmpty {
                        Button { router.sheet = account.user == nil ? .signIn : .search(filters.query.trimmed) } label: {
                            Label("Buscar «\(filters.query.trimmed)» fuera de Films", systemImage: "magnifyingglass")
                        }
                        .buttonStyle(QuietButtonStyle())
                        .padding(.top, 13)
                    }
                    TMDBNotice()
                }
                .padding(.horizontal, Metrics.margin)
                .padding(.top, 13)
            }
            .rootScreen()
            .sheet(isPresented: $filtersOpen) { FilterPanel(pool: pool, count: visible.count) }
            .scrollDismissesKeyboard(.immediately)
            .refreshable { await catalog.refresh() }
        }
        .onAppear { if account.user == nil { router.shelf = .room } }
        .onAppear { router.filters.sort = SortKey(rawValue: storedSort) ?? .added }
        .onChange(of: router.filters.sort) { _, sort in storedSort = sort.rawValue }
    }

    @ViewBuilder private func empty(_ pool: [Movie]) -> some View {
        if pool.isEmpty, router.shelf != .room {
            EmptyNote(text: router.shelf == .watched ? "Todavía no marcaste ninguna como vista." : "No has ocultado ninguna película.")
        } else {
            Text("Ninguna película pasa ese filtro en \(settings.countryName).").font(.sans(17)).foregroundStyle(.acomodador).padding(.top, 30)
        }
    }

    /// Qué estantería se mira y, al otro lado, el sorteo.
    private var shelves: some View {
        @Bindable var router = router
        return HStack(spacing: 9) {
            if account.user != nil {
                Segmented("Estantería", selection: $router.shelf, options: Shelf.allCases) { $0.label }
            } else {
                Spacer(minLength: 0)
            }
            Button { router.sorteoOpen = true } label: {
                Label("Sorteo", systemImage: "dice")
                    .font(.sans(15))
                    .foregroundStyle(.pantalla)
                    .padding(.horizontal, 14)
                    .frame(minHeight: 44)
                    .background(.butaca, in: .capsule)
            }
            .buttonStyle(.plain)
            .fixedSize()
            .accessibilityIdentifier("sorteo")
        }
    }

    private var searchBar: some View {
        @Bindable var router = router
        let highlighted = !activeFilters.isEmpty
        return HStack(spacing: 9) {
            HStack {
                TextField("Buscar", text: $router.filters.query, prompt: Text("Título, director, actor…").foregroundStyle(.acomodador))
                    .font(.sans(17))
                    .foregroundStyle(.pantalla)
                    .autocorrectionDisabled()
                    .submitLabel(.search)
                    .focused($searching)
                    .accessibilityIdentifier("buscar")
                if !router.filters.query.isEmpty {
                    Button { router.filters.query = "" } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(.acomodador) }
                        .accessibilityLabel("Borrar la búsqueda")
                }
            }
            .padding(.horizontal, 15)
            .frame(minHeight: 51)
            .background(.butaca, in: .rect(cornerRadius: 14))
            .overlay { RoundedRectangle(cornerRadius: 14).strokeBorder(searching ? accent : .borde) }
            Button {
                searching = false
                filtersOpen = true
            } label: {
                HStack(spacing: 8) {
                    Image(systemName: "slider.horizontal.3")
                    Text("Filtros")
                    if !activeFilters.isEmpty {
                        Text("\(activeFilters.count)")
                            .font(.sans(11, .semibold))
                            .foregroundStyle(.tinta)
                            .frame(minWidth: 21, minHeight: 21)
                            .background(accent, in: .circle)
                    }
                }
                .font(.sans(15))
                .foregroundStyle(highlighted ? .pantalla : .acomodador)
                .padding(.horizontal, 14)
                .frame(minHeight: 51)
                .background(highlighted ? .clear : .butaca, in: .rect(cornerRadius: 14))
                .overlay { RoundedRectangle(cornerRadius: 14).strokeBorder(highlighted ? accent : .borde) }
            }
            .buttonStyle(.plain)
            .fixedSize()
            .accessibilityIdentifier("filtros")
        }
    }

    private struct ActiveFilter: Identifiable {
        let id: String
        let label: String
        let clear: (inout CatalogFilters) -> Void
    }

    private var activeFilters: [ActiveFilter] {
        let filters = router.filters
        var items: [ActiveFilter] = []
        if let cinema = filters.cinema { items.append(.init(id: "cine", label: cinema.label) { $0.cinema = nil }) }
        if let provider = filters.provider {
            items.append(.init(id: "donde", label: providerLabel(provider, names: catalog.providerNames)) { $0.provider = nil })
        }
        if let genre = filters.genre { items.append(.init(id: "genero", label: genreLabel(genre)) { $0.genre = nil }) }
        if let type = filters.type { items.append(.init(id: "tipo", label: type.label) { $0.type = nil }) }
        if let limit = filters.maxRuntime {
            items.append(.init(id: "dura", label: "Hasta \(Format.runtime(limit) ?? "")") { $0.maxRuntime = nil })
        }
        if let floor = filters.minIMDb { items.append(.init(id: "imdb", label: "IMDb \(Format.score(floor))+") { $0.minIMDb = nil }) }
        if let floor = filters.minRT { items.append(.init(id: "rt", label: "RT \(Int(floor))+") { $0.minRT = nil }) }
        return items
    }

    private var activeChips: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 6) {
                ForEach(activeFilters) { item in
                    Button { item.clear(&router.filters) } label: {
                        HStack(spacing: 5) {
                            Text(item.label).foregroundStyle(.pantalla)
                            Image(systemName: "xmark").font(.system(size: 11, weight: .semibold)).foregroundStyle(.acomodador)
                        }
                        .font(.sans(13))
                        .padding(.horizontal, 14)
                        .frame(minHeight: 38)
                        .background(.butaca, in: .capsule)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Quitar \(item.label)")
                }
            }
        }
        .bleeding()
    }

    private func peopleRow(_ people: [PersonMatch]) -> some View {
        ScrollView(.horizontal) {
            HStack(spacing: 9) {
                ForEach(people) { person in
                    NavigationLink(value: Route.person(person.id)) {
                        HStack(spacing: 10) {
                            Portrait(name: person.name, url: person.profileURL, initialsSize: 13).frame(width: 38).clipShape(.circle)
                            Text(person.name).font(.sans(15)).foregroundStyle(.pantalla)
                            Text("\(person.count)").font(.sans(13)).foregroundStyle(.acomodador)
                        }
                        .padding(.leading, 6)
                        .padding(.trailing, 17)
                        .frame(minHeight: 51)
                        .background(.butaca, in: .capsule)
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("persona")
                }
            }
        }
        .bleeding()
    }
}

extension View {
    /// Tira horizontal que llega a los bordes de la pantalla.
    func bleeding() -> some View {
        scrollIndicators(.hidden)
            .contentMargins(.horizontal, Metrics.margin, for: .scrollContent)
            .padding(.horizontal, -Metrics.margin)
    }
}
