//! macOS. Window: accessory app (no Dock icon), above other windows on every Space.
//! Media: asks Spotify and Music through AppleScript, only when they are running (UNVERIFIED on macOS 15.4+ for other
//! players; the Swift notch has a MediaRemote adapter to port later, see docs/isle/architecture.md).
use super::{run, Capabilities, Media, MediaCommand, Notch};
use tauri::{AppHandle, WebviewWindow};

#[path = "beat_macos.rs"]
pub mod beat;

#[path = "covers_macos.rs"]
mod covers;

/// "Send with Isle" in Finder.
#[path = "services_macos.rs"]
mod services;

#[path = "watch_macos.rs"]
mod watch;

/// Volume, brightness, power and devices as they change.
#[path = "glances_macos.rs"]
mod glances;
pub use glances::built_in as built_in_screen;

#[path = "calendar_macos.rs"]
mod calendar;
pub use calendar::{calendar, calendar_add};

#[path = "place_macos.rs"]
mod place;
pub use place::{covered, screens};

pub use watch::{mic_active, screen_off};
pub use beat::others_listen as on_call;

/// Live audio levels from the player's own output (Core Audio process tap). True when a tap is running.
pub fn beat_listen(app: &AppHandle, player: Option<&str>) -> bool {
    beat::listen(app, player)
}

pub fn prepare_app(app: &AppHandle) {
    let _ = app.set_activation_policy(tauri::ActivationPolicy::Accessory);
    watch::start(app);
    glances::start(app);
    calendar::start(app);
    services::start(app);
}

pub fn configure_window(win: &WebviewWindow) {
    use objc2_app_kit::{NSWindow, NSWindowCollectionBehavior as B};
    let _ = win.set_always_on_top(true);
    if let Ok(ptr) = win.ns_window() {
        // Above the menu bar (a normal window is pushed below it), on every Space, over full-screen apps, never
        // hidden when another app is active, and out of the window cycle.
        let w: &NSWindow = unsafe { &*(ptr as *const NSWindow) };
        w.setLevel(25);
        w.setHidesOnDeactivate(false);
        w.setCollectionBehavior(B::CanJoinAllSpaces | B::Stationary | B::FullScreenAuxiliary | B::IgnoresCycle);
    }
}

/// A window may be see-through and let clicks pass: Isle's own cursor can be shown.
pub const SEES_THROUGH: bool = true;
/// How much bigger than usual the person has made their pointer (Accessibility, Display): 1 to 4.
pub fn pointer_size() -> f64 { unsafe extern "C" { fn isle_pointer_size() -> f64; } unsafe { isle_pointer_size() }.clamp(1.0, 4.0) }
/// Puts a window on the screen without making Isle the active app.
pub fn show_quietly(win: &WebviewWindow) {
    if let Ok(ptr) = win.ns_window() { let w: &objc2_app_kit::NSWindow = unsafe { &*(ptr as *const _) }; w.orderFrontRegardless(); }
}

pub fn capabilities() -> Capabilities {
    Capabilities { hardware_notch: false, haptics: true, media: true, blur: true, docked: false, taskbar: false, screenshots: true, notifications: false, glyphs: "symbols", push: true }
}

/// Name in AppleScript, bundle id.
const PLAYERS: [(&str, &str); 2] = [("Spotify", "com.spotify.client"), ("Music", "com.apple.Music")];

/// Asked of the system in-process: no program is started just to learn that no player is open.
pub(super) fn running(bundle: &str) -> bool {
    objc2::rc::autoreleasepool(|_| unsafe {
        let Some(cls) = AnyClass::get(c"NSRunningApplication") else { return false };
        let list: *mut AnyObject = msg_send![cls, runningApplicationsWithBundleIdentifier: ns_str(bundle)];
        let n: usize = if list.is_null() { 0 } else { msg_send![list, count] };
        n > 0
    })
}

/// An autoreleased NSString: call it inside an autorelease pool (or on the main thread).
unsafe fn ns_str(s: &str) -> *mut AnyObject {
    let c = std::ffi::CString::new(s).unwrap_or_default();
    msg_send![AnyClass::get(c"NSString").unwrap(), stringWithUTF8String: c.as_ptr()]
}

/// Cover art is fetched once per track, in the background, and sent to the page once (then the page keeps it).
struct Art { key: String, data: Option<String>, sent: bool, busy: bool, tries: u8 }
static ART: std::sync::Mutex<Art> = std::sync::Mutex::new(Art { key: String::new(), data: None, sent: false, busy: false, tries: 0 });

/// The art for this track if it is ready and not sent yet. Otherwise it is fetched beside the answer, so a new title shows
/// at once; the page is told when the picture is there.
fn art_for(app: &'static str, key: String) -> Option<String> {
    let mut c = ART.lock().ok()?;
    if c.key != key {
        *c = Art { key: key.clone(), data: None, sent: false, busy: false, tries: 0 };
    }
    if c.data.is_some() {
        return if std::mem::replace(&mut c.sent, true) { None } else { c.data.clone() };
    }
    if !c.busy && c.tries < 3 { // some tracks have no cover: do not ask for ever
        c.busy = true;
        c.tries += 1;
        std::thread::spawn(move || {
            static ONE: std::sync::Mutex<()> = std::sync::Mutex::new(()); // the fetch uses fixed temporary files
            let art = { let _one = ONE.lock(); fetch_art(app) };
            let Ok(mut c) = ART.lock() else { return };
            if c.key != key { return; } // the track changed meanwhile
            c.busy = false;
            match art { Ok(a) => { c.data = a; if c.data.is_none() { c.tries = 3; } } Err(()) => {} } // offline or not loaded yet: asked again
            if c.data.is_some() { watch::emit("isle://media", ()); }
        });
    }
    None
}

