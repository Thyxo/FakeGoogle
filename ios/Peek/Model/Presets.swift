import Foundation

/// Søgetype hos tilskueren. nil/auto = tilskuer-siden bestemmer.
enum SearchMode: String, CaseIterable, Codable, Identifiable {
    case auto = "", web, images, maps, youtube
    var id: String { rawValue }
    var title: String {
        switch self {
        case .auto: return "Auto"
        case .web: return "Web"
        case .images: return "Billeder"
        case .maps: return "Maps"
        case .youtube: return "YouTube"
        }
    }
}

struct PresetItem: Codable, Equatable, Hashable {
    var seq: String
    var value: String
}

struct Preset: Codable, Equatable, Identifiable {
    var id: String
    var name: String
    var mode: String?
    var items: [PresetItem]
    var builtin: Bool? = nil

    var searchMode: SearchMode { SearchMode(rawValue: mode ?? "") ?? .auto }

    /// Sekvenser der optræder mere end én gang (ugyldigt preset).
    var duplicateSeqs: [String] {
        var seen = Set<String>(), dup = Set<String>()
        for i in items { if !seen.insert(i.seq).inserted { dup.insert(i.seq) } }
        return dup.sorted()
    }
}

enum Presets {
    static let digit: [Character: Character] = ["1": "U", "2": "R", "3": "D", "4": "L"]
    /// Numrene i en 20-liste: 1–4 og 11–44 med cifrene 1–4.
    static let num20 = [1, 2, 3, 4, 11, 12, 13, 14, 21, 22, 23, 24, 31, 32, 33, 34, 41, 42, 43, 44]
    static func seq(forNumber n: Int) -> String { String(String(n).compactMap { digit[$0] }) }

    static func list20(id: String, name: String, names: [String], mode: String? = nil) -> Preset {
        let items = zip(num20, names.prefix(20)).map { PresetItem(seq: seq(forNumber: $0), value: $1) }
        return Preset(id: id, name: name, mode: mode, items: items)
    }

    static let planets = Preset(id: "planeter", name: "Planeter", mode: "images", items: [
        .init(seq: "U", value: "Merkur"), .init(seq: "R", value: "Venus"), .init(seq: "D", value: "Jorden"),
        .init(seq: "L", value: "Mars"), .init(seq: "UU", value: "Jupiter"), .init(seq: "RR", value: "Saturn"),
        .init(seq: "DD", value: "Uranus"), .init(seq: "LL", value: "Neptun"), .init(seq: "UD", value: "Pluto"),
    ], builtin: true)

    /// Kort (53): 1. swipe = kulør (U spar, R hjerter, D klør, L ruder). Kun kulør = konge.
    /// Værdi: U es, R 2, D 3, L 4, UU 5, UR 6, UD 7, UL 8, RU 9, RR 10, RD knægt, RL dame. DDD = joker.
    static let cards: Preset = {
        let suits: [(String, String)] = [("U", "spar"), ("R", "hjerter"), ("D", "klør"), ("L", "ruder")]
        let vals: [(String, String)] = [("U", "es"), ("R", "2"), ("D", "3"), ("L", "4"), ("UU", "5"), ("UR", "6"),
                                        ("UD", "7"), ("UL", "8"), ("RU", "9"), ("RR", "10"), ("RD", "knægt"), ("RL", "dame")]
        var items: [PresetItem] = []
        for (s, sn) in suits {
            for (v, vn) in vals { items.append(.init(seq: s + v, value: "\(sn) \(vn)")) }
            items.append(.init(seq: s, value: "\(sn) konge"))
        }
        items.append(.init(seq: "DDD", value: "joker"))
        return Preset(id: "kort", name: "Kort (53)", mode: "images", items: items, builtin: true)
    }()

    static let cities: Preset = {
        var p = list20(id: "byer", name: "Byer (20)", names: [
            "København", "Paris", "London", "Rom", "Berlin", "Madrid", "Amsterdam", "Stockholm", "Oslo", "Wien",
            "Prag", "Barcelona", "New York", "Tokyo", "Sydney", "Dubai", "Istanbul", "Venedig", "Lissabon", "Reykjavik",
        ], mode: "images")
        p.builtin = true
        return p
    }()

    static let builtin: [Preset] = [planets, cards, cities]

    static func encode(_ list: [Preset]) -> Data { (try? JSONEncoder().encode(list)) ?? Data("[]".utf8) }
    static func decode(_ data: Data) -> [Preset] { (try? JSONDecoder().decode([Preset].self, from: data)) ?? [] }
}
