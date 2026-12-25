import FilmsCore
import SwiftUI

/// Título original grande y, debajo, las otras lenguas.
struct MovieTitles: View {
    let movie: Movie
    var font: Font = .display(26)

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(movie.primaryTitle)
                .font(font)
                .foregroundStyle(.pantalla)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
            ForEach(movie.secondaryTitles, id: \.self) { line in
                HStack(alignment: .firstTextBaseline, spacing: 5) {
                    Text(line.label).font(.sans(10)).tracking(1.4)
                    Text(line.text).font(.sans(13))
                }
                .foregroundStyle(.acomodador)
            }
        }
    }
}

struct FactsLine: View {
    let movie: Movie

    var body: some View {
        Text(movie.facts.isEmpty ? " " : movie.facts)
            .font(.sans(13))
            .monospacedDigit()
            .foregroundStyle(.acomodador)
            .lineLimit(1)
    }
}

struct ScoresLine: View {
    let movie: Movie
    var short = false

    var body: some View {
        HStack(spacing: 10) {
            ForEach(movie.scores(short: short), id: \.self) { item in
                HStack(spacing: 4) {
                    Text(item.label).foregroundStyle(.acomodador)
                    Text(item.value).font(.sans(13, .semibold)).foregroundStyle(.pantalla)
                }
            }
        }
        .font(.sans(13))
        .monospacedDigit()
        .lineLimit(1)
        .accessibilityElement(children: .combine)
    }
}

/// «Ver» si está en una suscripción del país; «Comprar» si solo se alquila o compra; «En cines» si aún no tiene plataforma.
struct WatchTag: View {
    let movie: Movie
    var withProvider = false
    /// En las tarjetas, con menos aire a los lados.
    var compact = false
    @Environment(Settings.self) private var settings
    @Environment(CatalogStore.self) private var catalog
    @Environment(\.accent) private var accent

    var body: some View {
        if let best = movie.offers(in: settings.country).first {
            let included = best.type == .subscription
            HStack(spacing: 5) {
                Text(included ? "Ver" : "Comprar").font(.sans(11, .semibold))
                if withProvider {
                    Text(providerLabel(best.provider, names: catalog.providerNames)).font(.sans(11)).opacity(0.8)
                }
            }
            .tag(compact: compact, foreground: included ? .tinta : .pantalla, fill: included ? accent : .clear, border: included ? .clear : .acomodador)
        } else if movie.inCinema {
            Text("En cines").font(.sans(11, .semibold))
                .tag(compact: compact, foreground: accent, fill: .clear, border: accent.opacity(0.6))
        }
    }
}

private extension View {
    func tag(compact: Bool, foreground: Color, fill: Color, border: Color) -> some View {
        lineLimit(1)
            .foregroundStyle(foreground)
            .padding(.horizontal, compact ? 5 : 7)
            .frame(minHeight: 21)
            .background(fill, in: .rect(cornerRadius: 8))
            .overlay { RoundedRectangle(cornerRadius: 8).strokeBorder(border) }
    }
}

struct Synopsis: View {
    let text: String
    @State private var expanded = false
    @Environment(\.accent) private var accent

    var body: some View {
        let long = text.count > 260
        VStack(alignment: .leading, spacing: 4) {
            Text(text)
                .font(.sans(15))
                .lineSpacing(5)
                .foregroundStyle(Color.pantalla.opacity(0.9))
                .lineLimit(long && !expanded ? 4 : nil)
            if long {
                Button(expanded ? "Menos" : "Más") { expanded.toggle() }
                    .font(.sans(15, .medium))
                    .foregroundStyle(accent)
                    .frame(minHeight: 38)
            }
        }
    }
}

/// Atribución obligatoria de TMDB, al final de cada pantalla.
struct TMDBNotice: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 13) {
            Rectangle().fill(Color.borde.opacity(0.6)).frame(height: 1)
            HStack(alignment: .top, spacing: 13) {
                Image("TMDB").resizable().scaledToFit().frame(height: 21).opacity(0.7).accessibilityLabel("TMDB")
                VStack(alignment: .leading, spacing: 4) {
                    Text("Usa TMDB y su API, sin respaldo, certificación ni aprobación de TMDB. Uso personal, no comercial.")
                    HStack(spacing: 13) {
                        Link(destination: Links.privacy) { Text("Privacidad").underline() }
                        Link(destination: Links.terms) { Text("Condiciones").underline() }
                    }
                }
            }
            .font(.sans(11))
            .foregroundStyle(.acomodador)
        }
        .padding(.top, 34)
        .padding(.bottom, 24)
    }
}