/// `Ok(None)`: this track has no cover. `Err`: it could not be had just now.
fn fetch_art(app: &str) -> Result<Option<String>, ()> {
    let dir = std::env::temp_dir();
    let raw = dir.join("isle-art-raw");
    let small = dir.join("isle-art.jpg");
    let (raw_s, small_s) = (raw.to_str().ok_or(())?, small.to_str().ok_or(())?);
    let _ = std::fs::remove_file(&raw);
    let get = |url: &str| run("curl", &["-sfL", "--proto", "=https", "--proto-redir", "=https", "--max-time", "6", "--max-filesize", "8000000", url, "-o", raw_s]).map(|_| ()).ok_or(());
    if app == "Spotify" {
        let url = run("osascript", &["-e", "tell application \"Spotify\" to return artwork url of current track"]).ok_or(())?;
        if !url.starts_with("https://") {
            return Ok(None);
        }
        get(&url)?;
    } else {
        let script = format!(
            "tell application \"Music\"\nif (count of artworks of current track) is 0 then return \"none\"\nset d to raw data of artwork 1 of current track\nset f to open for access POSIX file \"{raw_s}\" with write permission\nset eof f to 0\nwrite d to f\nclose access f\nreturn \"ok\"\nend tell"
        );
        // Music hands over the covers of songs in your own files. For streamed songs it refuses, so Apple is asked for the picture.
        if run("osascript", &["-e", &script]).as_deref() != Some("ok") {
            let song = run("osascript", &["-e", "tell application \"Music\" to return (name of current track) & \"\\n\" & (artist of current track) & \"\\n\" & (album of current track) & \"\\n\" & ((duration of current track) as string)"]).ok_or(())?;
            let l: Vec<&str> = song.lines().collect();
            if l.len() < 4 { return Ok(None); }
            match covers::find(&covers::Song { title: l[0], artist: l[1], album: l[2], secs: l[3].replace(',', ".").parse().unwrap_or(0.0) })? { Some(url) => get(&url)?, None => return Ok(None) }
        }
    }
    // Shrink to a 256 px JPEG with the system's own `sips`; fall back to the original bytes.
    let bytes = if run("sips", &["-s", "format", "jpeg", "-Z", "256", raw_s, "--out", small_s]).is_some() { std::fs::read(&small) } else { std::fs::read(&raw) }.map_err(|_| ())?;
    let _ = std::fs::remove_file(&raw);
    let _ = std::fs::remove_file(&small);
    Ok(if bytes.is_empty() { None } else { Some(super::image_data_url(&bytes)) })
}

/// The player shown last: a command goes to that one, not to another player that is open but silent.
static SHOWN: std::sync::Mutex<&str> = std::sync::Mutex::new("");

/// AppleScript that fills s (shuffle), r (repeat), v (loved) and u (address), each left empty where the player cannot say.
/// Spotify can only turn repeat on or off, and has no way to like a song. A radio stream in Music cannot be a favourite.
/// Music called it `loved` before macOS 14.
fn extras(app: &str) -> &'static str {
    if app == "Spotify" {
        "try\nset s to (shuffling as string)\nend try\ntry\nset r to (repeating as string)\nend try\ntry\nset u to (spotify url of current track)\nend try"
    } else {
        "try\nset s to (shuffle enabled as string)\nend try\ntry\nset r to (song repeat as string)\nend try\ntry\nif class of current track is not URL track then\ntry\nset v to ((favorited of current track) as string)\non error\nset v to ((loved of current track) as string)\nend try\nend if\nend try"
    }
}

/// "spotify:track:ID" -> the page for it. Files of your own and adverts have none.
fn song_page(uri: &str) -> Option<String> {
    let mut p = uri.split(':');
    let (Some("spotify"), Some(kind @ ("track" | "episode")), Some(id), None) = (p.next(), p.next(), p.next(), p.next()) else { return None };
    (!id.is_empty() && id.bytes().all(|b| b.is_ascii_alphanumeric())).then(|| format!("https://open.spotify.com/{kind}/{id}"))
}

fn yes_no(s: &str) -> Option<bool> {
    match s { "true" => Some(true), "false" => Some(false), _ => None }
}
fn repeat_of(s: &str) -> Option<&'static str> {
    match s { "off" | "false" => Some("off"), "all" | "true" => Some("all"), "one" => Some("one"), _ => None }
}

