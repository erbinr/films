import Foundation

private let other = "la otra persona"

public struct HouseholdEntry: Hashable, Identifiable, Sendable {
    public let movieId: String
    public var wantedBy: [String]
    public var watchedBy: [String] = []
    public var notInterestedBy: [String] = []
    public var addedAt: String
    public var id: String { movieId }

    /// Quién la quiere ver y si alguien ya la vio.
    public func note(me: String, name: (String) -> String?) -> String {
        let others = wantedBy.filter { $0 != me }
        var notes: [String]
        if wantedBy.contains(me) {
            notes = [others.isEmpty ? "La quieres ver tú"
                : others.count == 1 && name(others[0]) == nil ? "La quieren ver los dos"
                : "La quieren ver tú y \(joined(others, name))"]
        } else {
            notes = ["La quiere ver \(joined(others, name))"]
        }
        if watchedBy.contains(me) {
            notes.append("tú ya la viste")
        } else if !watchedBy.isEmpty {
            notes.append("\(joined(watchedBy, name)) ya la vio")
        }
        if notInterestedBy.contains(me) { notes.append("la marcaste como «No me interesa»") }
        return notes.joined(separator: ", ")
    }
}

private func joined(_ ids: [String], _ name: (String) -> String?) -> String {
    let names = ids.map { name($0) ?? other }.reduce(into: [String]()) { if !$0.contains($1) { $0.append($1) } }
    guard names.count > 1 else { return names.first ?? other }
    return "\(names.dropLast().joined(separator: ", ")) y \(names[names.count - 1])"
}

/// Para ver del hogar: lo que quiere cualquiera, sin repetir, hasta que la hayan visto todos.
public func householdWatchlist(mine: [UserStatus], partner: [UserStatus], me: String) -> [HouseholdEntry] {
    let all = mine + partner
    let members = Set([me] + partner.map(\.userId))
    var entries: [String: HouseholdEntry] = [:]
    for row in all where row.status == .watchlist {
        if var entry = entries[row.movieId] {
            if !entry.wantedBy.contains(row.userId) { entry.wantedBy.append(row.userId) }
            entry.addedAt = min(entry.addedAt, row.createdAt)
            entries[row.movieId] = entry
        } else {
            entries[row.movieId] = HouseholdEntry(movieId: row.movieId, wantedBy: [row.userId], addedAt: row.createdAt)
        }
    }
    for row in all {
        if row.status == .watched { entries[row.movieId]?.watchedBy.append(row.userId) }
        if row.status == .notInterested { entries[row.movieId]?.notInterestedBy.append(row.userId) }
    }
    return entries.values.filter { Set($0.watchedBy).count < members.count }
        .sorted { $0.addedAt == $1.addedAt ? $0.movieId < $1.movieId : $0.addedAt > $1.addedAt }
}

/// Qué ha hecho con esta película el resto del hogar, para la ficha.
public func partnerNote(_ rows: [UserStatus], name: (String) -> String?) -> String? {
    if let row = rows.first(where: { $0.status == .watched }) {
        let who = (name(row.userId) ?? other).capitalizedFirst
        return row.rating.map { "\(who) la vio y le puso un \(Format.rating($0))." } ?? "\(who) ya la vio."
    }
    if let row = rows.first(where: { $0.status == .watchlist }) { return "\((name(row.userId) ?? other).capitalizedFirst) la tiene en Para ver." }
    if let row = rows.first(where: { $0.status == .notInterested }) { return "A \(name(row.userId) ?? other) no le interesa." }
    return nil
}

public func bothWatchlists(_ movies: [Movie], mine: [UserStatus], partner: [UserStatus]) -> [Movie] {
    let wanted = { (rows: [UserStatus]) in Set(rows.filter { $0.status == .watchlist }.map(\.movieId)) }
    let shared = wanted(mine).intersection(wanted(partner))
    return movies.filter { shared.contains($0.id) }
}

public func bothLoved(_ movies: [Movie], mine: [UserStatus], partner: [UserStatus], floor: Double = 8) -> [Movie] {
    let loved = { (rows: [UserStatus]) in Set(rows.filter { $0.status == .watched && ($0.rating ?? 0) >= floor }.map(\.movieId)) }
    let shared = loved(mine).intersection(loved(partner))
    return movies.filter { shared.contains($0.id) }
}

// MARK: Estanterías

public enum Shelf: String, CaseIterable, Sendable {
    case room, watched, hidden

    public var label: String {
        switch self {
        case .room: "En sala"
        case .watched: "Vistas"
        case .hidden: "Ocultas"
        }
    }
}

public func moviesOnShelf(_ movies: [Movie], statuses: [UserStatus], shelf: Shelf) -> [Movie] {
    let marks = Dictionary(statuses.map { ($0.movieId, $0.status) }, uniquingKeysWith: { first, _ in first })
    return movies.filter { movie in
        switch shelf {
        case .watched: marks[movie.id] == .watched
        case .hidden: marks[movie.id] == .notInterested
        case .room: marks[movie.id] != .watched && marks[movie.id] != .notInterested
        }
    }
}
