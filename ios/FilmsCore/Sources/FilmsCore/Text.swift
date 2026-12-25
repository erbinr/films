import Foundation

public extension String {
    var trimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
    var nonEmpty: String? { isEmpty ? nil : self }
    var capitalizedFirst: String { prefix(1).uppercased() + dropFirst() }
}

private let spanish = Locale(identifier: "es")

/// Comparación sin mayúsculas ni tildes: «penelope» encuentra a «Penélope».
public func fold(_ value: String) -> String {
    value.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: spanish)
}

// MARK: Títulos

public struct TitleLine: Hashable, Sendable {
    public let label: String
    public let text: String
}

extension Movie {
    /// El título grande es el original. Si no usa letras latinas (RRR, Parásitos), va el que se puede leer y el original pasa debajo.
    public var primaryTitle: String { readableTitle ?? writtenTitle }

    private var writtenTitle: String { (originalTitle?.trimmed.nonEmpty ?? title).trimmed }

    private var readableTitle: String? {
        isLatin(writtenTitle) ? nil : [titleES, titleEN, titlePT].lazy.compactMap { $0?.trimmed.nonEmpty }.first(where: isLatin)
    }

    /// Debajo, las otras dos lenguas entre ES, PT y EN, sin repetir.
    public var secondaryTitles: [TitleLine] {
        let wanted: [(String, String?)]
        switch (originalLanguage ?? "").lowercased() {
        case "en": wanted = [("ES", titleES), ("PT", titlePT)]
        case "es": wanted = [("PT", titlePT), ("EN", titleEN)]
        case "pt": wanted = [("ES", titleES), ("EN", titleEN)]
        default: wanted = [("ES", titleES), ("EN", titleEN)]
        }
        func key(_ text: String) -> String {
            text.lowercased().split(whereSeparator: \.isWhitespace).joined(separator: " ")
        }
        var seen: Set<String> = [key(primaryTitle)]
        let written = readableTitle == nil ? [] : [TitleLine(label: (originalLanguage ?? "").uppercased(), text: writtenTitle)]
        return written + wanted.compactMap { label, value in
            guard let text = value?.trimmed.nonEmpty, seen.insert(key(text)).inserted else { return nil }
            return TitleLine(label: label, text: text)
        }
    }
}

/// Falso solo si hay letras y ninguna es latina: «1917» o «PERFECT DAYS» valen.
private func isLatin(_ text: String) -> Bool {
    let letters = text.unicodeScalars.filter(\.properties.isAlphabetic)
    return letters.isEmpty || letters.contains { $0.value < 0x250 || (0x1E00...0x1EFF).contains($0.value) }
}

// MARK: Cifras y fechas

public enum Format {
    public static let lisbon = TimeZone(identifier: "Europe/Lisbon")!
    public static func score(_ value: Double) -> String {
        String(format: "%.1f", value).replacingOccurrences(of: ".", with: ",")
    }

    /// Nota personal: «8», «7,5».
    public static func rating(_ value: Double) -> String {
        value == value.rounded() ? String(Int(value)) : score(value)
    }

    public static func euro(_ value: Double) -> String {
        String(format: "%.2f", value).replacingOccurrences(of: ".", with: ",") + " €"
    }

    /// «2 h 24», «1 h», «45 min».
    public static func runtime(_ minutes: Int?) -> String? {
        guard let minutes, minutes > 0 else { return nil }
        let (hours, rest) = minutes.quotientAndRemainder(dividingBy: 60)
        if hours == 0 { return "\(rest) min" }
        return rest == 0 ? "\(hours) h" : "\(hours) h \(rest < 10 ? "0" : "")\(rest)"
    }

