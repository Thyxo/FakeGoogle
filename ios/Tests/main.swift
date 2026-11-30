import Foundation

// Hurtig selvtest af Model/. Kør: swiftc ios/Peek/Model/*.swift ios/Tests/main.swift -o /tmp/t && /tmp/t
var failures = 0
func check(_ ok: Bool, _ msg: String, line: Int = #line) {
    if !ok { failures += 1; print("FEJL (linje \(line)): \(msg)") }
}

// --- SSE ---
do {
    let p = SSEParser()
    var ev = p.feed("retry: 2000\n\n: kommentar\nda")
    check(ev.isEmpty, "intet event før tom linje")
    ev = p.feed("ta: {\"rev\":1}\n\n")
    check(ev == [SSEEvent(data: "{\"rev\":1}")], "event delt over to chunks: \(ev)")
    ev = p.feed("data: a\r\ndata: b\r\nid: 7\r\n\r\n")
    check(ev.count == 1 && ev[0].data == "a\nb" && ev[0].id == "7", "data over flere linjer + CRLF: \(ev)")
    ev = p.feed(":ping\n\n")
    check(ev.isEmpty, "kommentar alene giver intet event")
    check(p.feedLine("data:x") == nil && p.feedLine("") == SSEEvent(data: "x", id: "7"), "feedLine uden mellemrum")
}

// --- RelayState + diff ---
do {
    let start = 1_000_000.0
    let s0 = RelayState.parse(#"{"rev":3,"state":{"google":{"q":"gammel","at":999000},"andet":{"x":1}}}"#)!
    check(s0.rev == 3 && s0.google?.q == "gammel", "parse")
    check(EventDiff.diff(old: nil, new: s0, startedAt: start).isEmpty, "gammel søgning fra før start fyrer ikke")
    let s1 = RelayState.parse(#"{"rev":4,"state":{"google":{"q":"hund","at":1000500,"via":"search"},"googleLive":{"q":"hund","at":1000500,"done":true}}}"#)!
    check(EventDiff.diff(old: s0, new: s1, startedAt: start) == [.newSearch("hund")], "ny søgning fyrer")
    var s2 = s1; s2.rev = 5
    check(EventDiff.diff(old: s1, new: s2, startedAt: start).isEmpty, "samme søgning fyrer ikke igen")
    // reconnect: samme state igen → intet
    check(EventDiff.diff(old: s1, new: RelayState.parse(#"{"rev":5,"state":{"google":{"q":"hund","at":1000500}}}"#)!, startedAt: start).isEmpty, "reconnect fyrer ikke")
    let s3 = RelayState.parse(#"{"rev":6,"state":{"googleLive":{"q":"ka","at":1000600},"inject":{"id":"ab12cd","q":"Jupiter","mode":"images","at":1000700},"injectAck":{"id":"ab12cd","at":1000800}}}"#)!
    check(s3.inject?.mode == "images" && s3.ack?.id == "ab12cd", "inject/ack parse")
    let d = EventDiff.diff(old: s2, new: s3, startedAt: start)
    check(d.contains(.liveChanged("ka")) && d.contains(.ackReceived("ab12cd")), "live + ack: \(d)")
    check(RelayState.parse("ikke json") == nil, "ugyldig json → nil")
}

// --- Retning ---
check(SwipeDecoder.direction(dx: 40, dy: 5) == "R", "(40,5) → R")
check(SwipeDecoder.direction(dx: -3, dy: -50) == "U", "(-3,-50) → U")
check(SwipeDecoder.direction(dx: 0, dy: 60) == "D", "(0,60) → D")
check(SwipeDecoder.direction(dx: -45, dy: 10) == "L", "(-45,10) → L")
check(SwipeDecoder.direction(dx: 10, dy: 10) == nil, "(10,10) under min-afstand → nil")

// --- Kort ---
let cards = Presets.cards
check(cards.items.count == 53, "53 kort, fik \(cards.items.count)")
check(cards.duplicateSeqs.isEmpty, "unikke sekvenser: \(cards.duplicateSeqs)")
check(Set(cards.items.map(\.value)).count == 53, "unikke kortnavne")
check(SwipeDecoder.decode("DUD", preset: cards) == "klør 7", "DUD = klør 7")
check(SwipeDecoder.decode("URL", preset: cards) == "spar dame", "URL = spar dame")
check(SwipeDecoder.decode("L", preset: cards) == "ruder konge", "L = ruder konge")
check(SwipeDecoder.decode("DDD", preset: cards) == "joker", "DDD = joker")
check(SwipeDecoder.decode("UU", preset: cards) == "spar es", "UU = spar es")

// --- Planeter + 20-liste ---
check(SwipeDecoder.decode("UU", preset: Presets.planets) == "Jupiter", "UU → Jupiter")
check(SwipeDecoder.decode("RUL", preset: Presets.planets) == nil, "ukendt sekvens → nil")
check(Presets.cities.items.count == 20 && Presets.cities.duplicateSeqs.isEmpty, "20-liste unik")
check(SwipeDecoder.decode("UR", preset: Presets.cities) == "Madrid", "12 (UR) = Madrid")
check(SwipeDecoder.decode("LL", preset: Presets.cities) == "Reykjavik", "44 (LL) = Reykjavik")

// --- Codable + id ---
let round = Presets.decode(Presets.encode(Presets.builtin))
check(round == Presets.builtin, "presets JSON rundtur")
let id = InjectID.make()
check(id.count == 6 && id.allSatisfy { InjectID.alphabet.contains($0) }, "InjectID: \(id)")

if failures > 0 { print("\(failures) fejl"); exit(1) }
print("OK – alle tests bestået")
