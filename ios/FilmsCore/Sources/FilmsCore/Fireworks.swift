import Foundation

/// Una chispa de un estallido. Las velocidades van en «lados» de pantalla por segundo.
public struct Spark: Equatable, Sendable {
    public let vx: Double, vy: Double
    /// Cuánto brilla, en segundos.
    public let life: Double

    public init(vx: Double, vy: Double, life: Double) {
        self.vx = vx
        self.vy = vy
        self.life = life
    }

    /// Distancia al centro, `t` segundos después de estallar: el aire la frena y acaba cayendo.
    public func offset(_ t: Double) -> (x: Double, y: Double) {
        let drag = 2.6, gravity = 0.16
        let reach = (1 - exp(-drag * t)) / drag
        return (vx * reach, vy * reach + gravity * t * t / 2)
    }
}

/// Un cohete: cuándo sale, dónde estalla (fracción de la pantalla) y con qué colores.
public struct Firework: Equatable, Sendable {
    public static let colors: [UInt32] = [0xF2C96B, 0xE8574F, 0xF4EFE6, 0x6FBF73, 0x5FA8E0, 0xB98AE8, 0xF08A4B]
    /// Lo que sube antes de estallar, en segundos.
    public static let rise = 0.9

    public let launch: Double
    public let x: Double, y: Double
    public let color: UInt32, core: UInt32
    public let sparks: [Spark]

    var end: Double { launch + Self.rise + (sparks.map(\.life).max() ?? 0) }
}

/// Una tanda de fuegos artificiales. Las mismas reglas que `src/lib/fireworks.ts` en la web.
public struct FireworkShow: Equatable, Sendable {
    /// Espera desde la tanda anterior, en segundos.
    public let gap: Double
    public let duration: Double
    public let fireworks: [Firework]

    public static func random() -> FireworkShow {
        var launch = 0.0
        var fireworks: [Firework] = []
        for _ in 0..<Int.random(in: 5...8) {
            fireworks.append(Firework(
                launch: launch, x: .random(in: 0.15...0.85), y: .random(in: 0.14...0.5),
                color: Firework.colors.randomElement() ?? 0xF2C96B, core: Firework.colors.randomElement() ?? 0xF4EFE6, sparks: burst()))
            launch += .random(in: 0.35...0.95)
        }
        return FireworkShow(gap: .random(in: 5...60), duration: fireworks.map(\.end).max() ?? 0, fireworks: fireworks)
    }

    /// Unos abren en anillo y otros llenan la esfera.
    private static func burst() -> [Spark] {
        let ring = Double.random(in: 0..<1) < 0.35
        let power = Double.random(in: 0.55...0.95)
        let count = ring ? 40 : 64
        return (0..<count).map { index in
            let angle = (Double(index) + .random(in: 0...0.6)) / Double(count) * 2 * .pi
            let share: Double = ring ? .random(in: 0.92...1) : Double.random(in: 0.04...1).squareRoot()
            return Spark(vx: cos(angle) * power * share, vy: sin(angle) * power * share, life: .random(in: 1.1...1.9))
        }
    }
}
