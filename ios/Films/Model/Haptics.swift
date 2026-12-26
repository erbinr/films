import CoreHaptics
import UIKit

/// Vibraciones hechas a medida: los estallidos, la ruleta del sorteo y el proyector del arranque. En el simulador no hacen nada.
enum Haptics {
    private static let supported = CHHapticEngine.capabilitiesForHardware().supportsHaptics
    private static var engine: CHHapticEngine?

    /// La app está delante y no hay una hoja ni un visor tapando las pestañas.
    static var screenIsClear: Bool {
        guard UIApplication.shared.applicationState == .active else { return false }
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        return scene?.keyWindow?.rootViewController?.presentedViewController == nil
    }

    /// Un estallido: golpe seco, retumbo que se apaga y, si chisporrotea, chasquidos sueltos después.
    static func burst(power: Double, crackles: Bool) {
        let strength = Float(min(1, max(0, (power - 0.6) / 0.5)))
        var events = [
            tap(at: 0, 0.7 + 0.3 * strength, sharpness: 0.35),
            rumble(at: 0.02, for: 0.4 + 0.2 * Double(strength), 0.45 + 0.3 * strength, sharpness: 0.1),
        ]
        if crackles {
            for _ in 0..<9 { events.append(tap(at: .random(in: 0.75...1.6), .random(in: 0.15...0.35), sharpness: 0.9)) }
        }
        play(events)
    }

    /// Cada póster de la ruleta: más fuerte cuanto más cerca de la elegida.
    static func tick(_ share: Double) {
        play([tap(at: 0, 0.35 + 0.5 * Float(share * share), sharpness: 0.8 - 0.3 * Float(share))])
    }

    /// La ruleta se para: dos toques y un golpe que se queda.
    static func win() {
        play([
            tap(at: 0, 0.5, sharpness: 0.7),
            tap(at: 0.11, 0.7, sharpness: 0.6),
            tap(at: 0.24, 1, sharpness: 0.4),
            rumble(at: 0.25, for: 0.35, 0.6, sharpness: 0.15),
        ])
    }

    /// El proyector en marcha: motor que arranca y el golpeteo de la cinta. Dura como mucho lo que el arranque.
    static func projector() -> (any CHHapticPatternPlayer)? {
        let length = 1.9
        var events: [CHHapticEvent] = []
        var at = 0.0
        while at < length {
            let share = min(1, at / 0.5)
            events.append(tap(at: at, 0.2 + 0.25 * Float(share), sharpness: 0.75))
            // Los golpes se juntan mientras coge velocidad.
            at += 0.16 - 0.085 * share
        }
        events.append(CHHapticEvent(eventType: .hapticContinuous, parameters: [
            CHHapticEventParameter(parameterID: .hapticIntensity, value: 0.28),
            CHHapticEventParameter(parameterID: .hapticSharpness, value: 0.2),
            CHHapticEventParameter(parameterID: .attackTime, value: 0.4),
        ], relativeTime: 0, duration: length))
        return play(events)
    }

    // MARK: Piezas

    private static func tap(at time: Double, _ intensity: Float, sharpness: Float) -> CHHapticEvent {
        CHHapticEvent(eventType: .hapticTransient, parameters: [
            CHHapticEventParameter(parameterID: .hapticIntensity, value: intensity),
            CHHapticEventParameter(parameterID: .hapticSharpness, value: sharpness),
        ], relativeTime: time)
    }

    /// Vibración que empieza fuerte y se va apagando.
    private static func rumble(at time: Double, for duration: Double, _ intensity: Float, sharpness: Float) -> CHHapticEvent {
        CHHapticEvent(eventType: .hapticContinuous, parameters: [
            CHHapticEventParameter(parameterID: .hapticIntensity, value: intensity),
            CHHapticEventParameter(parameterID: .hapticSharpness, value: sharpness),
            CHHapticEventParameter(parameterID: .decayTime, value: Float(duration)),
            CHHapticEventParameter(parameterID: .sustained, value: 0),
        ], relativeTime: time, duration: duration)
    }

    @discardableResult private static func play(_ events: [CHHapticEvent]) -> (any CHHapticPatternPlayer)? {
        guard supported, UIApplication.shared.applicationState == .active else { return nil }
        if let player = try? start(events) { return player }
        // El sistema puede haber cerrado el motor (una llamada, la app en segundo plano): se intenta una vez con otro nuevo.
        engine = nil
        return try? start(events)
    }

    private static func start(_ events: [CHHapticEvent]) throws -> any CHHapticPatternPlayer {
        let engine = try engine ?? {
            let new = try CHHapticEngine()
            new.playsHapticsOnly = true
            new.isAutoShutdownEnabled = true
            return new
        }()
        Self.engine = engine
        try engine.start()
        let player = try engine.makePlayer(with: CHHapticPattern(events: events, parameters: []))
        try player.start(atTime: CHHapticTimeImmediate)
        return player
    }
}
