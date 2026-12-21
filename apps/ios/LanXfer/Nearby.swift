import Foundation
import Combine

// Use the system Bonjour implementation on iPhone. LanXfer's QUIC endpoints use IPv4.
final class Nearby: NSObject, ObservableObject, NetServiceBrowserDelegate, NetServiceDelegate {
    @Published var devices: [String: String] = [:]
    @Published var hint: String?
    private var browser: NetServiceBrowser?
    private var resolving: [String: NetService] = [:]
    private var advertised: NetService?
    private let type = "_lanxfer._udp."

    func search() {
        stop()
        hint = nil
        let browser = NetServiceBrowser()
        self.browser = browser
        browser.delegate = self
        browser.searchForServices(ofType: type, inDomain: "local.")
    }

    func publish(port: Int, fingerprint: String) {
        stop()
        hint = nil
        let short = String(fingerprint.prefix(8))
        let service = NetService(domain: "local.", type: type, name: "iPhone-\(short)", port: Int32(port))
        advertised = service
        service.delegate = self
        let properties = ["v": "1", "name": "iPhone", "id": short, "os": "ios"]
        service.setTXTRecord(NetService.data(fromTXTRecord: properties.mapValues { Data($0.utf8) }))
        service.publish()
    }

    func stop() {
        browser?.stop()
        browser = nil
        advertised?.stop()
        advertised = nil
        resolving.values.forEach { $0.stop() }
        resolving.removeAll()
        devices.removeAll()
    }

    func netServiceBrowser(_ sender: NetServiceBrowser, didFind service: NetService, moreComing: Bool) {
        guard sender === browser else { return }
        resolving[service.name] = service
        service.delegate = self
        service.resolve(withTimeout: 6)
    }

    func netServiceBrowser(_ sender: NetServiceBrowser, didRemove service: NetService, moreComing: Bool) {
        guard sender === browser else { return }
        resolving.removeValue(forKey: service.name)?.stop()
        devices[service.name] = nil
    }

    func netServiceDidResolveAddress(_ sender: NetService) {
        guard resolving[sender.name] === sender, sender.port > 0 else { return }
        for data in sender.addresses ?? [] where data.count >= MemoryLayout<sockaddr_in>.size {
            var address = data.withUnsafeBytes { $0.loadUnaligned(as: sockaddr_in.self) }
            if address.sin_family == AF_INET, let host = numericAddress(&address.sin_addr) {
                devices[sender.name] = "\(host):\(sender.port)"
                return
            }
        }
    }

    func netServiceBrowser(_ browser: NetServiceBrowser, didNotSearch errorDict: [String: NSNumber]) {
        hint = "Check Local Network access in Settings or enter the address manually."
    }

    func netService(_ sender: NetService, didNotPublish errorDict: [String: NSNumber]) {
        hint = "Discovery unavailable. Check Local Network access or try the address below."
    }

    private func numericAddress(_ address: inout in_addr) -> String? {
        var buffer = [CChar](repeating: 0, count: Int(INET_ADDRSTRLEN))
        guard inet_ntop(AF_INET, &address, &buffer, socklen_t(INET_ADDRSTRLEN)) != nil else { return nil }
        return String(cString: buffer)
    }

    var wifiAddress: String? {
        var list: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&list) == 0 else { return nil }
        defer { freeifaddrs(list) }
        var next = list
        while let item = next?.pointee {
            next = item.ifa_next
            guard String(cString: item.ifa_name) == "en0",
                  let address = item.ifa_addr, address.pointee.sa_family == AF_INET else { continue }
            var ip = address.withMemoryRebound(to: sockaddr_in.self, capacity: 1) { $0.pointee.sin_addr }
            return numericAddress(&ip)
        }
        return nil
    }
}
