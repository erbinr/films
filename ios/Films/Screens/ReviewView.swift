import FilmsCore
import SwiftUI

/// Repaso del año: las vistas que el diario no tiene, para apuntar en casa o en el cine las de este año.
struct ReviewView: View {
    @Environment(CatalogStore.self) private var catalog
    @Environment(AccountStore.self) private var account
    @Environment(\.accent) private var accent
    @State private var marks: [DiaryMark]?
    @State private var failed = false
    @State private var choices: [String: Choice] = [:]
    @State private var together = true
    @State private var saving = false

    private struct Choice: Equatable {
        var venue: Venue
        var day: String
    }

    private let today = Format.today()
    private var year: Int { Int(today.prefix(4)) ?? 2026 }
    private var others: [HouseholdMember] { account.companions.filter(\.canMark) }

    var body: some View {
        let rows = movies
        ScrollView {
            VStack(alignment: .leading, spacing: 17) {
                VStack(alignment: .leading, spacing: 7) {
                    Text("Repasar vistas de \(String(year))").font(.display(28)).foregroundStyle(.pantalla).accessibilityAddTraits(.isHeader)
                    Text("Marca cuáles vieron este año, en casa o en el cine. Se apuntan con un día al azar que puedes cambiar. Las que dejes en «No» no cuentan.")
                        .font(.sans(15)).foregroundStyle(.acomodador).lineSpacing(2)
                }
                if failed {
                    EmptyNote(text: "No se pudo leer tu diario.", action: "Reintentar") { Task { await load() } }
                } else if marks == nil {
                    ProgressView("Buscando tus vistas…").font(.sans(15)).foregroundStyle(.acomodador).frame(maxWidth: .infinity).padding(.top, 34)
                } else if rows.isEmpty {
                    EmptyNote(text: "Todas tus vistas ya están en el diario.")
                } else {
                    HStack(spacing: 9) {
                        Button("Todas en casa") {
                            for movie in rows { choices[movie.id] = Choice(venue: .home, day: choices[movie.id]?.day ?? Diary.randomDay(movieId: movie.id, year: year, today: today)) }
                        }
                        Button("Ninguna") { choices = [:] }
                    }
                    .buttonStyle(QuietButtonStyle())
                    if !others.isEmpty {
                        Toggle(isOn: $together) {
                            Text(others.count == 1 && others[0].name != nil ? "Las vimos juntos: apuntarlas también para \(others[0].name!)" : "Las vimos juntos: apuntarlas también para el hogar")
                                .font(.sans(15)).foregroundStyle(.pantalla)
                        }
                        .tint(accent)
                    }
                    LazyVStack(spacing: 0) { ForEach(rows) { row($0) } }
                }
            }
            .padding(.horizontal, Metrics.margin)
            .padding(.bottom, 34)
        }
        .safeAreaInset(edge: .bottom) {
            if !rows.isEmpty {
                Button(action: { Task { await save() } }) {
                    Text(saving ? "Apuntando…" : choices.isEmpty ? "Elige las que vieron en \(String(year))" : "Apuntar \(choices.count) en el diario de \(String(year))")
                }
                .buttonStyle(PrimaryButtonStyle())
                .disabled(saving || choices.isEmpty)
                .opacity(choices.isEmpty ? 0.6 : 1)
                .padding(.horizontal, Metrics.margin)
                .padding(.vertical, 9)
                .background { LinearGradient(colors: [.sala.opacity(0), .sala], startPoint: .top, endPoint: .center).ignoresSafeArea() }
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .task { if marks == nil { await load() } }
    }

    private var movies: [Movie] {
        guard let marks, let me = account.user?.id else { return [] }
        return Diary.reviewCandidates(account.library.statuses, marks: marks, userId: me).compactMap { catalog.movie($0.movieId) }
    }

    private func row(_ movie: Movie) -> some View {
        let choice = choices[movie.id]
        return HStack(alignment: .top, spacing: 13) {
            Poster(url: movie.posterURL, title: movie.primaryTitle, size: .thumb).frame(width: 54)
            VStack(alignment: .leading, spacing: 9) {
                Text(movie.primaryTitle).font(.serif(16)).foregroundStyle(.pantalla).lineLimit(2)
                Segmented("¿Vieron \(movie.primaryTitle) en \(String(year))?", selection: Binding(get: { choice?.venue }, set: { venue in
                    choices[movie.id] = venue.map { Choice(venue: $0, day: choice?.day ?? Diary.randomDay(movieId: movie.id, year: year, today: today)) }
                }), options: [nil, .home, .cinema]) { $0 == nil ? "No" : $0 == .home ? "Casa" : "Cine" }
                if let choice {
                    HStack(spacing: 4) {
                        Text("La vieron").foregroundStyle(.acomodador)
                        DayButton(day: choice.day, from: "\(year)-01-01") { choices[movie.id]?.day = $0 }
                    }
                    .font(.sans(13))
                }
            }
        }
        .padding(.vertical, 11)
        .overlay(alignment: .bottom) { Rectangle().fill(Color.butaca).frame(height: 1) }
    }

    private func load() async {
        do {
            marks = try await account.diaryMarks()
            failed = false
        } catch { failed = true }
    }

    private func save() async {
        guard let marks else { return }
        saving = true
        let picked = choices
        var saved = 0
        for (id, choice) in picked {
            let members = together ? Diary.companions(movieId: id, members: others.map(\.id), partner: account.library.partnerStatuses, marks: marks) : []
            // Las que fallen siguen en la lista para reintentar.
            if (try? await account.addToDiary(id, day: choice.day, venue: choice.venue, members: members)) != nil { saved += 1 }
        }
        saving = false
        choices = [:]
        account.toast = saved == picked.count
            ? Toast(text: saved == 1 ? "1 película apuntada en tu \(year)" : "\(saved) películas apuntadas en tu \(year)")
            : Toast(text: "No se pudieron apuntar \(picked.count - saved). Inténtalo otra vez.", failed: true)
        await load()
    }
}
