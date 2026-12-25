import Accessibility
import CryptoKit
import FilmsCore
import Foundation
import Observation
import UIKit

/// Aviso breve al pie de la pantalla, con «Deshacer» cuando se puede.
struct Toast: Identifiable {
    let id = UUID()
    var text: String
    var failed = false
    var undo: (() -> Void)?
}

/// La cuenta: sesión, estados, listas y hogar. Cada cambio se ve al momento; si el servidor lo rechaza, se deshace, y sin red espera su turno.
@Observable
final class AccountStore {
    private(set) var user: SessionUser?
    /// Ya se sabe si hay sesión guardada.
    private(set) var ready = false
    private(set) var library = Library() { didSet { index = Dictionary(library.statuses.map { ($0.movieId, $0) }, uniquingKeysWith: { first, _ in first }) } }
    private(set) var household: Household?
    private(set) var notify = NotifyPrefs()
    private(set) var pending = 0
    private(set) var loaded = false
    private(set) var signingIn = false
    var toast: Toast?

    private var index: [String: UserStatus] = [:]
    @ObservationIgnored private(set) var service: (any AccountService)?
    @ObservationIgnored private var auth: Auth?
    @ObservationIgnored private let settings: Settings
    @ObservationIgnored private let catalog: CatalogStore
    /// Cambios guardados desde que se abrió la app: una descarga que empezó antes de uno no lo pisa.
    @ObservationIgnored private var writes = 0
    @ObservationIgnored private var lastWrite: Task<Void, Never>?
    @ObservationIgnored private var outbox = Outbox()
    @ObservationIgnored private var refreshedAt = Date.distantPast
    @ObservationIgnored private var synced: Synced?

    static let demo: Bool = {
        #if DEBUG
        ProcessInfo.processInfo.arguments.contains("-demo")
        #else
        false
        #endif
    }()

    init(settings: Settings, catalog: CatalogStore) {
        self.settings = settings
        self.catalog = catalog
    }

    var canUseAI: Bool { Self.demo || AI.allowed(user?.id) }

    func status(_ movieId: String) -> UserStatus? { index[movieId] }

    /// Los demás del hogar, sin contar a quien mira.
    var companions: [HouseholdMember] { household?.members.filter { $0.id != user?.id } ?? [] }

    func name(of userId: String) -> String? { household?.name(of: userId) }

    func partnerRows(_ movieId: String) -> [UserStatus] { library.partnerStatuses.filter { $0.movieId == movieId } }

    // MARK: Sesión

    func start() async {
        #if DEBUG
        if Self.demo {
            while catalog.isEmpty { try? await Task.sleep(for: .milliseconds(200)) }
            // Las de hoy quedan sin marcar para que Hoy tenga qué enseñar.
            let today = Set(catalog.picks(statuses: []).map(\.id))
            await enter(DemoAccount.user, service: DemoAccount(movies: catalog.browseMovies.filter { !today.contains($0.id) }))
            return
        }
        #endif
        let auth = Auth(session: Keychain.load(), save: Keychain.save)
        self.auth = auth
        if let session = await auth.session { await enter(session.user, service: AccountAPI(userId: session.user.id, auth: auth)) } else { ready = true }
    }

    /// `browser` abre la página de Google y devuelve la URL con la que vuelve a la app.
    func signIn(browser: (URL) async throws -> URL) async -> Bool {
        guard let auth, !signingIn else { return false }
        signingIn = true
        defer { signingIn = false }
        do {
            let verifier = Data((0..<48).map { _ in UInt8.random(in: .min ... .max) }).base64URL
            let challenge = Data(SHA256.hash(data: Data(verifier.utf8))).base64URL
            let back = try await browser(Auth.signInURL(challenge: challenge))
            let user = try await auth.finishSignIn(callback: back, verifier: verifier)
            Task { await enter(user, service: AccountAPI(userId: user.id, auth: auth)) }
            return true
        } catch let error as APIError {
            show(error, or: "No se pudo entrar con Google.")
            return false
        }
        // Lo demás es que se cerró la ventana de Google: no hace falta avisar.
        catch { return false }
    }

    func signOut() async {
        await Push.shared.turnOff(using: service)
        let auth = auth
        forget()
        await auth?.signOut()
    }

