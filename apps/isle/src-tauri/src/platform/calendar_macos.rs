//! Today's and tomorrow's events from the calendars this Mac has (EventKit, in calendar_macos.swift).
use super::super::CalEvent;
use std::ffi::{c_char, c_void, CStr};
use tauri::AppHandle;

unsafe extern "C" {
    fn isle_cal_events(ask: bool, changed: extern "C" fn()) -> *mut c_char;
    fn isle_cal_add(title: *const c_char, start: i64, end: i64, changed: extern "C" fn()) -> i32;
    fn isle_cal_watch(changed: extern "C" fn());
    fn free(p: *mut c_void);
}

extern "C" fn changed() { super::watch::emit("isle://calendar", ()); }

/// Call once, on the main thread.
pub fn start(_app: &AppHandle) { unsafe { isle_cal_watch(changed) } }

/// `ask`: may show the system's permission question. None: not allowed.
pub fn calendar(ask: bool) -> Option<Vec<CalEvent>> {
    let t = unsafe { isle_cal_events(ask, changed) };
    if t.is_null() { return None; }
    let s = unsafe { CStr::from_ptr(t) }.to_string_lossy().into_owned();
    unsafe { free(t.cast()) };
    Some(events(&s))
}

/// Asks the system for permission the first time. "no": not allowed. None: it could not be saved.
pub fn calendar_add(title: &str, start: i64, end: i64) -> Option<&'static str> {
    let t = std::ffi::CString::new(title.replace('\0', "")).ok()?;
    match unsafe { isle_cal_add(t.as_ptr(), start, end, changed) } { 1 => Some("ok"), 0 => Some("no"), _ => None }
}

/// An event as the Swift part sends it.
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct Raw { id: String, title: String, start: i64, end: i64, all_day: bool, place: String, calendar: String, colour: String, url: String, notes: String }

fn events(json: &str) -> Vec<CalEvent> {
    let raw: Vec<Raw> = serde_json::from_str(json).unwrap_or_default();
    raw.into_iter().map(|r| CalEvent {
        join: [&r.url, &r.place, &r.notes].into_iter().find_map(|t| call_link(t)),
        place: place(&r.place), id: r.id, title: r.title, start: r.start, end: r.end, all_day: r.all_day, calendar: r.calendar, colour: r.colour,
    }).collect()
}

/// Where it is, on one line. A bare link is not a place: that is what the Join button is for.
fn place(t: &str) -> Option<String> {
    let s = t.lines().map(str::trim).filter(|l| !l.is_empty() && !l.contains("://")).collect::<Vec<_>>().join(", ");
    (!s.is_empty()).then_some(s)
}

/// The sites that hold calls, and how the path of a call begins there (an empty one: anything but the front page). Notes
/// are full of other links to the same sites, for help, phone numbers and settings.
const CALLS: &[(&str, &[&str])] = &[
    ("zoom.us", &["j/", "my/", "w/", "s/", "wc/"]), ("zoom.com", &["j/", "my/", "w/", "s/", "wc/"]), ("zoomgov.com", &["j/", "my/", "w/", "s/", "wc/"]),
    ("meet.google.com", &[""]),
    ("teams.microsoft.com", &["l/meetup-join/", "meet/"]), ("teams.live.com", &["meet/"]), ("teams.microsoft.us", &["l/meetup-join/", "meet/"]),
    ("webex.com", &["meet/", "join/", "wbxmjs/joinservice", "webappng/"]),
    ("facetime.apple.com", &["join"]),
    ("whereby.com", &[""]), ("meet.jit.si", &[""]), ("app.slack.com", &["huddle/"]), ("chime.aws", &[""]),
    ("meet.goto.com", &[""]), ("global.gotomeeting.com", &["join/"]), ("v.ringcentral.com", &["join/"]),
];

/// The first link to a call in this text.
fn call_link(text: &str) -> Option<String> {
    // ASCII only, so every place found here is the same place in `text`.
    let low = text.to_ascii_lowercase();
    low.match_indices("https://").find_map(|(at, _)| {
        let t = &text[at..];
        let end = t.find(|c: char| c.is_whitespace() || c.is_control() || matches!(c, '"' | '\'' | '<' | '>' | '\\' | '`' | '|' | '{' | '}' | '^')).unwrap_or(t.len());
        let u = t[..end].replace("&amp;", "&");
        let u = u.trim_end_matches(['.', ',', ';', ':', '!', '?', ')', ']', '*', '_']);
        is_call(u).then(|| u.to_string())
    })
}

