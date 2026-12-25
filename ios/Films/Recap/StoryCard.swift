import FilmsCore
import SwiftUI

/// Una tarjeta del recuento, de 288 × 512. La misma vista se ve en pantalla y sale en la foto y el video.
struct StoryCard: View {
    static let size = CGSize(width: 288, height: 512)
    let story: Story
    let tone: Int
    /// En pantalla caen las cotufas; en el video las dibuja el propio video.
    var live = false

    var body: some View {
        ZStack {
            StoryBackdrop(tone: tone)
            if live, case .total = story { Popcorn() }
            StoryFace(story: story)
        }
        .frame(width: Self.size.width, height: Self.size.height)
    }
}

struct StoryBackdrop: View {
    let tone: Int
    private static let tones: [(UInt32, UnitPoint)] = [
        (0x5A4322, UnitPoint(x: 0.2, y: 0)), (0x3D2B2A, UnitPoint(x: 0.8, y: 0)), (0x3E3022, .top), (0x2F3A30, .bottom),
        (0x2C3242, .bottomLeading), (0x3E2934, UnitPoint(x: 0.85, y: 1)), (0x543D20, .top),
    ]

    var body: some View {
        let (color, center) = Self.tones[tone % Self.tones.count]
        Color.sala.overlay { RadialGradient(colors: [Color(hex: color), .clear], center: center, startRadius: 0, endRadius: 370) }
    }
}

struct PopcornShape: View {
    var body: some View {
        Canvas { context, size in
            context.scaleBy(x: size.width / 32, y: size.width / 32)
            for (x, y, r, color) in [(11.0, 14.0, 7.0, 0xF7EDD6 as UInt32), (20, 13, 6.5, 0xFFF5DF), (15, 9, 6, 0xF1E1BC), (16, 20, 6.5, 0xE9CF96)] {
                context.fill(Path(ellipseIn: CGRect(x: x - r, y: y - r, width: 2 * r, height: 2 * r)), with: .color(Color(hex: color)))
            }
            context.stroke(Path(svg: "M12 16c2 2 5 2 7 0"), with: .color(Color(hex: 0xC89D54)), style: StrokeStyle(lineWidth: 1.6, lineCap: .round))
        }
    }
}

/// Dónde cae cada cotufa. Fijo, para que la pantalla y el video coincidan.
nonisolated struct Kernel: Sendable {
    let x: Double, size: Double, duration: Double, phase: Double, opacity: Double

    static let all: [Kernel] = {
        var seed = 20_260_719
        func next() -> Double {
            seed = seed * 16_807 % 2_147_483_647
            return Double(seed - 1) / 2_147_483_646
        }
        return (0..<16).map { _ in
            Kernel(x: 0.04 + next() * 0.88, size: 16 + next() * 14, duration: 5.5 + next() * 5, phase: next(), opacity: 0.14 + next() * 0.2)
        }
    }()

    /// Posición (en puntos de la tarjeta) y giro en el segundo `t`.
    func at(_ t: Double, in size: CGSize) -> (x: Double, y: Double, turn: Double) {
        let share = (t / duration + phase).truncatingRemainder(dividingBy: 1)
        return (x * size.width + sin(share * .pi * 2) * 9, share * (size.height + 64) - 32, share * 2 * .pi)
    }
}

private struct Popcorn: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        TimelineView(.animation(minimumInterval: 1 / 30, paused: reduceMotion)) { time in
            let t = time.date.timeIntervalSinceReferenceDate
            ZStack {
                ForEach(Array(Kernel.all.enumerated()), id: \.offset) { _, kernel in
                    let spot = kernel.at(t, in: StoryCard.size)
                    PopcornShape().frame(width: kernel.size, height: kernel.size).rotationEffect(.radians(spot.turn)).opacity(kernel.opacity)
                        .position(x: spot.x, y: spot.y)
                }
            }
        }
        .accessibilityHidden(true)
    }
}