    private func enter(_ user: SessionUser, service: any AccountService) async {
        self.user = user
        ready = true
        self.service = service
        synced = nil
        outbox = files.outbox.read() ?? Outbox()
        pending = outbox.count
        if !Self.demo, var saved = files.library.read() {
            saved.statuses = outbox.overlay(on: saved.statuses, userId: user.id)
            library = saved
            household = files.household.read()
        }
        await refresh()
    }

    private func forget() {
        files.library.clear()
        files.household.clear()
        user = nil
        service = nil
        library = Library()
        household = nil
        notify = NotifyPrefs()
        outbox = Outbox()
        pending = 0
        loaded = false
    }

    private var files: (library: FileStore<Library>, household: FileStore<Household>, outbox: FileStore<Outbox>) {
        let id = user?.id ?? "nadie"
        return (FileStore(directory: .cachesDirectory.appending(path: "films"), name: "cuenta-\(id)"),
                FileStore(directory: .cachesDirectory.appending(path: "films"), name: "hogar-\(id)"),
                // Lo que falta por enviar no va a la caché, que iOS puede vaciar.
                FileStore(directory: .applicationSupportDirectory.appending(path: "films"), name: "pendiente-\(id)"))
    }

    // MARK: Lectura

    func refreshIfOld() async {
        guard pending > 0 || Date().timeIntervalSince(refreshedAt) > 10 * 60 else { return }
        await refresh()
    }

    func refresh() async {
        guard let service, let user else { return }
        await flush()
        await lastWrite?.value
        let before = writes
        do {
            async let library = service.library()
            async let profile = service.profile()
            var fresh = try await library
            let saved = try await profile
            guard self.user?.id == user.id else { return }
            // Se marcó algo mientras se descargaba: lo de antes ya no vale.
            if before != writes { return await refresh() }
            fresh.statuses = outbox.overlay(on: fresh.statuses, userId: user.id)
            self.library = fresh
            loaded = true
            refreshedAt = .now
            apply(saved)
            if let id = saved?.householdId { household = try await service.household(id: id) } else { household = nil }
            persist()
            await syncIdentity()
            await Push.shared.sync(service)
        } catch {
            check(error)
            loaded = true
        }
    }

    private func persist() {
        guard !Self.demo else { return }
        try? files.library.write(library)
        if let household { try? files.household.write(household) } else { files.household.clear() }
    }

    /// Una sesión rechazada por el servidor se cierra; lo demás lo cuenta quien llama.
    @discardableResult
    private func check(_ error: any Error) -> Bool {
        guard (error as? APIError)?.status == 401, user != nil else { return false }
        let auth = auth
        forget()
        Task { await auth?.signOut() }
        toast = Toast(text: "Tu sesión caducó. Inicia sesión otra vez.", failed: true)
        return true
    }

    func show(_ error: any Error, or fallback: String) {
        guard !check(error) else { return }
        let api = error as? APIError
        toast = Toast(text: api?.isOffline == true ? "Sin conexión. Prueba otra vez cuando vuelva la red." : api?.message ?? fallback, failed: true)
    }

    // MARK: Estados

    func toggleWatchlist(_ movieId: String) {
        set(movieId, status(movieId)?.status == .watchlist ? nil : .watchlist)
    }

    func toggleHidden(_ movieId: String) {
        set(movieId, status(movieId)?.status == .notInterested ? nil : .notInterested)
    }

    func remove(_ movieId: String) { set(movieId, nil) }

    private func set(_ movieId: String, _ status: WatchStatus?) {
        let before = self.status(movieId)
        let undo = { [weak self] in
            guard let self else { return }
            save(movieId, before.map { DesiredStatus(status: $0.status, rating: $0.rating, watchedAt: $0.watchedAt) })
            toast = nil
        }
        if let status {
            save(movieId, DesiredStatus(status: status, rating: before?.rating, watchedAt: status == .watched ? before?.watchedAt ?? Format.timestamp() : nil))
            toast = Toast(text: status == .notInterested ? "Oculta para ti" : status == .watched ? "Marcada como vista" : "Agregada a Para ver", undo: undo)
        } else {
            save(movieId, nil)
            toast = Toast(text: "Quitada de tus listas", undo: undo)
        }
    }

