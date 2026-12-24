import FilmsCore
import SwiftUI

nonisolated extension Path {
    /// El mismo dibujo que en la web, a partir de su `d` de SVG.
    init(svg data: String) {
        self.init()
        func point(_ p: SVGPath.Point) -> CGPoint { CGPoint(x: p.x, y: p.y) }
        for step in SVGPath.parse(data) {
            switch step {
            case .move(let p): move(to: point(p))
            case .line(let p): addLine(to: point(p))
            case .quad(let p, let control): addQuadCurve(to: point(p), control: point(control))
            case .cubic(let p, let a, let b): addCurve(to: point(p), control1: point(a), control2: point(b))
            case .close: closeSubpath()
            }
        }
    }
}

/// Santa, el trineo y dos renos al galope, en un lienzo de 300 × 80.
struct SleighArt: View {
    let time: Double

    private struct Piece {
        let path: Path
        let color: Color
        var line: CGFloat?

        init(_ path: Path, _ color: UInt32, line: CGFloat? = nil) {
            self.path = path
            self.color = Color(hex: color)
            self.line = line
        }

        init(_ data: String, _ color: UInt32, line: CGFloat? = nil) { self.init(Path(svg: data), color, line: line) }

        static func oval(_ x: Double, _ y: Double, _ rx: Double, _ ry: Double, _ color: UInt32) -> Piece {
            Piece(Path(ellipseIn: CGRect(x: x - rx, y: y - ry, width: 2 * rx, height: 2 * ry)), color)
        }

        func draw(_ context: GraphicsContext) {
            if let line {
                context.stroke(path, with: .color(color), style: StrokeStyle(lineWidth: line, lineCap: .round))
            } else {
                context.fill(path, with: .color(color))
            }
        }
    }

    private static let reins = [
        Piece("M104 50 Q140 58 168 44 M168 44 Q200 56 236 44", 0x5A3A22, line: 1.6),
        Piece("M90 33 Q150 22 176 41 M90 33 Q190 16 244 41", 0xE0B866, line: 1),
    ]

    private static let deer = [
        Piece("M6 44 q-5 -3 -4 -8 q4 2 6 4z", 0xF4EFE6),
        .oval(27, 47, 21, 9, 0x8B5A34),
        .oval(27, 51, 14, 4, 0xA67A4F),
        Piece("M40 42 q6 -6 9 -15 l7 3 q-3 9 -9 16z", 0x8B5A34),
        Piece(Path(ellipseIn: CGRect(x: -8.5, y: -5, width: 17, height: 10)).applying(CGAffineTransform(translationX: 56, y: 27).rotated(by: 12 * .pi / 180)), 0x8B5A34),
        .oval(64, 29.5, 2, 2, 0x2A1B12),
        .oval(55, 25, 1.1, 1.1, 0x1A120C),
        Piece("M50 23 l-5 -4 l5 1z", 0x6F4526),
        Piece("M52 22 q-2 -8 -8 -11 M48 16 l-5 -1 M52 22 q1 -9 7 -13 M56 13 l4 -3", 0xE3CDA6, line: 1.8),
        Piece("M44 41 q4 3 9 1", 0xC2392F, line: 2.2),
        .oval(48, 43, 1.4, 1.4, 0xE0B866),
    ]

