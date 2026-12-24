// The two things macOS only offers to Swift: the newer on-device speech engine (macOS 26) and pictures of the screen
// (macOS 14). build.rs compiles this into Isle; Rust calls the few C functions below and keeps everything else.
import AppKit
import AVFoundation
import CoreGraphics
import Foundation
import ImageIO
import PDFKit
import ScreenCaptureKit
import Speech
import WebKit

/// Waits for something asynchronous. Only ever called from Rust's own worker threads.
private final class Box<T>: @unchecked Sendable { let lock = NSLock(); var value: T? }
private func wait<T: Sendable>(_ seconds: Double, _ work: @escaping @Sendable () async -> T?) -> T? {
    let box = Box<T>(), done = DispatchSemaphore(value: 0)
    let task = Task.detached(priority: .userInitiated) { let v = await work(); box.lock.withLock { box.value = v }; done.signal() }
    if done.wait(timeout: .now() + seconds) == .timedOut { task.cancel() }
    return box.lock.withLock { box.value }
}

// ---- hearing ------------------------------------------------------------------------------------------------------

/// id, kind, text. Kinds: 1 so far, 2 the final words, 3 the same words as the second engine heard them, 4 it broke, 5 what the careful engine has got to (always just before a 1).
public typealias Say = @convention(c) (UInt64, Int32, UnsafePointer<CChar>) -> Void

#if NEW_SPEECH
/// Two engines hear the same sound. The careful one gives the words that count, a moment after you stop. The quick one
/// shows words while you speak, knows the names it was given, and its version is a second opinion on names.
@available(macOS 26.0, *)
private final class Hearing: @unchecked Sendable {
    let id: UInt64, say: Say
    private let sound: AsyncStream<[Float]>, give: AsyncStream<[Float]>.Continuation
    private let lock = NSLock()
    private var work: Task<Void, Never>?
    private var sure = "", sureEnd = 0.0, near = "", nearEnd = 0.0, firm = "", quickDone: [(Double, String)] = [], quickNow: [(Double, String)] = [], shown = "", over = false

    init(id: UInt64, say: @escaping Say) {
        self.id = id; self.say = say
        (sound, give) = AsyncStream<[Float]>.makeStream()
    }
    func feed(_ p: UnsafePointer<Float>, _ n: Int) { give.yield(Array(UnsafeBufferPointer(start: p, count: n))) }
    func finish() { give.finish() }
    func cancel() { lock.withLock { over = true }; give.finish(); work?.cancel() }

    private func tell(_ kind: Int32, _ s: String) { let stop = lock.withLock { over }; if !stop { s.withCString { say(id, kind, $0) } } }
    /// What to show: the careful engine's words, then what only the quick one has got to.
    private func show() {
        let now: (String, String)? = lock.withLock {
            let quick = (quickDone + quickNow).filter { $0.0 > sureEnd }, words = split(near)
            var open = words
            if words.isEmpty { open = split(quick.map(\.1).joined()) } else {
                // The careful engine is behind, and its last word may be half a word. The quick one goes on from the word before it.
                let heard = split(quick.map(\.1).joined()), kept = words.dropLast()
                let at = heard.indices.last { i in kept.last.map { bare($0) == bare(heard[i]) && abs(i + 1 - kept.count) <= 3 } ?? false }
                if let at { if heard.count - at > 2 { open = Array(kept) + heard[(at + 1)...] } }
                else { open += split(quick.filter { $0.0 > nearEnd }.map(\.1).joined()) }
            }
            let all = tidy(sure + " " + open.joined(separator: " ")), sound = tidy(sure + " " + near)
            if all.isEmpty || (all == shown && sound == firm) { return nil }
            shown = all; firm = sound; return (all, sound)
        }
        if let now { tell(5, now.1); tell(1, now.0) }
    }
    private func split(_ s: String) -> [String] { s.split(whereSeparator: \.isWhitespace).map(String.init) }
    private func bare(_ s: String) -> String { s.lowercased().filter { $0.isLetter || $0.isNumber } }
    private func tidy(_ s: String) -> String { s.split(whereSeparator: \.isWhitespace).joined(separator: " ") }