    /// Nota y, si la vio ese día, visionado en el diario. `members`: quienes la vieron también.
    func markWatched(_ movieId: String, rating: Double, day: String?, venue: Venue, members: [String]) {
        guard let user, let service else { return }
        let current = status(movieId)
        let score = clampRating(rating)
        let today = Format.today()
        let log = day.map { WatchLog(userId: user.id, movieId: movieId, watchedOn: $0, venue: venue, cinemaName: Cinema.name, members: members, today: today) }
        // Si ya estaba vista, se conserva la primera fecha.
        let first = current?.status == .watched ? current?.watchedAt : nil
        let watchedAt = first ?? log.map { Diary.watchedAt($0.watchedOn, today: today) } ?? current?.watchedAt ?? Format.timestamp()
        let saving = save(movieId, DesiredStatus(status: .watched, rating: score, watchedAt: watchedAt))
        // La nota ya se ve donde se puso: basta un toque y decirlo en VoiceOver.
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        AccessibilityNotification.Announcement("Nota \(Format.rating(score)) de 10").post()
        Task {
            guard await saving.value else { return }
            if let log { await send(log) }
            guard !members.isEmpty else { return }
            do {
                let marked = try await service.markWatchedTogether(movieId: movieId, watchedAt: watchedAt, members: members)
                let now = Format.timestamp()
                for id in marked {
                    let row = library.partnerStatuses.first { $0.movieId == movieId && $0.userId == id }
                    library.partnerStatuses.removeAll { $0.movieId == movieId && $0.userId == id }
                    library.partnerStatuses.append(UserStatus(
                        id: row?.id ?? "juntos-\(id)-\(movieId)", userId: id, movieId: movieId, status: .watched, rating: row?.rating,
                        watchedAt: row?.status == .watched ? row?.watchedAt : watchedAt, createdAt: row?.createdAt ?? now))
                }
                persist()
            } catch {
                toast = Toast(text: "Tu nota está guardada, pero no se pudo marcar para el resto del hogar.", failed: true)
            }
        }
    }

    /// «La vi en el cine» de una película que aún no está en Films: primero se agrega.
    func markWatchedAtCinema(tmdbId: Int, rating: Double, day: String?, members: [String]) async {
        do {
            let id = try await addMovie(tmdbId: tmdbId)
            markWatched(id, rating: rating, day: day, venue: .cinema, members: members)
        } catch {
            show(error, or: "No se pudo agregar la película a Films.")
        }
    }

    func setDay(_ movieId: String, _ day: String) {
        guard let row = status(movieId) else { return }
        save(movieId, DesiredStatus(status: row.status, rating: row.rating, watchedAt: Diary.watchedAt(day, today: Format.today())))
    }

    /// Guarda en orden, enseñando el cambio desde ya. Devuelve si quedó guardado (o en espera de red).
    @discardableResult
    private func save(_ movieId: String, _ desired: DesiredStatus?) -> Task<Bool, Never> {
        guard let user, let service else { return Task { false } }
        let previous = status(movieId)
        let now = Format.timestamp()
        let shown = desired?.row(userId: user.id, movieId: movieId, current: previous, now: now)
        put(movieId, shown)
        writes += 1
        let turn = lastWrite
        let work = Task { () -> Bool in
            await turn?.value
            do {
                let saved = try await service.saveStatus(movieId: movieId, desired)
                outbox.statuses.removeAll { $0.movieId == movieId }
                store(outbox)
                // Si mientras tanto cambió otra vez, manda lo último.
                if status(movieId) == shown { put(movieId, saved) }
                writes += 1
                persist()
                return true
            } catch let error as APIError where error.isOffline {
                outbox.add(PendingStatus(movieId: movieId, desired: desired, queuedAt: now))
                store(outbox)
                toast = Toast(text: "Sin conexión. Se guardará al volver la red.")
                return true
            } catch {
                if status(movieId) == shown { put(movieId, previous) }
                show(error, or: "No se pudo guardar.")
                return false
            }
        }
        lastWrite = Task { _ = await work.value }
        return work
    }

