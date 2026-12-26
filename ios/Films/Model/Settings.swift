import FilmsCore
import Foundation
import Observation

/// Preferencias de este iPhone. Con cuenta se sincronizarán con el perfil, como en la web.
@Observable
final class Settings {
    var country: String { didSet { defaults.set(country, forKey: "country") } }
    var accent: Accent { didSet { defaults.set(accent.rawValue, forKey: "accent") } }
    /// Color de la cámara en el ícono de la pantalla de inicio. Solo en este iPhone.
    var icon: Accent { didSet { defaults.set(icon.rawValue, forKey: "icono") } }
    var prefs: HousePrefs { didSet { defaults.set(try? JSONEncoder().encode(prefs), forKey: "prefs") } }

    /// Animaciones de temporada que se quieren ver. Solo en este iPhone.
    var santa: Bool { didSet { defaults.set(santa, forKey: "santa") } }
    var fireworks: Bool { didSet { defaults.set(fireworks, forKey: "fuegos") } }
    /// Ya se ofreció iniciar sesión en la primera apertura.
    var welcomed: Bool { didSet { defaults.set(welcomed, forKey: "welcomed") } }

    @ObservationIgnored private let defaults: UserDefaults

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        country = defaults.string(forKey: "country") ?? "PT"
        accent = defaults.string(forKey: "accent").flatMap(Accent.init) ?? .gold
        icon = defaults.string(forKey: "icono").flatMap(Accent.init) ?? .cream
        prefs = defaults.data(forKey: "prefs").flatMap { try? JSONDecoder().decode(HousePrefs.self, from: $0) } ?? HousePrefs()
        santa = defaults.object(forKey: "santa") == nil || defaults.bool(forKey: "santa")
        fireworks = defaults.object(forKey: "fuegos") == nil || defaults.bool(forKey: "fuegos")
        welcomed = defaults.bool(forKey: "welcomed")
    }

    var countryName: String { Regions.name(country) }
}

enum Regions {
    static let codes = [
        "PT", "VE", "ES", "US", "MX", "AR", "CO", "CL", "PE", "BR", "UY", "EC", "BO", "PY", "CR", "PA", "DO", "GT", "HN", "SV", "NI", "CU",
        "GB", "IE", "FR", "DE", "IT", "NL", "BE", "CH", "AT", "SE", "NO", "DK", "FI", "PL", "CZ", "RO", "HU", "GR", "TR", "CA", "AU", "NZ",
        "JP", "KR", "IN", "SG", "PH", "TH", "ID", "MY", "ZA", "AE", "IL",
    ]

    /// Portugal y Venezuela primero; el resto, por nombre.
    static let sorted: [String] = Array(codes.prefix(2)) + codes.dropFirst(2).sorted {
        name($0).localizedStandardCompare(name($1)) == .orderedAscending
    }

    static func name(_ code: String) -> String {
        Locale(identifier: "es").localizedString(forRegionCode: code) ?? code
    }
}
