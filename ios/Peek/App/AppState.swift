import SwiftUI
import UIKit

/// Al tilstand i appen: indstillinger (UserDefaults), relay-forbindelse, peek og inject.
@MainActor
final class AppState: ObservableObject {
    static let defaultRelay = "https://relay-production-03f5.up.railway.app"
    static let defaultSite = "https://soeg.vercel.app"

    // MARK: Indstillinger (gemmes)
    @Published var relayURL: String { didSet { if relayURL != oldValue { persist(); connect() } } }
    @Published var room: String { didSet { if room != oldValue { persist(); connect() } } }
    @Published var siteURL: String { didSet { persist() } }
    @Published var ntfyTopic: String { didSet { persist() } }
    @Published var hapticPerSwipe: Bool { didSet { persist() } }
    @Published var speak: Bool { didSet { persist() } }
    @Published var spell: Bool { didSet { persist() } }
    @Published var localNotify: Bool { didSet { persist() } }
    @Published var showLive: Bool { didSet { persist() } }
    @Published var hapticOnSearchInSwipe: Bool { didSet { persist() } }
    @Published var matchingPeriod: Double { didSet { persist() } }
    @Published var sendMode: SearchMode { didSet { persist() } }
    @Published var quickPresetID: String { didSet { persist() } }
    @Published var swipePresetID: String { didSet { persist() } }
    @Published var customPresets: [Preset] { didSet { persist() } }

    // MARK: Live
    @Published var status: RelayClient.Status = .connecting
    @Published var rev = 0
    @Published var lastSearch: RelayState.Search?
    @Published var liveText = ""
    @Published var history: [String] = []
    @Published var inject: InjectStatus = .idle
    /// Sat af Swipe-pad'en, så søgnings-haptik kan slås fra der.
    var inSwipePad = false

    enum InjectStatus: Equatable {
        case idle
        case sending(String)
        case sent(String)
        case received(String, Double)
        case notReceived(String)
        case failed(String)
    }

    let startedAt = Date().timeIntervalSince1970 * 1000
    private let client = RelayClient()
    private var last: RelayState?
    private var pending: (id: String, q: String, at: Date)?
    private var ackTimeout: Task<Void, Never>?
    private let d = UserDefaults.standard

    init() {
        let d = UserDefaults.standard
        relayURL = d.string(forKey: "relayURL") ?? Self.defaultRelay
        room = d.string(forKey: "room") ?? "magi"
        siteURL = d.string(forKey: "siteURL") ?? Self.defaultSite
        ntfyTopic = d.string(forKey: "ntfyTopic") ?? ""
        hapticPerSwipe = d.object(forKey: "hapticPerSwipe") as? Bool ?? true
        speak = d.bool(forKey: "speak")
        spell = d.bool(forKey: "spell")
        localNotify = d.bool(forKey: "localNotify")
        showLive = d.object(forKey: "showLive") as? Bool ?? true
        hapticOnSearchInSwipe = d.object(forKey: "hapticOnSearchInSwipe") as? Bool ?? true
        matchingPeriod = d.object(forKey: "matchingPeriod") as? Double ?? 2.0
        sendMode = SearchMode(rawValue: d.string(forKey: "sendMode") ?? "") ?? .auto
        quickPresetID = d.string(forKey: "quickPresetID") ?? "planeter"
        swipePresetID = d.string(forKey: "swipePresetID") ?? "planeter"
        customPresets = (d.data(forKey: "customPresets")).map(Presets.decode) ?? []
        history = d.stringArray(forKey: "history") ?? []

        client.onStatus = { [weak self] s in self?.status = s }
        client.onState = { [weak self] st in self?.handle(st) }
        connect()
    }

    private func persist() {
        d.set(relayURL, forKey: "relayURL")
        d.set(room, forKey: "room")
        d.set(siteURL, forKey: "siteURL")
        d.set(ntfyTopic, forKey: "ntfyTopic")
        d.set(hapticPerSwipe, forKey: "hapticPerSwipe")
        d.set(speak, forKey: "speak")
        d.set(spell, forKey: "spell")
        d.set(localNotify, forKey: "localNotify")
        d.set(showLive, forKey: "showLive")
        d.set(hapticOnSearchInSwipe, forKey: "hapticOnSearchInSwipe")
        d.set(matchingPeriod, forKey: "matchingPeriod")
        d.set(sendMode.rawValue, forKey: "sendMode")
        d.set(quickPresetID, forKey: "quickPresetID")
        d.set(swipePresetID, forKey: "swipePresetID")
        d.set(Presets.encode(customPresets), forKey: "customPresets")
    }