    private func put(_ movieId: String, _ row: UserStatus?) {
        library.statuses = library.statuses.filter { $0.movieId != movieId } + (row.map { [$0] } ?? [])
    }

    private func send(_ log: WatchLog) async {
        do {
            try await service?.logWatch(log)
        } catch let error as APIError where error.isOffline {
            outbox.add(log)
            store(outbox)
        } catch {
            toast = Toast(text: "Tu nota está guardada, pero no se pudo apuntar el visionado para tu año.", failed: true)
        }
    }

    private func store(_ value: Outbox) {
        outbox = value
        pending = value.count
        if !Self.demo { try? files.outbox.write(value) }
    }

    /// Envía lo que se marcó sin red. Lo que el servidor rechaza se descarta: reintentarlo no lo arregla.
    private func flush() async {
        guard let service, outbox.count > 0 else { return }
        for item in outbox.statuses {
            do { _ = try await service.saveStatus(movieId: item.movieId, item.desired) } catch {
                if Self.retry(error) { return }
            }
            outbox.statuses.removeAll { $0 == item }
            store(outbox)
        }
        for log in outbox.watches {
            do { try await service.logWatch(log) } catch {
                if Self.retry(error) { return }
            }
            outbox.watches.removeAll { $0 == log }
            store(outbox)
        }
    }

    private static func retry(_ error: any Error) -> Bool {
        guard let status = (error as? APIError)?.status else { return true }
        return status == 0 || status == 401 || status == 429 || status >= 500
    }

    // MARK: Diario

    func diaryMarks() async throws -> [DiaryMark] { try await service?.diaryMarks() ?? [] }

    /// Apunta en el diario una que ya estaba vista, sin tocar su nota.
    func addToDiary(_ movieId: String, day: String, venue: Venue, members: [String]) async throws {
        guard let user, let service else { return }
        try await service.logWatch(WatchLog(userId: user.id, movieId: movieId, watchedOn: day, venue: venue, cinemaName: Cinema.name, members: members))
    }

    // MARK: Listas

    func movies(in listId: String) -> [Movie] {
        library.items.filter { $0.listId == listId }.sorted { $0.position < $1.position }.compactMap { catalog.movie($0.movieId) }
    }

    func isIn(_ listId: String, _ movieId: String) -> Bool { library.items.contains { $0.listId == listId && $0.movieId == movieId } }

    func createList(_ name: String, description: String? = nil) async -> FilmList? {
        await attempt("No se pudo crear la lista.") { service in
            let list = try await service.createList(name: name, description: description)
            library.lists.append(list)
            toast = Toast(text: "Lista creada")
            return list
        }
    }

    func updateList(_ list: FilmList) async -> Bool {
        await attempt("No se pudo guardar la lista.") { service in
            try await service.updateList(list)
            if let at = library.lists.firstIndex(where: { $0.id == list.id }) { library.lists[at] = list }
            return true
        } ?? false
    }

    func deleteList(_ id: String) async -> Bool {
        await attempt("No se pudo eliminar la lista.") { service in
            try await service.deleteList(id: id)
            library.lists.removeAll { $0.id == id }
            library.items.removeAll { $0.listId == id }
            toast = Toast(text: "Lista eliminada")
            return true
        } ?? false
    }

    func toggle(_ movieId: String, in listId: String) async {
        _ = await attempt("No se pudo guardar.") { service in
            if isIn(listId, movieId) {
                try await service.removeItem(listId: listId, movieId: movieId)
                library.items.removeAll { $0.listId == listId && $0.movieId == movieId }
                toast = Toast(text: "Quitada de la lista")
            } else {
                let last = library.items.filter { $0.listId == listId }.map(\.position).max() ?? 0
                let item = try await service.addItem(listId: listId, movieId: movieId, position: last + 1)
                library.items.append(item)
                toast = Toast(text: "Agregada a la lista")
            }
        }
    }

    private func attempt<Value>(_ failure: String, _ work: (any AccountService) async throws -> Value) async -> Value? {
        guard let service else { return nil }
        do {
            let value = try await work(service)
            writes += 1
            persist()
            return value
        } catch {
            show(error, or: failure)
            return nil
        }
    }

    // MARK: Hogar

