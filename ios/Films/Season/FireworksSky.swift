import FilmsCore
import SwiftUI

/// Fin de año: de vez en cuando, una tanda de fuegos artificiales. No recibe toques ni suena; el iPhone vibra con cada estallido.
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
                        for item in show.plan.fireworks where t >= item.launch {
                            FireworkArt(item: item, size: size).draw(at: t - item.launch, context)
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
                let start = Date.now
                show = (plan, start)
                for item in plan.fireworks {
                    try? await Task.sleep(for: .seconds(max(0, item.bang - Date.now.timeIntervalSince(start))))
                    if Task.isCancelled { return }
                    // Si algo tapa los fuegos o la app no está delante, no vibra.
                    if Haptics.screenIsClear { Haptics.burst(power: item.power, crackles: item.kind == .crackle) }
                }
                try? await Task.sleep(for: .seconds(max(0, plan.duration - Date.now.timeIntervalSince(start))))
                show = nil
            }
        }
    }
}

/// Un cohete y su estallido. Las chispas se pintan juntas por brillo: así son unos pocos trazos y no cientos.
private struct FireworkArt {
    let item: Firework
    let size: CGSize

    private static let steps = 5
    private static let levels = 4
    private static let ember = RGB(0xFF7A30)
    private static let white = RGB(0xFFFAEE)

    func draw(at t: Double, _ context: GraphicsContext) {
        if t < Firework.rise { rocket(t, context) } else { burst(t - Firework.rise, context) }
    }

    // MARK: Subida

    /// Sube frenando, algo inclinado, y va soltando brasas.
    private func rocket(_ t: Double, _ base: GraphicsContext) {
        var context = base
        context.blendMode = .plusLighter
        var head = climb(t)
        for step in 1...Self.steps {
            let tail = climb(max(0, t - 0.14 * Double(step) / Double(Self.steps)))
            let share = 1 - Double(step - 1) / Double(Self.steps)
            var path = Path()
            path.move(to: head)
            path.addLine(to: tail)
            let color = Self.ember.mixed(Self.white, share).color(0.9 * share * share)
            context.stroke(path, with: .color(color), style: StrokeStyle(lineWidth: 2.2 * share, lineCap: .round))
            head = tail
        }
        let last = Int(t / 0.02)
        for index in max(0, last - 22)...last {
            let born = Double(index) * 0.02
            let age = t - born
            let from = climb(born)
            let alpha = 0.75 * max(0, 1 - age / 0.46) * Firework.flicker(Double(index), Double(last))
            let drift = (Firework.flicker(Double(index), 1) - 0.5) * 30 * age
            let spot = CGRect(x: from.x + drift - 0.7, y: from.y + 50 * age * age - 0.7, width: 1.4, height: 1.4)
            context.fill(Path(spot), with: .color(Self.ember.mixed(Self.white, 0.35).color(alpha)))
        }
    }

    private func climb(_ at: Double) -> CGPoint {
        let left = 1 - at / Firework.rise
        let climbed = 1 - left * left
        let x = (item.from + (item.x - item.from) * climbed) * size.width + sin(at * 23) * 1.2
        return CGPoint(x: x, y: size.height + (item.y - 1) * size.height * climbed)
    }

    // MARK: Estallido

