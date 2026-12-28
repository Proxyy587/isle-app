// The shelf on macOS: a picture of any file (Quick Look, the same one Finder shows), and carrying files out of the island
// into another app. build.rs compiles this into Isle; shelf.rs calls it.
import AppKit
import ImageIO
import QuickLookThumbnailing

private let lock = NSLock()
private var pictures: [String: NSImage] = [:]

/// PNG of the file no bigger than `side`; the caller frees it. `kind`: 1 a picture of what is in it, 0 only its icon. Waits, so never on the main thread.
@_cdecl("isle_thumb") public func thumb(_ path: UnsafePointer<CChar>, _ side: Int32, _ kind: UnsafeMutablePointer<Int32>, _ out: UnsafeMutablePointer<UnsafeMutableRawPointer?>) -> Int {
    if Thread.isMainThread { return 0 }
    let p = String(cString: path), url = URL(fileURLWithPath: p), size = CGSize(width: Int(side), height: Int(side))
    var image: CGImage?; let over = DispatchSemaphore(value: 0); kind.pointee = 1
    let ask = QLThumbnailGenerator.Request(fileAt: url, size: size, scale: 1, representationTypes: .thumbnail)
    QLThumbnailGenerator.shared.generateBestRepresentation(for: ask) { r, _ in lock.withLock { image = r?.cgImage }; over.signal() }
    if over.wait(timeout: .now() + 8) == .timedOut { QLThumbnailGenerator.shared.cancel(ask) }
    var got = lock.withLock { image }
    if got == nil { // nothing to see in it: the icon of its kind
        kind.pointee = 0
        var r = CGRect(x: 0, y: 0, width: 128, height: 128); got = NSWorkspace.shared.icon(forFile: p).cgImage(forProposedRect: &r, context: nil, hints: nil)
    }
    guard let g = got, let png = NSBitmapImageRep(cgImage: g).representation(using: .png, properties: [:]), let b = malloc(png.count) else { return 0 }
    lock.withLock { if pictures.count > 80 { pictures.removeAll() }; pictures[p] = NSImage(cgImage: g, size: NSSize(width: g.width, height: g.height)) }
    png.copyBytes(to: b.assumingMemoryBound(to: UInt8.self), count: png.count); out.pointee = b; return png.count
}

private final class Carrier: NSObject, NSDraggingSource {
    static let one = Carrier()
    var done: (@convention(c) (Bool) -> Void)?; weak var view: NSView?
    /// A copy, always: taking something from the shelf never moves the file away from where it lives. Not onto the island itself.
    func draggingSession(_ s: NSDraggingSession, sourceOperationMaskFor c: NSDraggingContext) -> NSDragOperation { c == .withinApplication ? [] : [.copy, .generic] }
    func ignoreModifierKeys(for s: NSDraggingSession) -> Bool { true }
    func draggingSession(_ s: NSDraggingSession, endedAt p: NSPoint, operation o: NSDragOperation) {
        // The page saw the button go down but the system took the rest: tell it that the button is up again.
        if let v = view, let w = v.window, let e = NSEvent.mouseEvent(with: .leftMouseUp, location: w.convertPoint(fromScreen: p), modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: w.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 0) { v.mouseUp(with: e) }
        done?(o != [])
    }
}

