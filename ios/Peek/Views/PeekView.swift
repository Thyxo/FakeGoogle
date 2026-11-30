import SwiftUI

struct PeekView: View {
    @EnvironmentObject var app: AppState
    @State private var hidden = false

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            TopBar()
            Spacer(minLength: 0)
            if app.showLive {
                Text(app.liveText.isEmpty ? " " : "✎ " + app.liveText)
                    .font(.title2)
                    .foregroundStyle(Color.gBlue)
                    .lineLimit(2)
            }
            Text(app.lastSearch?.q ?? "—")
                .font(.system(size: 64, weight: .bold))
                .minimumScaleFactor(0.3)
                .lineLimit(3)
            TimelineView(.periodic(from: .now, by: 1)) { ctx in
                Text(ago(ctx.date)).font(.subheadline).foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)

            if !app.history.isEmpty {
                Caption("Seneste · hold for at sende som inject")
                ScrollView {
                    VStack(alignment: .leading, spacing: 0) {
                        ForEach(Array(app.history.enumerated()), id: \.offset) { _, h in
                            Text(h)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .padding(.vertical, 9)
                                .contentShape(Rectangle())
                                .onLongPressGesture(minimumDuration: 0.6) { app.send(h) }
                            Divider()
                        }
                    }
                }
                .frame(maxHeight: 190)
                InjectStatusView().font(.subheadline)
            }

            HStack(spacing: 10) {
                Button { app.resetSearch() } label: { Text("Nulstil").frame(maxWidth: .infinity) }
                Button { hidden = true } label: { Text("Skjul").frame(maxWidth: .infinity) }
            }
            .buttonStyle(.bordered)
            .controlSize(.large)
        }
        .padding()
        .fullScreenCover(isPresented: $hidden) { BlackScreen { hidden = false } }
    }

    private func ago(_ now: Date) -> String {
        guard let at = app.lastSearch?.at, at > 0 else { return " " }
        let s = max(0, Int(now.timeIntervalSince1970 - at / 1000))
        return s < 60 ? "for \(s) s siden" : "for \(s / 60) min siden"
    }
}
