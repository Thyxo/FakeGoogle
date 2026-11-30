import UIKit

/// Fast haptik-"sprog", som kan læres blindt. Virker kun med appen i forgrunden.
enum Haptics {
    private static func impact(_ s: UIImpactFeedbackGenerator.FeedbackStyle, after: Double = 0) {
        DispatchQueue.main.asyncAfter(deadline: .now() + after) {
            let g = UIImpactFeedbackGenerator(style: s)
            g.prepare()
            g.impactOccurred(intensity: 1.0)
        }
    }
    /// Swipe registreret: let × 1
    static func swipe() { impact(.light) }
    /// Inject sendt: medium × 1
    static func sent() { impact(.medium) }
    /// Inject modtaget (ack): medium × 2, 120 ms mellemrum
    static func received() { impact(.medium); impact(.medium, after: 0.12) }
    /// Ny søgning fra tilskuer: heavy + heavy efter 300 ms
    static func search() { impact(.heavy); impact(.heavy, after: 0.3) }
    /// Ingen match / fejl
    static func error() {
        let g = UINotificationFeedbackGenerator()
        g.prepare()
        g.notificationOccurred(.error)
    }
}