    func start(careful: Locale, quick: Locale?, names: [String], rate: Double) {
        work = Task.detached(priority: .userInitiated) { [self] in
            do {
                let a = SpeechTranscriber(locale: careful, transcriptionOptions: [], reportingOptions: [.volatileResults, .fastResults], attributeOptions: [.audioTimeRange])
                let b = quick.map { DictationTranscriber(locale: $0, contentHints: [.shortForm], transcriptionOptions: [], reportingOptions: [.volatileResults], attributeOptions: [.audioTimeRange]) }
                let parts: [any SpeechModule] = b.map { [a, $0] } ?? [a]
                let engine = SpeechAnalyzer(modules: parts, options: .init(priority: .userInitiated, modelRetention: .lingering))
                let context = AnalysisContext(); context.contextualStrings[.general] = names
                try await engine.setContext(context)
                guard let to = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: parts),
                      let from = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 1),
                      let turn = AVAudioConverter(from: from, to: to) else { throw CocoaError(.featureUnsupported) }
                async let heardA: Void = { for try await r in a.results { let text = String(r.text.characters), end = r.range.end.seconds; lock.withLock { if r.isFinal { sure += text; sureEnd = max(sureEnd, end); near = "" } else { near = text; nearEnd = end } }; show() } }()
                async let heardB: Void = {
                    guard let b else { return }
                    for try await r in b.results {
                        let words = r.text.runs.map { run in (run.audioTimeRange.map { ($0.start.seconds + $0.end.seconds) / 2 } ?? r.range.end.seconds, String(r.text[run.range].characters)) }
                        lock.withLock { if r.isFinal { quickDone += words + [(r.range.end.seconds, " ")]; quickNow = [] } else { quickNow = words } }
                        show()
                    }
                }()
                let (stream, put) = AsyncStream<AnalyzerInput>.makeStream()
                try await engine.start(inputSequence: stream)
                for await samples in sound {
                    guard let i = AVAudioPCMBuffer(pcmFormat: from, frameCapacity: AVAudioFrameCount(samples.count)),
                          let o = AVAudioPCMBuffer(pcmFormat: to, frameCapacity: AVAudioFrameCount(Double(samples.count) * to.sampleRate / rate) + 64) else { continue }
                    i.frameLength = i.frameCapacity
                    samples.withUnsafeBufferPointer { i.floatChannelData![0].update(from: $0.baseAddress!, count: samples.count) }
                    nonisolated(unsafe) var once: AVAudioPCMBuffer? = i
                    turn.convert(to: o, error: nil) { _, state in
                        guard let x = once else { state.pointee = .noDataNow; return nil }
                        once = nil; state.pointee = .haveData; return x
                    }
                    if o.frameLength > 0 { put.yield(AnalyzerInput(buffer: o)) }
                }
                put.finish()
                if Task.isCancelled { await engine.cancelAndFinishNow(); return }
                try await engine.finalizeAndFinishThroughEndOfInput()
                _ = try await (heardA, heardB)
                let (one, two) = lock.withLock { (tidy(sure), tidy((quickDone + quickNow).map(\.1).joined())) }
                if !two.isEmpty { tell(3, two) }
                tell(2, one.isEmpty ? two : one)
            } catch { if !Task.isCancelled { tell(4, String(describing: error)) } }
        }
    }
}

