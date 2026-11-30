import SwiftUI
import UIKit

struct RootView: View {
    @EnvironmentObject var app: AppState
    @State private var tab = 0

    var body: some View {
        TabView(selection: $tab) {
            PeekView().tabItem { Label("Peek", systemImage: "eye") }.tag(0)
            SendView().tabItem { Label("Send", systemImage: "paperplane") }.tag(1)
            SwipeTabView().tabItem { Label("Swipe", systemImage: "hand.draw") }.tag(2)
            SettingsView().tabItem { Label("Indstillinger", systemImage: "gearshape") }.tag(3)
        }
        .tint(Color.gBlue)
        .onAppear(perform: idle)
        .onChange(of: tab) { _, _ in idle() }
    }

    /// Skærmen må ikke slukke, mens Peek eller Swipe er åben.
    private func idle() { UIApplication.shared.isIdleTimerDisabled = (tab == 0 || tab == 2) }
}