/// An https address on one of the sites above. The whole name has to match: a name that only contains one of them does not.
fn is_call(u: &str) -> bool {
    if u.len() > 2000 || !u.is_ascii() || !u.get(..8).is_some_and(|p| p.eq_ignore_ascii_case("https://")) { return false; }
    let rest = &u[8..];
    let cut = rest.find(['/', '?', '#']).unwrap_or(rest.len());
    let (host, path) = (rest[..cut].to_ascii_lowercase(), rest[cut..].trim_start_matches('/').to_ascii_lowercase());
    // No user name, port or anything else that is not a plain name.
    if host.split('.').any(|l| l.is_empty() || !l.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')) { return false; }
    let front = path.is_empty() || path.starts_with(['?', '#']);
    CALLS.iter().any(|(site, ways)| {
        (host == *site || host.strip_suffix(site).is_some_and(|h| h.ends_with('.')))
            && !front && (ways.iter().any(|w| path.starts_with(w)) || (*site == "webex.com" && path.contains("/j.php")))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_call_in_what_people_paste() {
        let is = |t: &str, u: &str| assert_eq!(call_link(t).as_deref(), Some(u), "{t}");
        is("https://us02web.zoom.us/j/123456?pwd=aB.1", "https://us02web.zoom.us/j/123456?pwd=aB.1");
        is("Join here: https://meet.google.com/abc-defg-hij.", "https://meet.google.com/abc-defg-hij");
        is("Help: https://support.zoom.us/hc and https://zoom.us/u/ab, call (https://zoom.us/j/9)", "https://zoom.us/j/9");
        is("<a href=\"https://teams.microsoft.com/l/meetup-join/19%3a/0?context=%7b&amp;x=1\">Join</a>", "https://teams.microsoft.com/l/meetup-join/19%3a/0?context=%7b&x=1");
        is("Réunion ✨ HTTPS://Teams.live.com/meet/93?p=Zz", "HTTPS://Teams.live.com/meet/93?p=Zz");
        is("https://acme.webex.com/acme/j.php?MTID=m1", "https://acme.webex.com/acme/j.php?MTID=m1");
        is("https://facetime.apple.com/join#v=1&p=x", "https://facetime.apple.com/join#v=1&p=x");
        is("https://whereby.com/our-room", "https://whereby.com/our-room");
    }

    #[test]
    fn leaves_everything_else_alone() {
        for t in ["", "Room 4", "http://zoom.us/j/1", "https://", "https://zoom.us", "https://zoom.us/", "https://meet.google.com/?hs=1", "https://zoom.us.evil.example/j/1", "https://evil-zoom.us.example/j/1", "https://evilzoom.us/j/1",
            "https://zoom.us@evil.example/j/1", "https://evil.example\\@zoom.us/j/1", "https://zoom.us:8443/j/1", "https://evil.example/zoom.us/j/1", "https://evil.example/?u=zoom.us/j/1", "https://teams.microsoft.com/meetingOptions/?x=1", "https://zооm.us/j/1", "file:///zoom.us/j/1", "é"] {
            assert_eq!(call_link(t), None, "{t}");
        }
    }

    #[test]
    fn reads_what_the_swift_part_sends() {
        let j = r##"[{"id":"a|1","title":"Standup","start":1,"end":2,"allDay":false,"place":"https://zoom.us/j/1","calendar":"Work","colour":"#0A84FF","url":"","notes":"https://meet.google.com/x"},
            {"id":"b|1","title":"Lunch","start":3,"end":4,"allDay":false,"place":"Cafe\nHigh Street 1","calendar":"","colour":"#0A84FF","url":"https://example.com","notes":""}]"##;
        let e = events(j);
        assert_eq!((e[0].join.as_deref(), e[0].place.as_deref()), (Some("https://zoom.us/j/1"), None));
        assert_eq!((e[1].join.as_deref(), e[1].place.as_deref()), (None, Some("Cafe, High Street 1")));
        assert!(events("nonsense").is_empty());
    }
}
