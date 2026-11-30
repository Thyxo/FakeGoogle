import Foundation

/// Rummets state som relayet sender den: `{ "rev": Int, "state": { ... } }`.
/// Ukendte felter ignoreres (andre apps deler relayet).
struct RelayState: Equatable {
    struct Search: Equatable { var q: String; var at: Double; var via: String? }
    struct Live: Equatable { var q: String; var at: Double; var done: Bool }
    struct Inject: Equatable { var id: String; var q: String; var mode: String?; var at: Double }
    struct Ack: Equatable { var id: String; var at: Double }

    var rev: Int = 0
    var google: Search?
    var live: Live?
    var inject: Inject?
    var ack: Ack?

    static func parse(_ text: String) -> RelayState? {
        guard let data = text.data(using: .utf8),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return nil }
        let st = obj["state"] as? [String: Any] ?? [:]
        var r = RelayState()
        r.rev = num(obj["rev"]).map { Int($0) } ?? 0
        if let g = st["google"] as? [String: Any], let q = g["q"] as? String {
            r.google = Search(q: q, at: num(g["at"]) ?? 0, via: g["via"] as? String)
        }
        if let l = st["googleLive"] as? [String: Any] {
            r.live = Live(q: l["q"] as? String ?? "", at: num(l["at"]) ?? 0, done: l["done"] as? Bool ?? false)
        }
        if let i = st["inject"] as? [String: Any], let id = i["id"] as? String, let q = i["q"] as? String {
            r.inject = Inject(id: id, q: q, mode: i["mode"] as? String, at: num(i["at"]) ?? 0)
        }
        if let a = st["injectAck"] as? [String: Any], let id = a["id"] as? String {
            r.ack = Ack(id: id, at: num(a["at"]) ?? 0)
        }
        return r
    }

    private static func num(_ v: Any?) -> Double? {
        if let n = v as? NSNumber { return n.doubleValue }
        if let d = v as? Double { return d }
        if let i = v as? Int { return Double(i) }
        if let s = v as? String { return Double(s) }
        return nil
    }
}

/// Hændelser udledt af to states efter hinanden.
enum RelayEvent: Equatable {
    case newSearch(String)
    case liveChanged(String)
    case ackReceived(String)
}

enum EventDiff {
    /// `startedAt` er appens starttid i ms (Unix). Søgninger fra før start fyrer aldrig,
    /// og en søgning fyrer kun én gang (google.at skal være ændret siden forrige state).
    static func diff(old: RelayState?, new: RelayState, startedAt: Double) -> [RelayEvent] {
        var out: [RelayEvent] = []
        if let g = new.google, g.at > startedAt, g.at != old?.google?.at {
            out.append(.newSearch(g.q))
        }
        if let l = new.live, !l.done, l.q != (old?.live?.q ?? ""), l.at > startedAt {
            out.append(.liveChanged(l.q))
        }
        if let a = new.ack, a.id != old?.ack?.id {
            out.append(.ackReceived(a.id))
        }
        return out
    }
}
