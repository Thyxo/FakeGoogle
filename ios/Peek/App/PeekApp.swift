import SwiftUI

@main
struct PeekApp: App {
    @StateObject private var app = AppState()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(app)
                .preferredColorScheme(.dark)
        }
        .onChange(of: phase) { _, p in
            if p == .active { app.becameActive() }
        }
    }
}
