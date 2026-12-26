import FilmsCore
import SwiftUI

/// Sorteo a pantalla completa: pocas decisiones y una ruleta de portadas que se detiene en una. Con IA, una conversación.
struct SorteoView: View {
    @Environment(CatalogStore.self) private var catalog
    @Environment(AccountStore.self) private var account
    @Environment(Settings.self) private var settings
    @Environment(Router.self) private var router
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.accent) private var accent
    @AppStorage("sorteo") private var stored = Data()
    @State private var options = SorteoOptions()
    @State private var step = Step.form
    @State private var winner: Movie?
    @State private var reel: [Movie] = []
    @State private var status: AI.Status?
    @State private var chat = SorteoChat()

    private enum Step { case form, spin, result, chat }

    private var forTwo: Bool { account.household != nil && options.forTwo }
    private var withAI: Bool { account.canUseAI && options.ai }

    var body: some View {
        let found = candidates(options)
        VStack(spacing: 0) {
            HStack {
                Text(title).font(.display(28)).foregroundStyle(.pantalla).accessibilityAddTraits(.isHeader)
                Spacer()
                Button { router.sorteoOpen = false } label: {
                    Image(systemName: "xmark").font(.system(size: 17, weight: .semibold)).foregroundStyle(.pantalla).frame(width: 44, height: 44).contentShape(.circle)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Cerrar")
            }
            .padding(.horizontal, 17)
            .padding(.top, 9)
            switch step {
            case .form: form(found)
            case .spin: SpinView(reel: reel) { withAnimation(.easeOut(duration: 0.3)) { step = .result } }
            case .result: if let winner { result(winner, canRepeat: found.count > 1) }
            case .chat: ChatView(chat: chat, random: { draw(found) }, edit: { step = .form })
            }
        }
        .background { ScreenLight(url: step == .result ? winner?.posterURL : nil, strength: 0.7) }
        .animation(.easeInOut(duration: 0.4), value: step)
        .interactiveDismissDisabled(step == .spin)
        .presentationBackground(Color.sala)
        .task {
            if let saved = try? JSONDecoder().decode(SorteoOptions.self, from: stored) { options = saved }
            if account.canUseAI { status = try? await account.service?.aiStatus() }
        }
        .onChange(of: options) { stored = (try? JSONEncoder().encode(options)) ?? Data() }
    }

    private var title: String {
        switch step {
        case .form: "¿Qué vemos?"
        case .spin: "Sorteando…"
        case .chat: "Sorteo con IA"
        case .result: forTwo ? "Les tocó" : "Te tocó"
        }
    }

    private func candidates(_ options: SorteoOptions) -> [Movie] {
        let statuses = forTwo ? Sorteo.merge(account.library.statuses, account.library.partnerStatuses) : account.library.statuses
        return Sorteo.candidates(catalog.browseMovies, statuses: statuses, options: options, country: settings.country)
    }

    private func draw(_ found: [Movie]) {
        guard let picked = Sorteo.draw(found, previous: winner?.id) else { return }
        winner = picked
        reel = Sorteo.reel(found, winner: picked)
        step = reduceMotion ? .result : .spin
    }

    // MARK: Opciones

    private func form(_ found: [Movie]) -> some View {
        var anyGenre = options
        anyGenre.genres = []
        let genres = Sorteo.genres(candidates(anyGenre))
        let noProvider = withAI && status != nil && status?.active == nil
        return ScrollView {
            VStack(alignment: .leading, spacing: 25) {
                if account.canUseAI {
                    question("Cómo") { Segmented("Cómo sortear", selection: $options.ai, options: [true, false]) { $0 ? "Con IA" : "Al azar" } }
                    if withAI {
                        question("¿Cuántas opciones?") { Segmented("¿Cuántas opciones?", selection: $options.count, options: [1, 2, 3, 4]) { String($0) } }
                    }
                    if noProvider {
                        EmptyNote(text: "La IA no está disponible ahora.", action: "Usar el sorteo al azar") { options.ai = false }
                    }
                }
                if account.household != nil {
                    question("Para quién") { Segmented("Para quién", selection: $options.forTwo, options: [true, false]) { $0 ? "Los dos" : "Solo yo" } }
                }
                question("Ganas de", hint: options.genres.isEmpty ? "Sin elegir, vale cualquiera." : nil) {
                    FlowLayout(spacing: 7) {
                        ForEach(genres, id: \.self) { genre in
                            Chip(genreLabel(genre), on: options.genres.contains(genre)) {
                                if options.genres.contains(genre) { options.genres.removeAll { $0 == genre } } else { options.genres.append(genre) }
                            }
                        }
                    }
                }
                VStack(alignment: .leading, spacing: 9) {
                    HStack {
                        Text("Tiempo").font(.sans(15)).foregroundStyle(.acomodador)
                        Spacer()
                        Text(options.runtimeLabel).font(.sans(17, .semibold)).monospacedDigit().foregroundStyle(.pantalla)
                    }
                    Slider(value: Binding(get: { Double(options.maxRuntime ?? 200) }, set: { options.maxRuntime = $0 >= 200 ? nil : Int($0) }), in: 80...200, step: 10) { Text("Duración máxima") }
                        .tint(accent)
                        .accessibilityValue(options.runtimeLabel)
                }
                VStack(alignment: .leading, spacing: 7) {
                    Toggle("Incluir alquiler y compra", isOn: $options.includeBuy).font(.sans(17)).foregroundStyle(.pantalla).tint(accent)
                    Text("Siempre fuera: lo que ya vieron, lo oculto y el terror.").font(.sans(13)).foregroundStyle(.acomodador)
                }
            }
            .padding(.horizontal, 17)
            .padding(.vertical, 17)
        }
        .scrollBounceBehavior(.basedOnSize)
        .safeAreaInset(edge: .bottom) {
            VStack(spacing: 9) {
                Text(found.isEmpty ? "Ninguna encaja. Prueben con más géneros o más tiempo." : found.count == 1 ? "1 opción" : "\(found.count) opciones")
                    .font(.sans(15)).monospacedDigit().foregroundStyle(.acomodador).contentTransition(.numericText())
                Button {
                    if withAI {
                        var sent = options
                        sent.forTwo = forTwo
                        step = .chat
                        chat.start(sent, country: settings.country, service: account.service)
                    } else { draw(found) }
                } label: { Label(withAI ? "Sortear con IA" : "Sortear", systemImage: withAI ? "sparkles" : "dice") }
                    .buttonStyle(PrimaryButtonStyle())
                    .disabled(found.isEmpty || noProvider)
                    .opacity(found.isEmpty || noProvider ? 0.5 : 1)
                    .accessibilityIdentifier("sortear")
            }
            .padding(.horizontal, 17)
            .padding(.vertical, 9)
            .background(Color.sala)
        }
    }

    private func question<Content: View>(_ title: String, hint: String? = nil, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 9) {
            Text(title).font(.sans(15)).foregroundStyle(.acomodador)
            content()
            if let hint { Text(hint).font(.sans(13)).foregroundStyle(.acomodador) }
        }
    }

    // MARK: Resultado

    private func result(_ movie: Movie, canRepeat: Bool) -> some View {
        ScrollView {
            VStack(spacing: 17) {
                Poster(url: movie.posterURL, title: movie.primaryTitle)
                    .frame(width: 216)
                    .shadow(color: .black.opacity(0.55), radius: 25, y: 14)
                VStack(spacing: 7) {
                    Text(movie.primaryTitle).font(.display(28)).foregroundStyle(.pantalla).multilineTextAlignment(.center)
                    FactsLine(movie: movie)
                    ScoresLine(movie: movie)
                    WatchTag(movie: movie, withProvider: true)
                }
                .accessibilityIdentifier("elegida")
            }
            .frame(maxWidth: .infinity)
            .padding(17)
        }
        .scrollBounceBehavior(.basedOnSize)
        .safeAreaInset(edge: .bottom) {
            VStack(spacing: 9) {
                TrailerButton(movie: movie)
                HStack(spacing: 9) {
                    Button("Otra") { draw(candidates(options)) }.disabled(!canRepeat)
                    Button("Ver ficha") {
                        router.sorteoOpen = false
                        router.open(.movie(movie.id))
                    }
                }
                .buttonStyle(QuietButtonStyle())
                Button("Cambiar opciones") { step = .form }.buttonStyle(.plain).font(.sans(15)).foregroundStyle(.acomodador).frame(minHeight: 44)
            }
            .padding(.horizontal, 17)
        }
        .task(id: movie.id) { Haptics.win() }
    }
}

