import FilmsCore
import Observation
import UIKit
import UserNotifications

/// Avisos de este iPhone: permiso del sistema y registro del dispositivo en la cuenta.
@Observable
final class Push {
    static let shared = Push()

    private(set) var isOn = UserDefaults.standard.string(forKey: Push.key) != nil
    private(set) var busy = false
    /// Dirección del aviso que se tocó, pendiente de abrir.
    var opened: String?

    private static let key = "avisos-token"
    @ObservationIgnored private var waiting: CheckedContinuation<String, any Error>?

    func turnOn(using service: any AccountService) async throws {
        busy = true
        defer { busy = false }
        guard try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) else {
            throw APIError(status: 403, message: "Hay que permitir los avisos en Ajustes de iOS.")
        }
        let token = try await deviceToken()
        try await service.registerDevice(token: token)
        remember(token)
    }

    func turnOff(using service: (any AccountService)?) async {
        guard let token = UserDefaults.standard.string(forKey: Self.key) else { return }
        busy = true
        defer { busy = false }
        try? await service?.removeDevice(token: token)
        UIApplication.shared.unregisterForRemoteNotifications()
        remember(nil)
    }

    /// Apple puede cambiar el identificador del dispositivo: al abrir la app se comprueba.
    func sync(_ service: any AccountService) async {
        guard isOn, let token = try? await deviceToken(), token != UserDefaults.standard.string(forKey: Self.key) else { return }
        guard (try? await service.registerDevice(token: token)) != nil else { return }
        remember(token)
    }

    func registered(_ result: Result<String, any Error>) {
        waiting?.resume(with: result)
        waiting = nil
    }

    private func deviceToken() async throws -> String {
        registered(.failure(CancellationError()))
        return try await withCheckedThrowingContinuation {
            waiting = $0
            UIApplication.shared.registerForRemoteNotifications()
        }
    }

    private func remember(_ token: String?) {
        UserDefaults.standard.set(token, forKey: Self.key)
        isOn = token != nil
    }
}

final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken token: Data) {
        Push.shared.registered(.success(token.map { String(format: "%02x", $0) }.joined()))
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: any Error) {
        Push.shared.registered(.failure(APIError(status: 400, message: "Esta instalación de Films no puede recibir avisos.")))
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                            withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) {
        done([.banner, .list, .sound])
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                            withCompletionHandler done: @escaping () -> Void) {
        let path = response.notification.request.content.userInfo["url"] as? String
        Task { @MainActor in Push.shared.opened = path ?? "/" }
        done()
    }
}
