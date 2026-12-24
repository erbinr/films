import FilmsCore
import SwiftUI

/// Tu nota: la sala se ilumina y el número crece con ella.
struct RateSheet: View {
    let request: RateRequest
    @Environment(AccountStore.self) private var account
    @Environment(\.dismiss) private var dismiss
    @Environment(\.accent) private var accent
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var value: Double
    @State private var seen: Bool
    @State private var day = Format.today()
    @State private var together = true
    private let status: UserStatus?

    init(request: RateRequest, status: UserStatus?) {
        self.request = request
        self.status = status
        _value = State(initialValue: status?.rating ?? 7)
        // Primera vez, o desde Cine: cuenta como visionado de hoy. Cambiar solo la nota no cuenta.
        _seen = State(initialValue: request.venue == .cinema || status?.status != .watched)
    }

    private var watched: Bool { status?.status == .watched }

    /// A quién se puede marcar también: lo permite y todavía no la tiene vista.
    private var companions: [HouseholdMember] {
        guard !watched else { return [] }
        return account.companions.filter { member in
            member.canMark && !account.partnerRows(request.movie.id).contains { $0.userId == member.id && $0.status == .watched }
        }
    }

    var body: some View {
        let tone = (value - 1) / 9
        ScrollView {
            VStack(spacing: 17) {
                VStack(spacing: 3) {
                    Text(watched ? "Tu nota" : "¿Qué tal?").font(.display(26)).foregroundStyle(.pantalla).accessibilityAddTraits(.isHeader)
                    Text(request.movie.primaryTitle).font(.sans(15)).foregroundStyle(.acomodador).multilineTextAlignment(.center)
                }
                Poster(url: request.movie.posterURL, title: request.movie.primaryTitle)
                    .frame(width: 124)
                    .shadow(color: accent.opacity(tone * 0.6), radius: 12 + tone * 26, y: 8)
                    .scaleEffect(reduceMotion ? 1 : 0.94 + tone * 0.1)
                    .accessibilityHidden(true)
                Text(Format.rating(value))
                    .font(.display(40 + tone * 36))
                    .monospacedDigit()
                    .foregroundStyle(accent)
                    .contentTransition(.numericText(value: value))
                    .frame(height: 92)
                    .accessibilityHidden(true)
                Slider(value: $value, in: 1...10, step: 0.5) { Text("Tu nota") }
                    .tint(accent)
                    .accessibilityValue(Format.rating(value))
                    .accessibilityIdentifier("nota")
                VStack(spacing: 0) {
                    Toggle(isOn: $seen) {
                        HStack(spacing: 5) {
                            Text(request.venue == .cinema ? "La vi en el cine" : watched ? "La volví a ver" : "La vi").foregroundStyle(.pantalla)
                            if seen { DayButton(day: day) { day = $0 } }
                        }
                    }
                    .frame(minHeight: 51)
                    if !companions.isEmpty {
                        Rectangle().fill(Color.borde).frame(height: 1)
                        Toggle(isOn: $together) {
                            Text(companions.count == 1 && companions[0].name != nil ? "La vimos juntos, también para \(companions[0].name!)" : "La vimos juntos, también para el hogar")
                                .foregroundStyle(.pantalla)
                        }
                        .frame(minHeight: 51)
                    }
                }
                .font(.sans(15))
                .tint(accent)
                .padding(.horizontal, 15)
                .background(Color.sala.opacity(0.45), in: .rect(cornerRadius: 16))
                if !seen, !watched {
                    Text("Queda como vista, pero no suma a tu año.").font(.sans(13)).foregroundStyle(.acomodador)
                }
                VStack(spacing: 4) {
                    Button("Guardar nota", action: save).buttonStyle(PrimaryButtonStyle())
                    if watched, request.known {
                        Button("Quitar de vistas") {
                            account.remove(request.movie.id)
                            dismiss()
                        }
                        .buttonStyle(.plain).font(.sans(15)).foregroundStyle(.acomodador).frame(minHeight: 44)
                    }
                }
            }
            .padding(.horizontal, 21)
            .padding(.top, 25)
            .padding(.bottom, 13)
            .animation(.snappy(duration: 0.2), value: value)
            .animation(.snappy(duration: 0.2), value: seen)
        }
        .scrollBounceBehavior(.basedOnSize)
        .sensoryFeedback(.selection, trigger: value)
        .presentationDetents([.fraction(0.82), .large])
        .presentationDragIndicator(.visible)
        .presentationBackground {
            Color.butaca.overlay {
                EllipticalGradient(colors: [accent.opacity(0.1 + tone * 0.42), .clear], center: .top, startRadiusFraction: 0, endRadiusFraction: 0.75)
            }
        }
    }

    private func save() {
        let members = together ? companions.map(\.id) : []
        let when = seen ? day : nil
        if request.known {
            account.markWatched(request.movie.id, rating: value, day: when, venue: request.venue, members: members)
        } else if let tmdbId = request.movie.tmdbId {
            Task { await account.markWatchedAtCinema(tmdbId: tmdbId, rating: value, day: when, members: members) }
        }
        dismiss()
    }
}
