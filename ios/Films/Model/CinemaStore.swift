import FilmsCore
import Foundation
import Observation

/// Cartelera de NOS Forum Madeira, tal como la sirve la web.
@Observable
final class CinemaStore {
    private(set) var programme: CinemaProgramme?
    private(set) var failed = false
    @ObservationIgnored private var loadedAt = Date.distantPast

    func load(force: Bool = false) async {
        guard force || Date().timeIntervalSince(loadedAt) > 10 * 60 else { return }
        do {
            let (data, response) = try await URLSession.shared.data(from: Links.web.appending(path: "api/cinema"))
            guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
            programme = try JSONDecoder().decode(CinemaProgramme.self, from: data)
            loadedAt = .now
            failed = false
        } catch {
            if !Task.isCancelled { failed = true }
        }
    }
}