@available(macOS 26.0, *)
private func places(_ lang: String) async -> (careful: Locale, installed: Bool, quick: Locale?)? {
    guard SpeechTranscriber.isAvailable, let l = await SpeechTranscriber.supportedLocale(equivalentTo: Locale(identifier: lang)) else { return nil }
    let same = { (a: Locale, b: Locale) in a.identifier(.bcp47) == b.identifier(.bcp47) }
    let have = await SpeechTranscriber.installedLocales.contains { same($0, l) }
    // For English the American dictation model knows names best, whatever the accent.
    let quick = await DictationTranscriber.installedLocales
    let us = l.language.languageCode?.identifier == "en" ? quick.first { $0.identifier(.bcp47) == "en-US" } : nil
    return (l, have, us ?? quick.first { same($0, l) })
}
#endif

/// 0: not on this Mac or not for this language. 1: it has to be downloaded first (this starts that). 2: ready.
@_cdecl("isle_hear_ready") public func hearReady(_ lang: UnsafePointer<CChar>) -> Int32 {
    #if NEW_SPEECH
    guard #available(macOS 26.0, *) else { return 0 }
    let lang = String(cString: lang)
    guard let p = wait(1.5, { await places(lang) }) else { return 0 }
    if p.installed { return 2 }
    Task.detached(priority: .utility) {
        let t = SpeechTranscriber(locale: p.careful, preset: .transcription)
        if let r = try? await AssetInventory.assetInstallationRequest(supporting: [t]) { try? await r.downloadAndInstall() }
    }
    return 1
    #else
    return 0
    #endif
}

@_cdecl("isle_hear_start") public func hearStart(_ id: UInt64, _ lang: UnsafePointer<CChar>, _ names: UnsafePointer<CChar>, _ rate: Double, _ say: @escaping Say) -> UnsafeMutableRawPointer? {
    #if NEW_SPEECH
    guard #available(macOS 26.0, *) else { return nil }
    let lang = String(cString: lang), names = String(cString: names).split(separator: "\n").map(String.init)
    guard let p = wait(1.5, { await places(lang) }), p.installed else { return nil }
    let h = Hearing(id: id, say: say); h.start(careful: p.careful, quick: p.quick, names: names, rate: rate)
    return Unmanaged.passRetained(h).toOpaque()
    #else
    return nil
    #endif
}
@_cdecl("isle_hear_feed") public func hearFeed(_ h: UnsafeMutableRawPointer, _ p: UnsafePointer<Float>, _ n: Int) {
    #if NEW_SPEECH
    if #available(macOS 26.0, *) { Unmanaged<Hearing>.fromOpaque(h).takeUnretainedValue().feed(p, n) }
    #endif
}
@_cdecl("isle_hear_finish") public func hearFinish(_ h: UnsafeMutableRawPointer) {
    #if NEW_SPEECH
    if #available(macOS 26.0, *) { Unmanaged<Hearing>.fromOpaque(h).takeUnretainedValue().finish() }
    #endif
}
/// Stops at once and lets go of it. Always the last call.
@_cdecl("isle_hear_drop") public func hearDrop(_ h: UnsafeMutableRawPointer) {
    #if NEW_SPEECH
    if #available(macOS 26.0, *) { Unmanaged<Hearing>.fromOpaque(h).takeRetainedValue().cancel() }
    #endif
}

// ---- seeing -------------------------------------------------------------------------------------------------------

/// Never in a picture: Isle itself, and the windows of password managers.
private let hidden: Set<String> = ["com.1password.1password", "com.agilebits.onepassword7", "com.apple.Passwords", "com.apple.keychainaccess", "com.bitwarden.desktop",
    "com.dashlane.dashlanephonefinal", "com.lastpass.LastPass", "org.keepassxc.keepassxc", "me.proton.pass.electron", "com.nordpass.macos.NordPass", "in.sinew.Enpass-Desktop"]

@available(macOS 14.0, *)
private actor Content {
    static let shared = Content()
    private var kept: SCShareableContent?, at = Date.distantPast
    /// Which apps and displays there are. Asking takes a moment, so it is asked again only when it may have changed.
    func now(fresh: Bool) async throws -> SCShareableContent {
        if let kept, !fresh, Date().timeIntervalSince(at) < 20 { return kept }
        let c = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: false)
        kept = c; at = Date(); return c
    }
}

