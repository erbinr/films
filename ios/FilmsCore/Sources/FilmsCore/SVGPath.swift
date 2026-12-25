import Foundation

/// Trazos de un `d` de SVG, ya en coordenadas absolutas, para dibujar con SwiftUI los mismos dibujos que la web.
/// Admite M L H V Q T C Z y sus minúsculas.
public enum SVGPath {
    public struct Point: Equatable, Sendable {
        public var x: Double
        public var y: Double
        public init(_ x: Double, _ y: Double) {
            self.x = x
            self.y = y
        }
    }

    public enum Step: Equatable, Sendable {
        case move(Point), line(Point), quad(Point, control: Point), cubic(Point, Point, Point), close
    }

    public static func parse(_ data: String) -> [Step] {
        var steps: [Step] = []
        var at = Point(0, 0), start = Point(0, 0), control: Point?
        var command: Character = "M"
        var numbers: [Double] = []

        func flush() {
            let relative = command.isLowercase
            let kind = Character(command.uppercased())
            let size = ["M": 2, "L": 2, "T": 2, "H": 1, "V": 1, "Q": 4, "C": 6][kind] ?? 0
            if kind == "Z" {
                steps.append(.close)
                (at, control) = (start, nil)
            }
            guard size > 0 else { return }
            for (group, index) in stride(from: 0, to: numbers.count - size + 1, by: size).enumerated() {
                let origin = relative ? at : Point(0, 0)
                func point(_ offset: Int) -> Point { Point(origin.x + numbers[index + offset], origin.y + numbers[index + offset + 1]) }
                var nextControl: Point?
                switch kind {
                case "M":
                    at = point(0)
                    // Los pares que siguen al primero son líneas.
                    steps.append(group == 0 ? .move(at) : .line(at))
                    if group == 0 { start = at }
                case "H":
                    at.x = origin.x + numbers[index]
                    steps.append(.line(at))
                case "V":
                    at.y = origin.y + numbers[index]
                    steps.append(.line(at))
                case "Q", "T":
                    let mid = kind == "Q" ? point(0) : control.map { Point(2 * at.x - $0.x, 2 * at.y - $0.y) } ?? at
                    at = point(kind == "Q" ? 2 : 0)
                    nextControl = mid
                    steps.append(.quad(at, control: mid))
                case "C":
                    let (a, b) = (point(0), point(2))
                    at = point(4)
                    steps.append(.cubic(at, a, b))
                default:
                    at = point(0)
                    steps.append(.line(at))
                }
                control = nextControl
            }
            numbers = []
        }

        var token = ""
        func number() {
            if let value = Double(token) { numbers.append(value) }
            token = ""
        }
        var first = true
        for character in data {
            if character.isLetter {
                number()
                if !first { flush() }
                (command, first, numbers) = (character, false, [])
            } else if character == "-" {
                number()
                token = "-"
            } else if character == "." && token.contains(".") {
                number()
                token = "."
            } else if character.isNumber || character == "." {
                token.append(character)
            } else {
                number()
            }
        }
        number()
        if !first { flush() }
        return steps
    }
}