/// El texto y las portadas de la tarjeta, sin fondo.
struct StoryFace: View {
    let story: Story
    @Environment(\.accent) private var accent

    var body: some View {
        VStack(alignment: .leading, spacing: 0) { content }
            .padding(21)
            .frame(width: StoryCard.size.width, height: StoryCard.size.height, alignment: .topLeading)
            // La tarjeta es un cartel de medidas fijas: no crece con el tamaño de letra del sistema.
            .dynamicTypeSize(.large)
            .accessibilityElement(children: .combine)
    }

    @ViewBuilder private var content: some View {
        switch story {
        case .total(let eyebrow, let movies, let home, let cinema):
            lead(eyebrow)
            Spacer()
            giant(String(movies))
            headline(movies == 1 ? "película" : "películas")
            HStack(spacing: 9) {
                counter("En casa", "house", home)
                counter("En el cine", "ticket", cinema)
            }
            .padding(.top, 21)
        case .hours(let eyebrow, let hours, let note, let equivalence):
            lead(eyebrow)
            Spacer()
            giant(String(hours))
            headline(hours == 1 ? "hora de cine" : "horas de cine")
            Text(note).font(.sans(13)).foregroundStyle(.acomodador).padding(.top, 5)
            Text(equivalence).font(.serifRegular(19)).foregroundStyle(.pantalla).lineSpacing(2).padding(.top, 21)
        case .top(let eyebrow, let items):
            lead(eyebrow)
            headline(items.count == 1 ? "La mejor película" : "Top \(items.count) películas").padding(.top, 4).padding(.bottom, 15)
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 11), GridItem(.flexible())], spacing: 11) {
                ForEach(Array(items.enumerated()), id: \.offset) { at, item in
                    Poster(url: item.poster, title: item.title)
                        .overlay(alignment: .bottomTrailing) {
                            Text(item.detail).font(.display(at == 0 ? 25 : 19)).monospacedDigit().foregroundStyle(at == 0 ? .tinta : accent)
                                .padding(.horizontal, 9).padding(.vertical, 2)
                                .background(at == 0 ? accent : Color.sala.opacity(0.9), in: .rect(cornerRadius: 9))
                                .padding(6)
                        }
                }
            }
        case .favorites(let eyebrow, let genre, let director, let posters):
            lead(eyebrow)
            Spacer()
            if let genre { favorite("Género", genre) }
            if let director { favorite("Dirección", director).padding(.top, 25) }
            if !posters.isEmpty {
                HStack(spacing: 7) { ForEach(posters, id: \.self) { Poster(url: $0.poster, title: $0.title).frame(width: 66) } }.padding(.top, 13)
            }
        case .months(let title, let views, let top):
            let total = views.reduce(0, +)
            headline(title)
            Text(total == 1 ? "1 visionado en el año" : "\(total) visionados en el año").font(.sans(13)).monospacedDigit().foregroundStyle(.acomodador).padding(.top, 5)
            Spacer()
            HStack(alignment: .bottom, spacing: 5) {
                ForEach(Array(views.enumerated()), id: \.offset) { month, count in
                    VStack(spacing: 4) {
                        Text(count > 0 ? String(count) : " ").font(.sans(11, .semibold)).monospacedDigit().foregroundStyle(month == top ? accent : .pantalla)
                        RoundedRectangle(cornerRadius: 4).fill(accent.opacity(month == top ? 1 : 0.5))
                            .frame(height: count == 0 ? 2 : max(9, 215 * Double(count) / Double(max(1, views.max() ?? 1))))
                        Text(["E", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"][month]).font(.sans(11)).foregroundStyle(month == top ? accent : .acomodador)
                    }
                    .frame(maxWidth: .infinity)
                }
            }
        case .ends(let eyebrow, let first, let last):
            lead(eyebrow)
            Spacer()
            end(first, leading: true)
            if let last { end(last, leading: false).padding(.top, 21) }
            Spacer()
        case .summary(let summary):
            face(summary)
        }
    }

    private func face(_ summary: StorySummary) -> some View {
        VStack(alignment: .leading, spacing: 15) {
            HStack(spacing: 7) {
                Logo().frame(width: 30)
                Text("Films").font(.display(19)).foregroundStyle(.pantalla)
                Spacer()
                Text(String(summary.year)).font(.display(19)).foregroundStyle(accent)
            }
            HStack(alignment: .firstTextBaseline, spacing: 17) {
                figure(String(summary.movies), summary.movies == 1 ? "película" : "películas")
                figure("\(summary.hours) h", "de cine")
            }
            if !summary.top.isEmpty {
                HStack(spacing: 7) { ForEach(summary.top, id: \.self) { Poster(url: $0.poster, title: $0.title) } }
            }
            VStack(alignment: .leading, spacing: 9) {
                fact("En casa", String(summary.homeMovies))
                fact("En el cine", String(summary.cinemaMovies))
                if let genre = summary.genre { fact("Género", genre.name) }
                if let director = summary.director { fact("Dirección", director.name) }
                if let month = summary.month { fact("Mes con más cine", month) }
                if let first = summary.first { fact("Primera", first.title) }
                if let last = summary.last { fact("Última", last.title) }
            }
        }
    }

    private func lead(_ text: String) -> some View { Text(text).font(.sans(15)).foregroundStyle(.acomodador) }
    private func headline(_ text: String) -> some View { Text(text).font(.display(27)).foregroundStyle(.pantalla).fixedSize(horizontal: false, vertical: true) }
    private func giant(_ text: String) -> some View {
        Text(text).font(.display(104)).monospacedDigit().foregroundStyle(accent).lineLimit(1).minimumScaleFactor(0.6).frame(height: 96)
    }

    private func counter(_ label: String, _ icon: String, _ value: Int) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Label(label, systemImage: icon).font(.sans(13)).foregroundStyle(.acomodador)
            Text(String(value)).font(.display(28)).monospacedDigit().foregroundStyle(.pantalla)
        }
        .padding(13)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.sala.opacity(0.6), in: .rect(cornerRadius: 16))
    }

    private func favorite(_ label: String, _ row: WrappedFavorite) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(label).font(.sans(13)).foregroundStyle(.acomodador)
            Text(row.name).font(.display(30)).foregroundStyle(accent).lineLimit(2).minimumScaleFactor(0.7)
            Text((row.movies == 1 ? "1 película" : "\(row.movies) películas") + (row.average.map { ", \(Format.rating($0)) de media" } ?? ""))
                .font(.sans(13)).monospacedDigit().foregroundStyle(.pantalla)
        }
    }

    private func end(_ item: StoryPoster, leading: Bool) -> some View {
        let text = VStack(alignment: leading ? .leading : .trailing, spacing: 5) {
            Text(item.title).font(.display(21)).foregroundStyle(.pantalla).lineLimit(4).minimumScaleFactor(0.8)
            Text(item.detail).font(.sans(14)).foregroundStyle(accent)
        }
        .multilineTextAlignment(leading ? .leading : .trailing)
        .frame(maxWidth: .infinity, alignment: leading ? .leading : .trailing)
        let poster = Poster(url: item.poster, title: item.title).frame(width: 115)
        return HStack(spacing: 13) { if leading { poster; text } else { text; poster } }
    }

    private func figure(_ value: String, _ label: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 5) {
            Text(value).font(.display(36)).monospacedDigit().foregroundStyle(accent)
            Text(label).font(.sans(13)).foregroundStyle(.acomodador)
        }
        .lineLimit(1)
        .minimumScaleFactor(0.7)
    }

    private func fact(_ label: String, _ value: String) -> some View {
        HStack(alignment: .firstTextBaseline) {
            Text(label).font(.sans(13)).foregroundStyle(.acomodador)
            Spacer(minLength: 13)
            Text(value).font(.serif(14)).foregroundStyle(.pantalla).lineLimit(1)
        }
    }
}
