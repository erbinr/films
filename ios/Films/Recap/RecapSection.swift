import FilmsCore
import SwiftUI

/// Recuento del año: tarjetas para deslizar, que también salen como video o foto.
struct RecapSection: View {
    @Environment(CatalogStore.self) private var catalog
    @Environment(AccountStore.self) private var account
    @Environment(\.accent) private var accent
    @State private var wrapped: Wrapped?
    @State private var failed = false
    @State private var both = true
    @State private var recording: Double?
    @State private var shared: SharedFile?

    private let year = Int(Format.today().prefix(4)) ?? 2026
    private var together: Bool { account.household != nil && both }

    var body: some View {
        let deck = wrapped.map { stories($0) } ?? []
        Group {
            if account.household != nil {
                Segmented("De quién", selection: $both, options: [true, false]) { $0 ? "Los dos" : "Solo yo" }
            }
            if !deck.isEmpty {
                cards(deck)
                HStack(spacing: 9) {
                    Button { Task { await export(video: true) } } label: {
                        Label(recording.map { "Creando \(Int($0 * 100)) %" } ?? "Compartir video", systemImage: "film").monospacedDigit()
                    }
                    Button { Task { await export(video: false) } } label: { Label("Compartir foto", systemImage: "photo") }
                }
                .buttonStyle(QuietButtonStyle())
                .disabled(recording != nil)
                Text("Cuenta los visionados apuntados con «La vi» o «La vi en el cine».").font(.sans(13)).foregroundStyle(.acomodador)
            } else if failed {
                EmptyNote(text: "No se pudo leer el recuento.", action: "Reintentar") { Task { await load() } }
            } else if wrapped == nil {
                RoundedRectangle(cornerRadius: 26).fill(.butaca).frame(width: 288, height: 512).overlay { ProgressView() }
            } else {
                EmptyNote(text: "Todavía no hay visionados en \(String(year)). Cuentan los que marcan con «La vi» o «La vi en el cine».")
            }
            best
            if account.household != nil { forBoth }
        }
        .task(id: together) { await load() }
        .sheet(item: $shared) { ShareSheet(file: $0.url).presentationDetents([.medium, .large]) }
    }

    private func cards(_ deck: [Story]) -> some View {
        ScrollView(.horizontal) {
            HStack(spacing: 13) {
                ForEach(Array(deck.enumerated()), id: \.offset) { at, story in
                    StoryCard(story: story, tone: at, live: true)
                        .clipShape(.rect(cornerRadius: 26))
                        .scrollTransition { card, phase in card.scaleEffect(phase.isIdentity ? 1 : 0.95).opacity(phase.isIdentity ? 1 : 0.7) }
                }
            }
            .scrollTargetLayout()
        }
        .scrollTargetBehavior(.viewAligned)
        .bleeding()
        .accessibilityIdentifier("tarjetas")
    }

    @ViewBuilder private var best: some View {
        let top = bestRated(account.library.statuses, movies: catalog.movies, year: year)
        if !top.isEmpty {
            SectionTitle("Tus mejores notas de \(String(year))").padding(.top, 21)
            MovieGrid(items: top.map(\.movie)) { MovieCard(movie: $0) }
        }
    }

    @ViewBuilder private var forBoth: some View {
        let listed = bothWatchlists(catalog.browseMovies, mine: account.library.statuses, partner: account.library.partnerStatuses)
        let loved = bothLoved(catalog.movies, mine: account.library.statuses, partner: account.library.partnerStatuses)
        if listed.isEmpty && loved.isEmpty {
            SectionTitle("Para los dos").padding(.top, 21)
            Text("Cuando los dos la tengan en Para ver, o le hayan puesto 8 o más, aparece aquí.").font(.sans(15)).foregroundStyle(.acomodador)
        }
        if !listed.isEmpty {
            SectionTitle("En las dos listas").padding(.top, 21)
            MovieGrid(items: listed) { MovieCard(movie: $0) }
        }
        if !loved.isEmpty {
            SectionTitle("Les gustó a los dos").padding(.top, 21)
            MovieGrid(items: loved) { MovieCard(movie: $0) }
        }
    }

    private func stories(_ wrapped: Wrapped, seed: Int? = nil) -> [Story] {
        let statuses = account.library.statuses + (together ? account.library.partnerStatuses : [])
        return Story.deck(wrapped, shared: together, movies: catalog.movies, seen: Set(statuses.filter { $0.status == .watched }.map(\.movieId)), seed: seed)
    }

    private func load() async {
        wrapped = nil
        failed = false
        do { wrapped = try await account.service?.wrapped(year: year, household: together) } catch { if !Task.isCancelled { failed = true } }
    }

    private func export(video: Bool) async {
        guard let wrapped else { return }
        recording = 0
        defer { recording = nil }
        // Otra semilla en cada video: la equivalencia de las horas va cambiando.
        let deck = stories(wrapped, seed: video ? .random(in: 0..<1_000_000) : nil)
        do {
            shared = SharedFile(url: video
                ? try await StoryExport.video(deck, accent: accent) { recording = $0 }
                : try await StoryExport.photo(deck[deck.count - 1], tone: deck.count - 1, accent: accent, name: "films-recuento-\(year)"))
        } catch {
            account.toast = Toast(text: video ? "No se pudo crear el video." : "No se pudo crear la foto.", failed: true)
        }
    }
}

struct SharedFile: Identifiable {
    let url: URL
    var id: URL { url }
}

private struct ShareSheet: UIViewControllerRepresentable {
    let file: URL
    func makeUIViewController(context: Context) -> UIActivityViewController { UIActivityViewController(activityItems: [file], applicationActivities: nil) }
    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}
