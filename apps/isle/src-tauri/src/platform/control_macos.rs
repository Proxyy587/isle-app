//! Doing things in other apps on macOS: open, type, press, read.
//!
//! Apps come from the usual folders, keys and text are posted as events, and the front window is read through the
//! accessibility tree with a hard time limit. Nothing here runs unless it is asked for. Typing, pressing and reading
//! need the person's permission (Accessibility); opening apps and addresses does not.
use super::voice_types::*;
use crate::hand;
use crate::seat::{self, Each};
use objc2::rc::{autoreleasepool, Retained};
use objc2::runtime::{AnyClass, AnyObject};
use objc2::msg_send;
use std::collections::{HashMap, VecDeque};
use std::ffi::{c_char, c_void, CStr};
use std::path::{Path, PathBuf};
use std::sync::{mpsc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

const NOT_ALLOWED: &str = "Isle is not allowed to do that yet. Turn Isle on in System Settings > Privacy & Security > Accessibility";
const NO_FRONT: &str = "There is no app in front";
const NO_WINDOW: &str = "Open an app or a web page first";
fn none() -> String { if seat::now() == 0 { NO_FRONT } else { NO_WINDOW }.into() }
const PASSWORD: &str = "That is a password field. Use secret for it: the person says it, and you never see it";
const CHANGED: &str = "The screen has changed. Look at it again first";

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

// ---- the system's C functions -------------------------------------------------------------------------------------

type Ref = *const c_void;
#[repr(C)]
#[derive(Clone, Copy, Default, Debug, PartialEq)]
struct Point { x: f64, y: f64 }
#[repr(C)]
#[derive(Clone, Copy, Default, Debug, PartialEq)]
struct Rect { x: f64, y: f64, w: f64, h: f64 }

impl Rect {
    fn meets(&self, o: &Rect) -> bool { self.x < o.x + o.w && o.x < self.x + self.w && self.y < o.y + o.h && o.y < self.y + self.h }
    fn holds(&self, p: Point) -> bool { p.x >= self.x && p.x < self.x + self.w && p.y >= self.y && p.y < self.y + self.h }
}

#[link(name = "CoreFoundation", kind = "framework")]
extern "C" {
    fn CFRelease(o: Ref);
    fn CFRetain(o: Ref) -> Ref;
    fn CFEqual(a: Ref, b: Ref) -> u8;
    fn CFGetTypeID(o: Ref) -> usize;
    fn CFStringGetTypeID() -> usize;
    fn CFURLGetTypeID() -> usize;
    fn CFURLGetString(u: Ref) -> Ref;
    fn CFNumberGetTypeID() -> usize;
    fn CFBooleanGetTypeID() -> usize;
    fn CFArrayGetTypeID() -> usize;
    fn CFStringCreateWithBytes(alloc: Ref, bytes: *const u8, len: isize, encoding: u32, external: u8) -> Ref;
    fn CFStringGetLength(s: Ref) -> isize;
    fn CFStringGetCharacters(s: Ref, range: Range, out: *mut u16);
    fn CFNumberGetValue(n: Ref, kind: isize, out: *mut c_void) -> u8;
    fn CFBooleanGetValue(b: Ref) -> u8;
    fn CFArrayCreate(alloc: Ref, values: *const Ref, n: isize, callbacks: *const c_void) -> Ref;
    fn CFArrayGetCount(a: Ref) -> isize;
    fn CFArrayGetValueAtIndex(a: Ref, i: isize) -> Ref;
    fn CFDictionaryCreate(alloc: Ref, keys: *const Ref, values: *const Ref, n: isize, kc: *const c_void, vc: *const c_void) -> Ref;
    fn CFDataGetBytePtr(d: Ref) -> *const u8;
    static kCFTypeArrayCallBacks: c_void;
    static kCFTypeDictionaryKeyCallBacks: c_void;
    static kCFTypeDictionaryValueCallBacks: c_void;
    static kCFBooleanTrue: Ref;
    static kCFBooleanFalse: Ref;
}
#[repr(C)]
#[derive(Clone, Copy)]
struct Range { at: isize, len: isize }

#[link(name = "ApplicationServices", kind = "framework")]
extern "C" {
    fn AXIsProcessTrustedWithOptions(options: Ref) -> u8;
    fn AXUIElementCreateApplication(pid: i32) -> Ref;
    fn AXUIElementCreateSystemWide() -> Ref;
    fn AXUIElementGetPid(el: Ref, pid: *mut i32) -> i32;
    fn AXUIElementGetTypeID() -> usize;
    fn AXUIElementSetMessagingTimeout(el: Ref, secs: f32) -> i32;
    fn AXUIElementCopyAttributeValue(el: Ref, name: Ref, out: *mut Ref) -> i32;
    fn AXUIElementCopyAttributeValues(el: Ref, name: Ref, at: isize, max: isize, out: *mut Ref) -> i32;
    fn AXUIElementCopyMultipleAttributeValues(el: Ref, names: Ref, options: u32, out: *mut Ref) -> i32;
    fn AXUIElementCopyParameterizedAttributeValue(el: Ref, name: Ref, about: Ref, out: *mut Ref) -> i32;
    fn AXUIElementIsAttributeSettable(el: Ref, name: Ref, out: *mut u8) -> i32;
    fn AXUIElementSetAttributeValue(el: Ref, name: Ref, value: Ref) -> i32;
    fn AXUIElementPerformAction(el: Ref, name: Ref) -> i32;
    fn AXUIElementCopyElementAtPosition(app: Ref, x: f32, y: f32, out: *mut Ref) -> i32;
    fn AXValueGetTypeID() -> usize;
    fn AXValueCreate(kind: u32, value: *const c_void) -> Ref;
    fn AXValueGetValue(v: Ref, kind: u32, out: *mut c_void) -> u8;
    fn CGEventSourceCreate(state: i32) -> Ref;
    fn CGEventCreate(source: Ref) -> Ref;
    fn CGSessionCopyCurrentDictionary() -> Ref;
    fn CFDictionaryGetValue(d: Ref, key: Ref) -> Ref;
    fn CGEventCreateKeyboardEvent(source: Ref, code: u16, down: bool) -> Ref;
    fn CGEventCreateScrollWheelEvent(source: Ref, unit: u32, wheels: u32, wheel1: i32, ...) -> Ref;
    fn CGEventKeyboardSetUnicodeString(e: Ref, len: usize, s: *const u16);
    fn CGEventGetFlags(e: Ref) -> u64;
    fn CGEventSetFlags(e: Ref, flags: u64);
    fn CGEventGetLocation(e: Ref) -> Point;
    fn CGEventSetLocation(e: Ref, p: Point);
    fn CGEventPost(tap: u32, e: Ref);
    fn CGEventCreateMouseEvent(source: Ref, kind: u32, at: Point, button: u32) -> Ref;
    fn CGEventSetIntegerValueField(e: Ref, field: u32, value: i64);
    fn CGEventSourceSecondsSinceLastEventType(state: i32, kind: u32) -> f64;
}

#[link(name = "Carbon", kind = "framework")]
extern "C" {
    fn TISCopyCurrentKeyboardLayoutInputSource() -> Ref;
    fn TISGetInputSourceProperty(source: Ref, key: Ref) -> Ref;
    static kTISPropertyUnicodeKeyLayoutData: Ref;
    fn LMGetKbdType() -> u8;
    fn UCKeyTranslate(layout: *const u8, code: u16, action: u16, mods: u32, kbd: u32, options: u32, dead: *mut u32, max: usize, len: *mut usize, out: *mut u16) -> i32;
}
extern "C" {
    fn proc_name(pid: i32, buffer: *mut c_void, size: u32) -> i32;
    static _dispatch_main_q: c_void;
    fn dispatch_async_f(queue: *const c_void, ctx: *mut c_void, work: extern "C" fn(*mut c_void));
    fn pthread_main_np() -> i32;
}

/// An owned Core Foundation object: released when dropped. Never null.
struct Cf(Ref);
unsafe impl Send for Cf {}
impl Cf {
    /// Takes over an object from a Create or Copy function.
    fn own(r: Ref) -> Option<Cf> { if r.is_null() { None } else { Some(Cf(r)) } }
    /// Keeps an object someone else owns.
    fn keep(r: Ref) -> Option<Cf> { if r.is_null() { None } else { Some(Cf(unsafe { CFRetain(r) })) } }
    fn str(s: &str) -> Cf {
        // Rust text is always valid UTF-8, so this fails only without memory.
        Cf::own(unsafe { CFStringCreateWithBytes(std::ptr::null(), s.as_ptr(), s.len() as isize, 0x0800_0100, 0) }).expect("text")
    }
    fn is(&self, kind: usize) -> bool { unsafe { CFGetTypeID(self.0) == kind } }
    fn text(&self) -> Option<String> { text(self.0, 4000) }
}
impl Drop for Cf {
    fn drop(&mut self) { unsafe { CFRelease(self.0) } }
}

/// The start of a Core Foundation string, or None when it is something else.
fn text(r: Ref, max: usize) -> Option<String> {
    unsafe {
        if r.is_null() || CFGetTypeID(r) != CFStringGetTypeID() { return None; }
        let n = (CFStringGetLength(r).max(0) as usize).min(max);
        let mut buf = vec![0u16; n];
        CFStringGetCharacters(r, Range { at: 0, len: n as isize }, buf.as_mut_ptr());
        Some(String::from_utf16_lossy(&buf))
    }
}

// ---- which app ----------------------------------------------------------------------------------------------------

/// "Visual Studio Code" as words: lower case, no punctuation, digits and capitals inside a name kept together.
fn words(s: &str) -> Vec<String> {
    s.to_lowercase().replace(['\'', '’', '.'], "").split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).map(String::from).collect()
}

/// Names people say that are not the name of the app.
const ALIASES: [(&str, &str); 37] = [
    ("vs code", "Visual Studio Code"), ("vscode", "Visual Studio Code"), ("v s code", "Visual Studio Code"), ("code", "Visual Studio Code"), ("visual studio", "Visual Studio Code"),
    ("settings", "System Settings"), ("preferences", "System Settings"), ("system preferences", "System Settings"), ("settings", "System Preferences"), ("control panel", "System Settings"),
    ("files", "Finder"), ("file manager", "Finder"), ("file explorer", "Finder"), ("explorer", "Finder"),
    ("task manager", "Activity Monitor"), ("command line", "Terminal"), ("console", "Terminal"), ("shell", "Terminal"), ("iterm", "iTerm2"),
    ("itunes", "Music"), ("texts", "Messages"), ("imessage", "Messages"), ("sms", "Messages"), ("email", "Mail"), ("emails", "Mail"), ("mails", "Mail"),
    ("calc", "Calculator"), ("quicktime", "QuickTime Player"), ("one password", "1Password"), ("zoom", "zoom.us"), ("word", "Microsoft Word"),
    ("excel", "Microsoft Excel"), ("powerpoint", "Microsoft PowerPoint"), ("power point", "Microsoft PowerPoint"), ("voice recorder", "Voice Memos"), ("find my phone", "Find My"), ("television", "TV"),
];
/// Said around a name without being part of it.
const FILLER: [&str; 16] = ["the", "my", "a", "app", "application", "program", "please", "now", "for", "me", "up", "window", "browser", "editor", "player", "again"];
const MAKERS: [&str; 5] = ["apple", "google", "microsoft", "adobe", "mozilla"];

/// Edits (a swap of neighbours counts once) between two short words.
fn distance(a: &[char], b: &[char]) -> usize {
    let mut rows = [vec![0; b.len() + 1], (0..=b.len()).collect::<Vec<usize>>(), vec![0; b.len() + 1]];
    for i in 1..=a.len() {
        rows[2][0] = i;
        for j in 1..=b.len() {
            let cost = (a[i - 1] != b[j - 1]) as usize;
            let mut d = (rows[1][j] + 1).min(rows[2][j - 1] + 1).min(rows[1][j - 1] + cost);
            if i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1] {
                d = d.min(rows[0][j - 2] + 1);
            }
            rows[2][j] = d;
        }
        rows.rotate_left(1);
    }
    rows[1][b.len()]
}

/// How a word sounds, roughly: letters that are heard alike become one.
fn sound(s: &str) -> Vec<char> {
    let s = s.replace("ph", "f").replace("ck", "k").replace("wh", "w").replace('x', "ks");
    let mut out: Vec<char> = vec![];
    for c in s.chars() {
        let c = match c { 'c' | 'q' => 'k', 'z' => 's', 'y' => 'i', 'v' => 'f', c => c };
        if out.last() != Some(&c) { out.push(c); }
    }
    out
}

/// 0..1, how alike two spellings are, by letters or by sound.
fn alike(a: &str, b: &str) -> f64 {
    let ratio = |a: &[char], b: &[char]| 1.0 - distance(a, b) as f64 / a.len().max(b.len()).max(1) as f64;
    let (x, y): (Vec<char>, Vec<char>) = (a.chars().collect(), b.chars().collect());
    ratio(&x, &y).max(ratio(&sound(a), &sound(b)) - 0.03)
}

/// How well `app` answers to what was said, 0 to 100.
fn score(said: &[String], app: &str) -> f64 {
    let name = words(app);
    let (s, n) = (said.concat(), name.concat());
    if s.is_empty() || n.is_empty() { return 0.0; }
    if s == n { return 100.0; }
    if ALIASES.iter().any(|(a, to)| *to == app && a.replace(' ', "") == s) { return 97.0; }
    if s.strip_suffix('s') == Some(&n) || n.strip_suffix('s') == Some(&s) { return 95.0; }
    let mut best = 0f64;
    // The words said are some of the app's words: "chrome", "photoshop". Fewer words left out is better.
    for from in 0..name.len() {
        for to in from + 1..=name.len() {
            let part = name[from..to].concat();
            let left = (name.len() - (to - from)) as f64;
            if part == s && s.chars().count() >= 2 { best = best.max(90.0 - left); }
            if s.chars().count() >= 4 {
                let a = alike(&s, &part);
                // A mishearing must be small, and smaller still when it is only part of the name.
                if a >= if left > 0.0 { 0.79 } else { 0.72 } { best = best.max(58.0 + 25.0 * a - left); }
            }
        }
    }
    if s.chars().count() >= 3 {
        if n.starts_with(&s) { best = best.max(82.0 - (n.len() - s.len()) as f64 * 0.3); }
        if name.len() >= 3 && name.iter().filter_map(|w| w.chars().next()).collect::<String>() == s { best = best.max(80.0); }
    }
    best
}

/// The app that best answers to a spoken name, with how sure that is. None when nothing is close.
fn best_match(spoken: &str, apps: &[String]) -> Option<(usize, f64)> {
    let all = words(spoken);
    let lean: Vec<String> = all.iter().filter(|w| !FILLER.contains(&w.as_str())).cloned().collect();
    let bare: Vec<String> = lean.iter().filter(|w| !MAKERS.contains(&w.as_str())).cloned().collect();
    // As said first; then without "the ... app"; then without the maker ("Apple Notes").
    [(&all, 0.0), (&lean, 1.0), (&bare, 6.0)].iter().flat_map(|(said, off)| apps.iter().enumerate().map(move |(i, a)| (i, score(said, a) - off)))
        .filter(|(_, s)| *s >= 70.0)
        .max_by(|a, b| a.1.total_cmp(&b.1).then(apps[b.0].len().cmp(&apps[a.0].len())))
}

type Installed = Vec<(String, PathBuf)>;
static APPS: Mutex<Option<(Instant, Installed)>> = Mutex::new(None);

fn installed() -> Installed {
    let mut cache = lock(&APPS);
    if let Some((at, list)) = cache.as_ref() {
        if at.elapsed() < Duration::from_secs(60) { return list.clone(); }
    }
    fn look(dir: &Path, deeper: bool, out: &mut HashMap<String, PathBuf>) {
        let Ok(entries) = std::fs::read_dir(dir) else { return };
        for e in entries.flatten() {
            let p = e.path();
            let Some(name) = p.file_name().and_then(|n| n.to_str()) else { continue };
            if let Some(stem) = name.strip_suffix(".app") {
                out.entry(stem.to_string()).or_insert(p);
            } else if deeper && !name.starts_with('.') && e.file_type().is_ok_and(|t| t.is_dir()) {
                look(&p, false, out); // Utilities, and makers that use a folder of their own
            }
        }
    }
    let mut found = HashMap::new();
    look(Path::new("/Applications"), true, &mut found);
    look(Path::new("/System/Applications"), true, &mut found);
    if let Some(home) = std::env::var_os("HOME") { look(&Path::new(&home).join("Applications"), true, &mut found); }
    for p in ["/System/Library/CoreServices/Finder.app", "/System/Cryptexes/App/System/Applications/Safari.app"] {
        let p = Path::new(p);
        if let (true, Some(n)) = (p.exists(), p.file_stem().and_then(|n| n.to_str())) { found.entry(n.into()).or_insert(p.into()); }
    }
    let mut list: Installed = found.into_iter().collect();
    list.sort_by_key(|(n, _)| n.to_lowercase());
    *cache = Some((Instant::now(), list.clone()));
    list
}

