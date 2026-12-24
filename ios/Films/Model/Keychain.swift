import FilmsCore
import Foundation
import Security

/// La sesión vive en el llavero: no sale en copias de seguridad ni pasa a otro teléfono.
nonisolated enum Keychain {
    private static let query: [CFString: Any] = [
        kSecClass: kSecClassGenericPassword,
        kSecAttrService: "com.erbinr.films",
        kSecAttrAccount: "sesion",
    ]

    static func load() -> Session? {
        var found: CFTypeRef?
        let status = SecItemCopyMatching(query.merging([kSecReturnData: true, kSecMatchLimit: kSecMatchLimitOne]) { $1 } as CFDictionary, &found)
        guard status == errSecSuccess, let data = found as? Data else { return nil }
        return try? JSONDecoder().decode(Session.self, from: data)
    }

    @Sendable static func save(_ session: Session?) {
        guard let session, let data = try? JSONEncoder().encode(session) else {
            SecItemDelete(query as CFDictionary)
            return
        }
        let values: [CFString: Any] = [kSecValueData: data, kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
        if SecItemUpdate(query as CFDictionary, values as CFDictionary) == errSecItemNotFound {
            SecItemAdd(query.merging(values) { $1 } as CFDictionary, nil)
        }
    }
}