/// Two players can be open at once: the one that plays counts, wherever it stands in the list. When none plays it stays with
/// the one that was shown last, so a pause does not swap the song under the person's hand.
pub fn media(_want_art: bool) -> Option<Media> {
    let (mut found, shown): (Vec<(&'static str, String)>, _) = (Vec::new(), SHOWN.lock().map(|s| *s).unwrap_or(""));
    for (app, bundle) in PLAYERS {
        if !running(bundle) {
            continue;
        }
        let extras = extras(app);
        let script = format!(
            "if application \"{app}\" is not running then return \"\"\ntell application \"{app}\"\nif player state is stopped then return \"\"\nset d to (duration of current track)\nif \"{app}\" is \"Spotify\" then set d to d / 1000\nset s to \"\"\nset r to \"\"\nset v to \"\"\nset u to \"\"\n{extras}\nreturn (name of current track) & \"\\n\" & (artist of current track) & \"\\n\" & (album of current track) & \"\\n\" & (player state as string) & \"\\n\" & (player position as string) & \"\\n\" & (d as string) & \"\\n\" & s & \"\\n\" & r & \"\\n\" & v & \"\\n\" & u\nend tell"
        );
        let Some(out) = run("osascript", &["-e", &script]) else { continue };
        if out.lines().count() < 6 { continue; }
        let plays = out.lines().nth(3) == Some("playing");
        found.push((app, out));
        if plays { break; }
    }
    let pick = found.iter().position(|(_, o)| o.lines().nth(3) == Some("playing")).or_else(|| found.iter().position(|(a, _)| *a == shown)).unwrap_or(0);
    let (app, out) = found.get(pick).map(|(a, o)| (*a, o.as_str()))?;
    let l: Vec<&str> = out.lines().collect();
    let num = |s: &str| s.replace(',', ".").parse::<f64>().unwrap_or(0.0);
    let more = |i: usize| l.get(i).copied().unwrap_or(""); // empty ones at the end are cut off
    let art = art_for(app, format!("{app}|{}|{}", l[0], l[1]));
    if let Ok(mut s) = SHOWN.lock() { *s = app; }
    Some(Media {
        title: l[0].into(),
        artist: l[1].into(),
        album: Some(l[2].into()),
        playing: l[3] == "playing",
        position: num(l[4]),
        duration: num(l[5]),
        art,
        app: Some(app.into()),
        shuffle: yes_no(more(6)),
        repeat: repeat_of(more(7)),
        loved: yes_no(more(8)),
        url: song_page(more(9)),
    })
}

pub fn media_command(c: MediaCommand) {
    let shown = SHOWN.lock().map(|s| *s).unwrap_or("");
    let Some((app, _)) = PLAYERS.into_iter().filter(|(_, bundle)| running(bundle)).max_by_key(|(app, _)| (*app == shown, *app == PLAYERS[0].0)) else { return };
    let spotify = app == "Spotify";
    let cmd = match c {
        MediaCommand::Playpause => "playpause".to_string(),
        MediaCommand::Next => "next track".into(),
        MediaCommand::Prev => "previous track".into(),
        MediaCommand::Seek(s) => format!("set player position to {s}"),
        MediaCommand::Shuffle if spotify => "set shuffling to not shuffling".into(),
        MediaCommand::Shuffle => "set shuffle enabled to not shuffle enabled".into(),
        MediaCommand::Repeat if spotify => "set repeating to not repeating".into(),
        MediaCommand::Repeat => "if song repeat is off then\nset song repeat to all\nelse if song repeat is all then\nset song repeat to one\nelse\nset song repeat to off\nend if".into(),
        MediaCommand::Love if spotify => return,
        MediaCommand::Love => "try\nset favorited of current track to not (favorited of current track)\non error\nset loved of current track to not (loved of current track)\nend try".into(),
    };
    let _ = run("osascript", &["-e", &format!("tell application \"{app}\"\n{cmd}\nend tell")]);
}

/// The names of the person's Shortcuts.
pub fn shortcuts() -> Vec<String> { run("shortcuts", &["list"]).map(|t| t.lines().map(str::trim).filter(|l| !l.is_empty()).map(String::from).collect()).unwrap_or_default() }
/// Starts one and does not wait: a shortcut may take minutes, or ask something.
pub fn run_shortcut(name: &str) -> Result<(), String> {
    let mut c = std::process::Command::new("/usr/bin/shortcuts").args(["run", "--", name]).stdin(std::process::Stdio::null()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).spawn().map_err(|e| e.to_string())?;
    std::thread::spawn(move || { let _ = c.wait(); });
    Ok(())
}

/// Is the primary mouse button held? Used to tell a drag (files being carried to the island) from a hover.
pub fn pointer_down() -> bool {
    use objc2_app_kit::NSEvent;
    NSEvent::pressedMouseButtons() & 1 != 0
}

/// How many times the main button went down since login, by the system's own count. Needs no permission.
pub fn presses() -> u32 {
    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" { fn CGEventSourceCounterForEventType(state: i32, kind: u32) -> u32; }
    unsafe { CGEventSourceCounterForEventType(0, 1).wrapping_add(CGEventSourceCounterForEventType(0, 3)) } // this session; left and right button down
}

/// Changes on every copy, so Isle can check for a new clipboard item without reading the contents.
pub fn clipboard_change_token() -> Option<i64> {
    use objc2_app_kit::NSPasteboard;
    objc2::rc::autoreleasepool(|_| Some(NSPasteboard::generalPasteboard().changeCount() as i64))
}

/// Password managers mark what they copy as concealed or transient; those never enter history.
pub fn clipboard_is_private() -> bool {
    use objc2_app_kit::NSPasteboard;
    objc2::rc::autoreleasepool(|_| {
        let pb = NSPasteboard::generalPasteboard();
        let Some(types) = pb.types() else { return false };
        types.iter().any(|t| {
            let t = t.to_string();
            t == "org.nspasteboard.ConcealedType" || t == "org.nspasteboard.TransientType" || t == "com.agilebits.onepassword"
        })
    })
}

// ---- lending the clipboard ----
use objc2::{msg_send, rc::Retained, runtime::{AnyClass, AnyObject}};

/// What goes on the clipboard for one paste.
pub enum Lent { Text(String), Png(Vec<u8>) }
/// Everything that was on it: for each item its kinds and their data.
struct Held(Vec<Vec<(Retained<AnyObject>, Retained<AnyObject>)>>);
unsafe impl Send for Held {} // only immutable copies of strings and data
/// The change that is Isle's own, and what it took the place of.
static LENT: std::sync::Mutex<Option<(i64, Held)>> = std::sync::Mutex::new(None);
/// The change that put the old things back: nothing new for the history.
static HANDED_BACK: std::sync::atomic::AtomicI64 = std::sync::atomic::AtomicI64::new(-1);

unsafe fn board() -> Option<Retained<AnyObject>> { msg_send![AnyClass::get(c"NSPasteboard")?, generalPasteboard] }
unsafe fn count_of(pb: &AnyObject) -> i64 { let n: isize = msg_send![pb, changeCount]; n as i64 }
unsafe fn ns(s: &str) -> Option<Retained<AnyObject>> {
    let c = std::ffi::CString::new(s.replace('\0', "")).ok()?;
    msg_send![AnyClass::get(c"NSString")?, stringWithUTF8String: c.as_ptr()]
}
unsafe fn data(b: &[u8]) -> Option<Retained<AnyObject>> { msg_send![AnyClass::get(c"NSData")?, dataWithBytes: b.as_ptr() as *const c_void, length: b.len()] }

unsafe fn hold(pb: &AnyObject) -> Held {
    let mut out = vec![];
    let items: Option<Retained<AnyObject>> = msg_send![pb, pasteboardItems];
    let Some(items) = items else { return Held(out) };
    let n: usize = msg_send![&*items, count];
    for i in 0..n {
        let item: Retained<AnyObject> = msg_send![&*items, objectAtIndex: i];
        let types: Retained<AnyObject> = msg_send![&*item, types];
        let k: usize = msg_send![&*types, count];
        let mut all = vec![];
        for j in 0..k {
            let t: Retained<AnyObject> = msg_send![&*types, objectAtIndex: j];
            let d: Option<Retained<AnyObject>> = msg_send![&*item, dataForType: &*t];
            if let Some(d) = d { all.push((t, d)); }
        }
        out.push(all);
    }
    Held(out)
}

/// What the clipboard holds, for comparing: how many bytes of each kind, and a hash of them.
#[cfg(test)]
pub fn clipboard_print() -> Vec<(String, usize, u64)> {
    use std::hash::{Hash, Hasher};
    objc2::rc::autoreleasepool(|_| unsafe {
        hold(&board().unwrap()).0.iter().flatten().map(|(t, d)| {
            let (p, n): (*const std::ffi::c_char, usize) = (msg_send![&**t, UTF8String], msg_send![&**d, length]);
            let b: *const c_void = msg_send![&**d, bytes];
            let mut h = std::hash::DefaultHasher::new(); if n > 0 { std::slice::from_raw_parts(b as *const u8, n).hash(&mut h); }
            (std::ffi::CStr::from_ptr(p).to_string_lossy().into_owned(), n, h.finish())
        }).collect()
    })
}

unsafe fn put_back(pb: &AnyObject, held: &Held) -> Option<()> {
    let list: Retained<AnyObject> = msg_send![AnyClass::get(c"NSMutableArray")?, array];
    for all in &held.0 {
        let item: Retained<AnyObject> = msg_send![AnyClass::get(c"NSPasteboardItem")?, new];
        for (t, d) in all { let _: bool = msg_send![&*item, setData: &**d, forType: &**t]; }
        let _: () = msg_send![&*list, addObject: &*item];
    }
    let _: isize = msg_send![pb, clearContents];
    let _: bool = msg_send![pb, writeObjects: &*list];
    Some(())
}

/// Puts something on the clipboard for one paste and remembers what was there. Marked as passing, so that no history keeps it.
/// The number names this loan.
pub fn lend(what: Lent) -> Result<i64, String> {
    const NO: &str = "The clipboard could not be used";
    objc2::rc::autoreleasepool(|_| unsafe {
        let pb = board().ok_or(NO)?;
        let mut lent = LENT.lock().unwrap_or_else(|e| e.into_inner());
        // Two pastes in a row: what is there now is still Isle's own, and what is owed is from before the first.
        let held = match lent.take() { Some((n, h)) if n == count_of(&pb) => h, _ => hold(&pb) };
        let _: isize = msg_send![&*pb, clearContents];
        let (kind, bytes) = match &what { Lent::Text(t) => ("public.utf8-plain-text", t.as_bytes()), Lent::Png(b) => ("public.png", b.as_slice()) };
        let ok: bool = msg_send![&*pb, setData: &*data(bytes).ok_or(NO)?, forType: &*ns(kind).ok_or(NO)?];
        let _: bool = msg_send![&*pb, setData: &*data(b"").ok_or(NO)?, forType: &*ns("org.nspasteboard.TransientType").ok_or(NO)?];
        let mine = count_of(&pb);
        *lent = Some((mine, held));
        if ok { Ok(mine) } else { drop(lent); hand_back(mine); Err(NO.into()) }
    })
}
/// What is on the clipboard was there before a paste of Isle's: the history has seen it.
pub fn clipboard_handed_back() -> bool { clipboard_change_token().unwrap_or(0) == HANDED_BACK.load(std::sync::atomic::Ordering::Relaxed) }
fn hand_back(mine: i64) {
    objc2::rc::autoreleasepool(|_| unsafe {
        let mut lent = LENT.lock().unwrap_or_else(|e| e.into_inner());
        if lent.as_ref().is_none_or(|l| l.0 != mine) { return; } // a later paste has taken this over
        let Some((_, held)) = lent.take() else { return };
        let Some(pb) = board() else { return };
        if count_of(&pb) != mine { return; } // the person has copied something since: that stays
        if put_back(&pb, &held).is_some() { HANDED_BACK.store(count_of(&pb), std::sync::atomic::Ordering::Relaxed); }
    })
}
/// Once the app has had time to read it. Slow ones need most of a second.
pub fn give_back_later(mine: i64) { std::thread::spawn(move || { std::thread::sleep(std::time::Duration::from_millis(900)); hand_back(mine); }); }

/// Is the copied picture a screenshot? macOS puts one there as a bare picture, and so does Isle's own copy of a screenshot
/// file. Browsers, editors and Finder always add a link, a page, a file or a format of their own.
pub fn clipboard_is_shot() -> bool {
    use objc2_app_kit::NSPasteboard;
    objc2::rc::autoreleasepool(|_| {
        let types: Vec<String> = NSPasteboard::generalPasteboard().types().map(|t| t.iter().map(|t| t.to_string()).collect()).unwrap_or_default();
        bare_picture(&types)
    })
}
fn bare_picture(types: &[String]) -> bool {
    let has = |n: &str| types.iter().any(|t| t == n);
    (has("public.png") || has("public.jpeg"))
        && types.iter().all(|t| matches!(t.as_str(), "public.png" | "public.jpeg" | "public.tiff" | "Apple PNG pasteboard type" | "NeXT TIFF v4.0 pasteboard type" | "CorePasteboardFlavorType 0x4A504547"))
}

/// The PNG (or JPEG) on the clipboard, a screenshot or a copied image, if there is one and it is under 32 MB: a full
/// screenshot of a large display passes 12 MB easily.
pub fn clipboard_png() -> Option<Vec<u8>> {
    use objc2_app_kit::{NSPasteboard, NSPasteboardTypePNG};
    // Without the pool every copied picture would stay in memory until Isle quits: this runs on a thread that never ends.
    objc2::rc::autoreleasepool(|_| {
        let pb = NSPasteboard::generalPasteboard();
        let data = unsafe { pb.dataForType(NSPasteboardTypePNG) }.or_else(|| pb.types()?.iter().find(|t| t.to_string() == "public.jpeg").and_then(|t| pb.dataForType(&t)))?;
        let bytes = data.to_vec();
        (!bytes.is_empty() && bytes.len() < 32 * 1024 * 1024).then_some(bytes)
    })
}

pub fn reveal(path: &str) {
    let _ = run("open", &["-R", path]);
}

pub fn open_path(path: &str) {
    let _ = run("open", &[path]);
}

unsafe extern "C" {
    fn isle_pdf(html: *const std::ffi::c_char, to: *const std::ffi::c_char) -> i32;
    fn isle_trash(path: *const std::ffi::c_char) -> bool;
    fn isle_pdf_text(path: *const std::ffi::c_char) -> *mut std::ffi::c_char;
    fn free(p: *mut std::ffi::c_void);
}
fn c_path(p: &std::path::Path) -> Option<std::ffi::CString> { std::ffi::CString::new(std::os::unix::ffi::OsStrExt::as_bytes(p.as_os_str())).ok() }
/// A page of HTML as a PDF, laid out on paper by the system's own print engine. Not from the main thread: it waits.
pub fn pdf(html: &str, to: &std::path::Path) -> Result<(), String> {
    let (h, t) = (std::ffi::CString::new(html.replace('\0', "")).map_err(|e| e.to_string())?, c_path(to).ok_or("That name cannot be used")?);
    match unsafe { isle_pdf(h.as_ptr(), t.as_ptr()) } { 0 => Ok(()), _ => Err("macOS could not make the PDF".into()) }
}
pub fn trash(p: &std::path::Path) -> Result<(), String> {
    if c_path(p).is_some_and(|c| unsafe { isle_trash(c.as_ptr()) }) { Ok(()) } else { Err("It could not be put in the Trash".into()) }
}
/// Names that contain these words, from Spotlight's index.
pub fn find_files(name: &str) -> Vec<std::path::PathBuf> {
    let home = std::env::var("HOME").unwrap_or_default();
    if name.is_empty() || name.starts_with('-') { return vec![]; }
    run("/usr/bin/mdfind", &["-onlyin", &home, "-name", name]).unwrap_or_default().lines().take(400).map(Into::into).collect()
}
/// The words of a PDF or of a word processor's file.
pub fn document_text(p: &std::path::Path) -> Option<String> {
    if p.extension().is_some_and(|e| e.eq_ignore_ascii_case("pdf")) {
        let c = c_path(p)?;
        let t = unsafe { isle_pdf_text(c.as_ptr()) };
        if t.is_null() { return None; }
        let s = unsafe { std::ffi::CStr::from_ptr(t) }.to_string_lossy().into_owned();
        unsafe { free(t.cast()) };
        return (!s.trim().is_empty()).then_some(s);
    }
    run("/usr/bin/textutil", &["-convert", "txt", "-stdout", &p.to_string_lossy()]).filter(|s| !s.is_empty())
}

/// Measure the notch of the window's screen, as Belay's NotchMetrics does: the camera housing is what is left between
/// the two top-corner areas. Must run on the main thread.
pub fn notch_main(win: &WebviewWindow) -> Option<Notch> {
    use objc2_app_kit::NSWindow;
    let ptr = win.ns_window().ok()?;
    let w: &NSWindow = unsafe { &*(ptr as *const NSWindow) };
    let screen = w.screen()?;
    let top = screen.safeAreaInsets().top;
    if top <= 0.0 {
        return Some(Notch::default());
    }
    let (l, r) = (screen.auxiliaryTopLeftArea(), screen.auxiliaryTopRightArea());
    let width = screen.frame().size.width - l.size.width - r.size.width;
    if width <= 0.0 {
        return Some(Notch::default());
    }
    Some(Notch { has: true, width, height: top })
}

/// Trackpad haptics (NSHapticFeedbackManager). `kind`: "tick" (a small step), "snap" (alignment), "success" (a firmer change).
/// Only felt while a finger rests on the trackpad, which is how macOS works; elsewhere this does nothing.
pub fn haptic(kind: &str) {
    use objc2_app_kit::{NSHapticFeedbackManager, NSHapticFeedbackPattern as P, NSHapticFeedbackPerformanceTime as T, NSHapticFeedbackPerformer};
    let pattern = match kind { "snap" => P::Alignment, "success" => P::LevelChange, _ => P::Generic };
    NSHapticFeedbackManager::defaultPerformer().performFeedbackPattern_performanceTime(pattern, T::Now);
}

// ---- glass: a native blur behind the island (NSVisualEffectView), like Belay's Glass surface ----------------------
use objc2::encode::{Encode, Encoding};

#[repr(C)]
#[derive(Clone, Copy)]
struct CGPoint {
    x: f64,
    y: f64,
}
#[repr(C)]
#[derive(Clone, Copy)]
struct CGSize {
    w: f64,
    h: f64,
}
#[repr(C)]
#[derive(Clone, Copy)]
struct CGRect {
    o: CGPoint,
    s: CGSize,
}
unsafe impl Encode for CGPoint {
    const ENCODING: Encoding = Encoding::Struct("CGPoint", &[Encoding::Double, Encoding::Double]);
}
unsafe impl Encode for CGSize {
    const ENCODING: Encoding = Encoding::Struct("CGSize", &[Encoding::Double, Encoding::Double]);
}
unsafe impl Encode for CGRect {
    const ENCODING: Encoding = Encoding::Struct("CGRect", &[CGPoint::ENCODING, CGSize::ENCODING]);
}

static GLASS: std::sync::Mutex<[usize; 2]> = std::sync::Mutex::new([0, 0]);

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGColorCreateGenericGray(gray: f64, alpha: f64) -> *mut AnyObject;
}

/// A dark HUD-material blur view placed under the web view, inside the window frame.
unsafe fn make_fx(parent: *mut AnyObject, cv: *mut AnyObject) -> *mut AnyObject {
    let cls = AnyClass::get(c"NSVisualEffectView").unwrap();
    let alloc: *mut AnyObject = msg_send![cls, alloc];
    let fx: *mut AnyObject = msg_send![alloc, init];
    let _: () = msg_send![fx, setMaterial: 13i64];
    let _: () = msg_send![fx, setBlendingMode: 0i64];
    let _: () = msg_send![fx, setState: 1i64];
    let _: () = msg_send![fx, setWantsLayer: true];
    let name: *mut AnyObject = msg_send![AnyClass::get(c"NSString").unwrap(), stringWithUTF8String: c"NSAppearanceNameDarkAqua".as_ptr()];
    let dark: *mut AnyObject = msg_send![AnyClass::get(c"NSAppearance").unwrap(), appearanceNamed: name];
    if !dark.is_null() {
        let _: () = msg_send![fx, setAppearance: dark];
    }
    let _: () = msg_send![parent, addSubview: fx, positioned: -1i64, relativeTo: cv];
    fx
}

/// `rect` is the island body (top-left origin, points). `round_top` is true for the floating pill (all corners round) and
/// false for the notch / flush shapes (flat top). A second, soft-edged frosted strip under the body fades out downwards,
/// so the island looks like it blurs what lies below it.
pub fn glass_main(win: &WebviewWindow, rect: Option<(f64, f64, f64, f64)>, radius: f64, round_top: bool, stage_h: f64) {
    const FADE: f64 = 34.0;
    unsafe {
        let mut slot = GLASS.lock().unwrap();
        let Some((x, y, w, h)) = rect else {
            for p in slot.iter() {
                if *p != 0 {
                    let _: () = msg_send![*p as *mut AnyObject, setHidden: true];
                }
            }
            return;
        };
        if slot[0] == 0 {
            let Ok(ptr) = win.ns_window() else { return };
            let nswin = ptr as *mut AnyObject;
            let cv: *mut AnyObject = msg_send![nswin, contentView];
            let parent: *mut AnyObject = msg_send![cv, superview];
            if cv.is_null() || parent.is_null() {
                return;
            }
            slot[0] = make_fx(parent, cv) as usize;
            let halo = make_fx(parent, cv);
            // Fade the strip out downwards with a gradient layer mask (layer space: y = 0 is the bottom).
            let gcls = AnyClass::get(c"CAGradientLayer").unwrap();
            let g: *mut AnyObject = msg_send![gcls, layer];
            let clear = CGColorCreateGenericGray(0.0, 0.0);
            let solid = CGColorCreateGenericGray(0.0, 0.8);
            let arr: *mut AnyObject = msg_send![AnyClass::get(c"NSArray").unwrap(), arrayWithObjects: [solid, clear].as_ptr(), count: 2usize];
            let _: () = msg_send![g, setColors: arr];
            // Radial from the top-centre: a half ellipse that feathers out on the sides and the bottom.
            let kind: *mut AnyObject = msg_send![AnyClass::get(c"NSString").unwrap(), stringWithUTF8String: c"radial".as_ptr()];
            let _: () = msg_send![g, setType: kind];
            let _: () = msg_send![g, setStartPoint: CGPoint { x: 0.5, y: 1.0 }];
            let _: () = msg_send![g, setEndPoint: CGPoint { x: 1.0, y: 0.0 }];
            let layer: *mut AnyObject = msg_send![halo, layer];
            if !layer.is_null() {
                let _: () = msg_send![layer, setMask: g];
            }
            slot[1] = halo as usize;
        }
        let fx = slot[0] as *mut AnyObject;
        let frame = CGRect { o: CGPoint { x, y: stage_h - y - h }, s: CGSize { w, h } };
        let _: () = msg_send![fx, setFrame: frame];
        let layer: *mut AnyObject = msg_send![fx, layer];
        if !layer.is_null() {
            let _: () = msg_send![layer, setCornerRadius: radius];
            let _: () = msg_send![layer, setMasksToBounds: true];
            // CALayer corners: 1 = min-x/min-y (bottom-left), 2 = bottom-right, 4 = top-left, 8 = top-right.
            let corners: u64 = if round_top { 15 } else { 3 };
            let _: () = msg_send![layer, setMaskedCorners: corners];
        }
        let _: () = msg_send![fx, setHidden: false];

        let halo = slot[1] as *mut AnyObject;
        let inset = 0.0_f64.max(radius * 0.25);
        let hf = CGRect { o: CGPoint { x: x + inset, y: stage_h - y - h - FADE + 2.0 }, s: CGSize { w: (w - 2.0 * inset).max(0.0), h: FADE } };
        let _: () = msg_send![halo, setFrame: hf];
        let hl: *mut AnyObject = msg_send![halo, layer];
        if !hl.is_null() {
            let g: *mut AnyObject = msg_send![hl, mask];
            if !g.is_null() {
                let gf = CGRect { o: CGPoint { x: 0.0, y: 0.0 }, s: hf.s };
                let _: () = msg_send![g, setFrame: gf];
            }
        }
        let _: () = msg_send![halo, setHidden: false];
    }
}

/// Per-app microphone and camera use is Windows only for now.
pub fn in_use() -> super::InUse {
    super::InUse::default()
}

/// Reading the system's notifications is Windows only for now: None means "not available here".
pub fn notifications(_ask: bool) -> Option<Vec<super::SysNotice>> {
    None
}

/// Lyrics on the taskbar is Windows only.
pub fn taskbar_lyrics(_app: &AppHandle, _on: bool) -> bool {
    false
}

/// One text value from an app's preferences, as `defaults read` gives it, without starting that program.
pub fn preference(domain: &str, key: &str) -> Option<String> {
    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFPreferencesAppSynchronize(app: *mut AnyObject) -> u8;
        fn CFPreferencesCopyAppValue(key: *mut AnyObject, app: *mut AnyObject) -> *mut AnyObject;
    }
    objc2::rc::autoreleasepool(|_| unsafe {
        let (d, k) = (ns_str(domain), ns_str(key)); // NSString and CFString are the same object
        CFPreferencesAppSynchronize(d); // see changes made since the last look
        let v = CFPreferencesCopyAppValue(k, d);
        if v.is_null() { return None; }
        let is_text: bool = msg_send![v, isKindOfClass: AnyClass::get(c"NSString").unwrap()];
        let text = if is_text {
            let p: *const std::ffi::c_char = msg_send![v, UTF8String];
            (!p.is_null()).then(|| std::ffi::CStr::from_ptr(p).to_string_lossy().trim().to_string())
        } else { None };
        let _: () = msg_send![v, release];
        text.filter(|t| !t.is_empty())
    })
}

