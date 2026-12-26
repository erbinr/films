import FilmsCore
import SwiftUI

/// Filmy con vida, para el sorteo con IA: parpadea, gira los rollos y mira hacia arriba al pensar, y mueve la boca al hablar.
struct Filmy: View {
    enum Mood { case still, idle, thinking, talking }

    let mood: Mood
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let quiet = reduceMotion || mood == .still
        TimelineView(.animation(minimumInterval: 1 / 30, paused: quiet)) { time in
            figure(quiet ? .still : mood, time.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 3600))
        }
        .aspectRatio(1, contentMode: .fit)
        .accessibilityHidden(true)
    }

    private func figure(_ mood: Mood, _ t: Double) -> some View {
        var face = Logo.Face()
        var spin = 0.0
        var nod = 0.0
        switch mood {
        case .still: break
        case .idle: face.eyes = Self.blink(t)
        case .thinking:
            face.gaze = CGSize(width: 2.4 * sin(t * 2.6), height: -2.6)
            face.mouth = CGSize(width: 0.45, height: 0.4)
            spin = t * 225
        case .talking:
            face.eyes = Self.blink(t)
            // Dos ritmos que no coinciden: la boca no se abre dos veces igual.
            let open = abs(sin(t * 10) * 0.7 + sin(t * 6.3) * 0.3)
            face.mouth = CGSize(width: 0.65 + 0.35 * open, height: 0.3 + 0.7 * open)
            spin = t * 120
            nod = 1.5 * sin(t * 7)
        }
        return Logo(left: spin, right: spin, face: face, calm: true).rotationEffect(.degrees(nod))
    }

    /// Un parpadeo rápido cada cuatro segundos.
    private static func blink(_ t: Double) -> Double {
        let at = t.truncatingRemainder(dividingBy: 4.2)
        return at < 0.24 ? abs(at - 0.12) / 0.12 : 1
    }
}

/// Filmy dice una respuesta: las palabras aparecen al ritmo de la boca. El texto ocupa su sitio desde el principio, para que nada salte.
struct FilmySays: View {
    let text: String
    /// Es la última respuesta: las anteriores se quedan quietas.
    let latest: Bool
    @State private var start = Date.now
    @State private var talking = true
    @Environment(\.accent) private var accent
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let speaking = talking && latest && !reduceMotion
        HStack(alignment: .top, spacing: 13) {
            Filmy(mood: speaking ? .talking : latest ? .idle : .still).frame(width: 58)
            VStack(alignment: .leading, spacing: 3) {
                Text("Filmy").font(.sans(14, .medium)).foregroundStyle(accent)
                TimelineView(.animation(minimumInterval: 1 / 20, paused: !speaking)) { time in
                    Text(speaking ? said(time.date.timeIntervalSince(start)) : AttributedString(text))
                        .font(.serifRegular(19)).lineSpacing(3).foregroundStyle(.pantalla)
                }
                .accessibilityElement()
                .accessibilityLabel(text)
            }
            .padding(.top, 3)
            Spacer(minLength: 0)
        }
        .task {
            try? await Task.sleep(for: .seconds(Speech.seconds(text)))
            talking = false
        }
    }

    private func said(_ elapsed: Double) -> AttributedString {
        let cut = Speech.spoken(text, elapsed: elapsed)
        var rest = AttributedString(String(text[cut...]))
        rest.foregroundColor = Color.clear
        return AttributedString(String(text[..<cut])) + rest
    }
}
