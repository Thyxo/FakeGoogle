import Foundation

/// SSE-forbindelse til relayet (`GET /r/{rum}/events`) + POST af patches.
/// Reconnect med backoff 0,5 → 1 → 2 → 5 s (max 5 s).
final class RelayClient {
    enum Status { case connected, connecting, offline }

    var onStatus: ((Status) -> Void)?
    var onState: ((RelayState) -> Void)?

    private var task: Task<Void, Never>?
    private(set) var base: URL?
    private let session: URLSession = {
        let c = URLSessionConfiguration.default
        c.requestCachePolicy = .reloadIgnoringLocalCacheData
        c.timeoutIntervalForRequest = 300      // tomgang før vi genforbinder
        c.timeoutIntervalForResource = 24 * 3600
        c.waitsForConnectivity = false
        return URLSession(configuration: c)
    }()

    /// `relay` = fx https://relay-production-03f5.up.railway.app, `room` = magi-x7k2
    static func roomURL(relay: String, room: String) -> URL? {
        var r = relay.trimmingCharacters(in: .whitespaces)
        while r.hasSuffix("/") { r.removeLast() }
        return URL(string: r + "/r/" + room)
    }

    func start(base: URL) {
        stop()
        self.base = base
        task = Task { [weak self] in await self?.loop(base) }
    }

    func stop() { task?.cancel(); task = nil }

    func reconnectNow() { if let b = base { start(base: b) } }

    private func emit(_ s: Status) async { await MainActor.run { self.onStatus?(s) } }

    private func loop(_ base: URL) async {
        let delays: [Double] = [0.5, 1, 2, 5]
        var attempt = 0
        while !Task.isCancelled {
            // Gul kun ved første forsøg; derefter bliver prikken rød, til vi er forbundet igen.
            if attempt == 0 { await emit(.connecting) }
            do {
                var req = URLRequest(url: base.appendingPathComponent("events"))
                req.setValue("text/event-stream", forHTTPHeaderField: "Accept")
                req.cachePolicy = .reloadIgnoringLocalCacheData
                let (bytes, resp) = try await session.bytes(for: req)
                guard (resp as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
                await emit(.connected)
                attempt = 0
                let parser = SSEParser()
                var buf: [UInt8] = []
                // bytes.lines springer tomme linjer over, og de er SSE's dispatch-signal. Derfor byte for byte.
                for try await b in bytes {
                    if b == 0x0A {
                        var line = String(decoding: buf, as: UTF8.self)
                        if line.hasSuffix("\r") { line.removeLast() }
                        buf.removeAll(keepingCapacity: true)
                        if let ev = parser.feedLine(line), let st = RelayState.parse(ev.data) {
                            await MainActor.run { self.onState?(st) }
                        }
                    } else {
                        buf.append(b)
                    }
                }
            } catch {
                if Task.isCancelled { return }
            }
            if Task.isCancelled { return }
            await emit(.offline)
            let d = delays[min(attempt, delays.count - 1)]
            attempt += 1
            try? await Task.sleep(nanoseconds: UInt64(d * 1_000_000_000))
        }
    }

    /// POST et patch (merges i rummet, NSNull sletter). Timeout 5 s, 1 retry.
    func send(_ patch: [String: Any]) async throws {
        guard let base else { throw URLError(.badURL) }
        var req = URLRequest(url: base, timeoutInterval: 5)
        req.httpMethod = "POST"
        req.setValue("text/plain", forHTTPHeaderField: "Content-Type")
        req.httpBody = try JSONSerialization.data(withJSONObject: patch)
        var lastError: Error = URLError(.unknown)
        for _ in 0..<2 {
            do {
                let (_, resp) = try await session.data(for: req)
                if let h = resp as? HTTPURLResponse, (200..<300).contains(h.statusCode) { return }
                lastError = URLError(.badServerResponse)
            } catch { lastError = error }
        }
        throw lastError
    }
}
