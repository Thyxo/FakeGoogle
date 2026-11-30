import SwiftUI
import UIKit

struct SwipeTabView: View {
    @EnvironmentObject var app: AppState
    @State private var running = false
    @State private var practice = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                TopBar()
                Caption("Preset")
                Picker("Preset", selection: $app.swipePresetID) {
                    ForEach(app.allPresets) { Text($0.name).tag($0.id) }
                }
                .pickerStyle(.menu)
                Toggle("Øve-tilstand (sender ikke)", isOn: $practice)
                Text("Matching period: \(String(format: "%.1f", app.matchingPeriod).replacingOccurrences(of: ".", with: ",")) s")
                    .foregroundStyle(.secondary)
                Slider(value: $app.matchingPeriod, in: 0.8...4.0, step: 0.1)
                Button { running = true } label: {
                    Text("Start").font(.title2.weight(.bold)).frame(maxWidth: .infinity).padding(.vertical, 10)
                }
                .buttonStyle(.borderedProminent)
                .foregroundStyle(.black)
                InjectStatusView()

                Text("Skærmen bliver helt sort. Swipe op/højre/ned/venstre. Efter matching period uden nye swipes slås sekvensen op og sendes. Ingen match = fejl-haptik, intet sendes (nonsens-swipes + vent = fortryd). Luk: dobbelttryk øverst til venstre.")
                    .font(.footnote).foregroundStyle(.secondary)

                Caption("Koder")
                let p = app.preset(app.swipePresetID)
                ForEach(Array(p.items.enumerated()), id: \.offset) { _, it in
                    HStack {
                        Text(SwipeDecoder.arrows(it.seq)).font(.body.monospaced()).frame(width: 70, alignment: .leading)
                        Text(it.value)
                        Spacer()
                    }
                    .font(.subheadline)
                }
            }
            .padding()
        }
        .fullScreenCover(isPresented: $running) {
            SwipePadView(practice: practice) { running = false }
        }
    }
}

/// Lomme-tilstand: helsort skærm, hele skærmen er gestusflade.
struct SwipePadView: View {
    @EnvironmentObject var app: AppState
    let practice: Bool
    let close: () -> Void
    @State private var seq = ""
    @State private var result = ""
    @State private var work: DispatchWorkItem?

    var body: some View {
        ZStack {
            TouchPad(onSwipe: swipe, onCornerDoubleTap: close)
                .background(Color.black)
                .ignoresSafeArea()
            if practice {
                VStack(spacing: 10) {
                    Text(SwipeDecoder.arrows(seq)).font(.system(size: 56, weight: .bold, design: .monospaced))
                    Text(seq.isEmpty ? result : (SwipeDecoder.decode(seq, preset: app.preset(app.swipePresetID)) ?? "–"))
                        .font(.largeTitle.bold()).foregroundStyle(Color.gBlue)
                    Text("Øve · \(app.preset(app.swipePresetID).name) · sender ikke")
                        .font(.footnote).foregroundStyle(.gray)
                }
                .allowsHitTesting(false)
            }
        }
        .statusBarHidden(true)
        .persistentSystemOverlays(.hidden)
        .defersSystemGestures(on: .all)
        .onAppear {
            app.inSwipePad = true
            UIApplication.shared.isIdleTimerDisabled = true
        }
        .onDisappear {
            app.inSwipePad = false
            work?.cancel()
        }
    }

    private func swipe(_ dx: CGFloat, _ dy: CGFloat) {
        guard let d = SwipeDecoder.direction(dx: Double(dx), dy: Double(dy)) else { return }
        seq.append(d)
        result = ""
        if app.hapticPerSwipe { Haptics.swipe() }
        work?.cancel()
        let w = DispatchWorkItem { commit() }
        work = w
        DispatchQueue.main.asyncAfter(deadline: .now() + app.matchingPeriod, execute: w)
    }

    private func commit() {
        let p = app.preset(app.swipePresetID)
        if let v = SwipeDecoder.decode(seq, preset: p) {
            if practice { Haptics.sent(); result = v }
            else { app.send(v, mode: app.sendMode == .auto ? p.searchMode : app.sendMode) }
        } else {
            Haptics.error()
            result = practice ? "ingen match" : ""
        }
        seq = ""
    }
}
