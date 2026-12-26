import FilmsCore
import Observation
import SwiftUI

@Observable
final class SorteoChat {
    struct Failure {
        let message: String
        let retry: Bool
    }

    private(set) var turns: [AI.Turn] = []
    private(set) var thinking = false
    private(set) var failure: Failure?
    private(set) var spend: AI.Spend?
    @ObservationIgnored private var sessionId: String?
    @ObservationIgnored private var service: (any AccountService)?
    @ObservationIgnored private var last: (() async throws -> AI.Reply)?
    @ObservationIgnored private var work: Task<Void, Never>?

    var started: Bool { turns.contains { !$0.mine } }

    func start(_ options: SorteoOptions, country: String, service: (any AccountService)?) {
        guard let service else { return }
        turns = []
        sessionId = nil
        self.service = service
        ask { try await service.startSorteo(options, country: country) }
    }

    func send(_ text: String) {
        guard let service, let sessionId, !thinking else { return }
        let message = String(text.prefix(AI.messageLimit))
        turns.append(AI.Turn(role: "user", text: message))
        ask { try await service.sendMessage(message, sessionId: sessionId) }
    }

    func retry() { if let last { ask(last) } }

    private func ask(_ request: @escaping () async throws -> AI.Reply) {
        work?.cancel()
        last = request
        failure = nil
        thinking = true
        work = Task {
            do {
                let reply = try await request()
                if Task.isCancelled { return }
                sessionId = reply.sessionId
                turns.append(reply.turn)
                spend = reply.spend
            } catch {
                if Task.isCancelled { return }
                let api = error as? APIError
                failure = Failure(message: api?.isOffline == true ? "Sin conexión." : api?.message ?? "No se pudo usar el sorteo con IA.",
                                  retry: ![401, 403, 410, 422, 429].contains(api?.status ?? 0))
            }
            thinking = false
        }
    }
}

