import AVFoundation
import FilmsCore
import SwiftUI

/// Nieve y, de vez en cuando, Santa o fuegos artificiales, por encima de las pestañas. Con «Reducir movimiento» no aparecen.
struct SeasonLayer: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(Settings.self) private var settings

    var body: some View {
        // `-temporada NO` lo quita todo; `-temporada trineo` y `-temporada fuegos` los hacen salir enseguida (pruebas).
        let forced = UserDefaults.standard.string(forKey: "temporada")
        let soon = forced == "trineo" || forced == "fuegos"
        let today = Format.today()
        let show: Season.Show? = forced == "trineo" ? .santa : forced == "fuegos" ? .fireworks : Season.show(today)
        if !reduceMotion, forced != "NO", soon || Season.snows(today) {
            ZStack {
                Snowfall()
                if show == .santa, settings.santa { SleighLane(soon: soon) }
                if show == .fireworks, settings.fireworks { FireworksSky(soon: soon) }
            }
            .ignoresSafeArea()
            .accessibilityHidden(true)
        }
    }
}

/// Copos finos que caen y un ventisquero en el borde de abajo que crece despacio mientras la app está abierta.
private struct Snowfall: View {
    private struct Flake {
        let x = Double.random(in: 0...1), size = Double.random(in: 2...5), duration = Double.random(in: 7...15)
        let phase = Double.random(in: 0...1), sway = Double.random(in: 4...14), opacity = Double.random(in: 0.35...0.8)
    }

    @State private var flakes = (0..<18).map { _ in Flake() }
    @State private var start = Date.now

    var body: some View {
        TimelineView(.animation(minimumInterval: 1 / 30)) { time in
            Canvas { context, size in
                let t = time.date.timeIntervalSince(start)
                for flake in flakes {
                    let share = (t / flake.duration + flake.phase).truncatingRemainder(dividingBy: 1)
                    let x = flake.x * size.width + sin(share * .pi * 4) * flake.sway
                    context.fill(Path(ellipseIn: CGRect(x: x, y: share * (size.height + 10) - 5, width: flake.size, height: flake.size)),
                                 with: .color(Color(hex: 0xF4EFE6).opacity(flake.opacity)))
                }
                let height = 3 + min(1, t / 90) * 8
                var drift = Path()
                drift.move(to: CGPoint(x: 0, y: size.height))
                for step in 0...60 {
                    let x = size.width * Double(step) / 60
                    drift.addLine(to: CGPoint(x: x, y: size.height - height * (0.72 + 0.18 * sin(x / 21) + 0.1 * sin(x / 9 + 2))))
                }
                drift.addLine(to: CGPoint(x: size.width, y: size.height))
                context.fill(drift, with: .color(Color(hex: 0xF4EFE6).opacity(0.92)))
            }
        }
        .allowsHitTesting(false)
    }
}

/// De vez en cuando cruza Santa. Solo el trineo recibe toques; el resto de la pantalla sigue funcionando por debajo.
private struct SleighLane: View {
    let soon: Bool
    @State private var pass: (plan: SleighPass, start: Date)?
    @State private var laughing = false

    var body: some View {
        GeometryReader { screen in
            if let pass {
                let width = min(300, max(200, screen.size.width * 0.58))
                TimelineView(.animation) { time in
                    // La posición se calcula en cada cuadro para que los toques acierten donde se ve.
                    let t = time.date.timeIntervalSince(pass.start)
                    let travelled = (screen.size.width + width) * t / pass.plan.duration
                    let swing = sin(t * .pi / 1.8)
                    SleighArt(time: t)
                        .frame(width: width, height: width * 80 / 300)
                        .scaleEffect(x: pass.plan.toRight ? 1 : -1)
                        .rotationEffect(.degrees(swing * 1.2))
                        .shadow(color: .black.opacity(0.35), radius: 5, y: 4)
                        .contentShape(.rect)
                        .onTapGesture(perform: laugh)
                        .overlay(alignment: .top) {
                            if laughing {
                                Text("¡Ho, ho, ho!").font(.sans(15, .semibold)).foregroundStyle(Color(hex: 0xA3202A)).fixedSize()
                                    .padding(.horizontal, 13).padding(.vertical, 5)
                                    .background(Color(hex: 0xF4EFE6), in: .capsule)
                                    .offset(y: -34)
                                    .transition(.scale(scale: 0.8).combined(with: .opacity))
                            }
                        }
                        .offset(x: pass.plan.toRight ? travelled - width : screen.size.width - travelled, y: screen.size.height * pass.plan.top + swing * 5)
                }
            }
        }
        .task {
            while !Task.isCancelled {
                let plan = SleighPass.random()
                try? await Task.sleep(for: .seconds(soon ? 1 : plan.gap))
                if Task.isCancelled { return }
                pass = (plan, .now)
                try? await Task.sleep(for: .seconds(plan.duration))
                pass = nil
                laughing = false
            }
        }
    }

    private func laugh() {
        Laugh.play()
        withAnimation(.snappy(duration: 0.25)) { laughing = true }
        Task {
            try? await Task.sleep(for: .seconds(1.6))
            withAnimation(.easeOut(duration: 0.2)) { laughing = false }
        }
    }
}

private enum Laugh {
    private static let player = try? AVAudioPlayer(data: HoHoHo.wav())

    static func play() {
        // Con el iPhone en silencio, no suena; y no corta la música.
        try? AVAudioSession.sharedInstance().setCategory(.ambient)
        player?.currentTime = 0
        player?.play()
    }
}