    // MARK: Rum og forbindelse
    var cleanRoom: String {
        let r = room.lowercased().filter { ("a"..."z").contains($0) || ("0"..."9").contains($0) || $0 == "-" }
        return r.isEmpty ? "magi" : r
    }

    var spectatorURL: String {
        var s = siteURL.trimmingCharacters(in: .whitespaces)
        while s.hasSuffix("/") { s.removeLast() }
        return s + "/?r=" + cleanRoom
    }

    func connect() {
        last = nil
        guard let url = RelayClient.roomURL(relay: relayURL, room: cleanRoom) else { status = .offline; return }
        client.start(base: url)
    }

    /// Kaldes når appen kommer i forgrunden. Relayet sender state ved connect, og diff'en forhindrer ny haptik.
    func becameActive() { client.reconnectNow() }

    func randomRoom() { room = "magi-" + String(InjectID.make(length: 4)) }

    // MARK: State fra relayet
    private func handle(_ st: RelayState) {
        let events = EventDiff.diff(old: last, new: st, startedAt: startedAt)
        last = st
        rev = st.rev
        lastSearch = st.google
        liveText = (st.live.map { $0.done ? "" : $0.q }) ?? ""

        for e in events {
            switch e {
            case .newSearch(let q):
                if !inSwipePad || hapticOnSearchInSwipe { Haptics.search() }
                history.removeAll { $0 == q }
                history.insert(q, at: 0)
                history = Array(history.prefix(10))
                d.set(history, forKey: "history")
                if speak { Speech.shared.say(q, spell: spell) }
                if localNotify { Notifier.post(q) }
            case .liveChanged:
                break
            case .ackReceived(let id):
                if let p = pending, p.id == id {
                    pending = nil
                    ackTimeout?.cancel()
                    inject = .received(p.q, Date().timeIntervalSince(p.at))
                    Haptics.received()
                }
            }
        }
    }

    // MARK: Inject
    func send(_ text: String, mode: SearchMode? = nil) {
        let q = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty else { return }
        let id = InjectID.make()
        var inj: [String: Any] = ["id": id, "q": q, "at": Int64(Date().timeIntervalSince1970 * 1000)]
        let m = mode ?? sendMode
        if m != .auto { inj["mode"] = m.rawValue }
        pending = (id, q, Date())
        inject = .sending(q)
        ackTimeout?.cancel()
        ackTimeout = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 10_000_000_000)
            guard !Task.isCancelled, let self, self.pending?.id == id else { return }
            self.pending = nil
            self.inject = .notReceived(q)
        }
        Task {
            do {
                try await client.send(["inject": inj, "injectAck": NSNull()])
                // Kom kvitteringen før POST-svaret, er status allerede "Modtaget".
                if pending?.id == id { inject = .sent(q); Haptics.sent() }
            } catch {
                if pending?.id == id { pending = nil; ackTimeout?.cancel() }
                inject = .failed(q)
                Haptics.error()
            }
        }
    }

    func resetInject() {
        pending = nil
        ackTimeout?.cancel()
        inject = .idle
        Task { try? await client.send(["inject": NSNull(), "injectAck": NSNull()]) }
    }

    func resetSearch() {
        Task { try? await client.send(["google": NSNull(), "googleLive": NSNull()]) }
    }

    // MARK: Presets
    var allPresets: [Preset] { Presets.builtin + customPresets }
    func preset(_ id: String) -> Preset { allPresets.first { $0.id == id } ?? Presets.planets }

    func savePreset(_ p: Preset) {
        var p = p
        p.builtin = nil
        if let i = customPresets.firstIndex(where: { $0.id == p.id }) { customPresets[i] = p } else { customPresets.append(p) }
    }

    func deletePreset(_ id: String) {
        customPresets.removeAll { $0.id == id }
        if quickPresetID == id { quickPresetID = "planeter" }
        if swipePresetID == id { swipePresetID = "planeter" }
    }

    func exportJSON() -> String {
        let enc = JSONEncoder()
        enc.outputFormatting = [.prettyPrinted, .sortedKeys]
        return String(decoding: (try? enc.encode(customPresets)) ?? Data("[]".utf8), as: UTF8.self)
    }

    /// Importér presets (array eller ét objekt). Returnerer antal.
    @discardableResult
    func importJSON(_ text: String) -> Int {
        let data = Data(text.utf8)
        var list = Presets.decode(data)
        if list.isEmpty, let one = try? JSONDecoder().decode(Preset.self, from: data) { list = [one] }
        let builtinIDs = Set(Presets.builtin.map(\.id))
        for var p in list {
            if builtinIDs.contains(p.id) { p.id = "egen-" + InjectID.make() }
            savePreset(p)
        }
        return list.count
    }
}
