import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

public struct SessionUser: Codable, Equatable, Sendable {
    public var id: String
    public var email: String
    public var name: String
    public var avatarURL: String?

    public init(id: String, email: String, name: String, avatarURL: String? = nil) {
        self.id = id
        self.email = email
        self.name = name
        self.avatarURL = avatarURL
    }
}

public struct Session: Codable, Equatable, Sendable {
    public var accessToken: String
    public var refreshToken: String
    public var expiresAt: Date
    public var user: SessionUser

    public init(accessToken: String, refreshToken: String, expiresAt: Date, user: SessionUser) {
        self.accessToken = accessToken
        self.refreshToken = refreshToken
        self.expiresAt = expiresAt
        self.user = user
    }
}

/// Sesión de Supabase: entrar con Google (OAuth con PKCE), renovar y salir. Dónde se guarda lo decide la app (llavero).
public actor Auth {
    public static let callbackScheme = "com.erbinr.films"
    static let callback = "com.erbinr.films://login"

    public private(set) var session: Session?
    private let transport: FilmsAPI.Transport
    private let save: @Sendable (Session?) -> Void
    private let now: @Sendable () -> Date
    private var refreshing: Task<Session, Error>?

    public init(session: Session?, transport: @escaping FilmsAPI.Transport = FilmsAPI.network,
                now: @escaping @Sendable () -> Date = { Date() }, save: @escaping @Sendable (Session?) -> Void) {
        self.session = session
        self.transport = transport
        self.now = now
        self.save = save
    }

    /// Página de Google. `challenge` es el SHA-256 del verificador, en base64url.
    public static func signInURL(challenge: String) -> URL {
        FilmsAPI.request("auth/v1/authorize", [
            ("provider", "google"), ("redirect_to", callback), ("code_challenge", challenge), ("code_challenge_method", "s256"),
            ("prompt", "select_account"),
        ]).url!
    }

    /// Canjea el código que vuelve en la URL de la app por una sesión.
    @discardableResult
    public func finishSignIn(callback url: URL, verifier: String) async throws -> SessionUser {
        let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        guard let code = query.first(where: { $0.name == "code" })?.value?.nonEmpty else {
            throw APIError(status: 400, message: query.first { $0.name == "error_description" }?.value)
        }
        let session = try await token("pkce", ["auth_code": code, "code_verifier": verifier])
        store(session)
        return session.user
    }

    /// Token vigente. Si caduca en menos de un minuto lo renueva; varias llamadas a la vez comparten la renovación.
    public func accessToken() async throws -> String {
        guard let session else { throw APIError(status: 401) }
        if session.expiresAt.timeIntervalSince(now()) > 60 { return session.accessToken }
        if let refreshing { return try await refreshing.value.accessToken }
        let task = Task { try await token("refresh_token", ["refresh_token": session.refreshToken]) }
        refreshing = task
        defer { refreshing = nil }
        do {
            let fresh = try await task.value
            // Si se cerró la sesión mientras tanto, no se resucita.
            guard self.session?.refreshToken == session.refreshToken else { throw APIError(status: 401) }
            store(fresh)
            return fresh.accessToken
        } catch let error as APIError where (400..<500).contains(error.status) && error.status != 429 {
            if self.session?.refreshToken == session.refreshToken { store(nil) }
            throw APIError(status: 401)
        }
    }

    /// Cierra la sesión solo en este iPhone.
    public func signOut() async {
        guard let session else { return }
        store(nil)
        var request = FilmsAPI.request("auth/v1/logout", [("scope", "local")])
        request.httpMethod = "POST"
        request.setValue("Bearer \(session.accessToken)", forHTTPHeaderField: "Authorization")
        _ = try? await transport(request)
    }

    private func store(_ value: Session?) {
        session = value
        save(value)
    }

    private func token(_ grant: String, _ body: [String: String]) async throws -> Session {
        var request = FilmsAPI.request("auth/v1/token", [("grant_type", grant)])
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(body)
        let (data, status) = try await transport(request)
        guard status == 200 else { throw APIError(status: status) }
        let reply = try JSONDecoder().decode(TokenReply.self, from: data)
        return Session(accessToken: reply.access_token, refreshToken: reply.refresh_token,
                       expiresAt: now().addingTimeInterval(reply.expires_in), user: reply.user.session)
    }
}

private struct TokenReply: Decodable {
    struct User: Decodable {
        struct Meta: Decodable {
            var full_name: String?
            var name: String?
            var avatar_url: String?
            var picture: String?
        }

        let id: String
        var email: String?
        var user_metadata: Meta?

        var session: SessionUser {
            let full = user_metadata?.full_name ?? user_metadata?.name ?? ""
            return SessionUser(id: id, email: email ?? "", name: full.split(separator: " ").first.map(String.init) ?? "Usuario",
                               avatarURL: user_metadata?.avatar_url ?? user_metadata?.picture)
        }
    }

    let access_token: String
    let refresh_token: String
    let expires_in: Double
    let user: User
}