    func createHousehold() async {
        _ = await attempt("No se pudo crear el hogar.") { service in
            household = try await service.createHousehold()
            toast = Toast(text: "Hogar creado. Comparte el código.")
        }
    }

    func joinHousehold(_ code: String) async -> Bool {
        let joined: Bool? = await attempt("No se pudo entrar en el hogar.") { service in
            household = try await service.joinHousehold(code: code)
            toast = Toast(text: "Te uniste al hogar")
            return true
        }
        if joined == true { await refresh() }
        return joined ?? false
    }

    func leaveHousehold() async {
        _ = await attempt("No se pudo salir del hogar.") { service in
            try await service.leaveHousehold()
            household = nil
            library.partnerStatuses = []
            toast = Toast(text: "Saliste del hogar")
        }
    }

    var canMark: Bool { household?.members.first { $0.id == user?.id }?.canMark ?? true }

    func setCanMark(_ value: Bool) {
        guard let service, let at = household?.members.firstIndex(where: { $0.id == user?.id }) else { return }
        household?.members[at].canMark = value
        Task {
            do { try await service.saveProfile(["household_can_mark": .bool(value)]) } catch {
                if let at = household?.members.firstIndex(where: { $0.id == user?.id }) { household?.members[at].canMark = !value }
                show(error, or: "No se pudo guardar.")
            }
        }
    }

    // MARK: Perfil

    private struct Synced: Equatable {
        var country: String?
        var accent: String?
        var prefs: HousePrefs?
    }

    private func apply(_ profile: Profile?) {
        if let profile {
            synced = Synced(country: profile.country, accent: profile.accent, prefs: profile.prefs)
            notify = profile.notify
            if let country = profile.country, Regions.codes.contains(country), country != settings.country { settings.country = country }
            if let accent = profile.accent.flatMap(Accent.init), accent != settings.accent { settings.accent = accent }
            if profile.prefs != settings.prefs { settings.prefs = profile.prefs }
        } else {
            synced = Synced()
        }
        settingsChanged()
    }

    /// Sube al perfil lo que se cambió en este iPhone.
    func settingsChanged() {
        guard let service, let before = synced else { return }
        let now = Synced(country: settings.country, accent: settings.accent.rawValue, prefs: settings.prefs)
        guard now != before else { return }
        var patch: [String: JSONValue] = [:]
        if now.country != before.country { patch["country"] = .string(settings.country) }
        if now.accent != before.accent { patch["accent"] = .string(settings.accent.rawValue) }
        if now.prefs != before.prefs {
            patch["hide_horror"] = .bool(settings.prefs.hideHorror)
            patch["min_imdb"] = JSONValue(settings.prefs.minIMDb)
            patch["min_rt"] = JSONValue(settings.prefs.minRT)
        }
        synced = now
        Task {
            do { try await service.saveProfile(patch) } catch {
                synced = before
                show(error, or: "No se pudo guardar en tu cuenta. Queda en este iPhone.")
            }
        }
    }

    func setNotify(_ value: NotifyPrefs) {
        guard let service else { return }
        let before = notify
        notify = value
        Task {
            do {
                try await service.saveProfile([
                    "notify_arrivals": .bool(value.arrivals), "notify_departures": .bool(value.departures), "notify_cinema_week": .bool(value.cinemaWeek),
                    "notify_daily_picks": .bool(value.dailyPicks), "notify_cinema_opt_in": .bool(value.cinemaOptIn),
                ])
            } catch {
                notify = before
                show(error, or: "No se pudieron guardar los avisos.")
            }
        }
    }

    /// El hogar ve el nombre y la foto de Google.
    private func syncIdentity() async {
        guard let user, let service, let me = household?.members.first(where: { $0.id == user.id }),
              me.name != user.name || me.avatarURL != user.avatarURL else { return }
        try? await service.saveProfile(["display_name": .string(user.name), "avatar_url": JSONValue(user.avatarURL)])
    }

    // MARK: Buscar fuera

    func addMovie(tmdbId: Int) async throws -> String {
        guard let service else { throw APIError(status: 401) }
        let id = try await service.addMovie(tmdbId: tmdbId)
        await catalog.reload()
        return id
    }
}

private nonisolated extension Data {
    var base64URL: String {
        base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
}