pub fn apps() -> Vec<String> { installed().into_iter().map(|(n, _)| n).collect() }

/// `open` waits until the app or address has been handed over and says whether it was.
fn open(what: &std::ffi::OsStr) -> bool {
    std::process::Command::new("/usr/bin/open").arg(what).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).status().is_ok_and(|s| s.success())
}

/// "My browser" is the one the person chose in System Settings.
fn default_browser() -> Option<PathBuf> {
    autoreleasepool(|_| unsafe {
        let s = Cf::str("https://example.com"); // only asks who would open it; a CFString is an NSString
        let url: Option<Retained<AnyObject>> = msg_send![AnyClass::get(c"NSURL")?, URLWithString: s.0 as *const AnyObject];
        let app: Option<Retained<AnyObject>> = msg_send![&*workspace()?, URLForApplicationToOpenURL: &*url?];
        let path: Option<Retained<AnyObject>> = msg_send![&*app?, path];
        let path = path?; // kept until the text is copied: the pointer is only good that long
        let p: *const c_char = msg_send![&*path, UTF8String];
        (!p.is_null()).then(|| PathBuf::from(CStr::from_ptr(p).to_string_lossy().into_owned())).filter(|p| !p.as_os_str().is_empty())
    })
}

/// Opens (or brings forward) the app that best matches a spoken name; returns its real name.
pub fn open_app(name: &str) -> Result<String, String> {
    if words(name).iter().filter(|w| !matches!(w.as_str(), "the" | "my" | "a" | "web" | "internet" | "default" | "up" | "please")).eq(["browser"]) {
        if let Some(p) = default_browser() {
            if open(p.as_os_str()) { return Ok(p.file_stem().map_or("Browser".into(), |n| n.to_string_lossy().into_owned())); }
        }
    }
    let list = installed();
    let names: Vec<String> = list.iter().map(|(n, _)| n.clone()).collect();
    let (i, _) = best_match(name, &names).ok_or_else(|| format!("No app called {} on this Mac", name.trim()))?;
    if !open(list[i].1.as_os_str()) {
        *lock(&APPS) = None; // it may have been moved or deleted
        return Err(format!("{} would not open", names[i]));
    }
    Ok(names[i].clone())
}

/// `url` is already checked by the caller.
pub fn open_url(url: &str) -> Result<(), String> {
    if open(url.as_ref()) { Ok(()) } else { Err("Nothing on this Mac could open that address".into()) }
}

/// Something was just opened: Isle's pointer goes into its window, so it can be seen where that happened. Nothing is
/// clicked, and it gives way as soon as the pointer is needed elsewhere.
pub fn arrive() {
    if !hand::on() { return; }
    let (from, ways) = (Instant::now(), hand::ways());
    let mut last: Option<Rect> = None;
    while from.elapsed() < Duration::from_millis(1600) {
        std::thread::sleep(Duration::from_millis(70));
        if hand::ways() != ways || !hand::on() { return; }
        let r = front().filter(|r| r.pid != me()).and_then(|r| window(r.pid)).and_then(|w| look(&w)).and_then(|i| i.rect).filter(|r| r.w > 120.0 && r.h > 90.0);
        // It has to be there and to have stopped moving, and the app that was in front before gets a moment to give way.
        if let (Some(a), Some(b)) = (&last, &r) {
            if from.elapsed() > Duration::from_millis(260) && (a.x - b.x).abs() + (a.y - b.y).abs() + (a.w - b.w).abs() < 2.0 { hand::go(b.x + b.w * 0.5, b.y + (b.h * 0.36).min(320.0), "", None); return; }
        }
        last = r;
    }
}

// ---- the computer itself: how it looks, its windows, its power ----

extern "C" {
    fn dlopen(path: *const c_char, mode: i32) -> *mut c_void;
    fn dlsym(lib: *mut c_void, name: *const c_char) -> *mut c_void;
}
/// Apple has no public call for light and dark or for the brightness. When a later macOS loses one of these, Isle says so.
fn hidden(lib: &CStr, name: &CStr) -> Option<*mut c_void> {
    let p = unsafe { let l = dlopen(lib.as_ptr(), 1); if l.is_null() { return None; } dlsym(l, name.as_ptr()) };
    (!p.is_null()).then_some(p)
}
fn dark(on: bool) -> Option<()> {
    let set: unsafe extern "C" fn(bool) = unsafe { std::mem::transmute(hidden(c"/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", c"SLSSetAppearanceThemeLegacy")?) };
    unsafe { set(on) };
    Some(())
}
/// The new brightness of the built-in screen, 0 to 1. `to`: from what it is now to what it shall be.
fn bright(to: impl Fn(f32) -> f32) -> Option<f32> {
    const LIB: &CStr = c"/System/Library/PrivateFrameworks/DisplayServices.framework/DisplayServices";
    let id = super::built_in_screen();
    if id == 0 { return None; }
    unsafe {
        let get: unsafe extern "C" fn(u32, *mut f32) -> i32 = std::mem::transmute(hidden(LIB, c"DisplayServicesGetBrightness")?);
        let set: unsafe extern "C" fn(u32, f32) -> i32 = std::mem::transmute(hidden(LIB, c"DisplayServicesSetBrightness")?);
        let mut v = -1f32;
        if get(id, &mut v) != 0 || v < 0.0 { return None; }
        let n = to(v).clamp(0.02, 1.0); // never quite dark: the person has to find the way back
        (set(id, n) == 0).then_some(n)
    }
}
fn run(program: &str, args: &[&str]) -> Option<String> {
    let o = std::process::Command::new(program).args(args).stdin(std::process::Stdio::null()).output().ok()?;
    o.status.success().then(|| String::from_utf8_lossy(&o.stdout).into_owned())
}
/// "Hardware Port: Wi-Fi" is followed by "Device: en0".
fn wifi_port(list: &str) -> Option<&str> { let mut l = list.lines(); l.find(|x| x.trim() == "Hardware Port: Wi-Fi")?; l.next()?.trim().strip_prefix("Device: ") }
const PANES: [(&str, &str); 19] = [("wifi", "com.apple.wifi-settings-extension"), ("bluetooth", "com.apple.BluetoothSettings"), ("keyboard", "com.apple.Keyboard-Settings.extension"), ("displays", "com.apple.Displays-Settings.extension"), ("sound", "com.apple.Sound-Settings.extension"),
    ("battery", "com.apple.Battery-Settings.extension"), ("focus", "com.apple.Focus-Settings.extension"), ("notifications", "com.apple.Notifications-Settings.extension"), ("privacy", "com.apple.settings.PrivacySecurity.extension"), ("appearance", "com.apple.Appearance-Settings.extension"),
    ("wallpaper", "com.apple.Wallpaper-Settings.extension"), ("trackpad", "com.apple.Trackpad-Settings.extension"), ("mouse", "com.apple.Mouse-Settings.extension"), ("network", "com.apple.Network-Settings.extension"), ("update", "com.apple.Software-Update-Settings.extension"),
    ("storage", "com.apple.settings.Storage"), ("login", "com.apple.LoginItems-Settings.extension"), ("printers", "com.apple.Print-Scan-Settings.extension"), ("date", "com.apple.Date-Time-Settings.extension")];

/// One of the words `src/voice/computer.ts` knows. Says in a few words what it did.
pub fn computer(what: &str, to: f64, of: &str) -> Result<String, String> {
    let done = |s: &str| Ok::<String, String>(s.into());
    match what {
        "dark" | "light" => dark(what == "dark").map(|_| if what == "dark" { "Dark mode".into() } else { "Light mode".into() }).ok_or_else(|| "This macOS does not let Isle change that".into()),
        "bright" | "brighter" => bright(|v| if what == "bright" { to as f32 / 100.0 } else { v + to as f32 / 100.0 }).map(|n| format!("Brightness {}%", (n * 100.0).round())).ok_or_else(|| "Isle can only change the built-in screen".into()),
        "wifi.on" | "wifi.off" => {
            let list = run("/usr/sbin/networksetup", &["-listallhardwareports"]).unwrap_or_default();
            let dev = wifi_port(&list).ok_or("This Mac has no Wi-Fi")?;
            let on = what == "wifi.on";
            run("/usr/sbin/networksetup", &["-setairportpower", dev, if on { "on" } else { "off" }]).filter(|o| o.trim().is_empty()).map(|_| if on { "Wi-Fi on".into() } else { "Wi-Fi off".into() }).ok_or_else(|| "macOS did not let Isle change the Wi-Fi".into())
        }
        "lock" => keys("ctrl+cmd+q", 1).and_then(|_| done("Locked")),
        "sleep" => run("/usr/bin/pmset", &["sleepnow"]).map(|_| "Going to sleep".into()).ok_or_else(|| "It would not go to sleep".into()),
        "screen.off" => run("/usr/bin/pmset", &["displaysleepnow"]).map(|_| "Screen off".into()).ok_or_else(|| "The screen would not turn off".into()),
        // The system's own keys, so pictures go where the person has chosen to keep them.
        "shot" => keys("cmd+shift+3", 1).and_then(|_| done("Screenshot taken")),
        "shot.area" => keys("cmd+shift+4", 1).and_then(|_| done("Drag over what you want")),
        "shot.window" => { keys("cmd+shift+4", 1)?; std::thread::sleep(Duration::from_millis(250)); keys("space", 1)?; done("Click the window you want") }
        "record" => keys("cmd+shift+5", 1).and_then(|_| done("Choose what to record")),
        "desktop" | "windows" => {
            let mut c = std::process::Command::new("/System/Applications/Mission Control.app/Contents/MacOS/Mission Control");
            if what == "desktop" { c.arg("1"); }
            if c.stdin(std::process::Stdio::null()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).status().is_ok_and(|s| s.success()) { done(if what == "desktop" { "Your desktop" } else { "All windows" }) } else { Err("That did not work".into()) }
        }
        "settings" => {
            let id = PANES.iter().find(|p| p.0 == of).ok_or("Which settings?")?.1;
            if open(format!("x-apple.systempreferences:{id}").as_ref()) { done(&format!("Opened the {} settings", if of == "wifi" { "Wi-Fi" } else if of == "login" { "login items" } else { of })) } else { Err("The settings would not open".into()) }
        }
        "private" => {
            let name = front().map(|a| a.name).unwrap_or_default();
            let k = if name.contains("Firefox") || name == "Zen" { "cmd+shift+p" } else if ["Safari", "Chrome", "Brave", "Edge", "Arc", "Vivaldi", "Opera", "Chromium", "Orion", "Dia"].iter().any(|b| name.contains(b)) { "cmd+shift+n" } else { return Err("Bring your browser to the front first".into()) };
            keys(k, 1).and_then(|_| done("Private window"))
        }
        "win.min" | "win.hide" => keys(if what == "win.min" { "cmd+m" } else { "cmd+h" }, 1).and_then(|_| done(if what == "win.min" { "Minimised" } else { "Hidden" })),
        w if w.starts_with("win.") => {
            let _floor = seat::floor();
            let app = target()?;
            let win = window(app.pid).ok_or("There is no window in front")?;
            let press = |n: &str| get_el(&win, n).is_some_and(|b| unsafe { AXUIElementPerformAction(b.0, Cf::str("AXPress").0) } == 0);
            let full = get(&win, "AXFullScreen").is_some_and(|v| unsafe { CFEqual(v.0, kCFBooleanTrue) != 0 });
            match w {
                "win.close" => if press("AXCloseButton") { done("Closed the window") } else { Err("That window cannot be closed".into()) },
                "win.full" => if set(&win, "AXFullScreen", unsafe { if full { kCFBooleanFalse } else { kCFBooleanTrue } }) == 0 { done(if full { "Out of full screen" } else { "Full screen" }) } else { Err("That window has no full screen".into()) },
                _ => {
                    if full { set(&win, "AXFullScreen", unsafe { kCFBooleanFalse }); std::thread::sleep(Duration::from_millis(900)); }
                    let r = look(&win).and_then(|i| i.rect).ok_or("That window cannot be moved")?;
                    let area = hand::free_at(r.x + r.w / 2.0, r.y + r.h / 2.0).ok_or("Isle does not know this display")?;
                    let p = seat::part(&w[4..], area).ok_or("Where to?")?;
                    arrange(&win, Rect { x: p.0, y: p.1, w: p.2, h: p.3 });
                    // Some windows keep a size of their own, but it has to have moved.
                    if look(&win).and_then(|i| i.rect).is_some_and(|n| (n.x - p.0).abs() < 40.0 && (n.y - p.1).abs() < 60.0) { done(match w { "win.left" => "On the left", "win.right" => "On the right", "win.top" => "At the top", "win.bottom" => "At the bottom", "win.max" => "As big as it goes", _ => "In the middle" }) } else { Err("That window would not move".into()) }
                }
            }
        }
        _ => Err("Isle does not know how to do that".into()),
    }
}

/// A running app.
struct Running { app: Retained<AnyObject>, name: String, pid: i32 }

unsafe fn running(app: Option<Retained<AnyObject>>) -> Option<Running> {
    let app = app?;
    let name: Option<Retained<AnyObject>> = msg_send![&*app, localizedName];
    let name = name.map(|n| { let p: *const c_char = msg_send![&*n, UTF8String]; if p.is_null() { String::new() } else { CStr::from_ptr(p).to_string_lossy().into_owned() } })?;
    let pid: i32 = msg_send![&*app, processIdentifier];
    (pid > 0).then_some(Running { app, name, pid })
}

unsafe fn workspace() -> Option<Retained<AnyObject>> { msg_send![AnyClass::get(c"NSWorkspace")?, sharedWorkspace] }

fn me() -> i32 { std::process::id() as i32 }

/// The app this seat works in: a helper's own, otherwise the one in front.
fn front() -> Option<Running> {
    if seat::now() == 0 { return really_front(); }
    let pid = lock(&BOUND).get(&seat::now())?.pid;
    autoreleasepool(|_| unsafe { running(msg_send![AnyClass::get(c"NSRunningApplication")?, runningApplicationWithProcessIdentifier: pid]) })
}
/// The app in front. When that is Isle itself, the one behind it, which still owns the menu bar.
fn really_front() -> Option<Running> {
    autoreleasepool(|_| unsafe {
        let w = workspace()?;
        let first = running(msg_send![&*w, frontmostApplication]);
        if first.as_ref().is_some_and(|r| r.pid != me()) { return first; }
        running(msg_send![&*w, menuBarOwningApplication]).filter(|r| r.pid != me())
    })
}

pub fn front_app() -> Option<String> { front().map(|r| r.name) }

/// Asks an app to quit, as its own menu would: it may still ask about unsaved work.
pub fn quit_app(name: &str) -> Result<String, String> {
    let said = words(name).concat();
    if said == "isle" { return Err("Isle stays open. You can quit it from its icon in the menu bar".into()); }
    autoreleasepool(|_| unsafe {
        let open: Vec<Running> = (|| {
            let list: Option<Retained<AnyObject>> = msg_send![&*workspace()?, runningApplications];
            let list = list?;
            let n: usize = msg_send![&*list, count];
            Some((0..n).filter_map(|i| {
                let r = running(msg_send![&*list, objectAtIndex: i])?;
                let policy: isize = msg_send![&*r.app, activationPolicy];
                (policy == 0 && r.pid != me() && r.name != "Isle").then_some(r) // 0: apps with a Dock icon
            }).collect())
        })().unwrap_or_default();
        let names: Vec<String> = open.iter().map(|r| r.name.clone()).collect();
        // Closing the wrong app is worse than closing none, so only a good match counts.
        let (i, _) = best_match(name, &names).filter(|(_, s)| *s >= 76.0).ok_or_else(|| format!("{} is not open", name.trim()))?;
        if names[i] == "Finder" { return Err("Finder always stays open".into()); }
        let asked: bool = msg_send![&*open[i].app, terminate];
        if asked { Ok(names[i].clone()) } else { Err(format!("{} would not quit", names[i])) }
    })
}

