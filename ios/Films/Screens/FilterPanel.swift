import FilmsCore
import SwiftUI

struct FilterPanel: View {
    let pool: [Movie]
    let count: Int
    let close: () -> Void
    @Environment(Settings.self) private var settings
    @Environment(CatalogStore.self) private var catalog
    @Environment(Router.self) private var router
    @Environment(\.accent) private var accent

    var body: some View {
        @Bindable var router = router
        let genres = Set(pool.flatMap(\.genres)).sorted { fold($0) < fold($1) }
        let providers = Set(pool.flatMap { $0.offers(in: settings.country).map(\.provider) })
            .sorted { providerLabel($0, names: catalog.providerNames) < providerLabel($1, names: catalog.providerNames) }
        var cleared = router.filters
        let _ = cleared.clear()
        VStack(alignment: .leading, spacing: 17) {
            VStack(alignment: .leading, spacing: 9) {
                Text("Ordenar por").font(.sans(13)).foregroundStyle(.acomodador)
                FlowLayout(spacing: 6) {
                    ForEach(SortKey.allCases, id: \.self) { sort in
                        let on = router.filters.sort == sort
                        Button(sort.label) { router.filters.sort = sort }
                            .buttonStyle(.plain)
                            .font(.sans(13, on ? .medium : .regular))
                            .foregroundStyle(on ? .sala : .acomodador)
                            .padding(.horizontal, 15)
                            .frame(minHeight: 38)
                            .background(on ? .pantalla : .palco, in: .capsule)
                            .accessibilityAddTraits(on ? .isSelected : [])
                    }
                }
            }
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 9), GridItem(.flexible())], spacing: 13) {
                FilterMenu("Cine", all: "Todas", selection: $router.filters.cinema, options: CinemaFilter.allCases) { $0.label }
                FilterMenu("Dónde", all: "Todas", selection: $router.filters.provider, options: providers) { providerLabel($0, names: catalog.providerNames) }
                FilterMenu("Género", all: "Todos", selection: $router.filters.genre, options: genres) { genreLabel($0) }
                FilterMenu("Tipo", all: "Todos", selection: $router.filters.type, options: OfferType.allCases) { $0.label }
                FilterMenu("Duración", all: "Cualquiera", selection: $router.filters.maxRuntime, options: [100, 120, 150]) { "Hasta \(Format.runtime($0) ?? "")" }
                FilterMenu("IMDb", all: "Cualquiera", selection: $router.filters.minIMDb, options: [7, 7.5, 8]) { "\(Format.score($0))+" }
                FilterMenu("Rotten Tomatoes", all: "Cualquiera", selection: $router.filters.minRT, options: [80, 90, 95]) { "\(Int($0))+" }
            }
            HStack {
                Button("Quitar filtros") { router.filters.clear() }
                    .foregroundStyle(accent)
                    .disabled(cleared == router.filters)
                    .opacity(cleared == router.filters ? 0.5 : 1)
                Spacer()
                Button(count == 1 ? "Ver 1 película" : "Ver \(count) películas", action: close)
                    .foregroundStyle(.pantalla)
                    .padding(.horizontal, 17)
                    .frame(minHeight: 44)
                    .background(.palco, in: .capsule)
                    .accessibilityIdentifier("ver-resultados")
            }
            .buttonStyle(.plain)
            .font(.sans(15))
        }
        .padding(13)
        .background(.butaca, in: .rect(cornerRadius: 18))
    }
}

private struct FilterMenu<Value: Hashable>: View {
    let title: String
    let all: String
    @Binding var selection: Value?
    let options: [Value]
    let label: (Value) -> String

    init(_ title: String, all: String, selection: Binding<Value?>, options: [Value], label: @escaping (Value) -> String) {
        self.title = title
        self.all = all
        _selection = selection
        self.options = options
        self.label = label
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(.sans(13)).foregroundStyle(.acomodador)
            Menu {
                Picker(title, selection: $selection) {
                    Text(all).tag(Value?.none)
                    ForEach(options, id: \.self) { Text(label($0)).tag(Value?.some($0)) }
                }
            } label: {
                HStack {
                    Text(selection.map(label) ?? all).lineLimit(1)
                    Spacer(minLength: 4)
                    Image(systemName: "chevron.down").font(.system(size: 12, weight: .semibold))
                }
                .font(.sans(15))
                .foregroundStyle(.pantalla)
                .padding(.horizontal, 13)
                .frame(minHeight: 47)
                .overlay { RoundedRectangle(cornerRadius: 10).strokeBorder(.borde) }
                .contentShape(.rect)
            }
            .accessibilityLabel(title)
            .accessibilityValue(selection.map(label) ?? all)
        }
    }
}

/// Coloca los elementos en filas y salta de línea cuando no caben.
nonisolated struct FlowLayout: Layout {
    var spacing: CGFloat = 6

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let rows = place(subviews, width: proposal.width ?? .infinity)
        return CGSize(width: proposal.width ?? rows.width, height: rows.height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for (view, point) in zip(subviews, place(subviews, width: bounds.width).points) {
            view.place(at: CGPoint(x: bounds.minX + point.x, y: bounds.minY + point.y), proposal: .unspecified)
        }
    }

    private func place(_ subviews: Subviews, width: CGFloat) -> (points: [CGPoint], width: CGFloat, height: CGFloat) {
        var points: [CGPoint] = []
        var (x, y, row, widest): (CGFloat, CGFloat, CGFloat, CGFloat) = (0, 0, 0, 0)
        for size in subviews.map({ $0.sizeThatFits(.unspecified) }) {
            if x > 0, x + size.width > width {
                x = 0
                y += row + spacing
                row = 0
            }
            points.append(CGPoint(x: x, y: y))
            x += size.width + spacing
            row = max(row, size.height)
            widest = max(widest, x - spacing)
        }
        return (points, widest, y + row)
    }
}