/// Los pósters pasan cada vez más despacio, con un toque por cada uno, hasta la elegida.
private struct SpinView: View {
    let reel: [Movie]
    let done: () -> Void
    @State private var at = 0
    @Environment(\.accent) private var accent

    var body: some View {
        HStack(spacing: 15) {
            frame(at - 1).frame(width: 92).opacity(0.3)
            frame(at).frame(width: 200).padding(5)
                .overlay { RoundedRectangle(cornerRadius: 14).strokeBorder(accent, lineWidth: 2) }
            frame(at + 1).frame(width: 92).opacity(0.3)
        }
        .frame(minWidth: 0, maxWidth: .infinity, maxHeight: .infinity)
        .accessibilityElement()
        .accessibilityLabel("Sorteando")
        .task {
            for step in 1..<max(2, reel.count) {
                try? await Task.sleep(for: .seconds(Sorteo.delay(step: step, of: reel.count - 1)))
                if Task.isCancelled { return }
                at = step
                Haptics.tick(Double(step) / Double(max(1, reel.count - 1)))
            }
            try? await Task.sleep(for: .seconds(0.45))
            if !Task.isCancelled { done() }
        }
    }

    private func frame(_ index: Int) -> some View {
        let movie = reel.isEmpty ? nil : reel[min(max(index, 0), reel.count - 1)]
        return Poster(url: movie?.posterURL, title: movie?.primaryTitle ?? "")
    }
}