@available(macOS 14.0, *)
private func picture(_ display: UInt32, _ r: CGRect, _ w: Int, _ h: Int, fresh: Bool, only: Int32 = 0) async throws -> CGImage {
    let c = try await Content.shared.now(fresh: fresh)
    guard let d = c.displays.first(where: { $0.displayID == display }) ?? c.displays.first else { throw CocoaError(.featureUnsupported) }
    let me = ProcessInfo.processInfo.processIdentifier
    // For a helper: the windows of its app alone, whatever lies over them.
    let filter = only > 0
        ? SCContentFilter(display: d, including: c.windows.filter { $0.isOnScreen && $0.owningApplication?.processID == only && !hidden.contains($0.owningApplication?.bundleIdentifier ?? "") })
        : SCContentFilter(display: d, excludingApplications: c.applications.filter { $0.processID == me || hidden.contains($0.bundleIdentifier) }, exceptingWindows: [])
    let s = SCStreamConfiguration()
    s.sourceRect = r; s.width = w; s.height = h; s.showsCursor = false; s.scalesToFit = true; s.captureResolution = .best
    return try await SCScreenshotManager.captureImage(contentFilter: filter, configuration: s)
}

private func fits(_ r: CGRect, _ edge: Int) -> (Int, Int) {
    let k = min(edge < 0 ? 2 : 1, abs(Double(edge)) / max(r.width, r.height)); return (max(1, Int(r.width * k)), max(1, Int(r.height * k)))
}

/// 1 when this app may see the screen. `ask` shows the system's own prompt, once.
@_cdecl("isle_see_allowed") public func seeAllowed(_ ask: Bool) -> Bool { CGPreflightScreenCaptureAccess() || (ask && CGRequestScreenCaptureAccess()) }

/// Which part of which display an app is on: `out` gets the display's number and corner, then the part (x, y, w, h) from
/// that corner. `own`: exactly this frame, a helper's window. `whole` or a big window means the whole display; small windows get some of their surroundings.
@_cdecl("isle_region") public func region(_ pid: Int32, _ whole: Bool, _ own: UnsafePointer<Double>?, _ out: UnsafeMutablePointer<Double>) -> Int32 {
    guard #available(macOS 14.0, *) else { return 2 }
    guard CGPreflightScreenCaptureAccess() else { return 1 }
    let frame = own.map { CGRect(x: $0[0], y: $0[1], width: $0[2], height: $0[3]) }
    let r: [Double]? = wait(3) {
        guard let c = try? await Content.shared.now(fresh: true) else { return nil }
        // Windows, floating panels, dialogs and open menus; not the app's icon in the menu bar.
        if let frame {
            // One window of its own, with the menus that hang from it.
            let all = c.windows.filter { $0.isOnScreen && $0.owningApplication?.processID == pid && $0.windowLayer == 101 && $0.frame.intersects(frame) }.map(\.frame).reduce(frame) { $0.union($1) }
            guard let d = c.displays.first(where: { $0.frame.contains(CGPoint(x: frame.midX, y: frame.midY)) }) ?? c.displays.first else { return nil }
            let part = all.intersection(d.frame); if part.isNull || part.width < 40 || part.height < 40 { return nil }
            return [Double(d.displayID), d.frame.minX, d.frame.minY, part.minX - d.frame.minX, part.minY - d.frame.minY, part.width, part.height]
        }
        let mine = c.windows.filter { $0.isOnScreen && $0.owningApplication?.processID == pid && [0, 3, 8, 101].contains($0.windowLayer) && $0.frame.width > 20 && $0.frame.height > 20 }.map(\.frame)
        let all = mine.dropFirst().reduce(mine.first ?? .null) { $0.union($1) }
        let mid = CGPoint(x: all.midX, y: all.midY)
        guard let d = c.displays.first(where: { !all.isNull && $0.frame.contains(mid) }) ?? c.displays.first(where: { $0.displayID == CGMainDisplayID() }) ?? c.displays.first else { return nil }
        var part = d.frame
        if !whole, !all.isNull {
            let near = all.insetBy(dx: min(0, (all.width - 640) / 2), dy: min(0, (all.height - 420) / 2)).intersection(d.frame)
            if !near.isNull, near.width * near.height < d.frame.width * d.frame.height * 0.6 { part = near }
        }
        return [Double(d.displayID), d.frame.minX, d.frame.minY, part.minX - d.frame.minX, part.minY - d.frame.minY, part.width, part.height]
    }
    guard let r else { return 2 }
    out.update(from: r, count: 7); return 0
}

