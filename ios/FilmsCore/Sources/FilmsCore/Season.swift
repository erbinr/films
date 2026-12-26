import Foundation

/// Decoración de temporada. Los días son de Lisboa (AAAA-MM-DD).
public enum Season {
    /// Lo que pasa por la pantalla de vez en cuando.
    public enum Show: String, Sendable { case santa, fireworks }

    /// Nieve: del 24 de noviembre al 5 de enero.
    public static func snows(_ day: String) -> Bool {
        let date = day.dropFirst(5)
        return date >= "11-24" || date <= "01-05"
    }

    /// Santa con la nieve y, del 26 al 31 de diciembre, fuegos artificiales en su lugar.
    public static func show(_ day: String) -> Show? {
        let date = day.dropFirst(5)
        if date >= "12-26" && date <= "12-31" { return .fireworks }
        return snows(day) ? .santa : nil
    }

    /// Lo que lleva el logo, y el ícono de la app: gorro de Santa o fuegos artificiales detrás.
    public enum Look: String, Sendable, CaseIterable { case hat = "gorro", fireworks = "fuegos" }

    /// Gorro del 1 al 25 de diciembre; fuegos del 26 al 31.
    public static func look(_ day: String) -> Look? {
        let date = day.dropFirst(5)
        if date >= "12-01" && date <= "12-25" { return .hat }
        return date >= "12-26" && date <= "12-31" ? .fireworks : nil
    }
}

/// Cuándo, a qué altura y hacia dónde cruza la pantalla el trineo.
public struct SleighPass: Equatable, Sendable {
    /// Espera desde la pasada anterior, en segundos.
    public let gap: Double
    /// Altura como fracción de la pantalla: deja libres la barra de estado y las pestañas.
    public let top: Double
    public let toRight: Bool
    public let duration: Double

    public static func random() -> SleighPass {
        SleighPass(gap: .random(in: 5...60), top: .random(in: 0.08...0.62), toRight: .random(), duration: .random(in: 7...10))
    }
}

/// «Ho, ho, ho» sintetizado: sin archivo de audio, sin derechos de nadie y sin conexión.
/// Cada sílaba es un soplo de aire (la «h») y una voz grave filtrada con los formantes de la «o».
public enum HoHoHo {
    public static let sampleRate = 44_100.0
    private static let spacing = 0.38
    private static let pitches = [128.0, 118, 104]
    public static let duration = spacing * 2 + 0.42

    /// Filtro paso banda de segundo orden (RBJ), como el de Web Audio.
    private struct Bandpass {
        private let b0: Double, a1: Double, a2: Double
        private var x1 = 0.0, x2 = 0.0, y1 = 0.0, y2 = 0.0

        init(_ frequency: Double, q: Double) {
            let w = 2 * Double.pi * frequency / HoHoHo.sampleRate
            let alpha = sin(w) / (2 * q)
            b0 = alpha / (1 + alpha)
            a1 = -2 * cos(w) / (1 + alpha)
            a2 = (1 - alpha) / (1 + alpha)
        }

        mutating func callAsFunction(_ x: Double) -> Double {
            let y = b0 * (x - x2) - a1 * y1 - a2 * y2
            (x2, x1, y2, y1) = (x1, x, y1, y)
            return y
        }
    }

    public static func samples() -> [Float] {
        var out = [Double](repeating: 0, count: Int(duration * sampleRate))
        for (index, pitch) in pitches.enumerated() {
            let start = Double(index) * spacing
            var air = Bandpass(1100, q: 0.9)
            var vowel = [(Bandpass(480, q: 5), 1.0), (Bandpass(820, q: 7), 0.55), (Bandpass(2600, q: 9), 0.08)]
            var phase = 0.0
            for step in 0..<Int(0.36 * sampleRate) {
                let t = Double(step) / sampleRate
                var sample = 0.0
                if t < 0.1 { sample += air(.random(in: -1...1)) * 0.35 * (t < 0.03 ? t / 0.03 : (0.1 - t) / 0.07) }
                let voice = t - 0.06
                if voice >= 0 {
                    // Sube un poco y cae, como una carcajada.
                    let glide = voice < 0.08 ? 0.96 + 0.1 * voice / 0.08 : 1.06 * pow(0.82 / 1.06, (voice - 0.08) / 0.22)
                    phase += (pitch * glide + 2.5 * sin(2 * .pi * 6 * voice)) / sampleRate
                    phase -= phase.rounded(.down)
                    let saw = 2 * phase - 1
                    let level = voice < 0.04 ? voice / 0.04 : voice < 0.16 ? 1 : pow(0.001, (voice - 0.16) / 0.14)
                    for band in vowel.indices { sample += vowel[band].0(saw) * vowel[band].1 * 2.2 * level }
                }
                let at = Int(start * sampleRate) + step
                if at < out.count { out[at] += sample }
            }
        }
        let peak = out.map(abs).max() ?? 1
        return out.map { Float($0 / max(peak, 0.001) * 0.8) }
    }

    /// Lo mismo como archivo WAV de 16 bits.
    public static func wav() -> Data {
        let samples = samples().map { Int16($0 * 32_767) }
        var data = Data()
        func add<Value: FixedWidthInteger>(_ value: Value) { withUnsafeBytes(of: value.littleEndian) { data.append(contentsOf: $0) } }
        let (size, rate) = (UInt32(samples.count * 2), UInt32(sampleRate))
        data += Data("RIFF".utf8)
        add(36 + size)
        data += Data("WAVEfmt ".utf8)
        add(UInt32(16)); add(UInt16(1)); add(UInt16(1)); add(rate); add(rate * 2); add(UInt16(2)); add(UInt16(16))
        data += Data("data".utf8)
        add(size)
        samples.forEach { add($0) }
        return data
    }
}
