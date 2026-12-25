import FilmsCore
import SwiftUI

/// Lo que se puede hacer con una película. Sin sesión, cualquiera de estas acciones ofrece entrar.
@MainActor
struct Marks {
    let movie: Movie
    let account: AccountStore
    let router: Router

    var status: UserStatus? { account.status(movie.id) }
    var isWatched: Bool { status?.status == .watched }
    var isListed: Bool { status?.status == .watchlist }
    var isHidden: Bool { status?.status == .notInterested }

    func toggleWatchlist() { signedIn { account.toggleWatchlist(movie.id) } }
    func rate(at venue: Venue = .home) { signedIn { router.sheet = .rate(RateRequest(movie: movie, venue: venue)) } }
    func chooseLists() { signedIn { router.sheet = .lists(movieId: movie.id) } }
    func toggleHidden() { signedIn { account.toggleHidden(movie.id) } }

    private func signedIn(_ action: () -> Void) {
        router.revealed = nil
        if account.user == nil { router.sheet = .signIn } else { action() }
    }
}

/// Las mismas acciones en el menú que sale al mantener pulsada una portada y en los tres puntos de la ficha.
struct MarksMenu: View {
    let marks: Marks
    var full = true

    var body: some View {
        if full {
            if !marks.isWatched {
                Button(marks.isListed ? "Quitar de Para ver" : "Para ver", systemImage: marks.isListed ? "bookmark.slash" : "bookmark") { marks.toggleWatchlist() }
            }
            Button(marks.isWatched ? "Cambiar tu nota" : "Marcar como vista", systemImage: "checkmark") { marks.rate() }
        }
        Button("Agregar a una lista", systemImage: "text.badge.plus") { marks.chooseLists() }
        Button(marks.isHidden ? "Volver a mostrarla" : "No me interesa", systemImage: marks.isHidden ? "eye" : "eye.slash") { marks.toggleHidden() }
        if marks.isWatched, full {
            Button("Quitar de vistas", systemImage: "trash", role: .destructive) { marks.account.remove(marks.movie.id) }
        }
        if full { ShareLink(item: Links.movie(marks.movie.id)) { Label("Compartir", systemImage: "square.and.arrow.up") } }
    }
}

/// Portada con acciones. Primer toque: se oscurece y aparecen Para ver, Vista y «Ver ficha». Segundo toque: abre la ficha.
struct RevealPoster: View {
    let movie: Movie
    @State private var key = UUID()
    @Environment(Router.self) private var router
    @Environment(AccountStore.self) private var account
    @Environment(\.accent) private var accent

    var body: some View {
        let marks = Marks(movie: movie, account: account, router: router)
        let open = router.revealed == key
        Button { withAnimation(.easeOut(duration: 0.15)) { router.revealed = key } } label: {
            Poster(url: movie.posterURL, title: movie.primaryTitle)
                .overlay {
                    LinearGradient(colors: [.black.opacity(0.62), .black.opacity(0.3), .black.opacity(0.82)], startPoint: .top, endPoint: .bottom)
                        .clipShape(.rect(cornerRadius: Metrics.posterRadius))
                        .opacity(open ? 1 : 0)
                }
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(movie.primaryTitle): ver acciones")
        .accessibilityAction(named: "Ver ficha") { show() }
        .accessibilityIdentifier("portada")
        .accessibilityHidden(open)
        .overlay {
            // El segundo toque es un enlace que cubre toda la portada.
            if open {
                NavigationLink(value: Route.movie(movie.id)) {
                    Text("Ver ficha").font(.sans(13, .semibold)).foregroundStyle(.pantalla).padding(.bottom, 13)
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
                        .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Abrir la ficha de \(movie.primaryTitle)")
                .accessibilityIdentifier("ver-ficha")
                .transition(.opacity)
            }
        }
        .overlay(alignment: .topTrailing) { if !open { MarkBadge(status: marks.status) } }
        .overlay(alignment: .top) {
            if open {
                HStack {
                    round(marks.isListed ? "bookmark.fill" : "bookmark", marks.isListed ? "Quitar de Para ver" : "Guardar para ver", on: marks.isListed) { marks.toggleWatchlist() }
                    Spacer(minLength: 0)
                    round("checkmark", marks.isWatched ? "Cambiar tu nota" : "Marcar como vista", on: marks.isWatched) { marks.rate() }
                }
                .padding(5)
                .transition(.opacity)
            }
        }
        .contentShape(.contextMenuPreview, .rect(cornerRadius: Metrics.posterRadius))
        .contextMenu {
            Button("Ver ficha", systemImage: "film") { show() }
            MarksMenu(marks: marks)
        }
        .sensoryFeedback(.selection, trigger: open) { _, now in now }
    }

    private func show() { router.open(.movie(movie.id)) }

    private func round(_ icon: String, _ label: String, on: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon)
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(on ? .tinta : .pantalla)
                .frame(width: 38, height: 38)
                .background(on ? accent : Color.sala.opacity(0.85), in: .circle)
                .contentShape(.circle)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}

/// Señal discreta en la esquina: la nota si está vista, o el marcalibros.
struct MarkBadge: View {
    let status: UserStatus?
    @Environment(\.accent) private var accent

    var body: some View {
        if let status, status.status != .notInterested {
            HStack(spacing: 3) {
                Image(systemName: status.status == .watched ? "checkmark" : "bookmark.fill").font(.system(size: 10, weight: .bold))
                if status.status == .watched, let rating = status.rating { Text(Format.rating(rating)).font(.sans(12, .semibold)).monospacedDigit() }
            }
            .foregroundStyle(accent)
            .padding(.horizontal, 6)
            .frame(minHeight: 22)
            .background(Color.sala.opacity(0.88), in: .rect(cornerRadius: 7))
            .padding(6)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
        }
    }
}
