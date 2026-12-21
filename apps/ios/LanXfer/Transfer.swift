import SwiftUI

struct Status: Decodable {
    let phase: String
    var port: Int?
    var fingerprint: String?
    var peer: String?
    var files: UInt64?
    var bytes: UInt64?
    var done: UInt64?
    var file: String?
    var error: String?

    var size: String {
        ByteCountFormatter.string(fromByteCount: Int64(clamping: bytes ?? 0), countStyle: .file)
    }
}

@MainActor
final class Transfer: ObservableObject {
    @Published var status = Status(phase: "idle")
    @Published var running = false
    @Published var files: [URL] = []
    @Published var address = ""
    @Published var fingerprint = ""
    let nearby = Nearby()
    private var handle: OpaquePointer?

    func send() {
        guard !running, !files.isEmpty else { return }
        let urls = files.filter { $0.startAccessingSecurityScopedResource() }
        let request: [String: Any] = [
            "action": "send", "id": UUID().uuidString, "paths": files.map(\.path),
            "address": address, "fingerprint": fingerprint
        ]
        start(request, scoped: urls)
    }

    func receive() {
        guard !running else { return }
        let id = UUID().uuidString
        let staging = FileManager.default.temporaryDirectory.appendingPathComponent(id)
        let destination = URL.documentsDirectory.appendingPathComponent("Transfer \(id.prefix(8))")
        start(["action": "receive", "staging": staging.path, "destination": destination.path],
              staging: staging)
    }

    private func start(_ request: [String: Any], scoped: [URL] = [], staging: URL? = nil) {
        nearby.stop()
        running = true
        status = Status(phase: "starting")
        Task {
            defer {
                if let handle { lx_destroy(handle) }
                handle = nil
                scoped.forEach { $0.stopAccessingSecurityScopedResource() }
                if let staging { try? FileManager.default.removeItem(at: staging) }
                nearby.stop()
                running = false
                UIApplication.shared.isIdleTimerDisabled = false
            }
            UIApplication.shared.isIdleTimerDisabled = true
            do {
                let data = try JSONSerialization.data(withJSONObject: request)
                guard let session = String(decoding: data, as: UTF8.self).withCString({ lx_start($0) })
                else { throw CocoaError(.fileReadUnknown) }
                handle = session
                var published = false
                while true {
                    let next = try snapshot(session)
                    if next.phase == "listening", !published, let port = next.port, let pin = next.fingerprint {
                        nearby.publish(port: port, fingerprint: pin)
                        published = true
                    }
                    if next.phase == "approval", published {
                        nearby.stop()
                        published = false
                    }
                    status = next
                    if ["success", "failed", "rejected", "cancelled"].contains(next.phase) {
                        if next.phase == "success" { files = [] }
                        return
                    }
                    try await Task.sleep(for: .milliseconds(150))
                }
            } catch {
                status = Status(phase: "failed", error: error.localizedDescription)
            }
        }
    }

    private func snapshot(_ session: OpaquePointer) throws -> Status {
        guard let text = lx_poll(session) else { throw CocoaError(.fileReadCorruptFile) }
        defer { lx_free_string(text) }
        return try JSONDecoder().decode(Status.self, from: Data(String(cString: text).utf8))
    }

    func answer(_ accepted: Bool) {
        if let handle { lx_answer(handle, accepted) }
    }

    func cancel() {
        if let handle { lx_cancel(handle) }
    }
}
