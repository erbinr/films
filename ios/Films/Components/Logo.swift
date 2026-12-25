import FilmsCore
import SwiftUI

/// El proyector de Films, con las mismas medidas que el SVG de la web (lienzo de 100 × 100).
struct Logo: View {
    /// Giro de los rollos, en grados.
    var spin: Double = 0
    @Environment(\.accent) private var accent

    var body: some View {
        ZStack {
            LogoShape(spin: spin).fill(accent, style: FillStyle(eoFill: true))
            LogoBody().fill(accent)
            LogoEyes().fill(Color.sala)
            if Season.hat(Format.today()) { Hat() }
        }
        .aspectRatio(1, contentMode: .fit)
        .accessibilityHidden(true)
    }
}

private nonisolated struct LogoShape: Shape {
    var spin: Double
    var animatableData: Double {
        get { spin }
        set { spin = newValue }
    }

    func path(in rect: CGRect) -> Path {
        let scale = rect.width / 100
        func circle(_ x: Double, _ y: Double, _ r: Double) -> CGRect {
            CGRect(x: (x - r) * scale, y: (y - r) * scale, width: 2 * r * scale, height: 2 * r * scale)
        }
        var path = Path()
        for cx in [34.0, 66.0] {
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
    func path(in rect: CGRect) -> Path {
        let scale = rect.width / 100
        var path = Path()
        for x in [40.0, 60.0] {
            path.addEllipse(in: CGRect(x: (x - 5.2) * scale, y: 46.4 * scale, width: 10.4 * scale, height: 15.2 * scale))
        }
        return path
    }
}

/// Gorro de Navidad sobre el rollo izquierdo, todo diciembre.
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

/// Arranque: giran los rollos, aparece el nombre y se va en cuanto hay catálogo (entre 0,9 y 1,6 s).
struct SplashView: View {
    let ready: Bool
    let done: () -> Void
    @State private var spin = 0.0
    @State private var word = false
    @State private var leaving = false
    @State private var minimumPassed = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        VStack(spacing: 17) {
            Logo(spin: spin).frame(width: 119)
            Text("Films").font(.display(32)).foregroundStyle(.pantalla).opacity(word ? 1 : 0)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.sala.ignoresSafeArea())
        .opacity(leaving ? 0 : 1)
        .accessibilityElement()
        .accessibilityLabel("Abriendo Films")
        .task {
            if !reduceMotion { withAnimation(.timingCurve(0.4, 0, 0.2, 1, duration: 1.1)) { spin = 360 } }
            withAnimation(.easeOut(duration: 0.45).delay(0.4)) { word = true }
            try? await Task.sleep(for: .seconds(0.9))
            minimumPassed = true
            if ready { leave() }
            try? await Task.sleep(for: .seconds(0.7))
            leave()
        }
        .onChange(of: ready) { if ready && minimumPassed { leave() } }
    }

    private func leave() {
        guard !leaving else { return }
        withAnimation(.easeIn(duration: 0.35)) { leaving = true } completion: { done() }
    }
}
