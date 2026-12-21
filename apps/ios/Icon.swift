// Generate the app icon at build time with macOS Core Graphics.
import AppKit

let folder = URL(fileURLWithPath: "LanXfer/Assets.xcassets/AppIcon.appiconset")
try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
let context = CGContext(data: nil, width: 1024, height: 1024, bitsPerComponent: 8,
                        bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                        bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
let navy = CGColor(red: 0.03, green: 0.09, blue: 0.22, alpha: 1)
let blue = CGColor(red: 0.07, green: 0.30, blue: 0.49, alpha: 1)
let gradient = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(),
                          colors: [blue, navy] as CFArray, locations: nil)!
context.drawLinearGradient(gradient, start: CGPoint(x: 0, y: 1024),
                           end: CGPoint(x: 900, y: 0), options: [.drawsAfterEndLocation])
context.setLineWidth(92)
context.setLineCap(.round)
context.setLineJoin(.round)
for color in [CGColor(gray: 1, alpha: 1), CGColor(red: 0.26, green: 0.94, blue: 0.78, alpha: 1)] {
    context.setStrokeColor(color)
    context.move(to: CGPoint(x: 215, y: 654))
    context.addLine(to: CGPoint(x: 800, y: 654))
    context.move(to: CGPoint(x: 625, y: 829))
    context.addLine(to: CGPoint(x: 800, y: 654))
    context.addLine(to: CGPoint(x: 625, y: 479))
    context.strokePath()
    context.translateBy(x: 1024, y: 1024)
    context.rotate(by: .pi)
}
let bitmap = NSBitmapImageRep(cgImage: context.makeImage()!)
try bitmap.representation(using: .png, properties: [:])!.write(to: folder.appendingPathComponent("Icon.png"))
let info = #"{"info":{"author":"xcode","version":1}}"#
let icon = #"{"images":[{"filename":"Icon.png","idiom":"universal","platform":"ios","size":"1024x1024"}],"info":{"author":"xcode","version":1}}"#
try info.write(to: folder.deletingLastPathComponent().appendingPathComponent("Contents.json"), atomically: true, encoding: .utf8)
try icon.write(to: folder.appendingPathComponent("Contents.json"), atomically: true, encoding: .utf8)