/// Every process id, in one system call.
pub fn pids() -> Option<Vec<u32>> {
    extern "C" { fn proc_listallpids(buffer: *mut i32, bytes: i32) -> i32; }
    let room = unsafe { proc_listallpids(std::ptr::null_mut(), 0) };
    if room < 1 { return None; }
    let mut list = vec![0i32; room as usize + 64]; // a few may start in between
    let n = unsafe { proc_listallpids(list.as_mut_ptr(), (list.len() * 4) as i32) };
    if n < 1 { return None; }
    list.truncate(n as usize);
    Some(list.into_iter().filter(|p| *p > 0).map(|p| p as u32).collect())
}

// ---- global hotkeys (Carbon) ---------------------------------------------------------------------------------------
use std::ffi::c_void;
#[repr(C)]
struct EventTypeSpec { class: u32, kind: u32 }
#[repr(C)]
#[derive(Default)]
struct EventHotKeyId { signature: u32, id: u32 }
#[link(name = "Carbon", kind = "framework")]
extern "C" {
    fn GetApplicationEventTarget() -> *mut c_void;
    fn InstallEventHandler(target: *mut c_void, handler: extern "C" fn(*mut c_void, *mut c_void, *mut c_void) -> i32, n: u32, types: *const EventTypeSpec, user: *mut c_void, out: *mut c_void) -> i32;
    fn RegisterEventHotKey(code: u32, mods: u32, id: EventHotKeyId, target: *mut c_void, options: u32, out: *mut *mut c_void) -> i32;
    fn UnregisterEventHotKey(hotkey: *mut c_void) -> i32;
    fn GetEventKind(event: *mut c_void) -> u32;
    fn GetEventParameter(event: *mut c_void, name: u32, ty: u32, actual_ty: *mut u32, size: usize, actual_size: *mut usize, data: *mut c_void) -> i32;
}
static HOTKEY_APP: std::sync::OnceLock<AppHandle> = std::sync::OnceLock::new();
/// True once the handler is installed: a key registered without one would be swallowed and do nothing.
static HOTKEYS_READY: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
const HOTKEY_PRESSED: u32 = 5;
const HOTKEY_RELEASED: u32 = 6;

