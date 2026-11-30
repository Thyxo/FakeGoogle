import UIKit
import UserNotifications

/// Lokal notifikation med søgeordet, når appen ikke er i forgrunden (fx skærmen lige er låst).
/// Vises også på Apple Watch, hvis uret spejler. Ingen push (APNs) – SideStore giver ikke det entitlement.
enum Notifier {
    static func requestAuthorization(_ done: @escaping (Bool) -> Void) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { ok, _ in
            DispatchQueue.main.async { done(ok) }
        }
    }

    static func post(_ text: String) {
        guard UIApplication.shared.applicationState != .active else { return }
        let c = UNMutableNotificationContent()
        c.title = text
        c.sound = .default
        let r = UNNotificationRequest(identifier: UUID().uuidString, content: c, trigger: nil)
        UNUserNotificationCenter.current().add(r)
    }
}
