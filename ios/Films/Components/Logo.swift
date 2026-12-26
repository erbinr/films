import FilmsCore
import SwiftUI

/// Filmy, el proyector de Films, con las mismas medidas que el SVG de la web (lienzo de 100 × 100).
/// En temporada lleva gorro o fuegos artificiales detrás.
struct Logo: View {
    /// Cara de Filmy cuando habla o piensa. Sin ella, el logo de siempre: dos ojos y sin boca.
    struct Face {
        var gaze = CGSize.zero
        var eyes = 1.0
        var mouth = CGSize(width: 0.8, height: 0.3)
    }

    /// Giro de cada rollo, en grados.
    var left = 0.0
    var right = 0.0
    var face: Face?
    /// Sin fuegos detrás, donde estorbarían.
    var calm = false
    /// Lo que se ve por los agujeros y los ojos.
    var ground = Color.sala
    @Environment(\.accent) private var accent

    var body: some View {
        let look = Season.look(Format.today())
        ZStack {
            if look == .fireworks, !calm {
                Sky()
                LogoReels().fill(ground)
            }
            LogoShape(left: left, right: right).fill(accent, style: FillStyle(eoFill: true))
            LogoBody().fill(accent)
            LogoEyes(gaze: face?.gaze ?? .zero, open: face?.eyes ?? 1).fill(ground)
            if let face { LogoMouth(scale: face.mouth).fill(ground) }
            if look == .hat { Hat() }
        }
        .aspectRatio(1, contentMode: .fit)
        .accessibilityHidden(true)
    }
}

/// El mismo cielo que lleva el ícono de la app, en las medidas del logo.
private struct Sky: View {
    var body: some View {
        GeometryReader { space in
            let width = space.size.width
            Image("Fuegos").resizable()
                .frame(width: width * 1.868, height: width * 1.868)
                .offset(x: -width * 0.419, y: -width * 0.382)
        }
        .allowsHitTesting(false)
    }
}

private nonisolated struct LogoReels: Shape {
    func path(in rect: CGRect) -> Path {
        let scale = rect.width / 100
        var path = Path()
        for cx in [34.0, 66.0] { path.addEllipse(in: CGRect(x: (cx - 15) * scale, y: 11 * scale, width: 30 * scale, height: 30 * scale)) }
        return path
    }
}

private nonisolated struct LogoShape: Shape {
    let left: Double
    let right: Double

    func path(in rect: CGRect) -> Path {
        let scale = rect.width / 100
        func circle(_ x: Double, _ y: Double, _ r: Double) -> CGRect {
            CGRect(x: (x - r) * scale, y: (y - r) * scale, width: 2 * r * scale, height: 2 * r * scale)
        }
        var path = Path()
        for (cx, spin) in [(34.0, left), (66.0, right)] {
            path.addEllipse(in: circle(cx, 26, 15.5))
            path.addEllipse(in: circle(cx, 26, 3.7))
            for step in 0..<4 {
                let angle = (Double(step) * 90 + spin) * .pi / 180
                path.addEllipse(in: circle(cx + 7.2 * cos(angle), 26 + 7.2 * sin(angle), 3.1))
            }
        }
        return path
    }
}

private nonisolated struct LogoBody: Shape {
    func path(in rect: CGRect) -> Path {
        let scale = rect.width / 100
        func box(_ x: Double, _ y: Double, _ w: Double, _ h: Double) -> CGRect {
            CGRect(x: x * scale, y: y * scale, width: w * scale, height: h * scale)
        }
        var path = Path()
        path.addRoundedRect(in: box(18, 38, 64, 32), cornerSize: CGSize(width: 9 * scale, height: 9 * scale))
        path.addRoundedRect(in: box(78, 47, 10, 12), cornerSize: CGSize(width: 5 * scale, height: 5 * scale))
        path.addRect(box(40, 68, 20, 7))
        path.addRoundedRect(in: box(28, 74, 44, 10), cornerSize: CGSize(width: 5 * scale, height: 5 * scale))
        return path
    }
}

private nonisolated struct LogoEyes: Shape {
    let gaze: CGSize
    /// De 0 (cerrados) a 1.
    let open: Double

    func path(in rect: CGRect) -> Path {
        let scale = rect.width / 100
        let height = 15.2 * max(0.08, open)
        var path = Path()
        for x in [40.0, 60.0] {
            path.addEllipse(in: CGRect(x: (x - 5.2 + gaze.width) * scale, y: (54 - height / 2 + gaze.height) * scale, width: 10.4 * scale, height: height * scale))
        }
        return path
    }
}

private nonisolated struct LogoMouth: Shape {
    let scale: CGSize

    func path(in rect: CGRect) -> Path {
        let unit = rect.width / 100
        let width = 8.8 * scale.width
        let height = 6 * scale.height
        return Path(ellipseIn: CGRect(x: (50 - width / 2) * unit, y: (64 - height / 2) * unit, width: width * unit, height: height * unit))
    }
}

/// Gorro de Navidad sobre el rollo izquierdo, del 1 al 25 de diciembre.
private struct Hat: View {
    var body: some View {
        // El pompón sube por encima del logo: el lienzo gana 14 unidades arriba, como el SVG de la web, para no cortarlo.
        GeometryReader { space in
            let width = space.size.width
            Canvas { context, _ in
                draw(&context, scale: width / 100)
            }
            .frame(width: width, height: width * 1.14)
            .offset(y: -width * 0.14)
        }
    }

    private func draw(_ context: inout GraphicsContext, scale: Double) {
        context.scaleBy(x: scale, y: scale)
        context.translateBy(x: 0, y: 14)
        context.translateBy(x: 34, y: 14)
        context.rotate(by: .degrees(-18))
        context.translateBy(x: -34, y: -14)
        var cone = Path()
        cone.move(to: CGPoint(x: 18, y: 14))
        cone.addCurve(to: CGPoint(x: 56, y: -2), control1: CGPoint(x: 24, y: -4), control2: CGPoint(x: 44, y: -10))
        cone.addLine(to: CGPoint(x: 50, y: 6))
        cone.addCurve(to: CGPoint(x: 30, y: 14), control1: CGPoint(x: 44, y: 0), control2: CGPoint(x: 34, y: 2))
        cone.closeSubpath()
        let white = GraphicsContext.Shading.color(Color(hex: 0xF4EFE6))
        context.fill(cone, with: .color(Color(hex: 0xC4473C)))
        context.fill(Path(ellipseIn: CGRect(x: 52, y: -7, width: 10, height: 10)), with: white)
        context.fill(Path(roundedRect: CGRect(x: 14, y: 10, width: 38, height: 9), cornerRadius: 4.5), with: white)
    }
}

