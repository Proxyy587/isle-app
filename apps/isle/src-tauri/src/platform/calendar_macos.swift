// Reads events through EventKit. Called from calendar_macos.rs through the C functions below.
import AppKit
import EventKit
import Foundation

/// One store for as long as Isle runs, made only once reading is allowed.
private enum Cal { static let store = EKEventStore(), lock = NSLock() }

/// 0 not asked yet, 1 blocked by the system's rules, 2 refused, 3 allowed, 4 may only add events (macOS 14). Never asks.
private func calStatus() -> Int { EKEventStore.authorizationStatus(for: .event).rawValue }

/// Asks the person and waits for the answer. The system only shows the question once; after a no this returns at once.
private func calAsk(_ changed: @escaping @Sendable () -> Void) -> Bool {
    let done = DispatchSemaphore(value: 0)
    let answer: @Sendable (Bool, Error?) -> Void = { ok, _ in
        if ok { Cal.lock.withLock { Cal.store.reset() }; changed() } // what was read before the yes is empty
        done.signal()
    }
    if #available(macOS 14.0, *) { Cal.store.requestFullAccessToEvents(completion: answer) } else { Cal.store.requestAccess(to: .event, completion: answer) }
    _ = done.wait(timeout: .now() + 120)
    return calStatus() == 3
}

private func calHex(_ c: CGColor?) -> String {
    guard let c, let s = NSColor(cgColor: c)?.usingColorSpace(.sRGB) else { return "#8E8E93" }
    let part = { (v: CGFloat) in Int((min(1, max(0, v)) * 255).rounded()) }
    return String(format: "#%02X%02X%02X", part(s.redComponent), part(s.greenComponent), part(s.blueComponent))
}

public typealias CalChanged = @convention(c) () -> Void

/// Everything from the start of today to the end of tomorrow as JSON, or null when it is not allowed. The caller frees it.
/// Not from the main thread: with `ask` it waits for the person.
@_cdecl("isle_cal_events") public func calEvents(_ ask: Bool, _ changed: @escaping CalChanged) -> UnsafeMutablePointer<CChar>? {
    let s = calStatus()
    guard s == 3 || (ask && (s == 0 || s == 4) && calAsk { changed() }) else { return nil }
    let cal = Calendar.current, from = cal.startOfDay(for: Date())
    guard let to = cal.date(byAdding: .day, value: 2, to: from) else { return nil }
    let list: [[String: Any]] = Cal.lock.withLock {
        Cal.store.events(matching: Cal.store.predicateForEvents(withStart: from, end: to, calendars: nil)).compactMap { e in
            guard let start = e.startDate, let end = e.endDate, start < to, end > from || start >= from, e.status != .canceled else { return nil }
            if e.attendees?.contains(where: { $0.isCurrentUser && $0.participantStatus == .declined }) == true { return nil }
            let ms = { (d: Date) in Int64((d.timeIntervalSince1970 * 1000).rounded()) }
            // Every time a repeating event comes round it has the same identifier, so the start is part of the id.
            return ["id": "\(e.eventIdentifier ?? e.calendarItemIdentifier)|\(ms(start))", "title": String((e.title ?? "").prefix(300)), "start": ms(start), "end": ms(end), "allDay": e.isAllDay,
                    "place": String((e.location ?? "").prefix(2000)), "calendar": e.calendar?.title ?? "", "colour": calHex(e.calendar?.cgColor), "url": e.url?.absoluteString ?? "", "notes": String((e.notes ?? "").prefix(20000))]
        }
    }
    guard let d = try? JSONSerialization.data(withJSONObject: list), let t = String(data: d, encoding: .utf8) else { return nil }
    return strdup(t)
}

/// Adds an event to the person's own calendar for new events. 1 saved, 0 not allowed, -1 it did not work. Not from the main thread.
@_cdecl("isle_cal_add") public func calAdd(_ title: UnsafePointer<CChar>, _ start: Int64, _ end: Int64, _ changed: @escaping CalChanged) -> Int32 {
    let s = calStatus()
    guard s == 3 || s == 4 || (s == 0 && calAsk { changed() }) else { return 0 }
    return Cal.lock.withLock {
        guard let calendar = Cal.store.defaultCalendarForNewEvents else { return -1 }
        let e = EKEvent(eventStore: Cal.store)
        e.title = String(cString: title); e.calendar = calendar
        e.startDate = Date(timeIntervalSince1970: Double(start) / 1000); e.endDate = Date(timeIntervalSince1970: Double(end) / 1000)
        do { try Cal.store.save(e, span: .thisEvent, commit: true); return 1 } catch { return -1 }
    }
}

/// Calls back when the calendar changed, a new day began, the clock was set or the Mac woke up. Asks for nothing.
@_cdecl("isle_cal_watch") public func calWatch(_ changed: @escaping CalChanged) {
    var last: DispatchWorkItem?
    // Changes come in bursts while a calendar syncs: one call for each burst. Everything here runs on the main queue.
    let soon: (Notification) -> Void = { _ in
        last?.cancel()
        let w = DispatchWorkItem { changed() }
        last = w; DispatchQueue.main.asyncAfter(deadline: .now() + 0.5, execute: w)
    }
    for n in [Notification.Name.EKEventStoreChanged, .NSCalendarDayChanged, .NSSystemClockDidChange, .NSSystemTimeZoneDidChange] {
        _ = NotificationCenter.default.addObserver(forName: n, object: nil, queue: .main, using: soon)
    }
    _ = NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didWakeNotification, object: nil, queue: .main, using: soon)
}
