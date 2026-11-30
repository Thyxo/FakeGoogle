import Foundation

enum SwipeDecoder {
    /// Retning ud fra bevægelse i skærmkoordinater (dy > 0 = ned). Dominerende akse vinder.
    /// Under `minDistance` → nil (et tryk, ikke et swipe).
    static func direction(dx: Double, dy: Double, minDistance: Double = 30) -> Character? {
        guard (dx * dx + dy * dy).squareRoot() >= minDistance else { return nil }
        if abs(dx) > abs(dy) { return dx > 0 ? "R" : "L" }
        return dy > 0 ? "D" : "U"
    }

    static func decode(_ seq: String, preset: Preset) -> String? {
        preset.items.first { $0.seq == seq }?.value
    }

    /// Pile til visning i øve-tilstand.
    static func arrows(_ seq: String) -> String {
        String(seq.map { c -> Character in
            switch c { case "U": return "↑"; case "R": return "→"; case "D": return "↓"; case "L": return "←"; default: return c }
        })
    }
}

enum InjectID {
    static let alphabet = Array("abcdefghijklmnopqrstuvwxyz0123456789")
    static func make(length: Int = 6) -> String {
        String((0..<length).map { _ in alphabet.randomElement()! })
    }
}
