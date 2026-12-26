import FilmsCore
import SwiftUI

/// Fin de año: de vez en cuando, una tanda de fuegos artificiales. No recibe toques ni suena.
struct FireworksSky: View {
    /// Empieza enseguida (pruebas).
    let soon: Bool
    @State private var show: (plan: FireworkShow, start: Date)?

    var body: some View {
        ZStack {
            if let show {
                TimelineView(.animation) { time in
                    Canvas { context, size in
                        let t = time.date.timeIntervalSince(show.start)
                        context.blendMode = .plusLighter
                        for item in show.plan.fireworks where t >= item.launch {
                            Self.draw(item, at: t - item.launch, in: size, context)
                        }
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .allowsHitTesting(false)
        .task {
            while !Task.isCancelled {
                let plan = FireworkShow.random()
                try? await Task.sleep(for: .seconds(soon ? 1 : plan.gap))
                if Task.isCancelled { return }
                show = (plan, .now)
                try? await Task.sleep(for: .seconds(plan.duration))
                show = nil
            }
        }
    }

    private static func draw(_ item: Firework, at t: Double, in size: CGSize, _ context: GraphicsContext) {
        let unit = min(size.width, size.height, 640)
        let x = item.x * size.width
        let y = item.y * size.height

        if t < Firework.rise {
            // Sube frenando y deja una estela.
            trail(context, t: t, length: 0.16, width: 2, color: Color(hex: 0xF2C96B), alpha: 0.9) { at in
                let left = 1 - at / Firework.rise
                return CGPoint(x: x, y: size.height + (y - size.height) * (1 - left * left))
            }
            return
        }

        let age = t - Firework.rise
        let color = Color(hex: item.color)
        let core = Color(hex: item.core)
        if age < 0.25 {
            let glow = unit * 0.22
            var flash = context
            flash.opacity = 0.55 * (1 - age / 0.25)
            flash.fill(Path(ellipseIn: CGRect(x: x - glow, y: y - glow, width: glow * 2, height: glow * 2)),
                       with: .radialGradient(Gradient(colors: [color, color.opacity(0)]), center: CGPoint(x: x, y: y), startRadius: 0, endRadius: glow))
        }
        for (index, spark) in item.sparks.enumerated() where age < spark.life {
            let left = 1 - age / spark.life
            // Al final titilan antes de apagarse.
            let twinkle = left < 0.4 ? 0.55 + 0.45 * sin(age * 40 + Double(index) * 1.7) : 1
            trail(context, t: age, length: 0.3, width: 0.9 + 1.5 * left, color: index % 3 == 0 ? core : color, alpha: min(1, left * 1.6) * twinkle) { at in
                let offset = spark.offset(at)
                return CGPoint(x: x + offset.x * unit, y: y + offset.y * unit)
            }
        }
    }

    /// Estela que se afina y se apaga hacia atrás: tramos cortos desde `t` hasta `length` segundos antes.
    private static func trail(_ context: GraphicsContext, t: Double, length: Double, width: Double, color: Color, alpha: Double, at place: (Double) -> CGPoint) {
        let steps = 5
        var head = place(t)
        for step in 1...steps {
            let tail = place(max(0, t - length * Double(step) / Double(steps)))
            let share = 1 - Double(step - 1) / Double(steps)
            var path = Path()
            path.move(to: head)
            path.addLine(to: tail)
            context.stroke(path, with: .color(color.opacity(alpha * share * share)), style: StrokeStyle(lineWidth: width * (0.35 + 0.65 * share), lineCap: .round))
            head = tail
        }
    }
}