    /// Día de hoy en Lisboa, AAAA-MM-DD, como lo guarda la base.
    public static func today(_ now: Date = Date()) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = lisbon
        return iso(calendar.dateComponents([.year, .month, .day], from: now))
    }

    /// Día de Lisboa de una fecha con hora, como las que devuelve la base.
    public static func lisbonDay(_ timestamp: String) -> String {
        date(timestamp).map { today($0) } ?? String(timestamp.prefix(10))
    }

    /// Hora de Lisboa, HH:MM.
    public static func time(_ now: Date = Date()) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = lisbon
        let parts = calendar.dateComponents([.hour, .minute], from: now)
        return String(format: "%02d:%02d", parts.hour ?? 0, parts.minute ?? 0)
    }

    public static func timestamp(_ date: Date = Date()) -> String {
        date.formatted(Date.ISO8601FormatStyle(includingFractionalSeconds: true))
    }

    /// Lee «AAAA-MM-DD» (a mediodía UTC) o una fecha con hora de PostgREST.
    public static func date(_ value: String) -> Date? {
        if value.count == 10 { return noon(value) }
        return (try? Date(value, strategy: Date.ISO8601FormatStyle(includingFractionalSeconds: true)))
            ?? (try? Date(value, strategy: .iso8601))
            ?? noon(String(value.prefix(10)))
    }

    public static func day(_ iso: String, adding days: Int) -> String {
        guard let date = noon(iso) else { return iso }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC")!
        let moved = calendar.date(byAdding: .day, value: days, to: date) ?? date
        return self.iso(calendar.dateComponents([.year, .month, .day], from: moved))
    }

    static let months = [
        "enero", "febrero", "marzo", "abril", "mayo", "junio",
        "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
    ]

    /// «24 de diciembre»
    public static func longDate(_ iso: String) -> String {
        let parts = iso.prefix(10).split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3, (1...12).contains(parts[1]) else { return iso }
        return "\(parts[2]) de \(months[parts[1] - 1])"
    }

    /// «hace 5 minutos», «ayer»…
    public static func age(since date: Date, now: Date = Date()) -> String {
        let minutes = max(0, Int((now.timeIntervalSince(date) / 60).rounded()))
        if minutes < 2 { return "hace un momento" }
        if minutes < 60 { return "hace \(minutes) minutos" }
        let hours = Int((Double(minutes) / 60).rounded())
        if hours < 24 { return hours == 1 ? "hace una hora" : "hace \(hours) horas" }
        let days = Int((Double(hours) / 24).rounded())
        return days == 1 ? "ayer" : "hace \(days) días"
    }

    private static func iso(_ parts: DateComponents) -> String {
        String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }

    private static func noon(_ iso: String) -> Date? {
        let parts = iso.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3, (1...12).contains(parts[1]), (1...31).contains(parts[2]) else { return nil }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC")!
        return calendar.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: 12))
    }
}

/// Los géneros llegan de TMDB en español de España; se muestran en español latino.
public func genreLabel(_ name: String) -> String {
    switch name {
    case "Suspense": "Suspenso"
    case "Película de TV": "Película para TV"
    default: name
    }
}

// MARK: Notas

public struct ScoreItem: Hashable, Sendable {
    public let label: String
    public let value: String
}

extension Movie {
    /// IMDb y RT; si no hay ninguna, Metacritic; si tampoco, TMDB. En corto, RT solo si falta IMDb.
    public func scores(short: Bool = false) -> [ScoreItem] {
        var items: [ScoreItem] = []
        if let imdbRating { items.append(ScoreItem(label: "IMDb", value: Format.score(imdbRating))) }
        if let rtScore, !(short && imdbRating != nil) { items.append(ScoreItem(label: "RT", value: String(Int(rtScore)))) }
        if !items.isEmpty { return items }
        if let metascore { return [ScoreItem(label: "MC", value: String(Int(metascore)))] }
        if let tmdbVoteAverage, tmdbVoteAverage > 0 { return [ScoreItem(label: "TMDB", value: Format.score(tmdbVoteAverage))] }
        return []
    }

    /// «2024 · 2 h 24 · US»
    public var facts: String {
        [year.map(String.init), Format.runtime(runtime), countryCode].compactMap { $0 }.joined(separator: " · ")
    }
}

// MARK: Enlaces de imagen y tráiler

public enum PosterSize: Sendable {
    case thumb, card, hero

    var width: String {
        switch self {
        case .thumb: "w185"
        case .card: "w342"
        case .hero: "w1280"
        }
    }
}

public func posterURL(_ url: String?, size: PosterSize = .card) -> URL? {
    guard let url else { return nil }
    let sized = url.replacingOccurrences(
        of: #"^(https://image\.tmdb\.org/t/p/)w\d+/"#, with: "$1\(size.width)/", options: .regularExpression)
    return URL(string: sized)
}

public func youtubeId(_ url: String?) -> String? {
    guard let url, let parsed = URLComponents(string: url), let host = parsed.host else { return nil }
    if host == "youtu.be" { return String(parsed.path.dropFirst()).nonEmpty }
    guard host.hasSuffix("youtube.com") || host.hasSuffix("youtube-nocookie.com") else { return nil }
    let path = parsed.path.split(separator: "/")
    if path.first == "embed" { return path.count > 1 ? String(path[1]) : nil }
    return parsed.queryItems?.first { $0.name == "v" }?.value?.nonEmpty
}
