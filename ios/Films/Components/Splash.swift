import CoreHaptics
import SwiftUI

/// Arranque: Filmy se pone en marcha como un proyector de verdad (los rollos giran, todo tiembla y el iPhone vibra),
/// aparece el nombre y se va en cuanto hay catálogo (entre 0,9 y 1,6 s).
struct SplashView: View {
    let ready: Bool
    let done: () -> Void
    @State private var start = Date.now
    @State private var motor: (any CHHapticPatternPlayer)?
    @State private var word = false
    @State private var leaving = false
    @State private var minimumPassed = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        VStack(spacing: 17) {
            TimelineView(.animation(paused: reduceMotion)) { time in
                projector(reduceMotion ? 0 : max(0, time.date.timeIntervalSince(start)))
            }
            .frame(width: 119, height: 119)
            Text("Films").font(.display(32)).foregroundStyle(.pantalla).opacity(word ? 1 : 0)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.sala.ignoresSafeArea())
        .opacity(leaving ? 0 : 1)
        .accessibilityElement()
        .accessibilityLabel("Abriendo Films")
        .task {
            withAnimation(.easeOut(duration: 0.45).delay(0.4)) { word = true }
            try? await Task.sleep(for: .seconds(0.9))
            minimumPassed = true
            if ready { leave() }
            try? await Task.sleep(for: .seconds(0.7))
            leave()
        }
        // Al abrir, la app tarda un instante en estar activa; antes de eso iOS no deja vibrar.
        .onChange(of: scenePhase, initial: true) {
            if scenePhase == .active, motor == nil, !leaving, !reduceMotion { motor = Haptics.projector() }
        }
        .onChange(of: ready) { if ready && minimumPassed { leave() } }
    }

    private func projector(_ t: Double) -> some View {
        // Cogen velocidad en medio segundo y siguen; un rollo va algo más despacio que el otro.
        let turned = 440 * (t - 0.3 * (1 - exp(-t / 0.3)))
        let shake = min(1, t / 0.3)
        let x = 0.7 * sin(t * 97) + 0.3 * sin(t * 61)
        let y = 0.8 * sin(t * 118) + 0.4 * sin(t * 73)
        return Logo(left: turned, right: turned * 0.86)
            .rotationEffect(.degrees(0.4 * shake * sin(t * 83)))
            .offset(x: x * shake, y: y * shake)
    }

    private func leave() {
        guard !leaving else { return }
        try? motor?.stop(atTime: CHHapticTimeImmediate)
        withAnimation(.easeIn(duration: 0.35)) { leaving = true } completion: { done() }
    }
}