// ---- keys and text ------------------------------------------------------------------------------------------------

const SHIFT: u64 = 1 << 17;
const CONTROL: u64 = 1 << 18;
const OPTION: u64 = 1 << 19;
const COMMAND: u64 = 1 << 20;
const FN: u64 = 1 << 23;
const RETURN: u16 = 36;
const TAB: u16 = 48;
const BACKSPACE: u16 = 51;

#[derive(Debug, PartialEq, Clone, Copy)]
enum Key { Code(u16), Char(char) }

/// "cmd+shift+t" to modifiers and a key. The last part is the key, everything before it a modifier.
fn parse(combo: &str) -> Option<(u64, Key)> {
    let c = combo.trim().to_lowercase();
    // The plus key itself: "+", "cmd++", "cmd + +".
    let (mods, key) = if let Some(rest) = c.strip_suffix('+') { (rest.trim_end().strip_suffix('+').unwrap_or(rest), "+") } else { c.rsplit_once('+').unwrap_or(("", &c)) };
    let mut flags = 0;
    for m in mods.split('+').map(str::trim).filter(|m| !m.is_empty()) {
        flags |= match m {
            "cmd" | "command" | "meta" | "super" | "win" | "windows" | "⌘" => COMMAND,
            "ctrl" | "control" | "⌃" => CONTROL,
            "alt" | "option" | "opt" | "⌥" => OPTION,
            "shift" | "⇧" => SHIFT,
            "fn" | "function" => FN,
            _ => return None,
        };
    }
    let key = key.trim();
    let mut chars = key.chars();
    if let (Some(c), None) = (chars.next(), chars.next()) {
        return (!c.is_control()).then_some((flags, Key::Char(c)));
    }
    const F: [u16; 20] = [122, 120, 99, 118, 96, 97, 98, 100, 101, 109, 103, 111, 105, 107, 113, 106, 64, 79, 80, 90];
    if let Some(n) = key.strip_prefix('f').and_then(|n| n.parse::<usize>().ok()) {
        return F.get(n.wrapping_sub(1)).map(|c| (flags, Key::Code(*c)));
    }
    let code = |c| Some((flags, Key::Code(c)));
    match key.replace([' ', '_', '-'], "").as_str() {
        "enter" | "return" => code(RETURN),
        "tab" => code(TAB),
        "space" | "spacebar" => code(49),
        "backspace" | "delete" => code(51), // the key a Mac calls delete
        "forwarddelete" | "del" => code(117),
        "escape" | "esc" => code(53),
        "left" | "arrowleft" | "leftarrow" => code(123),
        "right" | "arrowright" | "rightarrow" => code(124),
        "down" | "arrowdown" | "downarrow" => code(125),
        "up" | "arrowup" | "uparrow" => code(126),
        "home" => code(115),
        "end" => code(119),
        "pageup" | "pgup" => code(116),
        "pagedown" | "pgdn" | "pgdown" => code(121),
        name => {
            let c = match name {
                "plus" => '+', "minus" | "hyphen" | "dash" => '-', "equals" | "equal" => '=', "comma" => ',', "period" | "dot" => '.',
                "slash" => '/', "backslash" => '\\', "semicolon" => ';', "quote" | "apostrophe" => '\'', "backtick" | "grave" => '`',
                "leftbracket" | "bracketleft" => '[', "rightbracket" | "bracketright" => ']', "question" | "questionmark" => '?', _ => return None,
            };
            Some((flags, Key::Char(c)))
        }
    }
}

/// Where a character is on a US keyboard, and whether it needs Shift. Used when the current layout does not have it.
fn ansi(c: char) -> Option<(u16, bool)> {
    const PLAIN: &str = "asdfhgzxcv\u{0}bqweryt123465=97-80]ou[ip\u{0}lj'k;\\,/nm.\u{0}\u{0}`";
    if c == '\0' { return None; }
    let (c, shift) = match "!@#$%^&*()_+{}|:\"<>?~".chars().position(|s| s == c) {
        Some(i) => ("1234567890-=[]\\;',./`".chars().nth(i)?, true),
        None => (c, false),
    };
    PLAIN.chars().position(|p| p == c).map(|i| (i as u16, shift))
}

/// Characters of the current keyboard layout. Must run on the main thread: the system insists.
unsafe fn layout() -> HashMap<char, (u16, bool)> {
    let mut map = HashMap::new();
    let Some(source) = Cf::own(TISCopyCurrentKeyboardLayoutInputSource()) else { return map };
    let data = TISGetInputSourceProperty(source.0, kTISPropertyUnicodeKeyLayoutData);
    if data.is_null() { return map; }
    let bytes = CFDataGetBytePtr(data);
    if bytes.is_null() { return map; }
    let kind = LMGetKbdType() as u32;
    for shift in [false, true] {
        for code in 0..=50u16 {
            let (mut dead, mut n, mut out) = (0u32, 0usize, [0u16; 4]);
            // 3: as shown on the key, 1: without waiting for a second key (accents)
            if UCKeyTranslate(bytes, code, 3, if shift { 2 } else { 0 }, kind, 1, &mut dead, 4, &mut n, out.as_mut_ptr()) == 0 && n == 1 {
                if let Some(c) = char::from_u32(out[0] as u32).filter(|c| !c.is_control()) { map.entry(c).or_insert((code, shift)); }
            }
        }
    }
    map
}

/// The key for a character on the keyboard in use now.
fn key_for(c: char) -> Option<(u16, bool)> {
    type Reply = mpsc::Sender<HashMap<char, (u16, bool)>>;
    extern "C" fn on_main(ctx: *mut c_void) {
        let tx = unsafe { Box::from_raw(ctx as *mut Reply) };
        let _ = tx.send(unsafe { layout() });
    }
    let map = unsafe {
        if pthread_main_np() != 0 {
            layout()
        } else {
            let (tx, rx) = mpsc::channel();
            dispatch_async_f(&_dispatch_main_q, Box::into_raw(Box::new(tx) as Box<Reply>) as *mut c_void, on_main);
            rx.recv_timeout(Duration::from_millis(200)).unwrap_or_default()
        }
    };
    map.get(&c).copied().or_else(|| ansi(c))
}

/// True when the system lets Isle type and read other apps. `ask` shows the system's own prompt.
pub fn allowed(ask: bool) -> bool {
    if !ask || trusted(false) { return trusted(false); }
    if !fresh().0 { forget("Accessibility"); }
    trusted(true)
}
fn trusted(ask: bool) -> bool {
    unsafe {
        let key = Cf::str("AXTrustedCheckOptionPrompt");
        let options = Cf::own(CFDictionaryCreate(std::ptr::null(), &key.0, if ask { &kCFBooleanTrue } else { &kCFBooleanFalse }, 1, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks));
        AXIsProcessTrustedWithOptions(options.as_ref().map_or(std::ptr::null(), |o| o.0)) != 0
    }
}

/// macOS ties a permission to the app's signature. When that changes with an update, System Settings goes on showing Isle
/// as switched on, but it no longer counts, and switching it off and on does not help. Isle's own dead entry is removed, so
/// that the switch the person sees next is a real one. Nobody else's entry is touched, and none that still works.
fn forget(service: &str) {
    let id = autoreleasepool(|_| unsafe {
        let b: Option<Retained<AnyObject>> = msg_send![AnyClass::get(c"NSBundle")?, mainBundle];
        let id: Option<Retained<AnyObject>> = msg_send![&*b?, bundleIdentifier];
        text(Retained::as_ptr(&id?) as Ref, 200)
    });
    if let Some(id) = id { let _ = super::run("/usr/bin/tccutil", &["reset", service, &id]); }
}

/// `--isle-access`: the answers of a process that has just started, "10" for hands yes, eyes no.
pub fn print_access() { println!("{}{}", trusted(false) as u8, unsafe { isle_see_allowed(false) } as u8); }
/// The same two answers, asked by a new process: macOS can go on telling a running one what was true when it started.
fn fresh() -> (bool, bool) {
    let said = std::env::current_exe().ok().and_then(|p| super::run(&p.to_string_lossy(), &["--isle-access"])).unwrap_or_default();
    (said.starts_with('1'), said.ends_with('1') && said.len() == 2)
}
/// What Isle may do now, and whether something was allowed that only counts once Isle has started again.
pub fn access() -> Access {
    let (touch, see) = (trusted(false), sight_allowed(false));
    let reopen = if touch && see { false } else { let f = fresh(); (f.0 && !touch) || (f.1 && !see) };
    Access { touch, see, reopen }
}

const THEIRS: &str = "That is a window of macOS that asks for a permission or a password. Only the person can answer it";
/// Windows in which macOS asks for a password or a permission. Isle never answers those.
fn theirs(pid: i32) -> bool {
    let mut b = [0u8; 64];
    let n = unsafe { proc_name(pid, b.as_mut_ptr() as *mut c_void, b.len() as u32) }.clamp(0, 64) as usize;
    asks_for_rights(&String::from_utf8_lossy(&b[..n]))
}
fn asks_for_rights(process: &str) -> bool { ["SecurityAgent", "UserNotificationCenter", "universalAccessAuthWarn", "coreautha", "coreauthd", "CoreServicesUIAgent", "LocalAuthenticationRemoteService", "authorizationhost"].iter().any(|n| process.starts_with(n)) }
/// Whose window is on top at a point.
fn owner_at(p: Point) -> Option<i32> {
    let all = Cf::own(unsafe { AXUIElementCreateSystemWide() })?;
    let mut out = std::ptr::null();
    let e = unsafe { AXUIElementCopyElementAtPosition(all.0, p.x as f32, p.y as f32, &mut out) };
    let (el, mut pid) = (Cf::own(out).filter(|_| e == 0)?, 0);
    (unsafe { AXUIElementGetPid(el.0, &mut pid) } == 0).then_some(pid)
}
/// The screen is locked, so nobody who is allowed to can be talking to Isle.
pub fn locked() -> bool {
    let Some(d) = Cf::own(unsafe { CGSessionCopyCurrentDictionary() }) else { return false };
    let v = unsafe { CFDictionaryGetValue(d.0, Cf::str("CGSSessionScreenIsLocked").0) };
    !v.is_null() && unsafe { CFEqual(v, kCFBooleanTrue) != 0 }
}

/// Chooses a command from the menus of the app in front, by its path. The menus do not even open.
pub fn menu(path: &[String]) -> Result<String, String> {
    if !allowed(false) { return Err(NOT_ALLOWED.into()); }
    if path.is_empty() || path.len() > 5 { return Err("Which menu command?".into()); }
    let app = front().ok_or_else(none)?;
    let plain = |s: &str| words(s).join(" ");
    let mut at = app_el(app.pid).and_then(|a| get_el(&a, "AXMenuBar")).ok_or_else(|| format!("{} has no menus", app.name))?;
    for (i, step) in path.iter().enumerate() {
        // Below the bar every level has a menu in between.
        let items: Vec<Cf> = if i == 0 { kids(&at, "AXChildren") } else { kids(&at, "AXChildren").iter().flat_map(|m| kids(m, "AXChildren")).collect() };
        let named: Vec<(String, Cf)> = items.into_iter().filter_map(|c| Some((get(&c, "AXTitle")?.text()?, c))).filter(|(t, _)| !t.is_empty()).collect();
        let want = plain(step);
        // The command itself has to be named in full: whoever asks before a risky one goes by the name it was given.
        let hit = named.iter().position(|(t, _)| plain(t) == want).or_else(|| { if i + 1 == path.len() { return None; } let mut like = named.iter().enumerate().filter(|(_, (t, _))| plain(t).starts_with(&want)); let one = like.next(); one.filter(|_| like.next().is_none()).map(|(i, _)| i) });
        let Some(hit) = hit.filter(|_| !want.is_empty()) else { return Err(format!("There is no {step} here. There is: {}", named.iter().map(|(t, _)| t.as_str()).take(40).collect::<Vec<_>>().join(", "))) };
        at = named.into_iter().nth(hit).map(|(_, c)| c).ok_or("That menu changed")?;
    }
    if get(&at, "AXEnabled").is_some_and(|v| unsafe { CFEqual(v.0, kCFBooleanTrue) == 0 }) { return Err(format!("{} is grey just now", path[path.len() - 1])); }
    match unsafe { AXUIElementPerformAction(at.0, Cf::str("AXPress").0) } { 0 | -25204 => Ok(path.join(" > ")), _ => Err("That menu command did not work".into()) }
}

/// Permission, and an app that will receive the keys: if Isle itself is active, the app behind it comes forward first.
fn target() -> Result<Running, String> {
    if !allowed(false) { return Err(NOT_ALLOWED.into()); }
    let app = front().ok_or_else(none)?;
    if theirs(app.pid) { return Err(THEIRS.into()); }
    if seat::now() != 0 { return raise(app); }
    let in_front = || autoreleasepool(|_| unsafe { running(msg_send![&*workspace()?, frontmostApplication]) }).is_some_and(|r| r.pid == app.pid);
    if in_front() { return Ok(app); }
    let _: bool = unsafe { msg_send![&*app.app, activateWithOptions: 0usize] };
    for _ in 0..40 {
        std::thread::sleep(Duration::from_millis(10));
        if in_front() { return Ok(app); }
    }
    Err(format!("{} did not come to the front. Click it and try again", app.name))
}

/// One key down and up. The flags are set outright, so a voice key still held by the person does not leak in.
fn press(source: &Cf, code: u16, flags: u64, text: Option<&[u16]>) -> Result<(), String> {
    for down in [true, false] {
        let e = Cf::own(unsafe { CGEventCreateKeyboardEvent(source.0, code, down) }).ok_or("macOS refused the key press")?;
        unsafe {
            // Arrows and function keys carry marks of their own (number pad, fn) that apps look for.
            CGEventSetFlags(e.0, flags | (CGEventGetFlags(e.0) & ((1 << 21) | FN)));
            if let Some(t) = text { CGEventKeyboardSetUnicodeString(e.0, t.len(), t.as_ptr()); }
            CGEventPost(1, e.0); // to this login session
        }
    }
    Ok(())
}

fn source() -> Result<Cf, String> { Cf::own(unsafe { CGEventSourceCreate(-1) }).ok_or_else(|| "macOS refused the key press".into()) }

/// "cmd+shift+t", "enter", "f5". `cmd` means Control on Windows and Linux.
pub fn keys(combo: &str, times: u32) -> Result<(), String> {
    let _floor = seat::floor();
    let (mut flags, key) = parse(combo).ok_or_else(|| format!("Isle does not know the key {}", combo.trim()))?;
    target()?;
    let code = match key {
        Key::Code(c) => c,
        Key::Char(c) => match key_for(c) {
            Some((code, shift)) => { if shift { flags |= SHIFT } code }
            None if flags & !SHIFT == 0 => return type_text(&c.to_string().repeat(times as usize)),
            None => return Err(format!("There is no {c} key on this keyboard")),
        },
    };
    hand::does("keys", combo);
    let source = source()?;
    for i in 0..times {
        if i > 0 { std::thread::sleep(Duration::from_millis(6)); }
        press(&source, code, flags, None)?;
    }
    Ok(())
}

#[derive(Debug, PartialEq)]
enum Piece { Text(Vec<u16>), Return, Tab }

/// Text in pieces an event can carry (20 units), never cutting a character in half. Line ends become the Return key.
fn pieces(text: &str) -> Vec<Piece> {
    let mut out = vec![];
    let mut now: Vec<u16> = vec![];
    for c in text.replace("\r\n", "\n").chars() {
        let key = match c { '\n' | '\r' => Some(Piece::Return), '\t' => Some(Piece::Tab), c if c.is_control() => continue, _ => None };
        if key.is_some() || now.len() + c.len_utf16() > 20 {
            if !now.is_empty() { out.push(Piece::Text(std::mem::take(&mut now))); }
        }
        match key { Some(k) => out.push(k), None => now.extend_from_slice(c.encode_utf16(&mut [0; 2])) }
    }
    if !now.is_empty() { out.push(Piece::Text(now)); }
    out
}

