import SwiftUI
import UniformTypeIdentifiers

@main
struct LanXferApp: App {
    @StateObject private var transfer = Transfer()

    var body: some Scene {
        WindowGroup {
            Home(transfer: transfer, nearby: transfer.nearby)
                .tint(Color(red: 0.02, green: 0.52, blue: 0.50))
        }
    }
}

struct Home: View {
    @ObservedObject var transfer: Transfer
    @ObservedObject var nearby: Nearby
    @State private var receiving = false
    @State private var picking = false
    @State private var confirmUnverified = false
    @State private var showPin = false
    @Environment(\.scenePhase) private var scene

    private var state: Status { transfer.status }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    HStack(spacing: 16) {
                        Image(systemName: "arrow.left.arrow.right")
                            .font(.title.bold()).foregroundStyle(.mint)
                            .frame(width: 54, height: 54)
                            .background(Color(red: 0.04, green: 0.15, blue: 0.26), in: RoundedRectangle(cornerRadius: 15))
                        VStack(alignment: .leading, spacing: 4) {
                            Text("LanXfer").font(.largeTitle.bold())
                            Label("Local Wi-Fi", systemImage: "wifi")
                                .font(.subheadline).foregroundStyle(.secondary)
                        }
                    }
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())
                }
                if transfer.running {
                    activity
                } else {
                    if state.phase != "idle" {
                        result
                    }
                    Picker("Direction", selection: $receiving) {
                        Text("Send").tag(false)
                        Text("Receive").tag(true)
                    }
                    .pickerStyle(.segmented)
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
                    .onChange(of: receiving) {
                        nearby.stop()
                        transfer.status = Status(phase: "idle")
                    }
                    if receiving { receiver } else { sender }
                }
            }
            .scrollDismissesKeyboard(.interactively)
            .navigationBarTitleDisplayMode(.inline)
            .onChange(of: scene) {
                if scene == .background {
                    nearby.stop()
                    transfer.cancel()
                }
            }
            .fileImporter(isPresented: $picking, allowedContentTypes: [.data], allowsMultipleSelection: true) { response in
                switch response {
                case .success(let files): transfer.files = files
                case .failure(let error):
                    transfer.status = Status(phase: "failed", error: error.localizedDescription)
                }
            }
            .alert("Receiver identity unverified", isPresented: $confirmUnverified) {
                Button("Send anyway") { transfer.send() }
                Button("Cancel", role: .cancel) {}
            } message: {
                Text("Anyone on this network could claim this address. Enter the receiver’s fingerprint to verify its identity before sending private files.")
            }
        }
    }

    @ViewBuilder private var sender: some View {
        Section("Files") {
            ForEach(transfer.files, id: \.self) { url in
                Label(url.lastPathComponent, systemImage: "doc")
            }
            Button { picking = true } label: {
                Label(transfer.files.isEmpty ? "Choose files" : "Change selection", systemImage: "folder.badge.plus")
            }
        }
        Section {
            Button { nearby.search() } label: { Label("Find nearby devices", systemImage: "antenna.radiowaves.left.and.right") }
            if let hint = nearby.hint { Text(hint).font(.footnote) }
            ForEach(nearby.devices.keys.sorted(), id: \.self) { name in
                Button {
                    transfer.address = nearby.devices[name] ?? ""
                    transfer.fingerprint = ""
                } label: {
                    VStack(alignment: .leading) {
                        Text(name).lineLimit(1)
                        Text(nearby.devices[name] ?? "").font(.caption.monospaced()).foregroundStyle(.secondary)
                    }
                }
            }
            TextField("192.168.1.20:45454", text: $transfer.address)
                .keyboardType(.numbersAndPunctuation)
                .textInputAutocapitalization(.never).autocorrectionDisabled()
            DisclosureGroup("Verify fingerprint", isExpanded: $showPin) {
                TextField("64 hexadecimal characters", text: $transfer.fingerprint, axis: .vertical)
                    .textInputAutocapitalization(.never).autocorrectionDisabled().font(.callout.monospaced())
            }
        } header: {
            Text("Receiver")
        } footer: {
            Text("Select a device or enter its IPv4 address and port. Both devices must be on the same network.")
        }
        primary("Send files", icon: "arrow.up.right") {
            if transfer.fingerprint.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                confirmUnverified = true
            } else {
                transfer.send()
            }
        }
        .disabled(transfer.files.isEmpty || transfer.address.isEmpty)
    }

    @ViewBuilder private var receiver: some View {
        Section {
            Label("Approve each transfer", systemImage: "checkmark.shield")
            Label("Find received files in Files → On My iPhone → LanXfer", systemImage: "folder")
        } footer: {
            Text("Use a trusted Wi-Fi network. Keep LanXfer open until the transfer finishes.")
        }
        primary("Start receiving", icon: "arrow.down.left") { transfer.receive() }
    }

    private func primary(_ title: String, icon: String, perform: @escaping () -> Void) -> some View {
        Button(action: perform) {
            Label(title, systemImage: icon).font(.headline).frame(maxWidth: .infinity).padding(.vertical, 6)
        }
        .buttonStyle(.borderedProminent).controlSize(.large)
        .listRowInsets(EdgeInsets()).listRowBackground(Color.clear)
    }

    @ViewBuilder private var activity: some View {
        switch state.phase {
        case "listening":
            Section("Ready to receive") {
                if let hint = nearby.hint { Text(hint).font(.footnote) }
                if let port = state.port {
                    Text(nearby.wifiAddress.map { "\($0):\(port)" } ?? "Port \(port) · Check Wi-Fi")
                        .font(.title3.monospaced().bold()).textSelection(.enabled)
                }
                if let pin = state.fingerprint {
                    DisclosureGroup("This session’s fingerprint") {
                        Text(pin).font(.footnote.monospaced()).textSelection(.enabled)
                    }
                }
                Label("Waiting for a sender", systemImage: "dot.radiowaves.left.and.right").foregroundStyle(.secondary)
            }
        case "approval":
            Section("Incoming transfer") {
                Text("\(state.files ?? 0) files · \(state.size)").font(.title2.bold())
                Text("From \(state.peer ?? "unknown")").font(.callout.monospaced())
                Text("Accept only if you recognize this address and expect these files.").font(.footnote)
                Button("Accept and save") { transfer.answer(true) }
                Button("Decline", role: .destructive) { transfer.answer(false) }
            }
        default:
            Section {
                if state.phase == "transferring" || state.phase == "paused" {
                    Text(state.phase == "paused" ? "Paused by peer" : state.file ?? "Transferring")
                    ProgressView(value: Double(state.done ?? 0), total: Double(max(1, state.bytes ?? 0)))
                    Text("\(ByteCountFormatter.string(fromByteCount: Int64(clamping: state.done ?? 0), countStyle: .file)) of \(state.size)")
                        .font(.footnote.monospacedDigit())
                } else {
                    HStack {
                        ProgressView()
                        Text(state.phase == "offering" ? "Waiting for approval…" :
                                state.phase == "completed" ? "Finishing…" : "Connecting…")
                    }
                }
            }
        }
        if state.phase != "approval" {
            Section {
                Button("Cancel", role: .destructive) { transfer.cancel() }
            } footer: {
                Text("Keep LanXfer open. Leaving the app stops the transfer.")
            }
        }
    }

    @ViewBuilder private var result: some View {
        Section {
            if state.phase == "success" {
                Label(receiving ? "Saved in Files → On My iPhone → LanXfer" : "Files sent", systemImage: "checkmark.circle.fill")
                    .foregroundStyle(.teal)
                Text("\(state.files ?? 0) files · \(state.size)").font(.subheadline)
            } else if let error = state.error {
                Label("Transfer failed", systemImage: "exclamationmark.triangle").foregroundStyle(.orange)
                Text(error).font(.callout).textSelection(.enabled)
            } else {
                Text(state.phase == "rejected" ? "Offer declined" : "Transfer cancelled")
            }
        }
    }
}