struct ChatView: View {
    let chat: SorteoChat
    let random: () -> Void
    let edit: () -> Void
    @State private var draft = ""
    @Environment(CatalogStore.self) private var catalog
    @Environment(Router.self) private var router
    @Environment(\.accent) private var accent

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 21) {
                ForEach(Array(chat.turns.enumerated()), id: \.offset) { index, turn in
                    if turn.mine {
                        Text(turn.text).font(.sans(16)).foregroundStyle(.pantalla)
                            .padding(.horizontal, 15).padding(.vertical, 9)
                            .background(.palco, in: .rect(cornerRadii: .init(topLeading: 18, bottomLeading: 18, bottomTrailing: 5, topTrailing: 18)))
                            .frame(maxWidth: .infinity, alignment: .trailing)
                            .padding(.leading, 51)
                    } else { answer(turn, latest: index == chat.turns.count - 1) }
                }
                if chat.thinking {
                    HStack(spacing: 13) {
                        Filmy(mood: .thinking).frame(width: 58)
                        Text(chat.started ? "Filmy está pensando…" : "Filmy está eligiendo entre todas las candidatas…").font(.sans(15)).foregroundStyle(.acomodador)
                    }
                }
                if let failure = chat.failure {
                    VStack(alignment: .leading, spacing: 13) {
                        Text(failure.message).font(.sans(16)).foregroundStyle(.pantalla)
                        HStack(spacing: 9) {
                            Button("Sorteo al azar", action: random)
                            if failure.retry { Button("Reintentar") { chat.retry() } }
                        }
                        .buttonStyle(QuietButtonStyle())
                    }
                    .padding(15)
                    .background(.butaca, in: .rect(cornerRadius: 16))
                }
            }
            .padding(17)
        }
        .defaultScrollAnchor(.bottom, for: .sizeChanges)
        .scrollDismissesKeyboard(.interactively)
        .sensoryFeedback(trigger: chat.turns.count) { _, _ in chat.turns.last?.mine == false ? .success : nil }
        .safeAreaInset(edge: .bottom) { composer }
    }

    private func answer(_ turn: AI.Turn, latest: Bool) -> some View {
        VStack(alignment: .leading, spacing: 13) {
            FilmySays(text: turn.text, latest: latest)
            ForEach(turn.picks ?? []) { pick in
                if let movie = catalog.movie(pick.id) {
                    Button {
                        router.sorteoOpen = false
                        router.open(.movie(movie.id))
                    } label: { card(movie, reason: pick.reason) }
                        .buttonStyle(.plain)
                        .accessibilityIdentifier("propuesta")
                }
            }
            if let provider = turn.provider {
                Text([provider.label, turn.model].compactMap { $0 }.joined(separator: ", ")).font(.sans(11)).foregroundStyle(.acomodador)
            }
        }
    }

    private func card(_ movie: Movie, reason: String) -> some View {
        HStack(alignment: .top, spacing: 13) {
            Poster(url: movie.posterURL, title: movie.primaryTitle).frame(width: 85)
            VStack(alignment: .leading, spacing: 5) {
                Text(movie.primaryTitle).font(.display(18)).foregroundStyle(.pantalla)
                FactsLine(movie: movie)
                ScoresLine(movie: movie)
                WatchTag(movie: movie, withProvider: true)
                Text(reason).font(.sans(14)).foregroundStyle(Color.pantalla.opacity(0.85)).padding(.top, 2)
            }
            .multilineTextAlignment(.leading)
            Spacer(minLength: 0)
        }
        .padding(11)
        .background(.butaca, in: .rect(cornerRadius: 16))
        .contentShape(.rect)
    }

    private var composer: some View {
        VStack(spacing: 9) {
            if chat.started {
                ScrollView(.horizontal) {
                    HStack(spacing: 7) {
                        ForEach(["Más opciones", "Algo más corto", "Más reciente", "Otras parecidas"], id: \.self) { text in
                            Chip(text, on: false) { chat.send(text) }.disabled(chat.thinking)
                        }
                    }
                    .padding(.horizontal, 17)
                }
                .scrollIndicators(.hidden)
            }
            HStack(spacing: 9) {
                TextField("Mensaje para Filmy", text: $draft, prompt: Text(chat.started ? "Pídanle otra cosa a Filmy…" : "Esperando la primera respuesta…").foregroundStyle(.acomodador))
                    .font(.sans(17)).foregroundStyle(.pantalla)
                    .submitLabel(.send)
                    .onSubmit(send)
                    .disabled(!chat.started)
                    .padding(.horizontal, 17)
                    .frame(minHeight: 46)
                    .background(.butaca, in: .capsule)
                Button(action: send) {
                    Image(systemName: "arrow.up").font(.system(size: 17, weight: .bold)).foregroundStyle(.tinta).frame(width: 46, height: 46).background(accent, in: .circle)
                }
                .buttonStyle(.plain)
                .disabled(!chat.started || chat.thinking || draft.trimmed.isEmpty)
                .opacity(!chat.started || chat.thinking || draft.trimmed.isEmpty ? 0.45 : 1)
                .accessibilityLabel("Enviar")
            }
            .padding(.horizontal, 17)
            HStack {
                if let spend = chat.spend {
                    Text("Gasto IA \(AI.usd(spend.total.total))").font(.sans(13)).monospacedDigit().foregroundStyle(.acomodador)
                        .accessibilityLabel("Gasto en IA: Gemini \(AI.usd(spend.total.gemini)), Claude \(AI.usd(spend.total.claude))")
                }
                Spacer()
                Button("Cambiar opciones", action: edit).buttonStyle(.plain).font(.sans(15)).foregroundStyle(.acomodador).frame(minHeight: 38)
            }
            .padding(.horizontal, 21)
        }
        .padding(.top, 9)
        .background(Color.sala)
    }

    private func send() {
        let text = draft.trimmed
        guard !text.isEmpty else { return }
        chat.send(text)
        draft = ""
    }
}