/// Types into the app in front without touching the clipboard.
pub fn type_text(text: &str) -> Result<(), String> {
    let _floor = seat::floor();
    let app = target()?;
    let into = focused(app.pid).and_then(|el| look(&el));
    if into.as_ref().is_some_and(|i| i.secure()) { return Err(PASSWORD.into()); }
    if hand::on() {
        // Its cursor goes to where the words appear: the start of a small box, the top of a big one.
        if let Some(r) = into.and_then(|i| i.rect).filter(|r| r.w > 4.0 && r.h > 4.0) { hand::aim(r.x, r.y, r.w, r.h); hand::go(r.x + (r.w * 0.5).min(70.0), r.y + (r.h * 0.5).min(26.0), "type", None); }
        hand::does("type", "");
    }
    let source = source()?;
    for p in pieces(text) {
        match p {
            Piece::Text(t) => press(&source, 0, 0, Some(&t))?,
            Piece::Return => press(&source, RETURN, 0, None)?,
            Piece::Tab => press(&source, TAB, 0, None)?,
        }
        std::thread::sleep(Duration::from_millis(3)); // slower apps drop events that arrive all at once
    }
    Ok(())
}

/// The `n` units before the cursor. None when the app does not tell, or something is selected.
fn before(el: &Cf, n: usize) -> Option<String> {
    const RANGE: u32 = 4; // kAXValueCFRangeType
    let v = get(el, "AXSelectedTextRange")?;
    let mut r = [0isize; 2]; // where, how many
    if !v.is(unsafe { AXValueGetTypeID() }) || unsafe { AXValueGetValue(v.0, RANGE, r.as_mut_ptr() as *mut c_void) } == 0 || r[1] != 0 { return None; }
    let n = (n as isize).min(r[0]);
    if n <= 0 { return Some(String::new()); }
    let about = Cf::own(unsafe { AXValueCreate(RANGE, [r[0] - n, n].as_ptr() as *const c_void) })?;
    let (name, mut out) = (Cf::str("AXStringForRange"), std::ptr::null());
    let e = unsafe { AXUIElementCopyParameterizedAttributeValue(el.0, name.0, about.0, &mut out) };
    Cf::own(out).filter(|_| e == 0)?.text()
}

/// The same text, whatever an app made of its quotes, dashes and spaces.
fn stands(a: &str, b: &str) -> bool {
    let plain = |s: &str| s.chars().map(|c| match c { '\u{2018}' | '\u{2019}' => '\'', '\u{201c}' | '\u{201d}' => '"', '\u{a0}' | '\r' => ' ', '\n' | '\u{2028}' => ' ', '\u{2013}' | '\u{2014}' => '-', c => c }).collect::<String>();
    plain(a) == plain(b)
}

/// Takes back `text`, which was just typed. Only when that is really what stands before the cursor: an app may have changed
/// it, or the person moved on. False, and nothing touched, when it is not. An app that does not tell loses only a few letters.
pub fn erase(text: &str) -> Result<bool, String> {
    const BLIND: usize = 40;
    let _floor = seat::floor();
    let app = target()?;
    let (units, letters) = (text.encode_utf16().count(), text.chars().count());
    let mut there = None;
    for _ in 0..10 { // what was typed a moment ago may not have arrived yet
        there = focused(app.pid).and_then(|el| before(&el, units));
        match &there { Some(t) if !stands(t, text) => std::thread::sleep(Duration::from_millis(25)), _ => break }
    }
    if !there.map_or(letters <= BLIND, |t| stands(&t, text)) { return Ok(false); }
    let source = source()?;
    for _ in 0..letters {
        press(&source, BACKSPACE, 0, None)?;
        std::thread::sleep(Duration::from_millis(2));
    }
    Ok(true)
}

/// Lines, positive is down. The wheel turns over the front window even when the pointer is up at the notch.
pub fn scroll(lines: i32) -> Result<(), String> {
    let _floor = seat::floor();
    let app = target()?;
    let frame = window(app.pid).and_then(|w| look(&w)).and_then(|i| i.rect);
    hand::does("scroll", if lines < 0 { "up" } else { "down" });
    let source = source()?;
    let mut left = lines;
    while left != 0 {
        let step = left.clamp(-5, 5);
        left -= step;
        unsafe {
            let e = Cf::own(CGEventCreateScrollWheelEvent(source.0, 1, 1, -step)).ok_or("macOS refused to scroll")?;
            if let (Some(f), Some(now)) = (frame, Cf::own(CGEventCreate(std::ptr::null()))) {
                if !f.holds(CGEventGetLocation(now.0)) { CGEventSetLocation(e.0, Point { x: f.x + f.w / 2.0, y: f.y + f.h / 2.0 }); }
            }
            CGEventSetFlags(e.0, 0); // the person may still be holding Isle's key, and with Control held a scroll would zoom
            CGEventPost(1, e.0);
        }
        if left != 0 { std::thread::sleep(Duration::from_millis(8)); }
    }
    Ok(())
}

// ---- the screen ---------------------------------------------------------------------------------------------------

const BUDGET: Duration = Duration::from_millis(250);
const MOST: usize = 180;
/// Text is worth less than things to press, so it never fills the list.
const MOST_TEXT: usize = 90;

fn get(el: &Cf, name: &str) -> Option<Cf> {
    let (name, mut out) = (Cf::str(name), std::ptr::null());
    let e = unsafe { AXUIElementCopyAttributeValue(el.0, name.0, &mut out) };
    Cf::own(out).filter(|_| e == 0)
}

/// Another element behind an attribute, checked to be one.
fn get_el(el: &Cf, name: &str) -> Option<Cf> { get(el, name).filter(|v| v.is(unsafe { AXUIElementGetTypeID() })) }

fn set(el: &Cf, name: &str, value: Ref) -> i32 { unsafe { AXUIElementSetAttributeValue(el.0, Cf::str(name).0, value) } }

fn kids(el: &Cf, name: &str) -> Vec<Cf> {
    let (name, mut out) = (Cf::str(name), std::ptr::null());
    let e = unsafe { AXUIElementCopyAttributeValues(el.0, name.0, 0, 300, &mut out) };
    let Some(list) = Cf::own(out).filter(|l| e == 0 && l.is(unsafe { CFArrayGetTypeID() })) else { return vec![] };
    unsafe { (0..CFArrayGetCount(list.0)).filter_map(|i| Cf::keep(CFArrayGetValueAtIndex(list.0, i))).filter(|c| c.is(AXUIElementGetTypeID())).collect() }
}

/// What an element says about itself in one question. Its value is not asked here: it may be a password.
#[derive(Default)]
struct Info { role: String, subrole: String, label: String, rect: Option<Rect> }
impl Info {
    fn secure(&self) -> bool { self.role == "AXSecureTextField" || self.subrole == "AXSecureTextField" }
}

fn look(el: &Cf) -> Option<Info> {
    const ASK: [&str; 8] = ["AXRole", "AXSubrole", "AXPosition", "AXSize", "AXTitle", "AXDescription", "AXPlaceholderValue", "AXHelp"];
    static NAMES: Mutex<Option<Cf>> = Mutex::new(None);
    let mut names = lock(&NAMES);
    if names.is_none() {
        let all: Vec<Cf> = ASK.iter().map(|a| Cf::str(a)).collect();
        let refs: Vec<Ref> = all.iter().map(|a| a.0).collect();
        *names = Cf::own(unsafe { CFArrayCreate(std::ptr::null(), refs.as_ptr(), refs.len() as isize, &kCFTypeArrayCallBacks) });
    }
    let mut out = std::ptr::null();
    let e = unsafe { AXUIElementCopyMultipleAttributeValues(el.0, names.as_ref()?.0, 0, &mut out) };
    drop(names);
    let list = Cf::own(out).filter(|_| e == 0)?;
    if unsafe { CFArrayGetCount(list.0) } < ASK.len() as isize { return None; }
    let at = |i: isize| unsafe { CFArrayGetValueAtIndex(list.0, i) };
    // Missing answers come back as an error value, which is neither text nor a point.
    let pair = |i: isize, kind: u32| unsafe {
        let mut p = Point::default();
        let v = at(i);
        (!v.is_null() && CFGetTypeID(v) == AXValueGetTypeID() && AXValueGetValue(v, kind, &mut p as *mut _ as *mut c_void) != 0).then_some(p)
    };
    let rect = pair(2, 1).zip(pair(3, 2)).map(|(p, s)| Rect { x: p.x, y: p.y, w: s.x, h: s.y });
    let label = (4..8).filter_map(|i| text(at(i), 400)).map(|t| tidy(&t, 120)).find(|t| !t.is_empty()).unwrap_or_default();
    Some(Info { role: text(at(0), 60)?, subrole: text(at(1), 60).unwrap_or_default(), label, rect })
}

/// One line without odd spaces, cut at `max` characters.
fn tidy(s: &str, max: usize) -> String {
    let s = s.chars().filter(|c| !matches!(c, '\u{200b}'..='\u{200f}' | '\u{fffc}' | '\u{feff}' | '\u{e000}'..='\u{f8ff}')).collect::<String>();
    let s = s.split_whitespace().collect::<Vec<_>>().join(" ");
    if s.chars().count() <= max { s } else { s.chars().take(max - 1).chain(['…']).collect() }
}

/// The contract's word for an accessibility role, or None for things that only hold others.
fn role(role: &str, subrole: &str) -> Option<&'static str> {
    Some(match (role, subrole) {
        (_, "AXCloseButton" | "AXMinimizeButton" | "AXZoomButton" | "AXFullScreenButton") => return None,
        (_, "AXTabButton") | ("AXTab", _) => "tab",
        ("AXButton" | "AXDisclosureTriangle", _) => "button",
        ("AXTextField" | "AXTextArea" | "AXComboBox" | "AXSecureTextField" | "AXSearchField", _) => "field",
        ("AXLink", _) => "link",
        ("AXCheckBox" | "AXRadioButton" | "AXSwitch", _) => "checkbox",
        ("AXPopUpButton" | "AXMenuButton" | "AXMenuItem" | "AXMenuBarItem", _) => "menu",
        ("AXStaticText", _) => "text",
        ("AXRow", _) => "row",
        _ => return None,
    })
}

/// An element's value in words. Only called for elements that are known not to be passwords.
fn value_of(el: &Cf, role: &str) -> String {
    let Some(v) = get(el, "AXValue") else { return String::new() };
    if let Some(t) = v.text() { return tidy(&t, if role == "field" { 300 } else { 120 }); }
    let mut on = 0i32;
    unsafe {
        if v.is(CFBooleanGetTypeID()) { on = CFBooleanGetValue(v.0) as i32 }
        else if !v.is(CFNumberGetTypeID()) || CFNumberGetValue(v.0, 3, &mut on as *mut _ as *mut c_void) == 0 { return String::new(); }
    }
    match (role, on) { ("checkbox", 0) => "off".into(), ("checkbox", 1) => "on".into(), ("checkbox", _) => "partly".into(), ("tab", 1) => "selected".into(), _ => String::new() }
}

