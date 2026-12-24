import FilmsCore
import SwiftUI

/// Filtros en una hoja a media altura: el catálogo se sigue viendo detrás y responde a cada cambio.
struct FilterPanel: View {
    let pool: [Movie]
    let count: Int
    @Environment(\.dismiss) private var dismiss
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
        ScrollView {
            VStack(alignment: .leading, spacing: 21) {
                VStack(alignment: .leading, spacing: 9) {
                    Text("Ordenar por").font(.sans(13)).foregroundStyle(.acomodador)
                    FlowLayout(spacing: 6) {
                        ForEach(SortKey.allCases, id: \.self) { sort in
                            Chip(sort.label, on: router.filters.sort == sort) { router.filters.sort = sort }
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
            }
            .padding(.horizontal, 17)
            .padding(.top, 25)
            .padding(.bottom, 13)
        }
        .safeAreaInset(edge: .bottom) {
            HStack(spacing: 9) {
                Button("Quitar filtros") { router.filters.clear() }
                    .buttonStyle(QuietButtonStyle())
                    .disabled(cleared == router.filters)
                Button { dismiss() } label: {
                    Text(count == 1 ? "Ver 1 película" : "Ver \(count) películas").monospacedDigit().contentTransition(.numericText())
                }
                .buttonStyle(PrimaryButtonStyle())
                .accessibilityIdentifier("ver-resultados")
            }
            .animation(.snappy, value: count)
            .padding(.horizontal, 17)
            .padding(.vertical, 9)
            .background(.butaca)
        }
        .sensoryFeedback(.selection, trigger: router.filters)
        .presentationDetents([.fraction(0.72), .large])
        .presentationDragIndicator(.visible)
        .presentationBackground(Color.butaca)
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
                .background(.palco, in: .rect(cornerRadius: 12))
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