/// A JPEG of part of a display (`r` in points from that display's corner). The caller frees `out`.
/// 0 done, 1 not allowed, 2 could not.
@_cdecl("isle_see") public func see(_ only: Int32, _ display: UInt32, _ x: Double, _ y: Double, _ w: Double, _ h: Double, _ edge: Int32, _ quality: Float,
                                    _ out: UnsafeMutablePointer<UnsafeMutableRawPointer?>, _ len: UnsafeMutablePointer<Int>, _ wide: UnsafeMutablePointer<Int32>, _ high: UnsafeMutablePointer<Int32>) -> Int32 {
    guard #available(macOS 14.0, *) else { return 2 }
    guard CGPreflightScreenCaptureAccess() else { return 1 }
    let r = CGRect(x: x, y: y, width: w, height: h), (pw, ph) = fits(r, Int(edge))
    let data: Data? = wait(4) {
        guard let i = try? await picture(display, r, pw, ph, fresh: only > 0, only: only) else { return nil }
        let d = NSMutableData()
        guard let to = CGImageDestinationCreateWithData(d, "public.jpeg" as CFString, 1, nil) else { return nil }
        CGImageDestinationAddImage(to, i, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
        return CGImageDestinationFinalize(to) ? d as Data : nil
    }
    guard let data, let p = malloc(data.count) else { return 2 }
    data.copyBytes(to: p.assumingMemoryBound(to: UInt8.self), count: data.count)
    out.pointee = p; len.pointee = data.count; wide.pointee = Int32(pw); high.pointee = Int32(ph)
    return 0
}

/// The same part as `cols` by `rows` shades of grey: cheap enough to look again and again whether something changed.
@_cdecl("isle_glance") public func glance(_ only: Int32, _ display: UInt32, _ x: Double, _ y: Double, _ w: Double, _ h: Double, _ cols: Int32, _ rows: Int32, _ out: UnsafeMutablePointer<UInt8>) -> Int32 {
    guard #available(macOS 14.0, *) else { return 2 }
    guard CGPreflightScreenCaptureAccess() else { return 1 }
    let c = Int(cols), n = Int(rows), r = CGRect(x: x, y: y, width: w, height: h)
    let grey: [UInt8]? = wait(3) {
        guard let i = try? await picture(display, r, c * 4, n * 4, fresh: false, only: only) else { return nil }
        var px = [UInt8](repeating: 0, count: c * n)
        let done = px.withUnsafeMutableBytes { b -> Bool in
            guard let g = CGContext(data: b.baseAddress, width: c, height: n, bitsPerComponent: 8, bytesPerRow: c, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return false }
            g.interpolationQuality = .medium; g.draw(i, in: CGRect(x: 0, y: 0, width: c, height: n)); return true
        }
        return done ? px : nil
    }
    guard let grey else { return 2 }
    out.update(from: grey, count: grey.count); return 0
}

/// The size the person gave their own pointer.
@_cdecl("isle_pointer_size") public func pointerSize() -> Double { (CFPreferencesCopyAppValue("mouseDriverCursorSize" as CFString, "com.apple.universalaccess" as CFString) as? Double) ?? 1 }

// ---- files --------------------------------------------------------------------------------------------------------

/// Prints one page of HTML into a file. Lives until it is done; everything here happens on the main thread.
@MainActor
private final class Printer: NSObject, WKNavigationDelegate {
    static var busy: Set<Printer> = []
    let to: URL, done: @Sendable (Bool) -> Void
    let window: NSWindow, web: WKWebView
    init(_ html: String, _ to: URL, _ done: @escaping @Sendable (Bool) -> Void) {
        self.to = to; self.done = done
        let set = WKWebViewConfiguration(); set.defaultWebpagePreferences.allowsContentJavaScript = false; set.websiteDataStore = .nonPersistent()
        let size = NSRect(origin: .zero, size: Printer.paper)
        web = WKWebView(frame: size, configuration: set)
        window = NSWindow(contentRect: size, styleMask: .borderless, backing: .buffered, defer: true)
        super.init()
        window.isReleasedWhenClosed = false; window.contentView = web
        web.navigationDelegate = self; Printer.busy.insert(self)
        web.loadHTMLString(html, baseURL: nil)
    }
    /// Letter where people use it, A4 everywhere else.
    static var paper: NSSize { ["US", "CA", "MX", "PH", "CL", "CO"].contains(Locale.current.regionCode ?? "") ? NSSize(width: 612, height: 792) : NSSize(width: 595.28, height: 841.89) }
    func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
        let i = NSPrintInfo(); i.paperSize = Printer.paper
        i.topMargin = 46; i.bottomMargin = 46; i.leftMargin = 50; i.rightMargin = 50
        i.horizontalPagination = .fit; i.verticalPagination = .automatic; i.isHorizontallyCentered = false; i.isVerticallyCentered = false
        i.jobDisposition = .save; i.dictionary()[NSPrintInfo.AttributeKey.jobSavingURL] = to
        let op = web.printOperation(with: i); op.showsPrintPanel = false; op.showsProgressPanel = false
        op.view?.frame = web.bounds
        op.runModal(for: window, delegate: self, didRun: #selector(ran(_:ok:info:)), contextInfo: nil)
    }
    @objc func ran(_ op: NSPrintOperation, ok: Bool, info: UnsafeMutableRawPointer?) { end(ok) }
    func webView(_ w: WKWebView, didFail n: WKNavigation!, withError e: any Error) { end(false) }
    func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: any Error) { end(false) }
    private func end(_ ok: Bool) { done(ok); window.close(); Printer.busy.remove(self) }
}
@_cdecl("isle_pdf") public func pdf(_ html: UnsafePointer<CChar>, _ to: UnsafePointer<CChar>) -> Int32 {
    let html = String(cString: html), to = URL(fileURLWithPath: String(cString: to))
    if Thread.isMainThread { return 2 } // it would wait for itself
    let box = Box<Bool>(), over = DispatchSemaphore(value: 0)
    DispatchQueue.main.async { MainActor.assumeIsolated { _ = Printer(html, to) { ok in box.lock.withLock { box.value = ok }; over.signal() } } }
    _ = over.wait(timeout: .now() + 20)
    return box.lock.withLock { box.value } == true ? 0 : 1
}
@_cdecl("isle_trash") public func trash(_ path: UnsafePointer<CChar>) -> Bool { (try? FileManager.default.trashItem(at: URL(fileURLWithPath: String(cString: path)), resultingItemURL: nil)) != nil }
/// The words of a PDF; the caller frees them.
@_cdecl("isle_pdf_text") public func pdfText(_ path: UnsafePointer<CChar>) -> UnsafeMutablePointer<CChar>? { PDFDocument(url: URL(fileURLWithPath: String(cString: path)))?.string.flatMap { strdup($0) } }