struct Found { el: Cf, info: Info, role: &'static str, name: String, value: String }

/// What `act` needs to find an element again and be sure it is still the same one.
struct Seen { el: Cf, pid: i32, ax_role: String, label: String, role: &'static str, name: String, secure: bool, rect: Option<Rect> }
static SEEN: Each<Vec<Seen>> = Each::new();

fn app_el(pid: i32) -> Option<Cf> {
    // One slow app must not hold Isle up: every question to it gives up quickly.
    static ONCE: std::sync::Once = std::sync::Once::new();
    ONCE.call_once(|| if let Some(all) = Cf::own(unsafe { AXUIElementCreateSystemWide() }) { unsafe { AXUIElementSetMessagingTimeout(all.0, 0.15); } });
    Cf::own(unsafe { AXUIElementCreateApplication(pid) })
}

fn window(pid: i32) -> Option<Cf> {
    if seat::now() != 0 { return own_window(pid); }
    let app = app_el(pid)?;
    get_el(&app, "AXFocusedWindow").or_else(|| get_el(&app, "AXMainWindow")).or_else(|| kids(&app, "AXWindows").into_iter().next())
}

fn focused(pid: i32) -> Option<Cf> { get_el(&app_el(pid)?, "AXFocusedUIElement") }

/// The children worth visiting. Long tables and lists give only what is on screen.
fn children(el: &Cf, ax_role: &str) -> Vec<Cf> {
    let seen = match ax_role { "AXTable" | "AXOutline" => kids(el, "AXVisibleRows"), "AXList" => kids(el, "AXVisibleChildren"), _ => vec![] };
    if seen.is_empty() { kids(el, "AXChildren") } else { seen }
}

/// Breadth-first through a window until the time or the list is full.
fn walk(win: &Cf, until: Instant) -> Vec<Found> {
    let mut found: Vec<Found> = vec![];
    let mut texts = 0;
    let frame = look(win).and_then(|i| i.rect);
    // Each entry remembers the nearest thing to press above it: text inside a nameless button is the button's name.
    let mut queue: VecDeque<(Cf, Option<usize>)> = children(win, "AXWindow").into_iter().map(|c| (c, None)).collect();
    while let Some((el, owner)) = queue.pop_front() {
        if found.len() >= MOST || Instant::now() >= until { break; }
        let Some(info) = look(&el) else { continue };
        let sized = info.rect.is_some_and(|r| r.w > 1.0 && r.h > 1.0);
        if let (true, Some(r), Some(f)) = (sized, info.rect, frame) { if !r.meets(&f) { continue; } }
        let kind = role(&info.role, &info.subrole);
        if let Some(o) = owner {
            let more = match kind { Some("text") => value_of(&el, "text"), None if info.role == "AXImage" => info.label.clone(), _ => String::new() };
            let of: &mut Found = &mut found[o];
            if !more.is_empty() && of.info.label.is_empty() && of.name.chars().count() < 100 && !of.name.contains(&more) {
                of.name = tidy(&format!("{} {more}", of.name), 120);
            }
            if kind == Some("text") { continue; }
        }
        let Some(kind) = kind else {
            queue.extend(children(&el, &info.role).into_iter().map(|c| (c, owner)));
            continue;
        };
        if kind == "text" {
            let said = value_of(&el, "text");
            let name = if said.is_empty() { info.label.clone() } else { said };
            if sized && texts < MOST_TEXT && name.chars().any(char::is_alphanumeric) && found.last().is_none_or(|f| f.name != name) {
                texts += 1;
                found.push(Found { el, info, role: kind, name, value: String::new() });
            }
            continue;
        }
        let secure = info.secure();
        // Of a password only whether there is one: a saved sign-in may have filled it in.
        let value = if secure { if get(&el, "AXValue").and_then(|v| v.text()).is_some_and(|t| !t.is_empty()) { "filled in".into() } else { "empty".into() } } else if !matches!(kind, "field" | "checkbox" | "tab" | "menu") { String::new() } else { value_of(&el, kind) };
        let mut name = info.label.clone();
        if kind == "field" && name.is_empty() {
            name = get_el(&el, "AXTitleUIElement").map(|t| value_of(&t, "text")).filter(|t| !t.is_empty()).unwrap_or_else(|| if secure { "password" } else { "text field" }.into());
        }
        let below = if kind == "field" { vec![] } else { children(&el, &info.role) };
        if sized {
            found.push(Found { el, info, role: kind, name, value });
            let me = found.len() - 1;
            queue.extend(below.into_iter().map(|c| (c, Some(me))));
        } else {
            queue.extend(below.into_iter().map(|c| (c, owner)));
        }
    }
    found.retain(|f| !f.name.is_empty() || (f.role == "menu" && !f.value.is_empty()));
    // Top to bottom, left to right, as a person would read it.
    found.sort_by_key(|f| f.info.rect.map_or((0, 0), |r| ((r.y / 12.0) as i64, r.x as i64)));
    found
}

/// Apps already asked to describe their pages.
static WOKEN: Mutex<Vec<i32>> = Mutex::new(Vec::new());

/// Browsers and apps built like one describe their page only when asked to. Ask once per app, then look again.
fn gather(app: &Running, win: &Cf, until: Instant) -> Vec<Found> {
    let mut found = walk(win, until);
    if found.len() < 12 && !lock(&WOKEN).contains(&app.pid) {
        lock(&WOKEN).push(app.pid);
        if let Some(a) = app_el(app.pid) {
            let yes = unsafe { kCFBooleanTrue };
            if set(&a, "AXManualAccessibility", yes) == 0 || set(&a, "AXEnhancedUserInterface", yes) == 0 {
                std::thread::sleep(Duration::from_millis(250));
                let again = walk(win, Instant::now() + BUDGET);
                if again.len() > found.len() { found = again; }
            }
        }
    }
    found
}

/// What the front window shows, from the accessibility tree. Password fields are never read.
pub fn read_screen() -> Result<Screen, String> {
    if !allowed(false) { return Err(NOT_ALLOWED.into()); }
    let until = Instant::now() + BUDGET;
    let app = front().ok_or_else(none)?;
    lock(&SEEN.mine()).clear();
    let win = window(app.pid).ok_or_else(|| format!("{} has no open window that Isle can read", app.name))?;
    let found = gather(&app, &win, until);
    let selection = focused(app.pid).filter(|_| seat::now() == 0).filter(|el| look(el).is_some_and(|i| !i.secure())).and_then(|el| get(&el, "AXSelectedText")).and_then(|t| t.text()).unwrap_or_default();
    let title = look(&win).map(|i| i.label).unwrap_or_default();
    let (mut seen, v) = (vec![], view());
    let elements = found.into_iter().enumerate().map(|(i, f)| {
        seen.push(Seen { el: f.el, pid: app.pid, secure: f.info.secure(), ax_role: f.info.role, label: f.info.label, role: f.role, name: f.name.clone(), rect: f.info.rect });
        Element { n: i as u32 + 1, role: f.role, name: f.name, value: f.value, at: f.info.rect.and_then(|r| v.as_ref()?.pixel(r.x + r.w / 2.0, r.y + r.h / 2.0)) }
    }).collect();
    *lock(&SEEN.mine()) = seen;
    Ok(Screen { app: app.name, title, selection, elements })
}

/// The first text inside an element, for elements that are named by what they hold.
fn first_text(el: &Cf, ax_role: &str) -> String {
    let mut queue: VecDeque<Cf> = children(el, ax_role).into();
    for _ in 0..30 {
        let Some(e) = queue.pop_front() else { break };
        let Some(i) = look(&e) else { continue };
        let t = match i.role.as_str() { "AXStaticText" => value_of(&e, "text"), "AXImage" => i.label, r => { queue.extend(children(&e, r)); continue } };
        if !t.is_empty() { return t; }
    }
    String::new()
}

fn unchanged(s: &Seen) -> bool {
    let Some(i) = look(&s.el) else { return false };
    if i.role != s.ax_role || i.label != s.label || i.secure() != s.secure { return false; }
    match s.role {
        "text" => { let v = value_of(&s.el, "text"); v == s.name || (v.is_empty() && i.label == s.name) }
        "field" | "menu" => true, // their name is a label, not their text
        _ if s.label.is_empty() => { let t = first_text(&s.el, &s.ax_role); !t.is_empty() && s.name.starts_with(t.trim_end_matches('…')) }
        _ => true,
    }
}

fn focus(s: &Seen) -> bool {
    set(&s.el, "AXFocused", unsafe { kCFBooleanTrue });
    for _ in 0..12 {
        if focused(s.pid).is_some_and(|f| unsafe { CFEqual(f.0, s.el.0) } != 0) { return true; }
        std::thread::sleep(Duration::from_millis(10));
    }
    false
}

/// Act on element `n` of the last `read_screen`: "press", "focus" or "set" (with `text`). Refuses if it changed.
pub fn act(n: u32, action: &str, text: &str) -> Result<String, String> {
    if !allowed(false) { return Err(NOT_ALLOWED.into()); }
    let mine = SEEN.mine();
    let seen = lock(&mine);
    let s = (n as usize).checked_sub(1).and_then(|i| seen.get(i)).ok_or(CHANGED)?;
    if s.secure && action == "set" { return Err(PASSWORD.into()); } // the cursor may go there: that is how a saved sign-in is offered
    if !unchanged(s) { return Err(CHANGED.into()); }
    if let Some(r) = s.rect { hand::aim(r.x, r.y, r.w, r.h); if hand::go(r.x + r.w / 2.0, r.y + r.h / 2.0, if action == "press" { "press" } else { "" }, None) && action == "press" { hand::does("press", ""); } }
    // A press may open something heavy; the short time limit is only for reading.
    unsafe { AXUIElementSetMessagingTimeout(s.el.0, 1.0) };
    let press = || {
        for a in ["AXPress", "AXPick", "AXConfirm"] {
            match unsafe { AXUIElementPerformAction(s.el.0, Cf::str(a).0) } {
                0 | -25204 => return true, // done, or the app is busy with what the press started
                -25202 => return false,    // gone
                _ => {}
            }
        }
        s.role == "row" && set(&s.el, "AXSelected", unsafe { kCFBooleanTrue }) == 0
    };
    match (action, s.role) {
        ("press", "field") | ("focus", _) => if focus(s) { Ok(format!("Selected {}", s.name)) } else { Err(format!("{} cannot be selected", s.name)) },
        ("press", _) => if press() { Ok(format!("Pressed {}", s.name)) } else { Err(format!("{} cannot be pressed", s.name)) },
        ("set", "checkbox") => {
            let want = match text.trim().to_lowercase().as_str() { "on" | "true" | "yes" | "1" => "on", "off" | "false" | "no" | "0" => "off", _ => return Err("Say on or off".into()) };
            if value_of(&s.el, "checkbox") == want || press() { Ok(format!("Turned {} {want}", s.name)) } else { Err(format!("{} cannot be changed", s.name)) }
        }
        ("set", "field") => {
            let done = Ok(format!("Filled in {}", s.name));
            let mut can = 0u8;
            let there = || get(&s.el, "AXValue").and_then(|v| v.text()).unwrap_or_default();
            unsafe { AXUIElementIsAttributeSettable(s.el.0, Cf::str("AXValue").0, &mut can) };
            if can != 0 && set(&s.el, "AXValue", Cf::str(text).0) == 0 {
                // Read it back: some web pages accept a value and ignore it. Long text is compared by its start.
                let (a, b): (Vec<char>, Vec<char>) = (there().chars().take(1000).collect(), text.chars().take(1000).collect());
                if a == b { return done; }
            }
            // Type it instead, but only when the keys are sure to land in this field.
            let _floor = seat::floor();
            if seat::now() != 0 { return Err("That needs the keys".into()); } // the helper asks again with "type" when it is its turn
            if front().is_none_or(|f| f.pid != s.pid) || !focus(s) { return Err(format!("{} cannot be filled in", s.name)); }
            keys("cmd+a", 1)?;
            if text.is_empty() { keys("backspace", 1)? } else { type_text(text)? }
            done
        }
        ("type", "field") => {
            let _floor = seat::floor();
            target()?;
            if !focus(s) { return Err(format!("{} cannot be filled in", s.name)); }
            keys("cmd+a", 1)?;
            if text.is_empty() { keys("backspace", 1)? } else { type_text(text)? }
            Ok(format!("Filled in {}", s.name))
        }
        ("set" | "type", _) => Err(format!("{} is not something to type in", s.name)),
        _ => Err("Isle does not know that action".into()),
    }
}

/// Brings one window of an app forward, by a word from its title.
pub fn raise_window(app: &str, title: &str) -> Result<String, String> {
    let _floor = seat::floor();
    let name = open_app(app)?;
    if title.trim().is_empty() { return if seat::now() == 0 { Ok(name) } else { Err("Which window? Give a word of its title".into()) }; }
    if !allowed(false) { return Err(NOT_ALLOWED.into()); }
    let until = Instant::now() + Duration::from_secs(3);
    let mut titles = vec![];
    while Instant::now() < until {
        std::thread::sleep(Duration::from_millis(80));
        let Some(f) = really_front().filter(|f| f.name == name) else { continue };
        let Some(a) = app_el(f.pid) else { continue };
        titles = kids(&a, "AXWindows").into_iter().filter_map(|w| Some((look(&w)?.label, w))).collect::<Vec<_>>();
        let want = title.trim().to_lowercase();
        if let Some((t, w)) = titles.iter().find(|(t, _)| t.to_lowercase().contains(&want)) {
            unsafe { AXUIElementPerformAction(w.0, Cf::str("AXRaise").0) };
            set(w, "AXMain", unsafe { kCFBooleanTrue });
            if seat::now() != 0 { bind(f.pid, Cf::keep(w.0).ok_or(NO_WINDOW)?, false)?; }
            return Ok(format!("{name}, {t}"));
        }
        if !titles.is_empty() { break; }
    }
    let all = titles.iter().map(|(t, _)| t.as_str()).filter(|t| !t.is_empty()).take(12).collect::<Vec<_>>().join("; ");
    Err(format!("{name} has no window called {title}. It has: {}", if all.is_empty() { "none that can be read" } else { &all }))
}

/// Opens the person's terminal in `dir` with `program` working on `prompt`.
pub fn in_terminal(dir: &Path, program: &Path, prompt: &str) -> Result<(), String> {
    use std::os::unix::fs::OpenOptionsExt;
    let q = |s: &str| format!("'{}'", s.replace('\'', "'\\''"));
    let file = std::env::temp_dir().join(format!("isle-{}-{}.command", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis())));
    // It removes itself first, so the request does not stay on disk.
    let text = format!("#!/bin/sh\nrm -f \"$0\"\nclear\ncd {} || exit 1\nexec {}{}\n", q(&dir.to_string_lossy()), q(&program.to_string_lossy()), if prompt.is_empty() { String::new() } else { format!(" {}", q(prompt)) });
    let made = std::fs::OpenOptions::new().write(true).create_new(true).mode(0o700).open(&file).and_then(|mut f| std::io::Write::write_all(&mut f, text.as_bytes()));
    if made.is_ok() && open(file.as_os_str()) { return Ok(()); }
    let _ = std::fs::remove_file(&file);
    Err("macOS could not open a terminal".into())
}

// ---- seats ---------------------------------------------------------------------------------------------------------

/// The window a helper works in. `made`: it was opened for this helper; otherwise `was` is where the person had it.
struct Bound { pid: i32, win: Cf, slot: (usize, usize), made: bool, was: Option<Rect> }
static BOUND: Mutex<std::collections::BTreeMap<u32, Bound>> = Mutex::new(std::collections::BTreeMap::new());

fn is(a: &Cf, b: &Cf) -> bool { unsafe { CFEqual(a.0, b.0) != 0 } }
fn windows(pid: i32) -> Vec<Cf> { app_el(pid).map(|a| kids(&a, "AXWindows")).unwrap_or_default().into_iter().filter(|w| look(w).is_some_and(|i| i.subrole == "AXStandardWindow" || (i.subrole.is_empty() && i.role == "AXWindow"))).collect() }
/// Another helper is working in this window.
fn taken(w: &Cf) -> bool { lock(&BOUND).iter().any(|(s, b)| *s != seat::now() && is(&b.win, w)) }

/// The window of this seat, or the dialog that has come up over it.
fn own_window(pid: i32) -> Option<Cf> {
    let (mine, alone) = { let b = lock(&BOUND); let me = b.get(&seat::now()).filter(|x| x.pid == pid)?; (Cf::keep(me.win.0)?, !b.iter().any(|(s, x)| *s != seat::now() && x.pid == pid)) };
    let front = app_el(pid).and_then(|a| get_el(&a, "AXFocusedWindow"));
    if alone { if let Some(f) = front.as_ref().filter(|f| look(f).is_some_and(|i| matches!(i.subrole.as_str(), "AXDialog" | "AXSystemDialog"))) { return Cf::keep(f.0); } }
    if look(&mine).is_some() { return Some(mine); }
    // It was closed. The app may have put another one in its place.
    let next = front.into_iter().chain(windows(pid)).find(|w| !taken(w))?;
    if let Some(b) = lock(&BOUND).get_mut(&seat::now()) { b.win = Cf::keep(next.0)?; }
    Some(next)
}

/// This seat's window in front, and the keys going to it.
fn raise(app: Running) -> Result<Running, String> {
    let w = own_window(app.pid).ok_or(NO_WINDOW)?;
    let there = || really_front().is_some_and(|f| f.pid == app.pid) && app_el(app.pid).and_then(|a| get_el(&a, "AXFocusedWindow").or_else(|| get_el(&a, "AXMainWindow"))).is_some_and(|m| is(&m, &w) || look(&m).is_some_and(|i| matches!(i.role.as_str(), "AXSheet") || matches!(i.subrole.as_str(), "AXDialog" | "AXSystemDialog")));
    if there() { return Ok(app); }
    unsafe { AXUIElementPerformAction(w.0, Cf::str("AXRaise").0) };
    set(&w, "AXMain", unsafe { kCFBooleanTrue });
    if let Some(a) = app_el(app.pid) { set(&a, "AXFrontmost", unsafe { kCFBooleanTrue }); }
    let _: bool = unsafe { msg_send![&*app.app, activateWithOptions: 0usize] };
    for i in 0..60 {
        std::thread::sleep(Duration::from_millis(10));
        if there() { return Ok(app); }
        if i == 25 { set(&w, "AXFocused", unsafe { kCFBooleanTrue }); unsafe { AXUIElementPerformAction(w.0, Cf::str("AXRaise").0) }; }
    }
    Err(format!("{} did not come to the front", app.name))
}

fn put(w: &Cf, r: Rect) {
    let v = |kind: u32, p: Point| Cf::own(unsafe { AXValueCreate(kind, &p as *const Point as *const c_void) });
    // Smaller first, then in place, then the size again: a window is not allowed to hang over the edge on its way.
    for (name, kind, p) in [("AXSize", 2, Point { x: r.w, y: r.h }), ("AXPosition", 1, Point { x: r.x, y: r.y }), ("AXSize", 2, Point { x: r.w, y: r.h })] { if let Some(v) = v(kind, p) { set(w, name, v.0); } }
}

const SECRETS: [&str; 12] = ["1Password", "1Password 7", "Passwords", "Keychain Access", "Bitwarden", "Dashlane", "LastPass", "KeePassXC", "Proton Pass", "NordPass", "Enpass", "Isle"];

fn bind(pid: i32, win: Cf, made: bool) -> Result<(), String> {
    if taken(&win) { return Err("Another helper is working in that window".into()); }
    let was = look(&win).and_then(|i| i.rect).filter(|_| !made);
    let mut all = lock(&BOUND);
    let slot = all.get(&seat::now()).map_or((0, 1), |b| b.slot);
    let old = all.remove(&seat::now());
    // The same window again keeps what is known about it; another one goes back to where it was.
    let (made, was) = match old { Some(o) if is(&o.win, &win) => (o.made, o.was), Some(Bound { win: w, made: false, was: Some(r), .. }) => { put(&w, r); (made, was) } _ => (made, was) };
    all.insert(seat::now(), Bound { pid, win, slot, made, was });
    Ok(())
}
fn place() { if let Some(b) = lock(&BOUND).get(&seat::now()) { if let (true, Some(f)) = (b.slot.1 > 1, hand::free()) { let r = seat::tile(b.slot.0, b.slot.1, f); arrange(&b.win, Rect { x: r.0, y: r.1, w: r.2, h: r.3 }); } } }
/// A window that has only just opened may still put itself where it likes, so this looks whether it stayed.
fn arrange(w: &Cf, r: Rect) {
    for _ in 0..8 {
        put(w, r);
        std::thread::sleep(Duration::from_millis(70));
        if look(w).and_then(|i| i.rect).is_some_and(|n| (n.x - r.x).abs() < 24.0 && (n.y - r.y).abs() < 48.0) { return; }
    }
}

/// Browsers that open an address in a window of its own when asked to.
fn opens_windows(app: &Path) -> bool { app.file_stem().and_then(|n| n.to_str()).is_some_and(|n| ["Google Chrome", "Google Chrome Beta", "Google Chrome Canary", "Brave Browser", "Brave Browser Beta", "Microsoft Edge", "Chromium", "Vivaldi", "Opera"].contains(&n)) }
fn pid_of(name: &str) -> Option<i32> {
    autoreleasepool(|_| unsafe {
        let list: Option<Retained<AnyObject>> = msg_send![&*workspace()?, runningApplications];
        let list = list?; let n: usize = msg_send![&*list, count];
        (0..n).filter_map(|i| running(msg_send![&*list, objectAtIndex: i])).find(|r| r.name == name).map(|r| r.pid)
    })
}
fn wait_for<T>(most: u64, mut f: impl FnMut() -> Option<T>) -> Option<T> {
    let until = Instant::now() + Duration::from_millis(most);
    loop { if let Some(x) = f() { return Some(x); } if Instant::now() >= until { return None; } std::thread::sleep(Duration::from_millis(60)); }
}
/// A window that was not there before.
fn fresh_window(name: &str, before: &[Cf], most: u64) -> Option<(i32, Cf)> { wait_for(most, || { let pid = pid_of(name)?; windows(pid).into_iter().find(|w| !before.iter().any(|b| is(b, w)) && !taken(w)).map(|w| (pid, w)) }) }

/// Whether helpers can work side by side on this system.
pub fn seats() -> bool { true }

/// A helper sits down at its window: an app by name, or a web page in a browser window of its own. `slot` of `of` says
/// where on the screen it goes.
pub fn sit(app: &str, url: &str, slot: usize, of: usize) -> Result<String, String> {
    if seat::now() == 0 { return Err("Only a helper has a seat".into()); }
    if !allowed(false) { return Err(NOT_ALLOWED.into()); }
    let _floor = seat::floor();
    let web = !url.is_empty();
    let have = front();
    let path = if web { default_browser() } else { None };
    let stem = |p: &Path| p.file_stem().map_or(String::new(), |n| n.to_string_lossy().into_owned());
    let name = if web { stem(path.as_deref().ok_or("There is no browser on this Mac")?) } else { String::new() };
    // The page goes into the window it already has.
    if web && have.as_ref().is_some_and(|h| h.name == name) {
        keys("cmd+l", 1)?; std::thread::sleep(Duration::from_millis(90)); type_text(url)?; keys("del", 1)?; keys("enter", 1)?;
        return Ok(name);
    }
    let (name, pid, win, made) = if web {
        let path = path.unwrap();
        let before = pid_of(&name).map(windows).unwrap_or_default();
        if opens_windows(&path) {
            let _ = std::process::Command::new("/usr/bin/open").args(["-g", "-n", "-a"]).arg(&path).args(["--args", "--new-window", url]).status();
// Only a window that is certainly new will do: taking one of the person's own would be worse than failing.
            let (pid, w) = fresh_window(&name, &before, 5000).ok_or_else(|| format!("{name} did not open a window"))?;
            (name, pid, w, true)
        } else {
            open(path.as_os_str());
            let (pid, w) = another(&name, &before)?;
            bind(pid, Cf::keep(w.0).ok_or(NO_WINDOW)?, true)?;
            keys("cmd+l", 1)?; std::thread::sleep(Duration::from_millis(120)); type_text(url)?; keys("del", 1)?; keys("enter", 1)?;
            (name, pid, w, true)
        }
    } else {
        // Which app that is has to be known before anything of it is touched.
        let names: Vec<String> = installed().into_iter().map(|(n, _)| n).collect();
        if best_match(app, &names).is_some_and(|(i, _)| SECRETS.contains(&names[i].as_str())) { return Err("Helpers stay out of that app".into()); }
        let name = open_app(app)?;
        if have.as_ref().is_some_and(|h| h.name == name) && own_window(have.as_ref().map_or(0, |h| h.pid)).is_some() { return Ok(name); }
        let pid = wait_for(8000, || pid_of(&name).filter(|p| really_front().is_some_and(|f| f.pid == *p))).ok_or_else(|| format!("{name} did not open"))?;
        // The person's own browser window stays theirs. Any other app: the window that is there, if nobody has it.
        let browser = default_browser().is_some_and(|p| stem(&p) == name);
        let there = if browser { None } else { wait_for(2500, || { let all = windows(pid); if all.is_empty() { None } else { Some(all) } }).and_then(|all| all.into_iter().find(|w| !taken(w))) };
        match there { Some(w) => (name, pid, w, false), None => { let before = windows(pid); let (pid, w) = another(&name, &before)?; (name, pid, w, true) } }
    };
    bind(pid, win, made)?;
    if let Some(b) = lock(&BOUND).get_mut(&seat::now()) { b.slot = (slot, of); }
    place();
    Ok(name)
}
/// A new window of the app in front, with its own shortcut for that.
fn another(name: &str, before: &[Cf]) -> Result<(i32, Cf), String> {
    if let Some(x) = fresh_window(name, before, if before.is_empty() { 2500 } else { 0 }) { return Ok(x); }
    seat::with(0, || keys("cmd+n", 1))?;
    fresh_window(name, before, 4000).ok_or_else(|| format!("{name} did not open another window"))
}
/// Windows that were opened for helpers and are still there, for when the person wants them gone.
static LEFT: Mutex<Vec<(i32, Cf)>> = Mutex::new(vec![]);
/// Closes the windows that helpers opened, as their own close button would.
pub fn tidy_up() -> usize {
    std::mem::take(&mut *lock(&LEFT)).into_iter().filter(|(_, w)| get_el(w, "AXCloseButton").is_some_and(|b| unsafe { AXUIElementPerformAction(b.0, Cf::str("AXPress").0) } == 0)).count()
}
/// The helper is done. A window that was the person's goes back to where they had it; one that was made stays, with the result in it.
pub fn leave() {
    unwatch(); SEEN.forget(); VIEW.forget();
    if let Some(b) = lock(&BOUND).remove(&seat::now()) { if b.made { let mut l = lock(&LEFT); if l.len() >= 24 { l.remove(0); } l.push((b.pid, b.win)); } else if let Some(r) = b.was { put(&b.win, r); } }
}
/// Any helper at work?
pub fn seated() -> bool { !lock(&BOUND).is_empty() }

/// A plain click on something that can be pressed by name needs neither the real pointer nor the app in front.
fn quiet_click(v: &View, at: (f64, f64)) -> Result<bool, String> {
    let p = v.point(at.0, at.1).ok_or("That point is outside the picture")?;
    let mut out = std::ptr::null();
    let Some(app) = app_el(v.pid) else { return Ok(false) };
    let e = unsafe { AXUIElementCopyElementAtPosition(app.0, p.x as f32, p.y as f32, &mut out) };
    let Some(mut el) = Cf::own(out).filter(|_| e == 0) else { return Ok(false) };
    for _ in 0..4 {
        let Some(i) = look(&el) else { return Ok(false) };
        if i.secure() { return Ok(false); }
        if matches!(role(&i.role, &i.subrole), Some("button" | "link" | "checkbox" | "tab")) {
            if let Some(r) = i.rect { hand::aim(r.x, r.y, r.w, r.h); }
            if hand::go(p.x, p.y, "press", None) { hand::does("press", ""); }
            unsafe { AXUIElementSetMessagingTimeout(el.0, 1.0) };
            return Ok(matches!(unsafe { AXUIElementPerformAction(el.0, Cf::str("AXPress").0) }, 0 | -25204));
        }
        match get_el(&el, "AXParent") { Some(up) => el = up, None => return Ok(false) }
    }
    Ok(false)
}

// ---- eyes and pointer ---------------------------------------------------------------------------------------------

unsafe extern "C" {
    fn isle_see_allowed(ask: bool) -> bool;
    fn isle_region(pid: i32, whole: bool, own: *const f64, out: *mut f64) -> i32;
    fn isle_see(only: i32, display: u32, x: f64, y: f64, w: f64, h: f64, edge: i32, quality: f32, out: *mut *mut c_void, len: *mut isize, wide: *mut i32, high: *mut i32) -> i32;
    fn isle_glance(only: i32, display: u32, x: f64, y: f64, w: f64, h: f64, cols: i32, rows: i32, out: *mut u8) -> i32;
    fn free(p: *mut c_void);
}

/// The part of a display that was last looked at. Points in its picture mean nothing without it.
#[derive(Clone, Debug, Default)]
struct View {
    /// The app whose windows alone are in the picture, or 0 for everything there is.
    only: i32,
    display: u32, corner: Point, part: Rect, px: (i32, i32), pid: i32, whole: bool, grey: Vec<u8> }
static VIEW: Each<Option<View>> = Each::new();
fn view() -> Option<View> { lock(&VIEW.mine()).clone() }

impl View {
    /// A place on the desktop as a place in the picture, or None when it is outside.
    fn pixel(&self, x: f64, y: f64) -> Option<(i32, i32)> {
        let (px, py) = ((x - self.corner.x - self.part.x) / self.part.w * self.px.0 as f64, (y - self.corner.y - self.part.y) / self.part.h * self.px.1 as f64);
        (px >= 0.0 && py >= 0.0 && px < self.px.0 as f64 && py < self.px.1 as f64).then_some((px.round() as i32, py.round() as i32))
    }
    /// The other way round.
    fn point(&self, x: f64, y: f64) -> Option<Point> {
        (x >= 0.0 && y >= 0.0 && x <= self.px.0 as f64 && y <= self.px.1 as f64)
            .then(|| Point { x: self.corner.x + self.part.x + x / self.px.0 as f64 * self.part.w, y: self.corner.y + self.part.y + y / self.px.1 as f64 * self.part.h })
    }
    fn glance(&self) -> Option<Vec<u8>> {
        let mut g = vec![0u8; COLS * ROWS];
        let r = &self.part;
        (unsafe { isle_glance(self.only, self.display, r.x, r.y, r.w, r.h, COLS as i32, ROWS as i32, g.as_mut_ptr()) } == 0).then_some(g)
    }
}
const COLS: usize = 96;
const ROWS: usize = 60;
/// The longest side of a picture. Every model reads this size as it is; a bigger one would be shrunk on arrival.
const EDGE: i32 = 1280;

/// May Isle take pictures of the screen? `ask` shows the system's own prompt.
pub fn sight_allowed(ask: bool) -> bool {
    if unsafe { isle_see_allowed(false) } { return true; }
    if !ask || fresh().1 { return false; }
    forget("ScreenCapture");
    unsafe { isle_see_allowed(true) }
}

/// Waits until the picture stands still, at most `most`.
fn settle(v: &View, most: Duration) -> Option<Vec<u8>> {
    let until = Instant::now() + most;
    let mut last = v.glance()?;
    while Instant::now() < until {
        std::thread::sleep(Duration::from_millis(if hand::brisk() { 45 } else { 90 }));
        let now = v.glance()?;
        if differ(&last, &now) == 0 { return Some(now); }
        last = now;
    }
    Some(last)
}

/// A picture of the app in front (or of the whole display), taken once it has stopped moving.
/// `part` (x, y, w, h in the last picture): only that, as big as it gets, to read small things.
pub fn shot(whole: bool, part: Option<[f64; 4]>) -> Result<Shot, String> {
    let app = front().ok_or_else(none)?;
    if let Some([x, y, w, h]) = part {
        let mut v = view().filter(|v| v.pid == app.pid).ok_or("Look at the whole of it first")?;
        let (a, b) = (v.point(x.max(0.0), y.max(0.0)).ok_or("That part is outside the picture")?, v.point((x + w).min(v.px.0 as f64), (y + h).min(v.px.1 as f64)).ok_or("That part is outside the picture")?);
        if b.x - a.x < 8.0 || b.y - a.y < 8.0 { return Err("That part is too small".into()); }
        v.part = Rect { x: a.x - v.corner.x, y: a.y - v.corner.y, w: b.x - a.x, h: b.y - a.y };
        v.grey = v.glance().unwrap_or_default();
        return take(v, -EDGE, true);
    }
    let mut o = [0f64; 7];
    // A helper sees its own window and nothing of what lies around or over it.
    let own = if seat::now() == 0 { None } else { Some(window(app.pid).and_then(|w| look(&w)).and_then(|i| i.rect).ok_or(NO_WINDOW)?) };
    let whole = whole && own.is_none();
    match unsafe { isle_region(app.pid, whole, own.as_ref().map_or(std::ptr::null(), |r| r as *const Rect as *const f64), o.as_mut_ptr()) } { 0 => {} 1 => return Err(NO_SIGHT.into()), _ => return Err("macOS could not take a picture of the screen".into()) }
    let before = lock(&VIEW.mine()).take();
    let mut v = View { only: if own.is_some() { app.pid } else { 0 }, display: o[0] as u32, corner: Point { x: o[1], y: o[2] }, part: Rect { x: o[3], y: o[4], w: o[5], h: o[6] }, px: (0, 0), pid: app.pid, whole, grey: vec![] };
    v.grey = settle(&v, Duration::from_millis(if hand::brisk() { 600 } else { 1300 })).unwrap_or_default();
    let changed = before.is_none_or(|b| b.pid != v.pid || b.part != v.part || differ(&b.grey, &v.grey) > 0);
    take(v, EDGE, changed)
}
/// `edge` below zero: in the screen's own, finer pixels.
fn take(mut v: View, edge: i32, changed: bool) -> Result<Shot, String> {
    let (mut p, mut len) = (std::ptr::null_mut(), 0isize);
    let r = &v.part;
    let e = unsafe { isle_see(v.only, v.display, r.x, r.y, r.w, r.h, edge, 0.62, &mut p, &mut len, &mut v.px.0, &mut v.px.1) };
    if e != 0 || p.is_null() { return Err("macOS could not take a picture of the screen".into()); }
    let jpeg = unsafe { std::slice::from_raw_parts(p.cast::<u8>(), len as usize) }.to_vec();
    unsafe { free(p) };
    let (width, height) = v.px;
    *lock(&VIEW.mine()) = Some(v);
    Ok(Shot { jpeg, width, height, changed })
}

/// Goes up when nobody waits for a change any more.
static WATCH: Each<u64> = Each::new();
fn next_watch() -> u64 { let m = WATCH.mine(); let mut n = lock(&m); *n += 1; *n }
pub fn unwatch() { next_watch(); }

/// Waits until what was last looked at changes, without a model in the loop. True when it did.
pub fn watch(most: Duration) -> bool {
    let me = next_watch();
    let Some(mut v) = view() else { std::thread::sleep(Duration::from_millis(500)); return false };
    let mut until = Instant::now() + most;
    // What Isle did itself just before does not count: let that come to rest and wait for the next change. That one may
    // already have come and gone, so then the wait is short and a new look tells.
    std::thread::sleep(Duration::from_millis(120));
    if v.glance().is_some_and(|g| differ(&v.grey, &g) > 0) {
        until = Instant::now() + most.min(Duration::from_secs(6));
        let mut last = vec![];
        for _ in 0..12 { let Some(g) = v.glance() else { break }; let still = differ(&last, &g) == 0; last = g; if still { break; } std::thread::sleep(Duration::from_millis(90)); }
        v.grey = last;
    }
    while Instant::now() < until && *lock(&WATCH.mine()) == me {
        if v.glance().is_some_and(|g| differ(&v.grey, &g) > 0) { return true; }
        std::thread::sleep(Duration::from_millis(if hand::brisk() { 150 } else { 450 }));
    }
    false
}

/// Seconds since the person last touched the keyboard, mouse or trackpad. What Isle does itself does not count.
pub fn untouched() -> f64 { unsafe { CGEventSourceSecondsSinceLastEventType(1, u32::MAX) } }

/// Seconds since the person last scrolled: a drawing no longer sits on what it was about.
pub fn scrolled() -> f64 { unsafe { CGEventSourceSecondsSinceLastEventType(1, 22) } }
/// A point of the last picture as a place on the desktop.
pub fn desk(x: f64, y: f64) -> Option<(f64, f64)> { let p = view()?.point(x, y)?; Some((p.x, p.y)) }
/// Where element `n` of the last look is on the desktop: x, y, width, height.
pub fn outline_of(n: u32) -> Option<(f64, f64, f64, f64)> {
    let mine = SEEN.mine();
    let seen = lock(&mine);
    let s = seen.get((n as usize).checked_sub(1)?)?;
    let r = look(&s.el).and_then(|i| i.rect).or(s.rect)?;
    Some((r.x, r.y, r.w, r.h))
}

/// The address of the page an element is on: of the innermost one, because that is who gets what is typed there.
fn site(el: &Cf) -> String {
    let mut at = Cf::keep(el.0);
    for _ in 0..60 {
        let Some(e) = at else { break };
        if get(&e, "AXRole").and_then(|r| r.text()).as_deref() == Some("AXWebArea") {
            let url = get(&e, "AXURL").and_then(|u| if u.is(unsafe { CFURLGetTypeID() }) { text(unsafe { CFURLGetString(u.0) }, 4000) } else { u.text() });
            return super::voice_types::site_of(&url.unwrap_or_default());
        }
        at = get_el(&e, "AXParent");
    }
    String::new()
}
/// The field something private is for: element `n` of the last look, or where the cursor is.
fn private_field(n: Option<u32>) -> Result<(Cf, i32, PrivateSpot), String> {
    if !allowed(false) { return Err(NOT_ALLOWED.into()); }
    let app = front().ok_or_else(none)?;
    if theirs(app.pid) { return Err(THEIRS.into()); }
    let el = match n {
        Some(n) => {
            let mine = SEEN.mine();
            let seen = lock(&mine);
            let s = (n as usize).checked_sub(1).and_then(|i| seen.get(i)).ok_or(CHANGED)?;
            if s.pid != app.pid || !unchanged(s) { return Err(CHANGED.into()); }
            if s.role != "field" { return Err("That is not a field to write in".into()); }
            Cf::keep(s.el.0)
        }
        None => focused(app.pid),
    }.ok_or("Put the cursor in the field first")?;
    let i = look(&el).ok_or(CHANGED)?;
    let secure = i.secure();
    if !secure && role(&i.role, &i.subrole) != Some("field") { return Err("Put the cursor in the field first".into()); }
    let name = spot(&el, String::new()).map(|s| s.name).unwrap_or_default();
    let title = window(app.pid).and_then(|w| look(&w)).map(|i| tidy(&i.label, 80)).unwrap_or_default();
    let at = PrivateSpot { site: site(&el), app: app.name, title, name, secure };
    Ok((el, app.pid, at))
}
pub fn private_spot(n: Option<u32>) -> Result<PrivateSpot, String> { private_field(n).map(|f| f.2) }
/// Types what the person said into that field. Only there: before every few letters it is made sure that the cursor is still in it.
pub fn private_fill(n: Option<u32>, site: &str, text: &str) -> Result<(), String> {
    const MOVED: &str = "The field changed meanwhile, so nothing more was typed";
    let _floor = seat::floor();
    let (el, pid, at) = private_field(n)?;
    if at.site != site { return Err("Another page is there now, so nothing was typed".into()); }
    if target()?.pid != pid { return Err(MOVED.into()); }
    let here = || front().is_some_and(|f| f.pid == pid) && focused(pid).is_some_and(|f| unsafe { CFEqual(f.0, el.0) } != 0);
    if !here() { set(&el, "AXFocused", unsafe { kCFBooleanTrue }); }
    for _ in 0..30 { if here() { break; } std::thread::sleep(Duration::from_millis(10)); }
    if !here() { return Err("The cursor could not be put in that field".into()); }
    keys("cmd+a", 1)?;
    let source = source()?;
    for p in pieces(text) {
        if !here() { return Err(MOVED.into()); }
        if let Piece::Text(t) = p { press(&source, 0, 0, Some(&t))?; }
        std::thread::sleep(Duration::from_millis(4));
    }
    Ok(())
}

fn spot(el: &Cf, app: String) -> Option<Spot> {
    let i = look(el)?;
    let role = role(&i.role, &i.subrole).unwrap_or("");
    let name = if !i.label.is_empty() { i.label.clone() } else if role == "field" { get_el(el, "AXTitleUIElement").map(|t| value_of(&t, "text")).unwrap_or_default() } else { first_text(el, &i.role) };
    Some(Spot { app, title: String::new(), role, name: tidy(&name, 120), secure: i.secure() })
}

/// Where typing would go now.
pub fn focus_spot() -> Option<Spot> {
    if !allowed(false) { return None; }
    let _floor = seat::floor();
    if seat::now() != 0 { target().ok()?; } // an app tells only where its front window has the cursor
    let app = front()?;
    let title = window(app.pid).and_then(|w| look(&w)).map(|i| i.label).unwrap_or_default();
    let s = focused(app.pid).and_then(|el| spot(&el, app.name.clone())).unwrap_or(Spot { app: app.name, ..Default::default() });
    Some(Spot { title, ..s })
}

// ---- pasting the copy that belongs ----

/// The app and the field that `field_here` looked at. No field: the app does not tell where its cursor is.
static AIM: Mutex<Option<(i32, Option<Cf>)>> = Mutex::new(None);

#[link(name = "Carbon", kind = "framework")]
extern "C" { fn IsSecureEventInputEnabled() -> u8; }
/// The field with the cursor. An app that has just come forward may need a moment to say.
fn focused_soon(pid: i32) -> Option<Cf> {
    for i in 0..12 { if i > 0 { std::thread::sleep(Duration::from_millis(25)); } if let Some(e) = focused(pid) { return Some(e); } }
    None
}
/// Somebody may be typing a password: macOS keeps the keys to one app then. It does not say where, so this counts only when
/// the app does not tell which field has the cursor.
fn maybe_password() -> bool { unsafe { IsSecureEventInputEnabled() != 0 } }

/// The field the cursor is in, and the forty things nearest to it.
pub fn field_here() -> Result<Field, String> {
    const NEAR: usize = 40;
    *lock(&AIM) = None;
    if !allowed(false) { return Err(NOT_ALLOWED.into()); }
    let app = front().ok_or_else(none)?;
    if theirs(app.pid) { return Err(THEIRS.into()); }
    let win = window(app.pid);
    let found = win.as_ref().map(|w| gather(&app, w, Instant::now() + BUDGET)).unwrap_or_default();
    let el = focused_soon(app.pid); // now, because looking may have woken the app
    let info = el.as_ref().and_then(look);
    let title = win.as_ref().and_then(look).map(|i| tidy(&i.label, 160)).unwrap_or_default();
    let mut out = Field { app: app.name, title, ..Default::default() };
    *lock(&AIM) = Some((app.pid, el.as_ref().and_then(|e| Cf::keep(e.0))));
    let (Some(el), Some(info)) = (el, info) else {
        out.secure = maybe_password();
        if !out.secure { out.near = found.into_iter().take(NEAR).map(near).collect(); }
        return Ok(out);
    };
    out.secure = info.secure();
    out.role = role(&info.role, &info.subrole).unwrap_or("");
    out.name = spot(&el, String::new()).map(|s| s.name).unwrap_or_default();
    if out.secure { return Ok(out); }
    let more = |n: &str| get(&el, n).and_then(|v| v.text()).map(|t| tidy(&t, 80)).unwrap_or_default();
    out.also = ["AXPlaceholderValue", "AXDOMIdentifier", "AXHelp"].iter().map(|n| more(n)).filter(|t| !t.is_empty() && *t != out.name).collect::<Vec<_>>().join(", ");
    out.site = site(&el);
    out.before = if out.role == "field" { before(&el, 200).map(|t| tidy(&t, 200)).unwrap_or_else(|| value_of(&el, "field")) } else { String::new() };
    // Beside and above count as close: that is where a label stands.
    let far = |r: Option<Rect>| match (r, info.rect) {
        (Some(a), Some(b)) => {
            let (dx, dy) = ((b.x - a.x - a.w).max(a.x - b.x - b.w).max(0.0), (b.y - a.y - a.h).max(a.y - b.y - b.h).max(0.0));
            dx * 0.6 + dy
        }
        _ => f64::MAX,
    };
    let mut order: Vec<(usize, f64)> = found.iter().enumerate().map(|(i, f)| (i, if is(&f.el, &el) { -1.0 } else { far(f.info.rect) })).collect();
    order.sort_by(|a, b| a.1.total_cmp(&b.1));
    order.truncate(NEAR);
    let kept: std::collections::HashSet<usize> = order.into_iter().map(|o| o.0).collect();
    out.near = found.into_iter().enumerate().filter(|(i, _)| kept.contains(i)).map(|(_, f)| { let here = is(&f.el, &el); let mut e = near(f); if here { e.role = "here"; } e }).collect();
    Ok(out)
}
fn near(f: Found) -> Element { Element { role: f.role, name: f.name, value: f.value, ..Default::default() } }

/// The app and the field are still the ones that were looked at. A picker may have been in between, so the app gets a moment.
fn aimed() -> Result<(), String> {
    const MOVED: &str = "The cursor is somewhere else now, so nothing was pasted";
    let (pid, el) = lock(&AIM).as_ref().map(|(p, e)| (*p, e.as_ref().and_then(|e| Cf::keep(e.0)))).ok_or(MOVED)?;
    if target()?.pid != pid { return Err(MOVED.into()); }
    let Some(el) = el else {
        // Nothing to compare with, so at least never into a password field.
        return if focused(pid).as_ref().and_then(look).map_or_else(maybe_password, |i| i.secure()) { Err(PASSWORD.into()) } else { Ok(()) };
    };
    if look(&el).is_some_and(|i| i.secure()) { return Err(PASSWORD.into()); }
    for _ in 0..20 {
        // An app that has built its page anew gives the same field another handle: then its place has to be the same.
        if let Some(f) = focused(pid) { if is(&f, &el) || look(&f).zip(look(&el)).is_some_and(|(a, b)| !a.secure() && a.role == b.role && a.rect.is_some() && a.rect == b.rect) { return Ok(()); } }
        std::thread::sleep(Duration::from_millis(15));
    }
    Err(MOVED.into())
}

/// Pastes into the field `field_here` looked at. `None`: what is on the clipboard already. Otherwise the clipboard is lent for
/// a moment and gets back everything it held.
pub fn paste(what: Option<super::Lent>) -> Result<(), String> {
    let _floor = seat::floor();
    aimed()?;
    match what {
        None => keys("cmd+v", 1),
        Some(w) => { let mine = super::lend(w)?; let sent = keys("cmd+v", 1); super::give_back_later(mine); sent }
    }
}

/// What a click at a point of the picture would hit: the nearest thing that can be pressed, or what is there.
pub fn under(x: f64, y: f64) -> Option<Spot> {
    if !allowed(false) { return None; }
    let v = view()?;
    let (p, app) = (v.point(x, y)?, app_el(v.pid)?);
    let mut out = std::ptr::null();
    let e = unsafe { AXUIElementCopyElementAtPosition(app.0, p.x as f32, p.y as f32, &mut out) };
    let mut el = Cf::own(out).filter(|_| e == 0)?;
    let mut best: Option<Spot> = None;
    for _ in 0..5 {
        if let Some(s) = spot(&el, String::new()) {
            if !matches!(s.role, "" | "text" | "row") { return Some(s); }
            if best.is_none() && !s.name.is_empty() { best = Some(s); }
        }
        match get_el(&el, "AXParent") { Some(up) => el = up, None => break }
    }
    best
}

/// The button, field or link at a point, if it is one.
fn outline(pid: i32, p: Point) -> Option<Rect> {
    let mut out = std::ptr::null();
    let e = unsafe { AXUIElementCopyElementAtPosition(app_el(pid)?.0, p.x as f32, p.y as f32, &mut out) };
    let mut el = Cf::own(out).filter(|_| e == 0)?;
    for _ in 0..3 {
        let i = look(&el)?;
        if !matches!(role(&i.role, &i.subrole).unwrap_or(""), "" | "text" | "row") { return i.rect; }
        el = get_el(&el, "AXParent")?;
    }
    None
}

/// `n` by `n` shades of grey of a square of the last picture: a game board, looked at without a model.
pub fn board(x: f64, y: f64, size: f64, n: usize) -> Result<Vec<u8>, String> {
    let v = view().ok_or("Look at the screen first")?;
    if front().is_none_or(|a| a.pid != v.pid) { return Err(CHANGED.into()); }
    let (a, b) = (v.point(x, y).ok_or("That part is outside the picture")?, v.point(x + size, y + size).ok_or("That part is outside the picture")?);
    let mut g = vec![0u8; n * n];
    (unsafe { isle_glance(v.only, v.display, a.x - v.corner.x, a.y - v.corner.y, b.x - a.x, b.y - a.y, n as i32, n as i32, g.as_mut_ptr()) } == 0).then_some(g).ok_or_else(|| "macOS could not take a picture of the screen".into())
}

/// Where the person had left their pointer when Isle borrowed it for something that needs it to stay.
static BORROWED: Mutex<Option<Point>> = Mutex::new(None);

/// "click", "double", "triple", "right", "move" or "drag" (from the first point to the second), in the pixels of the last
/// picture. `held`: keys held down meanwhile, like "shift" or "cmd+alt".
///
/// With Isle's own cursor on the screen that is the one people watch: the real pointer jumps over for the click only and
/// goes back to where the person had it.
pub fn pointer(kind: &str, from: (f64, f64), to: (f64, f64), held: &str) -> Result<(), String> {
    let v = view().ok_or("Look at the screen first")?;
    if kind == "quiet" { return if quiet_click(&v, from)? { Ok(()) } else { Err("That needs the pointer".into()) }; }
    let _floor = seat::floor();
    if kind == "show" {
        let p = v.point(from.0, from.1).ok_or("That point is outside the picture")?;
        if let Some(r) = outline(v.pid, p) { hand::aim(r.x, r.y, r.w, r.h); }
        return if hand::go(p.x, p.y, "", None) { Ok(()) } else { Err("The pointer is off".into()) };
    }
    let front = target()?;
    if !v.whole && front.pid != v.pid { return Err(CHANGED.into()); }
    let outside = || "That point is outside the picture".to_string();
    let (a, b) = (v.point(from.0, from.1).ok_or_else(outside)?, v.point(to.0, to.1).ok_or_else(outside)?);
    let flags = if held.trim().is_empty() { 0 } else { parse(&format!("{held}+a")).ok_or("Isle does not know those keys")?.0 };
    if kind != "move" && [a, b].into_iter().any(|p| crate::on_island(p.x, p.y)) { return Err(crate::OWN.into()); }
    if kind != "move" && [a, b].into_iter().any(|p| owner_at(p).is_some_and(theirs)) { return Err(THEIRS.into()); }
    let source = source()?;
    let post = |kind: u32, p: Point, button: u32, count: i64| -> Result<(), String> {
        let e = Cf::own(unsafe { CGEventCreateMouseEvent(source.0, kind, p, button) }).ok_or("macOS refused to move the pointer")?;
        unsafe {
            CGEventSetFlags(e.0, flags);
            if count > 0 { CGEventSetIntegerValueField(e.0, 1, count); }
            CGEventPost(1, e.0);
        }
        Ok(())
    };
    // A short glide: people can follow it, and pages that react to the pointer see it arrive.
    let glide = |kind: u32, a: Point, b: Point, steps: i32| -> Result<(), String> {
        for i in 1..=steps {
            let k = i as f64 / steps as f64;
            let k = k * k * (3.0 - 2.0 * k);
            post(kind, Point { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }, 0, 0)?;
            std::thread::sleep(Duration::from_millis(9));
        }
        Ok(())
    };
    let now = Cf::own(unsafe { CGEventCreate(std::ptr::null()) }).map_or(a, |e| unsafe { CGEventGetLocation(e.0) });
    if hand::on() && kind != "drag" && kind != "move" && !v.whole { if let Some(r) = outline(v.pid, a) { hand::aim(r.x, r.y, r.w, r.h); } }
    let own = hand::go(a.x, a.y, if kind == "move" { "" } else { "press" }, None);
    if own { glide(5, Point { x: a.x - 6.0, y: a.y - 4.0 }, a, 3)?; } else { glide(5, now, a, 10)?; }
    let quick = hand::brisk();
    std::thread::sleep(Duration::from_millis(if quick { 10 } else { 25 }));
    let hold = Duration::from_millis(if quick { 14 } else { 28 });
    match kind {
        "move" => {}
        "right" => { hand::does("press", ""); post(3, a, 1, 1)?; std::thread::sleep(hold); post(4, a, 1, 1)?; }
        "drag" => {
            hand::does("down", "");
            post(1, a, 0, 1)?;
            std::thread::sleep(Duration::from_millis(90));
            // Longer ways take more steps, so that drawing and timeline apps see all of it.
            let steps = (((b.x - a.x).powi(2) + (b.y - a.y).powi(2)).sqrt() / 14.0).clamp(22.0, 60.0) as i32;
            hand::go(b.x, b.y, "drag", Some(steps as u64 * 11));
            let moved = glide(6, a, b, steps);
            std::thread::sleep(Duration::from_millis(70));
            post(2, b, 0, 1)?; // let go whatever happened on the way
            hand::does("up", "");
            moved?;
        }
        _ => for n in 1..=(match kind { "double" => 2, "triple" => 3, _ => 1 }) { hand::does("press", ""); post(1, a, 0, n)?; std::thread::sleep(hold); post(2, a, 0, n)?; std::thread::sleep(hold); }
    }
    if own {
        let mut away = lock(&BORROWED);
        // What opens on pointing would close again if the pointer left, so after a "move" it stays until the job is over.
        if kind == "move" { away.get_or_insert(now); } else if away.is_none() { std::thread::sleep(Duration::from_millis(if quick { 25 } else { 70 })); post(5, now, 0, 0)?; }
    }
    Ok(())
}
/// The job is over: the pointer goes back to where the person had it, unless they have moved it themselves.
pub fn give_back() {
    let Some(p) = lock(&BORROWED).take() else { return };
    if untouched() < 1.0 || !trusted(false) { return; }
    if let Some(e) = source().ok().and_then(|s| Cf::own(unsafe { CGEventCreateMouseEvent(s.0, 5, p, 0) })) { unsafe { CGEventSetFlags(e.0, 0); CGEventPost(1, e.0); } }
}

const NO_SIGHT: &str = "Isle is not allowed to see the screen yet. Turn Isle on in System Settings > Privacy & Security > Screen & System Audio Recording";

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn permission_windows_are_left_alone() {
        for p in ["SecurityAgent", "UserNotificationCenter", "coreautha"] { assert!(asks_for_rights(p)); }
        for p in ["Safari", "Notes", "", "System Settings"] { assert!(!asks_for_rights(p)); }
        assert!(!theirs(std::process::id() as i32));
        locked(); // must not crash
    }

