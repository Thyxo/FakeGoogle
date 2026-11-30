import SwiftUI

struct SendView: View {
    @EnvironmentObject var app: AppState
    @State private var text = ""
    @FocusState private var focused: Bool

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                TopBar()
                TextField("fx Jupiter", text: $text)
                    .font(.title2)
                    .padding(14)
                    .background(RoundedRectangle(cornerRadius: 12).fill(Color.card))
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .submitLabel(.send)
                    .focused($focused)
                    .onSubmit { app.send(text) }
                Button { app.send(text) } label: {
                    Text("THUMP").font(.title.weight(.heavy)).tracking(2)
                        .frame(maxWidth: .infinity).padding(.vertical, 12)
                }
                .buttonStyle(.borderedProminent)
                .foregroundStyle(.black)
                InjectStatusView()

                Caption("Søgetype")
                Picker("Søgetype", selection: $app.sendMode) {
                    ForEach(SearchMode.allCases) { Text($0.title).tag($0) }
                }
                .pickerStyle(.segmented)

                Caption("Hurtig-liste")
                Picker("Preset", selection: $app.quickPresetID) {
                    ForEach(app.allPresets) { Text($0.name).tag($0.id) }
                }
                .pickerStyle(.menu)
                let p = app.preset(app.quickPresetID)
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 100), spacing: 6)], spacing: 6) {
                    ForEach(Array(p.items.enumerated()), id: \.offset) { _, it in
                        Button {
                            text = it.value
                            app.send(it.value, mode: app.sendMode == .auto ? p.searchMode : app.sendMode)
                        } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(it.value).lineLimit(1)
                                Text(it.seq).font(.caption2.monospaced()).foregroundStyle(.secondary)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(10)
                            .background(RoundedRectangle(cornerRadius: 10).fill(Color.card))
                        }
                        .buttonStyle(.plain)
                    }
                }

                Button(role: .destructive) { app.resetInject() } label: {
                    Text("Nulstil inject").frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
                .controlSize(.large)
                .padding(.top, 8)
            }
            .padding()
        }
        .scrollDismissesKeyboard(.interactively)
    }
}
