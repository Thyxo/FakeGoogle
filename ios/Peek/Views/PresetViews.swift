import SwiftUI
import UIKit

struct PresetListView: View {
    @EnvironmentObject var app: AppState
    @State private var editing: Preset?
    @State private var isNew = false
    @State private var importMsg: String?

    var body: some View {
        List {
            Section("Indbyggede") {
                ForEach(Presets.builtin) { p in
                    HStack {
                        VStack(alignment: .leading) {
                            Text(p.name)
                            Text("\(p.items.count) punkter").font(.caption).foregroundStyle(.secondary)
                        }
                        Spacer()
                        Button("Kopiér") {
                            var c = p
                            c.id = "egen-" + InjectID.make()
                            c.name += " (kopi)"
                            c.builtin = nil
                            isNew = true
                            editing = c
                        }
                        .buttonStyle(.borderless)
                    }
                }
            }
            Section("Egne") {
                if app.customPresets.isEmpty {
                    Text("Ingen endnu").foregroundStyle(.secondary)
                }
                ForEach(app.customPresets) { p in
                    Button {
                        isNew = false
                        editing = p
                    } label: {
                        VStack(alignment: .leading) {
                            Text(p.name).foregroundStyle(.primary)
                            Text("\(p.items.count) punkter").font(.caption).foregroundStyle(.secondary)
                        }
                    }
                }
                .onDelete { idx in idx.map { app.customPresets[$0].id }.forEach { app.deletePreset($0) } }
            }
            Section {
                Button("+ Ny liste") {
                    isNew = true
                    editing = Preset(id: "egen-" + InjectID.make(), name: "Ny liste", mode: nil, items: [])
                }
                ShareLink("Eksportér (JSON)", item: app.exportJSON())
                Button("Importér fra udklipsholder") {
                    let n = app.importJSON(UIPasteboard.general.string ?? "")
                    importMsg = n > 0 ? "\(n) preset(s) importeret" : "Ingen gyldig JSON i udklipsholderen"
                }
            } footer: {
                Text("Swipe-koder: U=op, R=højre, D=ned, L=venstre. Samme format som send.html (deles som JSON).")
            }
        }
        .navigationTitle("Presets")
        .sheet(item: $editing) { p in
            PresetEditorView(preset: p, isNew: isNew)
        }
        .alert(importMsg ?? "", isPresented: Binding(get: { importMsg != nil }, set: { if !$0 { importMsg = nil } })) {
            Button("OK", role: .cancel) {}
        }
    }
}

struct PresetEditorView: View {
    @EnvironmentObject var app: AppState
    @Environment(\.dismiss) private var dismiss

    struct Row: Identifiable { let id = UUID(); var seq: String; var value: String }

    let original: Preset
    let isNew: Bool
    @State private var name: String
    @State private var mode: SearchMode
    @State private var rows: [Row]
    @State private var showGen = false
    @State private var names = ""
    @State private var error: String?

    init(preset: Preset, isNew: Bool) {
        original = preset
        self.isNew = isNew
        _name = State(initialValue: preset.name)
        _mode = State(initialValue: preset.searchMode)
        _rows = State(initialValue: preset.items.map { Row(seq: $0.seq, value: $0.value) })
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Navn", text: $name)
                    Picker("Søgetype", selection: $mode) {
                        ForEach(SearchMode.allCases) { Text($0.title).tag($0) }
                    }
                }
                Section {
                    ForEach($rows) { $r in
                        HStack {
                            TextField("UR", text: $r.seq)
                                .font(.body.monospaced())
                                .textInputAutocapitalization(.characters)
                                .autocorrectionDisabled()
                                .frame(width: 80)
                            TextField("Værdi", text: $r.value)
                        }
                    }
                    .onDelete { rows.remove(atOffsets: $0) }
                    Button("+ Række") { rows.append(Row(seq: "", value: "")) }
                    Button("20-liste fra navne…") { showGen = true }
                } header: { Text("Sekvens → værdi") } footer: {
                    Text("U=op, R=højre, D=ned, L=venstre. Flere sekvenser må give samme værdi. Værdien må være en URL.")
                }
                if !isNew {
                    Section {
                        Button("Slet liste", role: .destructive) { app.deletePreset(original.id); dismiss() }
                    }
                }
            }
            .navigationTitle(isNew ? "Ny liste" : "Redigér")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Luk") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Gem", action: save) }
            }
            .alert(error ?? "", isPresented: Binding(get: { error != nil }, set: { if !$0 { error = nil } })) {
                Button("OK", role: .cancel) {}
            }
            .sheet(isPresented: $showGen) {
                NavigationStack {
                    VStack(alignment: .leading) {
                        Text("20 navne, ét pr. linje eller adskilt af komma. De får numrene 1–4 og 11–44 (cifrene 1–4 = U R D L).")
                            .font(.footnote).foregroundStyle(.secondary)
                        TextEditor(text: $names)
                            .scrollContentBackground(.hidden)
                            .padding(8)
                            .background(RoundedRectangle(cornerRadius: 10).fill(Color.card))
                    }
                    .padding()
                    .navigationTitle("20-liste")
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) { Button("Annullér") { showGen = false } }
                        ToolbarItem(placement: .confirmationAction) {
                            Button("Lav") {
                                let list = names.split(whereSeparator: { $0 == "\n" || $0 == "," })
                                    .map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
                                rows = Presets.list20(id: "x", name: "", names: list).items.map { Row(seq: $0.seq, value: $0.value) }
                                showGen = false
                            }
                        }
                    }
                }
            }
        }
    }

    private func save() {
        let items = rows.map { r in
            PresetItem(seq: String(r.seq.uppercased().filter { "URDL".contains($0) }),
                       value: r.value.trimmingCharacters(in: .whitespaces))
        }.filter { !$0.seq.isEmpty && !$0.value.isEmpty }
        let p = Preset(id: original.id, name: name.trimmingCharacters(in: .whitespaces).isEmpty ? "Uden navn" : name,
                       mode: mode == .auto ? nil : mode.rawValue, items: items)
        if !p.duplicateSeqs.isEmpty {
            error = "Samme sekvens bruges flere gange: " + p.duplicateSeqs.joined(separator: ", ")
            return
        }
        app.savePreset(p)
        dismiss()
    }
}