extern "C" fn on_hotkey(_: *mut c_void, event: *mut c_void, _: *mut c_void) -> i32 {
    use tauri::Emitter;
    const DIRECT_OBJECT: u32 = 0x2d2d2d2d; // '----'
    const TYPE_HOTKEY_ID: u32 = 0x686b6964; // 'hkid'
    let Some(a) = HOTKEY_APP.get() else { return 0 };
    let mut id = EventHotKeyId::default();
    let ok = unsafe { GetEventParameter(event, DIRECT_OBJECT, TYPE_HOTKEY_ID, std::ptr::null_mut(), std::mem::size_of::<EventHotKeyId>(), std::ptr::null_mut(), &mut id as *mut _ as *mut c_void) };
    if ok != 0 { return 0; }
    let down = unsafe { GetEventKind(event) } == HOTKEY_PRESSED;
    match id.id {
        1 => { if down { let _ = a.emit("isle://toggle", ()); } } // Control+Option+Space: open or close
        2 => { let _ = a.emit("isle://voice", if down { "down" } else { "up" }); } // Control+Option+V: hold to talk
        3 => { let _ = a.emit("isle://voice", if down { "dictate-down" } else { "dictate-up" }); } // Control+Option+D: hold to dictate
        5 => { if down { let _ = a.emit("isle://voice", "mute"); } } // Control+Option+M: the microphone off, and on again
        n if n >= PICK_FROM => { if down { if let Some(k) = PASTE_KEYS.iter().find(|k| k.2 == n) { let _ = a.emit("isle://paste", k.3); } } }
        4 => { if down { let _ = a.emit("isle://voice", "escape"); } } // Escape, only while voice asks for it
        _ => {}
    }
    0
}

