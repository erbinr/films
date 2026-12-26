import Foundation

/// Ritmo con el que Filmy dice sus respuestas en el sorteo con IA. Las mismas reglas que `src/lib/speech.ts` en la web.
public enum Speech {
    private static let perWord = 0.09
    /// Un texto largo se dice más deprisa: nadie quiere esperar a que acabe.
    private static let longest = 4.0

    public static func words(_ text: String) -> Int { text.split(whereSeparator: \.isWhitespace).count }

    public static func seconds(_ text: String) -> Double { min(longest, Double(words(text)) * perWord) }

    /// Hasta dónde ha llegado a los `elapsed` segundos, sin partir palabras.
    public static func spoken(_ text: String, elapsed: Double) -> String.Index {
        let total = words(text)
        let length = seconds(text)
        if elapsed >= length { return text.endIndex }
        let count = max(0, Int((elapsed / length * Double(total)).rounded(.up)))
        guard count > 0 else { return text.startIndex }
        return text.split(whereSeparator: \.isWhitespace)[min(count, total) - 1].endIndex
    }
}
