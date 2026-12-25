import FilmsCore
import SwiftUI

/// Buscar en TMDB lo que no está en Films y agregarlo.
struct SearchSheet: View {
    @Environment(AccountStore.self) private var account
    @Environment(Router.self) private var router
    @Environment(\.dismiss) private var dismiss
    @State private var query: String
    @State private var hits: [ExternalHit] = []
    @State private var message: String?
    @State private var searching = false
    @State private var adding: Int?

    init(query: String) { _query = State(initialValue: query) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 17) {
                VStack(alignment: .leading, spacing: 3) {
                    Text("Buscar fuera").font(.display(24)).foregroundStyle(.pantalla).accessibilityAddTraits(.isHeader)
                    Text("Busca en TMDB y agrega la ficha completa a Films.").font(.sans(15)).foregroundStyle(.acomodador)
                }
                TextField("Título", text: $query, prompt: Text("Título").foregroundStyle(.acomodador))
                    .font(.sans(17)).foregroundStyle(.pantalla)
                    .autocorrectionDisabled()
                    .submitLabel(.search)
                    .onSubmit { Task { await search() } }
                    .padding(.horizontal, 15)
                    .frame(minHeight: 51)
                    .background(.sala, in: .rect(cornerRadius: 14))
                if searching { ProgressView().frame(maxWidth: .infinity) }
                if let message { Text(message).font(.sans(15)).foregroundStyle(.acomodador) }
                ForEach(hits) { row($0) }
            }
            .padding(21)
            .padding(.top, 13)
        }
        .scrollDismissesKeyboard(.immediately)
        .task { if query.trimmed.count > 1 { await search() } }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
        .presentationBackground(Color.butaca)
    }

    private func row(_ hit: ExternalHit) -> some View {
        HStack(alignment: .top, spacing: 13) {
            Poster(url: hit.poster_url, title: hit.title, size: .thumb).frame(width: 72)
            VStack(alignment: .leading, spacing: 4) {
                Text(hit.title).font(.serif(17)).foregroundStyle(.pantalla)
                Text([hit.year.map(String.init), hit.tmdb_vote_average.map { "TMDB \(Format.score($0))" }].compactMap { $0 }.joined(separator: "  "))
                    .font(.sans(13)).foregroundStyle(.acomodador)
                if let overview = hit.overview { Text(overview).font(.sans(13)).foregroundStyle(.acomodador).lineLimit(2) }
                Button(hit.in_catalog ? "Ver ficha" : adding == hit.id ? "Agregando…" : "Agregar a Films") { Task { await add(hit) } }
                    .buttonStyle(QuietButtonStyle(on: !hit.in_catalog))
                    .disabled(adding != nil)
                    .padding(.top, 4)
            }
        }
    }

    private func search() async {
        guard query.trimmed.count > 1 else { return message = "Escribe al menos dos letras." }
        searching = true
        message = nil
        defer { searching = false }
        do {
            hits = try await account.service?.search(query.trimmed) ?? []
            if hits.isEmpty { message = "TMDB no tiene nada con ese título." }
        } catch {
            hits = []
            message = (error as? APIError)?.message ?? "No se pudo buscar. Prueba otra vez."
        }
    }

    private func add(_ hit: ExternalHit) async {
        if let id = hit.movie_id, hit.in_catalog { return open(id) }
        adding = hit.id
        defer { adding = nil }
        do { open(try await account.addMovie(tmdbId: hit.id)) } catch {
            message = (error as? APIError)?.message ?? "No se pudo agregar. Prueba otra vez."
        }
    }

    private func open(_ id: String) {
        dismiss()
        router.open(.movie(id))
    }
}
