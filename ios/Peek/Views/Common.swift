import SwiftUI
import UIKit
import CoreImage.CIFilterBuiltins

extension Color {
    static let gBlue = Color(red: 0.54, green: 0.71, blue: 0.97)
    static let card = Color(white: 0.09)
}

/// Rum, forbindelsesprik og #rev.
struct TopBar: View {
    @EnvironmentObject var app: AppState
    var body: some View {
        HStack(spacing: 6) {
            Circle().fill(dot).frame(width: 8, height: 8)
            Text("rum: \(app.cleanRoom)")
            Spacer()
            Text("#\(app.rev)")
        }
        .font(.footnote)
        .foregroundStyle(.secondary)
    }
    private var dot: Color {
        switch app.status {
        case .connected: return .green
        case .connecting: return .yellow
        case .offline: return .red
        }
    }
}

/// "Sender…" → "Sendt" → "✓ Modtaget 0,4 s" / "Ikke modtaget".
struct InjectStatusView: View {
    @EnvironmentObject var app: AppState
    var body: some View {
        Group {
            switch app.inject {
            case .idle: Text(" ")
            case .sending(let q): Text("Sender… \(q)").foregroundStyle(.secondary)
            case .sent(let q): Text("Sendt – \(q)").foregroundStyle(.secondary)
            case .received(let q, let s):
                Text("✓ Modtaget \(String(format: "%.1f", s).replacingOccurrences(of: ".", with: ",")) s – \(q)").foregroundStyle(.green)
            case .notReceived(let q): Text("Ikke modtaget – \(q)").foregroundStyle(.yellow)
            case .failed(let q): Text("Fejl, ikke sendt – \(q)").foregroundStyle(.red)
            }
        }
        .font(.headline)
        .lineLimit(1)
    }
}

/// Fuldskærms-gestusflade i UIKit for præcise touches. Dobbelttryk i hjørnet øverst til venstre (80×80 pt) lukker.
struct TouchPad: UIViewRepresentable {
    var onSwipe: (CGFloat, CGFloat) -> Void
    var onCornerDoubleTap: () -> Void

    func makeUIView(context: Context) -> TouchPadUIView { TouchPadUIView() }
    func updateUIView(_ v: TouchPadUIView, context: Context) {
        v.onSwipe = onSwipe
        v.onCornerDoubleTap = onCornerDoubleTap
    }
}

final class TouchPadUIView: UIView {
    var onSwipe: ((CGFloat, CGFloat) -> Void)?
    var onCornerDoubleTap: (() -> Void)?
    private var start: CGPoint?
    private var lastCornerTap: CFTimeInterval = 0

    override init(frame: CGRect) {
        super.init(frame: frame)
        isMultipleTouchEnabled = false
        backgroundColor = .clear
    }
    required init?(coder: NSCoder) { fatalError() }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
        guard let t = touches.first else { return }
        let p = t.location(in: self)
        if p.x < 80 && p.y < 80 {
            let now = CACurrentMediaTime()
            if now - lastCornerTap < 0.4 {
                lastCornerTap = 0
                start = nil
                onCornerDoubleTap?()
                return
            }
            lastCornerTap = now
        }
        start = p
    }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {
        guard let s = start, let t = touches.first else { return }
        start = nil
        let p = t.location(in: self)
        onSwipe?(p.x - s.x, p.y - s.y)
    }

    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) { start = nil }
}

/// Helsort skærm (Skjul). Dobbelttryk øverst til venstre lukker.
struct BlackScreen: View {
    var close: () -> Void
    var body: some View {
        TouchPad(onSwipe: { _, _ in }, onCornerDoubleTap: close)
            .background(Color.black)
            .ignoresSafeArea()
            .statusBarHidden(true)
            .persistentSystemOverlays(.hidden)
            .defersSystemGestures(on: .all)
    }
}

struct QRCodeView: View {
    let text: String
    var body: some View {
        if let img = Self.make(text) {
            Image(uiImage: img)
                .interpolation(.none)
                .resizable()
                .scaledToFit()
                .padding(10)
                .background(Color.white)
                .clipShape(RoundedRectangle(cornerRadius: 8))
        }
    }
    static func make(_ text: String) -> UIImage? {
        let f = CIFilter.qrCodeGenerator()
        f.message = Data(text.utf8)
        f.correctionLevel = "M"
        guard let out = f.outputImage?.transformed(by: CGAffineTransform(scaleX: 10, y: 10)),
              let cg = CIContext().createCGImage(out, from: out.extent) else { return nil }
        return UIImage(cgImage: cg)
    }
}

/// Sektionsoverskrift i samme stil på alle skærme.
struct Caption: View {
    let text: String
    init(_ t: String) { text = t }
    var body: some View {
        Text(text.uppercased()).font(.caption.weight(.semibold)).foregroundStyle(.secondary).padding(.top, 6)
    }
}