/// Register one key; its handle, or null when the system refused (another app has it).
unsafe fn add_hotkey(code: u32, mods: u32, id: u32) -> *mut c_void {
    let mut out: *mut c_void = std::ptr::null_mut();
    let err = RegisterEventHotKey(code, mods, EventHotKeyId { signature: 0x49534c45, id }, GetApplicationEventTarget(), 0, &mut out);
    if err == 0 { out } else { std::ptr::null_mut() }
}

/// Control+Option+Space opens or closes the island from any app; Control+Option+V talks, Control+Option+D dictates
/// and Control+Option+M turns the microphone off and on (the page ignores all three while Voice is off). Carbon's RegisterEventHotKey needs no permission prompt (unlike an event
/// tap) and no extra crate; the handler runs on the main thread.
pub fn register_hotkey(app: &AppHandle) {
    if HOTKEY_APP.set(app.clone()).is_err() { return; }
    const KEYBOARD: u32 = 0x6b657962; // 'keyb'
    const CONTROL_OPTION: u32 = 1 << 12 | 1 << 11;
    const SPACE: u32 = 49;
    const KEY_V: u32 = 9;
    const KEY_D: u32 = 2;
    const KEY_M: u32 = 46;
    unsafe {
        let specs = [EventTypeSpec { class: KEYBOARD, kind: HOTKEY_PRESSED }, EventTypeSpec { class: KEYBOARD, kind: HOTKEY_RELEASED }];
        if InstallEventHandler(GetApplicationEventTarget(), on_hotkey, 2, specs.as_ptr(), std::ptr::null_mut(), std::ptr::null_mut()) != 0 { return; }
        HOTKEYS_READY.store(true, std::sync::atomic::Ordering::Relaxed);
        add_hotkey(SPACE, CONTROL_OPTION, 1);
        add_hotkey(KEY_V, CONTROL_OPTION, 2);
        add_hotkey(KEY_D, CONTROL_OPTION, 3);
        add_hotkey(KEY_M, CONTROL_OPTION, 5);
    }
}