/// Starts carrying `paths` (one per line) from where the pointer is. Main thread, while the button is held.
@_cdecl("isle_carry") public func carry(_ web: UnsafeMutableRawPointer, _ paths: UnsafePointer<CChar>, _ done: @escaping @convention(c) (Bool) -> Void) -> Bool {
    let list = String(cString: paths).split(separator: "\n").map(String.init)
    return MainActor.assumeIsolated {
        let view = Unmanaged<NSView>.fromOpaque(web).takeUnretainedValue()
        guard let w = view.window, !list.isEmpty, NSEvent.pressedMouseButtons & 1 == 1 else { return false }
        let at = w.mouseLocationOutsideOfEventStream, here = view.convert(at, from: nil)
        guard let e = NSEvent.mouseEvent(with: .leftMouseDragged, location: at, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: w.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1) else { return false }
        let items = list.enumerated().map { (i, p) -> NSDraggingItem in
            let it = NSDraggingItem(pasteboardWriter: NSURL(fileURLWithPath: p)), pic = lock.withLock { pictures[p] } ?? NSWorkspace.shared.icon(forFile: p)
            let k = 72 / max(pic.size.width, pic.size.height, 1), s = NSSize(width: pic.size.width * k, height: pic.size.height * k), off = CGFloat(min(i, 4) * 5)
            it.setDraggingFrame(NSRect(x: here.x - s.width / 2 + off, y: here.y - s.height / 2 + off, width: s.width, height: s.height), contents: pic); return it
        }
        Carrier.one.done = done; Carrier.one.view = view
        let s = view.beginDraggingSession(with: items, event: e, source: Carrier.one)
        s.animatesToStartingPositionsOnCancelOrFail = true; s.draggingFormation = list.count > 1 ? .stack : .none
        return true
    }
}

/// Where an app is, by its id. 0: not on this Mac.
@_cdecl("isle_app") public func app(_ id: UnsafePointer<CChar>, _ out: UnsafeMutablePointer<UInt8>, _ room: Int32) -> Int32 {
    // The installed one before any other copy on the disk.
    let w = NSWorkspace.shared, name = String(cString: id); var urls = [w.urlForApplication(withBundleIdentifier: name)].compactMap { $0 }; if #available(macOS 12, *) { urls = w.urlsForApplications(withBundleIdentifier: name) }
    let all = urls.map(\.path).filter { FileManager.default.fileExists(atPath: $0) }
    guard let p = all.first(where: { $0.hasPrefix("/Applications/") }) ?? all.first(where: { $0.contains("/Applications/") }) ?? all.first else { return 0 }
    let b = Array(p.utf8); guard b.count <= room else { return 0 }; for (i, x) in b.enumerated() { out[i] = x }; return Int32(b.count)
}

/// Images (one per line) as the pages of a PDF: turned the way they were taken, on white, kept as JPEG so the file stays small.
@_cdecl("isle_pages") public func pages(_ paths: UnsafePointer<CChar>, _ to: UnsafePointer<CChar>) -> Bool {
    let out = URL(fileURLWithPath: String(cString: to)); guard let pdf = CGContext(out as CFURL, mediaBox: nil, nil) else { return false }
    for p in String(cString: paths).split(separator: "\n") {
        let ok: Bool = autoreleasepool {
            let how = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 3000] as CFDictionary
            guard let s = CGImageSourceCreateWithURL(URL(fileURLWithPath: String(p)) as CFURL, nil), let g = CGImageSourceCreateThumbnailAtIndex(s, 0, how),
                  let c = CGContext(data: nil, width: g.width, height: g.height, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return false }
            let r = CGRect(x: 0, y: 0, width: g.width, height: g.height); c.setFillColor(CGColor(gray: 1, alpha: 1)); c.fill(r); c.draw(g, in: r); let d = NSMutableData()
            guard let flat = c.makeImage(), let w = CGImageDestinationCreateWithData(d, "public.jpeg" as CFString, 1, nil) else { return false }
            CGImageDestinationAddImage(w, flat, [kCGImageDestinationLossyCompressionQuality: 0.86] as CFDictionary); guard CGImageDestinationFinalize(w), let feed = CGDataProvider(data: d), let j = CGImage(jpegDataProviderSource: feed, decode: nil, shouldInterpolate: true, intent: .defaultIntent) else { return false }
            let k = min(0.75, 842 / CGFloat(max(g.width, g.height))); var box = CGRect(x: 0, y: 0, width: CGFloat(g.width) * k, height: CGFloat(g.height) * k)
            pdf.beginPage(mediaBox: &box); pdf.draw(j, in: box); pdf.endPage(); return true
        }
        if !ok { pdf.closePDF(); try? FileManager.default.removeItem(at: out); return false }
    }
    pdf.closePDF(); return FileManager.default.fileExists(atPath: out.path)
}
