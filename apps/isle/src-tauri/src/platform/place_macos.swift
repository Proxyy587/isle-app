// The screens this Mac has, and whether an app fills one of them. Called from place_macos.rs.
import AppKit
import CoreGraphics
import Foundation

/// Every screen as JSON: id (the same after a restart), name, main, builtin and where it is, in points. The caller frees it.
/// Names are only known on the main thread.
@_cdecl("isle_screens") public func screens() -> UnsafeMutablePointer<CChar>? {
    var ids = [CGDirectDisplayID](repeating: 0, count: 16), n: UInt32 = 0
    guard CGGetActiveDisplayList(16, &ids, &n) == .success else { return nil }
    var names: [CGDirectDisplayID: String] = [:]
    if Thread.isMainThread {
        for s in NSScreen.screens { if let id = s.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? CGDirectDisplayID { names[id] = s.localizedName } }
    }
    let list: [[String: Any]] = ids.prefix(Int(n)).map { id in
        let b = CGDisplayBounds(id)
        return ["id": "\(CGDisplayVendorNumber(id))-\(CGDisplayModelNumber(id))-\(CGDisplaySerialNumber(id))", "name": names[id] ?? "Display", "main": CGDisplayIsMain(id) != 0, "builtin": CGDisplayIsBuiltin(id) != 0, "x": b.minX, "y": b.minY]
    }
    guard let d = try? JSONSerialization.data(withJSONObject: list), let t = String(data: d, encoding: .utf8) else { return nil }
    return strdup(t)
}

/// Does one app's window fill this screen? Then the menu bar is gone from it too, which is what tells full screen from a
/// window that is merely as large as it can be. Reads sizes and layers only: no permission needed.
@_cdecl("isle_covered") public func covered(_ x: Double, _ y: Double, _ w: Double, _ h: Double) -> Bool {
    let screen = CGRect(x: x, y: y, width: w, height: h), me = ProcessInfo.processInfo.processIdentifier
    guard let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else { return false }
    var filled = false
    for win in list {
        guard let layer = win[kCGWindowLayer as String] as? Int, let d = win[kCGWindowBounds as String] as? NSDictionary, let b = CGRect(dictionaryRepresentation: d) else { continue }
        if layer == Int(CGWindowLevelForKey(.mainMenuWindow)) && b.width >= w - 1 && abs(b.minX - x) < 1 && abs(b.minY - y) < 1 { return false }
        if layer == 0 && (win[kCGWindowOwnerPID as String] as? Int32) != me && b.minX <= screen.minX + 1 && b.maxX >= screen.maxX - 1 && b.maxY >= screen.maxY - 1 && b.minY <= screen.minY + 48 { filled = true }
    }
    return filled
}