    #[test]
    fn picture_and_desktop_agree() {
        let v = View { corner: Point { x: 1512.0, y: -98.0 }, part: Rect { x: 100.0, y: 50.0, w: 640.0, h: 400.0 }, px: (1280, 800), ..Default::default() };
        let p = v.point(640.0, 400.0).unwrap();
        assert_eq!((p.x, p.y), (1512.0 + 100.0 + 320.0, -98.0 + 50.0 + 200.0));
        assert_eq!(v.pixel(p.x, p.y), Some((640, 400)));
        assert_eq!(v.pixel(1512.0 + 99.0, 0.0), None);
        assert!(v.point(1290.0, 10.0).is_none() && v.point(-1.0, 10.0).is_none());
    }

    #[test]
    fn spoken_names() {
        let apps: Vec<String> = ["1Password", "Activity Monitor", "Adobe Photoshop 2025", "App Store", "Apps", "Brave Browser", "Calculator", "Calendar", "ChatGPT", "Claude", "Cursor", "Discord", "Docker", "FaceTime", "Figma", "Finder", "Find My", "Font Book", "Ghostty", "Google Chrome", "Google Drive", "Home", "Image Capture", "Mail", "Maps", "Messages", "Microsoft Word", "Mission Control", "Music", "News", "Notes", "Notion", "Photo Booth", "Photos", "Podcasts", "Postman", "Preview", "QuickTime Player", "Reminders", "Safari", "Shortcuts", "Slack", "Spotify", "Stickies", "Stocks", "System Settings", "Telegram", "Terminal", "TextEdit", "TV", "Visual Studio Code", "Voice Memos", "Warp", "WhatsApp", "Xcode", "zoom.us"].map(String::from).to_vec();
        for (said, want) in [
            ("vs code", "Visual Studio Code"), ("VS Code.", "Visual Studio Code"), ("vscode", "Visual Studio Code"), ("visual studio code", "Visual Studio Code"), ("vsc", "Visual Studio Code"),
            ("chrome", "Google Chrome"), ("crome", "Google Chrome"), ("google chrome", "Google Chrome"), ("the chrome browser", "Google Chrome"), ("brave", "Brave Browser"), ("brave browser", "Brave Browser"),
            ("settings", "System Settings"), ("system preferences", "System Settings"), ("what's app", "WhatsApp"), ("whats app", "WhatsApp"), ("face time", "FaceTime"), ("text edit", "TextEdit"),
            ("spotify", "Spotify"), ("spotifi", "Spotify"), ("Spotify app", "Spotify"), ("one password", "1Password"), ("chat gpt", "ChatGPT"), ("x code", "Xcode"), ("photo", "Photos"), ("photo booth", "Photo Booth"),
            ("photoshop", "Adobe Photoshop 2025"), ("apple music", "Music"), ("apple notes", "Notes"), ("note", "Notes"), ("notion", "Notion"), ("calender", "Calendar"), ("calc", "Calculator"), ("slak", "Slack"),
            ("telegramm", "Telegram"), ("fig ma", "Figma"), ("zoom", "zoom.us"), ("word", "Microsoft Word"), ("files", "Finder"), ("activity monitor", "Activity Monitor"), ("app store", "App Store"), ("TV", "TV"),
            ("discourd", "Discord"), ("terminal", "Terminal"), ("claud", "Claude"), ("ghosty", "Ghostty"), ("reminder", "Reminders"), ("messages", "Messages"), ("my mail", "Mail"),
        ] {
            assert_eq!(best_match(said, &apps).map(|(i, _)| apps[i].as_str()), Some(want), "{said}");
        }
        for said in ["", "the", "banana", "photo editor pro", "blender", "steam", "door", "my homework", "go", "netflix", "the app"] {
            assert_eq!(best_match(said, &apps).map(|(i, s)| (apps[i].as_str(), s)), None, "{said}");
        }
    }