    private static let sleigh = [
        Piece("M14 34 q-4 -16 10 -20 q10 -2 14 6 q4 10 -2 16z", 0x3F6B3A),
        Piece("M22 14 q3 -5 8 -2", 0xE0B866, line: 2),
        Piece("M50 46 q-2 -20 8 -26 q10 -4 18 2 q6 8 4 24z", 0xC2262E),
        Piece("M50 38 h30 v4 h-30z", 0x1D1410),
        Piece("M62 37.5 h6 v5 h-6z", 0xE0B866),
        Piece("M74 27 q10 2 16 6", 0xC2262E, line: 6),
        .oval(91, 33.5, 3.2, 3.2, 0x1D1410),
        .oval(67, 14, 7, 7, 0xF2C9A5),
        Piece("M59 16 q0 14 9 15 q9 -1 8 -15 q-3 4 -8 4 q-6 0 -9 -4z", 0xF4EFE6),
        .oval(70, 12.5, 1, 1, 0x1D1410),
        Piece("M60 9 q2 -9 10 -8 q-10 -3 -18 6z", 0xC2262E),
        Piece("M59 6 q4 -6 14 -2 l-2 4 q-6 -2 -12 0z", 0xC2262E),
        .oval(51, 8, 2.8, 2.8, 0xF4EFE6),
        Piece(Path(roundedRect: CGRect(x: 58, y: 7.5, width: 17, height: 4), cornerRadius: 2), 0xF4EFE6),
        Piece("M8 52 Q6 30 20 28 Q30 28 36 38 L42 44 L96 44 Q106 44 104 54 L100 62 Q96 67 86 67 L24 67 Q10 67 8 52z", 0xA3202A),
        Piece("M8 52 Q6 30 20 28 Q30 28 36 38 L42 44 L96 44 Q106 44 104 54 L100 62 Q96 67 86 67 L24 67 Q10 67 8 52z", 0xE0B866, line: 1.6),
        Piece("M24 56 q14 -6 28 0 t28 0", 0xE0B866, line: 1.2),
        Piece("M28 67 v8 M84 67 v8", 0xE0B866, line: 2),
        Piece("M4 75 H100 Q114 75 113 65 Q112 60 107 61", 0xE0B866, line: 2.6),
    ]

    private static let thigh = Piece("M0 0 L0.6 9", 0x6F4526, line: 3.2)
    private static let shin = [Piece("M0 0 L0 9", 0x6F4526, line: 2.4), Piece("M-1.4 9.2 h3", 0x2A1B12, line: 2.2)]

    var body: some View {
        Canvas { canvas, size in
            var context = canvas
            context.scaleBy(x: size.width / 300, y: size.width / 300)
            Self.reins.forEach { $0.draw(context) }
            reindeer(context, x: 122, lag: 0)
            reindeer(context, x: 190, lag: -0.12)
            Self.sleigh.forEach { $0.draw(context) }
        }
    }

    private func reindeer(_ base: GraphicsContext, x: Double, lag: Double) {
        var context = base
        context.translateBy(x: x, y: 0)
        // Las patas del otro lado, más oscuras.
        var far = context
        far.opacity = 0.7
        leg(far, 13, phase: lag - 0.3, front: false)
        leg(far, 41, phase: lag - 0.08, front: true)
        var body = context
        body.translateBy(x: 0, y: -1.25 * (1 - cos(2 * .pi * stride(lag))))
        Self.deer.forEach { $0.draw(body) }
        leg(context, 15, phase: lag - 0.22, front: false)
        leg(context, 43, phase: lag, front: true)
    }

    /// Punto del galope, de 0 a 1.
    private func stride(_ phase: Double) -> Double {
        let share = ((time - phase) / 0.48).truncatingRemainder(dividingBy: 1)
        return share < 0 ? share + 1 : share
    }

    private func leg(_ base: GraphicsContext, _ x: Double, phase: Double, front: Bool) {
        let at = stride(phase)
        func angle(_ keys: [(Double, Double)]) -> Angle {
            let next = keys.firstIndex { $0.0 >= at } ?? keys.count - 1
            let (a, b) = (keys[max(0, next - 1)], keys[next])
            return .degrees(b.0 == a.0 ? b.1 : a.1 + (b.1 - a.1) * (at - a.0) / (b.0 - a.0))
        }
        var context = base
        context.translateBy(x: x, y: 52)
        context.rotate(by: angle(front ? [(0, -48), (0.45, 28), (0.7, 18), (1, -48)] : [(0, -22), (0.45, 42), (0.75, 10), (1, -22)]))
        Self.thigh.draw(context)
        context.translateBy(x: 0.6, y: 9)
        context.rotate(by: angle(front ? [(0, -10), (0.45, 0), (0.7, 80), (1, -10)] : [(0, -30), (0.45, -12), (0.75, -70), (1, -30)]))
        Self.shin.forEach { $0.draw(context) }
    }
}