const PICK_FROM: u32 = 20;
/// (key, modifiers, id, what the page hears). The first two are the shortcuts, Option+V and Option+Shift+V. The others belong
/// to other apps and are only taken while there is something to pick, so that the cursor never has to leave the field.
const PASTE_KEYS: [(u32, u32, u32, &str); 15] = [
    (9, 1 << 11, 20, "text"), (9, 1 << 11 | 1 << 9, 21, "image"),
    (18, 0, 22, "1"), (19, 0, 23, "2"), (20, 0, 24, "3"), (21, 0, 25, "4"), (23, 0, 26, "5"), (22, 0, 27, "6"),
    (36, 0, 28, "enter"), (76, 0, 29, "enter"), (126, 0, 30, "up"), (125, 0, 31, "down"), (123, 0, 32, "left"), (124, 0, 33, "right"), (53, 0, 34, "escape"),
];
/// The handles, and which call they belong to. Touched on the main thread only.
static PASTE: std::sync::Mutex<([usize; PASTE_KEYS.len()], u64)> = std::sync::Mutex::new(([0; PASTE_KEYS.len()], 0));
/// `on`: the two shortcuts. `pick`: also the numbers, arrows, Return and Escape, for half a minute at most.
pub fn paste_hotkeys(app: &AppHandle, on: bool, pick: bool) {
    let a = app.clone();
    let _ = app.run_on_main_thread(move || {
        if !HOTKEYS_READY.load(std::sync::atomic::Ordering::Relaxed) { return; }
        let mut p = PASTE.lock().unwrap();
        p.1 += 1;
        for (i, k) in PASTE_KEYS.iter().enumerate() {
            let want = if i < 2 { on } else { pick };
            if want && p.0[i] == 0 { p.0[i] = unsafe { add_hotkey(k.0, k.1, k.2) } as usize; } else if !want { escape_off(&mut p.0[i]); }
        }
        let turn = p.1;
        if pick { tauri::async_runtime::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_secs(30)).await;
            let _ = a.run_on_main_thread(move || { let mut p = PASTE.lock().unwrap(); if p.1 == turn { for h in &mut p.0[2..] { escape_off(h); } } });
        }); }
    });
}

/// (handle of the registered Escape key or 0, which `on` call it belongs to). Touched on the main thread only.
static ESCAPE: std::sync::Mutex<(usize, u64)> = std::sync::Mutex::new((0, 0));
/// Escape is taken from every other app while registered, so it can never stay on by mistake.
const ESCAPE_MAX: std::time::Duration = std::time::Duration::from_secs(90);

/// Plain Escape as a global key, only while `on`. Repeating a call is harmless; it ends by itself 90 s after the last `on`.
pub fn escape_hotkey(app: &AppHandle, on: bool) {
    let a = app.clone();
    let _ = app.run_on_main_thread(move || {
        let mut e = ESCAPE.lock().unwrap();
        e.1 += 1; // an older timer no longer applies
        if !on { return escape_off(&mut e.0); }
        if !HOTKEYS_READY.load(std::sync::atomic::Ordering::Relaxed) { return; }
        if e.0 == 0 { e.0 = unsafe { add_hotkey(53, 0, 4) } as usize; }
        if e.0 == 0 { return; }
        let turn = e.1;
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(ESCAPE_MAX).await;
            let _ = a.run_on_main_thread(move || {
                let mut e = ESCAPE.lock().unwrap();
                if e.1 == turn { escape_off(&mut e.0); }
            });
        });
    });
}

fn escape_off(key: &mut usize) {
    if *key != 0 { unsafe { UnregisterEventHotKey(*key as *mut c_void); } }
    *key = 0;
}

/// System output volume (0..100) and mute, through AppleScript; no extra permission.
pub fn volume() -> Option<super::Volume> {
    let out = super::run("osascript", &["-e", "set v to get volume settings\nreturn (output volume of v as string) & \",\" & (output muted of v as string)"])?;
    let (lvl, muted) = out.split_once(',')?;
    Some(super::Volume { level: lvl.trim().parse().ok()?, muted: muted.trim() == "true" })
}

pub fn set_volume(level: u8, muted: bool) {
    let script = format!("set volume output volume {}\nset volume output muted {}", level.min(100), muted);
    let _ = super::run("osascript", &["-e", &script]);
}

/// Free space on the system drive in GB, when the OS tool can say.
pub fn disk_free_gb() -> Option<f64> {
    run("df", &["-k", "/"]).and_then(|o| super::parse_df_free_gb(&o))
}