    #[test]
    fn key_combos() {
        use Key::*;
        for (c, want) in [
            ("cmd+shift+t", (COMMAND | SHIFT, Char('t'))), ("Cmd + S", (COMMAND, Char('s'))), ("enter", (0, Code(36))), ("escape", (0, Code(53))), ("ctrl+alt+delete", (CONTROL | OPTION, Code(51))),
            ("f5", (0, Code(96))), ("cmd+left", (COMMAND, Code(123))), ("space", (0, Code(49))), ("home", (0, Code(115))), ("page down", (0, Code(121))), ("7", (0, Char('7'))), ("cmd+,", (COMMAND, Char(','))),
            ("cmd++", (COMMAND, Char('+'))), ("+", (0, Char('+'))), ("cmd+plus", (COMMAND, Char('+'))), ("f", (0, Char('f'))), ("shift+tab", (SHIFT, Code(48))), ("cmd+ +", (COMMAND, Char('+'))),
        ] { assert_eq!(parse(c), Some(want), "{c}"); }
        for c in ["", "hyper+a", "cmd+banana", "f21", "f0", "shift"] { assert_eq!(parse(c), None, "{c}"); }
        assert_eq!([ansi('a'), ansi('t'), ansi('?'), ansi('`'), ansi('.'), ansi('é')], [Some((0, false)), Some((17, false)), Some((44, true)), Some((50, false)), Some((47, false)), None]);
    }

