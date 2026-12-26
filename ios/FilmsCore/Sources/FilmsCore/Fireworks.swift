import Foundation

/// Una chispa de un estallido. Las velocidades van en «lados» de pantalla por segundo.
public struct Spark: Equatable, Sendable {
    public let vx: Double, vy: Double
    /// Cuánto brilla, en segundos.
    public let life: Double
    /// Chispa del corazón: va más despacio y con el otro color.
    public let heart: Bool

    public init(vx: Double, vy: Double, life: Double, heart: Bool = false) {
        self.vx = vx
        self.vy = vy
        self.life = life
        self.heart = heart
    }

    /// Distancia al centro, `t` segundos después de estallar: el aire la frena y acaba cayendo.
    public func offset(_ t: Double, _ style: Firework.Style) -> (x: Double, y: Double) {
        let reach = (1 - exp(-style.drag * t)) / style.drag
        return (vx * reach, vy * reach + style.gravity * (t - reach))
    }
}

/// Un cohete: cuándo sale, dónde estalla (fracción de la pantalla), cómo abre y con qué colores.
public struct Firework: Equatable, Sendable {
    /// Esfera de color, sauce dorado que cae despacio, anillo inclinado o esfera que acaba chisporroteando.
    public enum Kind: Sendable, CaseIterable {
        case peony, willow, ring, crackle

        public var style: Style {
            switch self {
            case .peony: Style(drag: 2.7, gravity: 0.13, trail: 0.2, life: 1.1...1.7, count: 84)
            case .willow: Style(drag: 2.1, gravity: 0.19, trail: 0.55, life: 2...2.9, count: 64)
            case .ring: Style(drag: 2.7, gravity: 0.11, trail: 0.16, life: 1.2...1.6, count: 44)
            case .crackle: Style(drag: 2.8, gravity: 0.12, trail: 0.14, life: 1.4...2.1, count: 76)
            }
        }

        static func random() -> Kind {
            let roll = Double.random(in: 0..<1)
            return roll < 0.42 ? .peony : roll < 0.64 ? .willow : roll < 0.8 ? .ring : .crackle
        }
    }

    public struct Style: Sendable {
        /// Frenado del aire.
        public let drag: Double
        /// Velocidad a la que acaba cayendo, en «lados» de pantalla por segundo.
        public let gravity: Double
        /// Cuánto dura la estela de cada chispa, en segundos.
        public let trail: Double
        public let life: ClosedRange<Double>
        let count: Int
    }

    public static let colors: [UInt32] = [0xF2C96B, 0xE8574F, 0xF4EFE6, 0x6FBF73, 0x5FA8E0, 0xB98AE8, 0xF08A4B]
    /// Lo que sube antes de estallar, en segundos.
    public static let rise = 1.1

    public let launch: Double
    public let x: Double, y: Double
    /// Desde qué punto del borde de abajo sale, como fracción del ancho.
    public let from: Double
    public let kind: Kind
    /// Fuerza del estallido, en «lados» de pantalla por segundo: de 0,6 a 1,1.
    public let power: Double
    public let color: UInt32, core: UInt32
    public let sparks: [Spark]

    /// Cuándo estalla, en segundos desde que empieza la tanda.
    public var bang: Double { launch + Self.rise }
    var end: Double { bang + (sparks.map(\.life).max() ?? 0) }

    static func random(launch: Double) -> Firework {
        let kind = Kind.random()
        let power = Double.random(in: 0.6...1.1)
        let x = Double.random(in: 0.15...0.85)
        // El sauce es siempre de brasa dorada.
        let color: UInt32 = kind == .willow ? 0xF0B75A : colors.randomElement() ?? 0xF2C96B
        return Firework(
            launch: launch, x: x, y: .random(in: 0.14...0.5), from: x + .random(in: -0.1...0.1), kind: kind, power: power,
            color: color, core: colors.randomElement() ?? 0xF4EFE6, sparks: burst(kind, power: power))
    }

    private static func burst(_ kind: Kind, power: Double) -> [Spark] {
        let style = kind.style
        if kind == .willow { return sphere(style.count, power: power, life: style.life) }
        let shell = kind == .ring ? ring(style.count, power: power, life: style.life) : sphere(style.count, power: power, life: style.life)
        return shell + sphere(24, power: power * 0.42, life: 0.8...1.2, heart: true)
    }

    /// Direcciones repartidas por una esfera y vistas de frente: por eso el borde sale más denso que el centro.
    private static func sphere(_ count: Int, power: Double, life: ClosedRange<Double>, heart: Bool = false) -> [Spark] {
        let turn = Double.random(in: 0...(2 * .pi))
        return (0..<count).map { index in
            let height = 1 - 2 * (Double(index) + .random(in: 0...1)) / Double(count)
            let flat = max(0, 1 - height * height).squareRoot()
            let angle = turn + Double(index) * 2.399963 + .random(in: -0.12...0.12)
            let speed = power * .random(in: 0.9...1.04)
            return Spark(vx: cos(angle) * flat * speed, vy: height * speed, life: .random(in: life), heart: heart)
        }
    }

    /// Aro de chispas inclinado en el espacio, visto como una elipse.
    private static func ring(_ count: Int, power: Double, life: ClosedRange<Double>) -> [Spark] {
        let squash = Double.random(in: 0.3...0.8)
        let tilt = Double.random(in: -0.6...0.6)
        return (0..<count).map { index in
            let angle = (Double(index) + .random(in: 0...0.4)) / Double(count) * 2 * .pi
            let speed = power * .random(in: 0.97...1.03)
            let x = cos(angle) * speed
            let y = sin(angle) * speed * squash
            return Spark(vx: x * cos(tilt) - y * sin(tilt), vy: x * sin(tilt) + y * cos(tilt), life: .random(in: life))
        }
    }

    /// Azar fijo entre 0 y 1 para un par de números: el mismo cuadro siempre titila igual.
    public static func flicker(_ a: Double, _ b: Double) -> Double {
        let value = sin(a * 127.1 + b * 311.7) * 43_758.5453
        return value - value.rounded(.down)
    }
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
            fireworks.append(.random(launch: launch))
            launch += .random(in: 0.35...1.1)
        }
        return FireworkShow(gap: .random(in: 5...60), duration: fireworks.map(\.end).max() ?? 0, fireworks: fireworks)
    }
}
