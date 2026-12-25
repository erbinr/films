import Foundation

public func providerLabel(_ slug: String, names: [String: String] = [:]) -> String {
    switch slug {
    case "netflix": return "Netflix"
    case "prime": return "Prime Video"
    case "appletv_plus": return "Apple TV+"
    case "appletv_store": return "Apple TV"
    default:
        if let name = names[slug]?.trimmed.nonEmpty { return name }
        return slug.split(separator: "_").map { $0.prefix(1).uppercased() + $0.dropFirst() }.joined(separator: " ")
    }
}

extension OfferType {
    public var label: String {
        switch self {
        case .subscription: "Suscripción"
        case .rent: "Alquiler"
        case .buy: "Compra"
        }
    }

    /// Lo que se hace con la oferta.
    public var action: String {
        switch self {
        case .subscription: "Ver"
        case .rent: "Alquilar"
        case .buy: "Comprar"
        }
    }

    var rank: Int {
        switch self {
        case .subscription: 0
        case .rent: 1
        case .buy: 2
        }
    }
}

extension Movie {
    /// Primero lo incluido en una suscripción, luego alquiler y compra del más barato al más caro.
    public func offers(in country: String) -> [Offer] {
        availability.filter { $0.country == country }.enumerated().sorted { a, b in
            if a.element.type.rank != b.element.type.rank { return a.element.type.rank < b.element.type.rank }
            let prices = (a.element.priceEUR ?? .infinity, b.element.priceEUR ?? .infinity)
            return prices.0 == prices.1 ? a.offset < b.offset : prices.0 < prices.1
        }.map(\.element)
    }

    public func isAvailable(in country: String) -> Bool {
        availability.contains { $0.country == country }
    }
}

extension Offer {
    /// Enlace que abre la app de la plataforma si está instalada; si no hay ficha directa, su búsqueda.
    public func watchURL(title: String) -> URL? {
        if let direct = directURL { return URL(string: direct) }
        func search(_ base: String, _ name: String) -> URL? {
            var parts = URLComponents(string: base)
            parts?.queryItems = [URLQueryItem(name: name, value: title)]
            // En una query «+» es un espacio: hay que escaparlo a mano.
            let query = parts?.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
            parts?.percentEncodedQuery = query
            return parts?.url
        }
        switch provider {
        case "netflix": return search("https://www.netflix.com/search", "q")
        case "prime": return search("https://www.primevideo.com/search", "phrase")
        case "appletv_plus", "appletv_store": return search("https://tv.apple.com/search", "term")
        default:
            if let url, let parsed = URL(string: url) { return parsed }
            return URL(string: "https://www.google.com")
        }
    }

    private var directURL: String? {
        guard let url, let parsed = URLComponents(string: url), var host = parsed.host else { return nil }
        if host.hasPrefix("www.") { host.removeFirst(4) }
        let path = parsed.path
        if provider == "netflix" || host.contains("netflix.com") {
            let parts = path.split(separator: "/")
            if let index = parts.firstIndex(where: { $0 == "title" || $0 == "watch" }), index + 1 < parts.count {
                let id = parts[index + 1].prefix { $0.isNumber }
                if !id.isEmpty { return "https://www.netflix.com/title/\(id)" }
            }
        }
        if provider == "prime" || host.contains("primevideo.com") || host.contains("amazon.") {
            if host.contains("primevideo.com"), path.count > 1 { return url }
            if let gti = parsed.queryItems?.first(where: { $0.name == "gti" })?.value?.nonEmpty {
                return "https://www.primevideo.com/detail?gti=\(gti)"
            }
        }
        if host == "tv.apple.com", !path.hasPrefix("/search") { return url }
        if host.contains("justwatch.com") { return url }
        return nil
    }
}