    #[test]
    fn text_is_cut_between_characters() {
        let long = format!("{}👋🏽 done\r\nnext\tcell\u{7}", "a".repeat(19));
        let p = pieces(&long);
        let mut back = String::new();
        for x in &p {
            match x {
                Piece::Text(t) => { assert!(t.len() <= 20); back += &String::from_utf16(t).unwrap(); }
                Piece::Return => back.push('\n'),
                Piece::Tab => back.push('\t'),
            }
        }
        assert_eq!(back, format!("{}👋🏽 done\nnext\tcell", "a".repeat(19)));
        assert_eq!(tidy("  a \u{200b} b\n c ", 20), "a b c");
        assert_eq!(tidy("abcdef", 4), "abc…");
    }

    #[test]
    fn roles() {
        assert_eq!([role("AXButton", ""), role("AXRadioButton", "AXTabButton"), role("AXGroup", ""), role("AXButton", "AXCloseButton"), role("AXTextField", "AXSecureTextField")], [Some("button"), Some("tab"), None, None, Some("field")]);
        assert!(Info { role: "AXTextField".into(), subrole: "AXSecureTextField".into(), ..Default::default() }.secure());
    }

    #[test]
    fn missing_things_are_nothing() {
        assert!(Cf::own(std::ptr::null()).is_none() && Cf::keep(std::ptr::null()).is_none());
        let gone = app_el(i32::MAX - 1).unwrap(); // no such process
        assert!(get(&gone, "AXRole").is_none() && kids(&gone, "AXWindows").is_empty() && look(&gone).is_none());
        assert!(window(i32::MAX - 1).is_none() && focused(i32::MAX - 1).is_none());
        assert_eq!(text(Cf::str("a👋").0, 4000).as_deref(), Some("a👋"));
    }

    /// `cargo test --lib control -- --ignored --nocapture`: looks, never launches, types or prompts. Prints counts, not what is on the screen.
    /// Works in Calculator, in the background (open -g -a Calculator first): cargo test --release works_an_app -- --ignored --nocapture
    #[test]
    #[ignore]
    fn works_an_app() {
        seat::with(1, || {
            let pid = pid_of("Calculator").expect("open it first");
            bind(pid, windows(pid).into_iter().next().expect("a window"), false).unwrap();
            let r = read_screen().unwrap();
            println!("{} | {:?}", r.title, r.elements.iter().map(|e| format!("{} {}", e.role, e.name)).collect::<Vec<_>>());
            for n in ["5", "Five"] { if let Some(e) = r.elements.iter().find(|e| e.name == n) { println!("press {:?}", act(e.n, "press", "")); break; } }
            std::thread::sleep(Duration::from_millis(300));
            println!("after {:?}", read_screen().map(|r| r.elements.iter().filter(|e| e.role == "text").map(|e| e.name.clone()).collect::<Vec<_>>()));
            println!("menu {:?}", menu(&["View".into(), "Scientific".into()]));
            std::thread::sleep(Duration::from_millis(500));
            println!("then {:?}", read_screen().map(|r| r.elements.len()));
            println!("back {:?}", menu(&["View".into(), "Basic".into()]));
            assert!(menu(&["View".into(), "Scient".into()]).is_err(), "half a name is not enough");
            println!("wrong {:?}", menu(&["View".into(), "No such thing".into()]));
            println!("locked {}", locked());
            leave();
        });
    }

    /// Dictation as it happens, in a text window of TextEdit that has to be open: cargo test types_and_takes_back -- --ignored --nocapture
    /// It comes to the front for a moment, so not while somebody is working.
    #[test]
    #[ignore]
    fn types_and_takes_back() {
        seat::with(1, || {
            let pid = pid_of("TextEdit").expect("open it first");
            bind(pid, windows(pid).into_iter().next().expect("a window"), false).unwrap();
            let there = || { std::thread::sleep(Duration::from_millis(120)); focused(pid).and_then(|el| before(&el, 400)) };
            println!("front {:?}, allowed {}, there {:?}", front_app(), allowed(false), there());
            let t = Instant::now();
            type_text("Hey Sam, I will be ten minutes").unwrap();
            println!("typed in {:?}, there {:?}", t.elapsed(), there());
            assert!(!erase("eleven minutes").unwrap(), "that is not what stands there");
            let t = Instant::now();
            assert!(erase("ten minutes").unwrap());
            type_text("10 minutes late. It\u{2019}s fine 👋").unwrap();
            println!("put right in {:?}", t.elapsed());
            let end = there().unwrap();
            println!("{end:?}");
            assert!(end.ends_with("Hey Sam, I will be 10 minutes late. It\u{2019}s fine 👋"));
            leave();
        });
    }

    /// Opens a window in the browser: cargo test --release sits_down -- --ignored --nocapture
    #[test]
    #[ignore]
    fn sits_down() {
        let show = |w: &[Cf]| println!("  {:?}", w.iter().filter_map(|w| look(w).map(|i| (i.label, i.subrole, i.rect.map(|r| (r.x, r.y, r.w, r.h))))).collect::<Vec<_>>());
        println!("allowed {} front {:?}", allowed(false), front_app());
        let name = default_browser().and_then(|p| p.file_stem().map(|n| n.to_string_lossy().into_owned())).unwrap();
        println!("{name} {:?}", pid_of(&name)); show(&pid_of(&name).map(windows).unwrap_or_default());
        for s in [1u32, 2] { seat::with(s, || { let t = Instant::now(); println!("{s}: {:?} in {:?}", sit("", "https://example.com", s as usize - 1, 2), t.elapsed()); if let Some(b) = lock(&BOUND).get(&s) { let r = Rect { x: 8.0 + 956.0 * (s as f64 - 1.0), y: 46.0, w: 948.0, h: 1000.0 }; let v = Point { x: r.x, y: r.y }; println!("  position {}", set(&b.win, "AXPosition", Cf::own(unsafe { AXValueCreate(1, &v as *const Point as *const c_void) }).unwrap().0)); let t = Instant::now(); arrange(&b.win, r); println!("  settled in {:?}", t.elapsed()); } show(&pid_of(&name).map(windows).unwrap_or_default()); println!("  sees {:?}", read_screen().map(|r| (r.title, r.elements.len()))); }); }
        for s in [1u32, 2] { seat::with(s, leave); }
        println!("closed {}", tidy_up());
    }

    #[test]
    #[ignore]
    fn on_this_mac() {
        for _ in 0..2 { let t = Instant::now(); println!("{} apps in {:?}", apps().len(), t.elapsed()); }
        let list = apps();
        for said in ["vs code", "chrome", "brave", "settings", "whats app", "activity monitor", "safari", "finder"] {
            let t = Instant::now();
            println!("{said} -> {:?} in {:?}", best_match(said, &list).map(|(i, s)| (&list[i], s)), t.elapsed());
        }
        let t = Instant::now();
        println!("front {:?} in {:?}, allowed {}", front_app(), t.elapsed(), allowed(false));
        println!("isle: {:?}, unknown: {:?}", quit_app("Isle"), quit_app("no such thing"));
        println!("browser {:?}", default_browser());
        if let Some(f) = front() { lock(&WOKEN).push(f.pid); } // do not change the app that happens to be in front
        for _ in 0..3 {
            let t = Instant::now();
            println!("{:?} in {:?}", read_screen().map(|s| (s.app, s.elements.len(), ["button", "field", "link", "checkbox", "tab", "menu", "text", "row"].map(|r| (r, s.elements.iter().filter(|e| e.role == r).count())))), t.elapsed());
        }
    }
}

#[cfg(test)]
mod computer_tests {
    use super::*;
    #[test]
    fn the_wifi_port_is_found_by_its_name() {
        assert_eq!(wifi_port("\nHardware Port: Ethernet\nDevice: en4\nEthernet Address: x\n\nHardware Port: Wi-Fi\nDevice: en0\n"), Some("en0"));
        assert_eq!(wifi_port("Hardware Port: Ethernet\nDevice: en4\n"), None);
    }
    #[test]
    fn the_calls_apple_does_not_document_are_there() {
        assert!(hidden(c"/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", c"SLSSetAppearanceThemeLegacy").is_some());
        assert!(hidden(c"/System/Library/PrivateFrameworks/DisplayServices.framework/DisplayServices", c"DisplayServicesSetBrightness").is_some());
    }
}

#[cfg(test)]
mod paste_tests {
    use super::*;
    use std::process::{Command, Stdio};
    /// ISLE_PASTE_FIELD: a program that opens a window with a field "Billing contact" below the words "Send invoices to", or a
    /// password field when told "secure", and prints what is in it after the seconds it is given.
    #[test]
    #[ignore = "needs a window of its own and the Accessibility permission"]
    fn pastes_into_the_field_and_gives_the_clipboard_back() {
        let open = |more: &[&str]| { let c = Command::new(std::env::var("ISLE_PASTE_FIELD").unwrap()).arg("2.6").args(more).stdout(Stdio::piped()).spawn().unwrap(); std::thread::sleep(Duration::from_millis(900)); c };
        let end = |c: std::process::Child| String::from_utf8(c.wait_with_output().unwrap().stdout).unwrap();
        let before = super::super::clipboard_print();
        let c = open(&[]);
        let t = Instant::now(); let f = field_here(); let took = t.elapsed();
        let sent = paste(Some(super::super::Lent::Text("test one\nüñ 2".into()))); // both ends of a line, and letters that are not ASCII
        let got = end(c); std::thread::sleep(Duration::from_millis(400));
        println!("{f:?}\n{took:?} {sent:?} {got}");
        let f = f.unwrap();
        assert_eq!(f.name, "Billing contact"); assert!(f.near.iter().any(|e| e.name == "Send invoices to")); assert!(f.near.iter().any(|e| e.role == "here"));
        sent.unwrap(); assert!(got.contains("test one") && got.contains("üñ 2"));
        assert!(before == super::super::clipboard_print(), "the clipboard is as it was");
        assert!(super::super::clipboard_handed_back());
        let c = open(&["secure"]);
        let (f, sent) = (field_here().unwrap(), paste(Some(super::super::Lent::Text("nope".into()))));
        let got = end(c); println!("{f:?} {sent:?} {got}");
        assert!(f.secure && f.near.is_empty() && f.before.is_empty()); assert!(sent.is_err()); assert!(got.contains("secret length: 0"));
        assert!(paste(Some(super::super::Lent::Text("nope".into()))).is_err(), "the window is gone");
    }
}
