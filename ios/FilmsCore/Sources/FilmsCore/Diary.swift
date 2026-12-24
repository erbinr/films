import Foundation

/// Diario de Vistas y repaso del año.
public enum Diary {
    public static func isDay(_ value: String) -> Bool {
        value.count == 10 && Format.date(value) != nil && Format.day(value, adding: 0) == value
    }

    /// No se puede apuntar un visionado en el futuro.
    public static func clampDay(_ value: String, today: String) -> String {
        isDay(value) ? min(value, today) : today
    }

    /// Si es hoy, la hora real; si es otro día, su mediodía.
    public static func watchedAt(_ day: String, today: String, now: Date = Date()) -> String {
        day == today ? Format.timestamp(now) : "\(day)T12:00:00.000Z"
    }

    /// «hoy», «ayer», «24 dic», «24 dic 2025».
    public static func label(_ day: String, today: String) -> String {
        if day == today { return "hoy" }
        if day == Format.day(today, adding: -1) { return "ayer" }
        let parts = day.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3, (1...12).contains(parts[1]) else { return day }
        let short = "\(parts[2]) \(Format.months[parts[1] - 1].prefix(3))"
        return day.prefix(4) == today.prefix(4) ? short : "\(short) \(parts[0])"
    }

    public struct Entry: Hashable, Identifiable, Sendable {
        public let status: UserStatus
        public let day: String
        public var id: String { status.movieId }
    }

    public struct Month: Hashable, Identifiable, Sendable {
        public let id: String
        public let label: String
        public var entries: [Entry]
    }

    public static func months(_ rows: [UserStatus], today: String) -> [Month] {
        let entries = rows.map { Entry(status: $0, day: Format.lisbonDay($0.moment)) }.sorted {
            $0.day == $1.day ? $0.status.moment > $1.status.moment : $0.day > $1.day
        }
        var months: [Month] = []
        for entry in entries {
            let key = String(entry.day.prefix(7))
            if months.last?.id != key {
                let number = Int(key.suffix(2)) ?? 1
                let name = Format.months[max(1, min(12, number)) - 1].capitalizedFirst
                months.append(Month(id: key, label: key.prefix(4) == today.prefix(4) ? name : "\(name) \(key.prefix(4))", entries: []))
            }
            months[months.count - 1].entries.append(entry)
        }
        return months
    }

    // MARK: Repaso

    /// Vistas sin ningún visionado en el diario; primero las marcadas más recientemente.
    public static func reviewCandidates(_ statuses: [UserStatus], marks: [DiaryMark], userId: String) -> [UserStatus] {
        let logged = Set(marks.filter { $0.userId == userId }.map(\.movieId))
        return statuses.filter { $0.status == .watched && !logged.contains($0.movieId) }
            .sorted { $0.moment == $1.moment ? $0.movieId < $1.movieId : $0.moment > $1.moment }
    }

    /// Día «al azar» del año, siempre el mismo para la misma película (FNV-1a, igual que en la web).
    public static func randomDay(movieId: String, year: Int, today: String) -> String {
        let start = "\(year)-01-01"
        let end = max(start, min("\(year)-12-31", today))
        guard let from = Format.date(start), let to = Format.date(end) else { return today }
        let days = Int((to.timeIntervalSince(from) / 86_400).rounded()) + 1
        let hash = "\(movieId)|\(year)".utf16.reduce(UInt32(0x811C_9DC5)) { ($0 ^ UInt32($1)) &* 0x0100_0193 }
        return Format.day(start, adding: Int(hash % UInt32(days)))
    }

    /// A quién más se le apunta: la tiene como vista y aún no está en su diario.
    public static func companions(movieId: String, members: [String], partner: [UserStatus], marks: [DiaryMark]) -> [String] {
        members.filter { member in
            partner.contains { $0.userId == member && $0.movieId == movieId && $0.status == .watched }
                && !marks.contains(DiaryMark(userId: member, movieId: movieId))
        }
    }
}
