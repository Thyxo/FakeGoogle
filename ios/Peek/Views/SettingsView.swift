import SwiftUI
import UIKit

struct SettingsView: View {
    @EnvironmentObject var app: AppState
    @State private var roomDraft = ""
    @State private var relayDraft = ""

    var body: some View {
        NavigationStack {
            Form {
                Section("Rum") {
                    HStack {
                        TextField("rum", text: $roomDraft)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .onSubmit { app.room = roomDraft }
                        Button("Tilfældigt") { app.randomRoom(); roomDraft = app.room }
                            .buttonStyle(.borderless)
                    }
                    if roomDraft != app.room {
                        Button("Brug \"\(roomDraft)\"") { app.room = roomDraft }
                    }
                    Text(app.spectatorURL).font(.footnote).textSelection(.enabled)
                    HStack {
                        Spacer()
                        QRCodeView(text: app.spectatorURL).frame(width: 190, height: 190)
                        Spacer()
                    }
                    Button("Kopiér tilskuer-URL") { UIPasteboard.general.string = app.spectatorURL }
                }

                Section("Feedback") {
                    Toggle("Haptik pr. swipe", isOn: $app.hapticPerSwipe)
                    Toggle("Søgnings-haptik i Swipe", isOn: $app.hapticOnSearchInSwipe)
                    Toggle("Oplæsning (dansk stemme)", isOn: $app.speak)
                    Toggle("Stav ordet", isOn: $app.spell).disabled(!app.speak)
                    Toggle("Lokal notifikation", isOn: $app.localNotify)
                        .onChange(of: app.localNotify) { _, on in
                            if on { Notifier.requestAuthorization { ok in if !ok { app.localNotify = false } } }
                        }
                    Toggle("Vis live-tekst", isOn: $app.showLive)
                }

                Section("Swipe") {
                    VStack(alignment: .leading) {
                        Text("Matching period: \(String(format: "%.1f", app.matchingPeriod).replacingOccurrences(of: ".", with: ",")) s")
                        Slider(value: $app.matchingPeriod, in: 0.8...4.0, step: 0.1)
                    }
                    NavigationLink("Presets") { PresetListView() }
                }

                Section {
                    TextField("ntfy-emne", text: $app.ntfyTopic)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                } header: { Text("ntfy") } footer: {
                    Text("Kun til info. Fake Google sender hver søgning til ntfy-emnet i config.js. Abonnér på samme emne i ntfy-appen, så får du notifikation (også på Apple Watch), når Peek er i baggrunden eller telefonen er låst.")
                }

                Section {
                    TextField("Relay", text: $relayDraft)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .keyboardType(.URL)
                        .onSubmit { app.relayURL = relayDraft }
                    TextField("Fake Google-side", text: $app.siteURL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .keyboardType(.URL)
                    Button("Standard") {
                        relayDraft = AppState.defaultRelay
                        app.relayURL = AppState.defaultRelay
                        app.siteURL = AppState.defaultSite
                    }
                } header: { Text("Relay") } footer: {
                    Text("Haptik virker kun med appen i forgrunden. Hold Peek eller Swipe åben (skærmen slukker ikke) og brug Skjul for sort skærm.")
                }

                Section {
                    LabeledContent("Version", value: Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")
                    LabeledContent("Build", value: Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "")
                }
            }
            .navigationTitle("Indstillinger")
            .navigationBarTitleDisplayMode(.inline)
        }
        .onAppear {
            roomDraft = app.room
            relayDraft = app.relayURL
        }
    }
}