    private func burst(_ age: Double, _ base: GraphicsContext) {
        let style = item.kind.style
        let life = style.life.upperBound
        guard age < life else { return }
        let unit = min(size.width, size.height, 640)
        let center = CGPoint(x: item.x * size.width, y: item.y * size.height)
        let color = RGB(item.color)
        let core = RGB(item.core)
        let reach = item.power / style.drag * unit
        var context = base

        // Humo oscuro detrás: también hace que se distingan sobre una portada clara.
        let smoke = 0.42 * min(1, age / 0.18) * (1 - age / life)
        glow(context, CGPoint(x: center.x, y: center.y + age * unit * 0.03), reach * 1.25, RGB(0x0C0C0E), smoke)
        context.blendMode = .plusLighter
        if age < 0.45 {
            let left = 1 - age / 0.45
            glow(context, center, reach * 1.5, color, 0.36 * left * left)
        }
        if age < 0.12 { glow(context, center, unit * 0.09, Self.white, 1 - age / 0.12) }

        var groups = [[[CGPoint]]](repeating: [], count: Self.levels * 2)
        var crackles: [CGPoint] = []
        let beat = (age * 20).rounded(.down)
        for (index, spark) in item.sparks.enumerated() where age < spark.life {
            let left = 1 - age / spark.life
            let crackling = item.kind == .crackle && !spark.heart && left < 0.5
            let twinkle = left < 0.4 ? 0.45 + 0.55 * Firework.flicker(Double(index), beat) : 1
            let bright = min(1, left * 1.7) * twinkle * (crackling ? 0.45 : 1)
            let points = (0...Self.steps).map { step -> CGPoint in
                let offset = spark.offset(max(0, age - style.trail * Double(step) / Double(Self.steps)), style)
                return CGPoint(x: center.x + offset.x * unit, y: center.y + offset.y * unit)
            }
            let level = min(Self.levels - 1, Int(bright * Double(Self.levels)))
            groups[(spark.heart ? Self.levels : 0) + level].append(points)
            if crackling, Firework.flicker(Double(index), beat + 0.5) > 0.7 { crackles.append(points[0]) }
        }

        // Nacen casi blancas, toman su color y se apagan en brasa.
        let heat = 1 - age / 0.28
        let cooling = (age / life - 0.55) * 1.4
        for (group, sparks) in groups.enumerated() where !sparks.isEmpty {
            let tone = group >= Self.levels ? core : color
            let body = heat > 0 ? tone.mixed(Self.white, heat) : tone.mixed(Self.ember, cooling)
            let bright = Double(group % Self.levels + 1) / Double(Self.levels)
            trails(sparks, body, bright, context)
            dots(sparks.map { $0[0] }, radius: 0.7 + 0.5 * bright, tone.mixed(Self.white, 0.7).color(bright), context)
        }
        dots(crackles, radius: 1.7, Self.white.color(1), context)
    }

    /// Estelas que se afinan y se apagan hacia atrás, con un halo en la punta.
    private func trails(_ sparks: [[CGPoint]], _ body: RGB, _ bright: Double, _ context: GraphicsContext) {
        for step in 0..<Self.steps {
            let share = 1 - Double(step) / Double(Self.steps)
            var path = Path()
            for points in sparks {
                path.move(to: points[step])
                path.addLine(to: points[step + 1])
            }
            if step < 2 {
                context.stroke(path, with: .color(body.color(0.16 * bright * share)), style: StrokeStyle(lineWidth: 6, lineCap: .round))
            }
            let width = (0.8 + 1.1 * bright) * (0.4 + 0.6 * share)
            context.stroke(path, with: .color(body.color(bright * pow(share, 1.6))), style: StrokeStyle(lineWidth: width, lineCap: .round))
        }
    }

    private func dots(_ points: [CGPoint], radius: Double, _ color: Color, _ context: GraphicsContext) {
        guard !points.isEmpty else { return }
        var path = Path()
        for point in points { path.addEllipse(in: CGRect(x: point.x - radius, y: point.y - radius, width: radius * 2, height: radius * 2)) }
        context.fill(path, with: .color(color))
    }

    private func glow(_ context: GraphicsContext, _ center: CGPoint, _ radius: Double, _ color: RGB, _ alpha: Double) {
        let gradient = Gradient(stops: [
            .init(color: color.color(alpha), location: 0),
            .init(color: color.color(alpha * 0.45), location: 0.45),
            .init(color: color.color(0), location: 1),
        ])
        let circle = Path(ellipseIn: CGRect(x: center.x - radius, y: center.y - radius, width: radius * 2, height: radius * 2))
        context.fill(circle, with: .radialGradient(gradient, center: center, startRadius: 0, endRadius: radius))
    }
}

private struct RGB {
    let red: Double, green: Double, blue: Double

    init(_ hex: UInt32) {
        self.init(red: Double(hex >> 16 & 0xFF) / 255, green: Double(hex >> 8 & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }

    private init(red: Double, green: Double, blue: Double) {
        self.red = red
        self.green = green
        self.blue = blue
    }

    func mixed(_ other: RGB, _ share: Double) -> RGB {
        let amount = min(1, max(0, share))
        return RGB(red: red + (other.red - red) * amount, green: green + (other.green - green) * amount, blue: blue + (other.blue - blue) * amount)
    }

    func color(_ alpha: Double) -> Color { Color(red: red, green: green, blue: blue).opacity(alpha) }
}