/// The colour of the screen pixel under the pointer, as "#rrggbb". Uses the system `osascript` (pointer position) and
/// `screencapture` (one pixel); macOS asks for Screen Recording permission the first time. Nothing is saved.
pub fn pick_colour() -> Option<String> {
    let pos = run(
        "osascript",
        &["-l", "JavaScript", "-e", "ObjC.import('AppKit'); var p=$.NSEvent.mouseLocation; var h=$.NSScreen.screens.objectAtIndex(0).frame.size.height; Math.round(p.x)+','+Math.round(h-p.y)"],
    )?;
    let file = std::env::temp_dir().join(format!("isle-pick-{}.bmp", std::process::id()));
    let region = format!("{},1,1", pos.trim()); // "x,y" + ",1,1"
    let ok = run("screencapture", &["-x", "-t", "bmp", "-R", &region, file.to_str()?]).is_some();
    let bytes = std::fs::read(&file).ok();
    let _ = std::fs::remove_file(&file);
    if !ok { return None; }
    super::bmp_first_pixel_hex(&bytes?)
}

// ---- the system's own symbols (SF Symbols), drawn by macOS on request -------------------------------------------------
/// Each named symbol as a square PNG data URL. Nothing is bundled: the shapes come from the running system, and a name this
/// macOS does not have is left out. Must run on the main thread.
pub fn symbols(names: &[String]) -> std::collections::HashMap<String, String> {
    names.iter().filter_map(|n| unsafe { symbol(n) }.map(|png| (n.clone(), format!("data:image/png;base64,{}", super::base64(&png))))).collect()
}

unsafe fn symbol(name: &str) -> Option<Vec<u8>> {
    const SIDE: f64 = 48.0;
    let class = |c| AnyClass::get(c);
    let cname = std::ffi::CString::new(name).ok()?;
    let ns: *mut AnyObject = msg_send![class(c"NSString")?, stringWithUTF8String: cname.as_ptr()];
    let none: *mut AnyObject = std::ptr::null_mut();
    let img: *mut AnyObject = msg_send![class(c"NSImage")?, imageWithSystemSymbolName: ns, accessibilityDescription: none];
    if img.is_null() {
        return None;
    }
    let cfg: *mut AnyObject = msg_send![class(c"NSImageSymbolConfiguration")?, configurationWithPointSize: 34.0f64, weight: 0.0f64];
    let img: *mut AnyObject = msg_send![img, imageWithSymbolConfiguration: cfg];
    if img.is_null() {
        return None;
    }
    let size: CGSize = msg_send![img, size];
    let k = (SIDE / size.w.max(size.h)).min(1.0);
    let (w, h) = (size.w * k, size.h * k);
    let alloc: *mut AnyObject = msg_send![class(c"NSImage")?, alloc];
    let out: *mut AnyObject = msg_send![alloc, initWithSize: CGSize { w: SIDE, h: SIDE }];
    let _: () = msg_send![out, lockFocus];
    let _: () = msg_send![img, drawInRect: CGRect { o: CGPoint { x: (SIDE - w) / 2.0, y: (SIDE - h) / 2.0 }, s: CGSize { w, h } }];
    let _: () = msg_send![out, unlockFocus];
    let tiff: *mut AnyObject = msg_send![out, TIFFRepresentation];
    let _: () = msg_send![out, release];
    if tiff.is_null() {
        return None;
    }
    let rep: *mut AnyObject = msg_send![class(c"NSBitmapImageRep")?, imageRepWithData: tiff];
    if rep.is_null() {
        return None;
    }
    let props: *mut AnyObject = msg_send![class(c"NSDictionary")?, dictionary];
    let png: *mut AnyObject = msg_send![rep, representationUsingType: 4usize, properties: props];
    if png.is_null() {
        return None;
    }
    let len: usize = msg_send![png, length];
    let ptr: *const std::ffi::c_void = msg_send![png, bytes];
    (len > 0 && !ptr.is_null()).then(|| std::slice::from_raw_parts(ptr as *const u8, len).to_vec())
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_screenshot_is_a_bare_picture() {
        let t = |l: &[&str]| super::bare_picture(&l.iter().map(|s| s.to_string()).collect::<Vec<_>>());
        assert!(t(&["public.png", "Apple PNG pasteboard type", "public.tiff", "NeXT TIFF v4.0 pasteboard type"]));
        assert!(t(&["public.jpeg", "CorePasteboardFlavorType 0x4A504547", "public.tiff", "NeXT TIFF v4.0 pasteboard type"]));
        assert!(!t(&["public.png", "public.html", "org.chromium.source-url"])); // a picture copied in a browser
        assert!(!t(&["public.file-url", "public.png"])); // a file copied in Finder
        assert!(!t(&["public.tiff"]));
        assert!(!t(&[]));
    }

    use super::*;

    #[test]
    fn asks_the_system_without_starting_programs() {
        assert!(pids().unwrap().contains(&std::process::id()));
        assert!(!running("app.isle.no-such-app"));
        assert_eq!(preference("app.isle.no-such-app", "nothing"), None);
    }
    /// Run by hand (`--ignored --nocapture`): shows what this Mac answers.
    #[test]
    #[ignore]
    fn show_answers() {
        println!("finder {} music {} spotify {}", running("com.apple.finder"), running("com.apple.Music"), running("com.spotify.client"));
        println!("screenshot folder {:?} name {:?}", preference("com.apple.screencapture", "location"), preference("com.apple.screencapture", "name"));
        println!("mic {} call {}", mic_active(), on_call());
        let t = std::time::Instant::now();
        for _ in 0..1000 { clipboard_change_token(); }
        println!("clipboard token {:?} each", t.elapsed() / 1000);
        let t = std::time::Instant::now();
        for _ in 0..1000 { running("com.apple.Music"); }
        println!("running {:?} each", t.elapsed() / 1000);
    }
}

/// The system's window for choosing files and folders. It runs in a helper of its own, so that the notch keeps moving.
pub fn choose_files() -> Vec<String> {
    const PANEL: &str = "ObjC.import('AppKit'); const app = $.NSApplication.sharedApplication; app.setActivationPolicy(1); const p = $.NSOpenPanel.openPanel; \
        p.canChooseFiles = true; p.canChooseDirectories = true; p.allowsMultipleSelection = true; p.prompt = 'Send'; p.message = 'Choose files or folders to send'; p.level = 101; \
        app.activateIgnoringOtherApps(true); const out = []; if (p.runModal == 1) for (let i = 0; i < p.URLs.count; i++) out.push(p.URLs.objectAtIndex(i).path.js); JSON.stringify(out)";
    run("osascript", &["-l", "JavaScript", "-e", PANEL]).and_then(|s| serde_json::from_str(s.trim()).ok()).unwrap_or_default()
}
