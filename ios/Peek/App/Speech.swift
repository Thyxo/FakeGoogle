import AVFoundation

/// Oplæsning af nye søgninger (fx til en AirPod i øret).
final class Speech {
    static let shared = Speech()
    private let synth = AVSpeechSynthesizer()
    private var configured = false

    private func configure() {
        guard !configured else { return }
        configured = true
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio, options: [.duckOthers, .mixWithOthers])
    }

    func say(_ text: String, spell: Bool) {
        configure()
        try? AVAudioSession.sharedInstance().setActive(true)
        synth.stopSpeaking(at: .immediate)
        var s = text
        if spell {
            // Bogstav for bogstav: "h, u, n, d"
            s = text.map { $0 == " " ? "mellemrum" : String($0) }.joined(separator: ", ")
        }
        let u = AVSpeechUtterance(string: s)
        u.voice = AVSpeechSynthesisVoice(language: "da-DK")
        u.rate = spell ? 0.42 : AVSpeechUtteranceDefaultSpeechRate
        synth.speak(u)
    }
}
