//! Isle's own pointer: a see-through window over the display Isle is working on, in which a pointer glides, presses and
//! writes where Isle does. It is only a picture. The real clicks are made by `platform/control_*`, which call `go` first
//! and wait until the picture has arrived. The window exists only while Isle is at work, so it costs nothing otherwise.
//! Every helper (`seat.rs`) has a pointer of its own in it. It is also the sheet Isle draws on: rings, arrows and notes stay
//! there after the pointer has gone, until they are wiped.
#![cfg_attr(not(target_os = "macos"), allow(dead_code))]
use crate::seat;
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::SeqCst};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

const LABEL: &str = "hand";
/// After the work is done the cursor flies home; then the window goes.
const BYE: Duration = Duration::from_millis(900);

struct Hand { app: AppHandle, look: Value, at: (f64, f64), aim: Option<(f64, f64, f64, f64)> }
/// A display, in the units clicks are made in: points on macOS, pixels elsewhere. `k` turns them into the page's own.
#[derive(Clone, Copy, PartialEq, Default, Debug)]
struct Frame { x: f64, y: f64, w: f64, h: f64, k: f64 }

/// The pointers that are out, by seat, and the display their window is on.
struct Hands { all: BTreeMap<u32, Hand>, frame: Frame, /** What is drawn on it. */ ink: Vec<Value> }
static HANDS: Mutex<Hands> = Mutex::new(Hands { all: BTreeMap::new(), ink: Vec::new(), frame: Frame { x: 0.0, y: 0.0, w: 0.0, h: 0.0, k: 1.0 } });
fn hands() -> std::sync::MutexGuard<'static, Hands> { HANDS.lock().unwrap_or_else(|e| e.into_inner()) }
static APP: std::sync::OnceLock<AppHandle> = std::sync::OnceLock::new();
pub fn know(app: &AppHandle) { let _ = APP.set(app.clone()); }
/// The part of the main display that is free for windows: x, y, width and height, in the units clicks are made in.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn free() -> Option<(f64, f64, f64, f64)> {
    let m = APP.get()?.primary_monitor().ok().flatten()?;
    let (a, d) = (m.work_area(), if cfg!(target_os = "macos") { m.scale_factor() } else { 1.0 });
    Some((a.position.x as f64 / d, a.position.y as f64 / d, a.size.width as f64 / d, a.size.height as f64 / d))
}
/// The same for the display that holds this point, or the main one.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn free_at(x: f64, y: f64) -> Option<(f64, f64, f64, f64)> {
    let app = APP.get()?;
    app.available_monitors().ok()?.iter().find_map(|m| {
        let d = if cfg!(target_os = "macos") { m.scale_factor() } else { 1.0 };
        let (p, s, a) = (m.position(), m.size(), m.work_area());
        let f = Frame { x: p.x as f64 / d, y: p.y as f64 / d, w: s.width as f64 / d, h: s.height as f64 / d, k: 1.0 };
        holds(&f, x, y).then(|| (a.position.x as f64 / d, a.position.y as f64 / d, a.size.width as f64 / d, a.size.height as f64 / d))
    }).or_else(free)
}
/// Fast mode: shorter ways and shorter pauses. Also counts while no pointer is shown.
static BRISK: AtomicBool = AtomicBool::new(false);
pub fn set_brisk(on: bool) { BRISK.store(on, SeqCst); }
pub fn brisk() -> bool { BRISK.load(SeqCst) }
/// Only things with a clear outline: a line around half a window would say nothing.
/// The thing it goes to next, as x, y, width and height on the desktop: the page draws a thin line around it.
pub fn aim(x: f64, y: f64, w: f64, h: f64) { if (6.0..=720.0).contains(&w) && (6.0..=260.0).contains(&h) { if let Some(me) = hands().all.get_mut(&seat::now()) { me.aim = Some((x, y, w, h)); } } }
/// The page has said that it listens.
static READY: AtomicBool = AtomicBool::new(false);
/// Goes up with every start and end, so a late goodbye never closes a window that is in use again.
static TURN: AtomicU64 = AtomicU64::new(0);

/// Only macOS counts in points; the others count the display's own pixels.
fn frames(app: &AppHandle) -> Vec<Frame> {
    app.available_monitors().unwrap_or_default().iter().map(|m| {
        let (p, s, k) = (m.position(), m.size(), m.scale_factor());
        let d = if cfg!(target_os = "macos") { k } else { 1.0 };
        Frame { x: p.x as f64 / d, y: p.y as f64 / d, w: s.width as f64 / d, h: s.height as f64 / d, k: if cfg!(target_os = "macos") { 1.0 } else { k } }
    }).collect()
}
fn holds(f: &Frame, x: f64, y: f64) -> bool { x >= f.x && y >= f.y && x < f.x + f.w && y < f.y + f.h }
/// How long the glide takes: quick for short ways, never slow enough to wait for.
pub fn pace(d: f64, brisk: bool) -> u64 { if brisk { (70.0 + d * 0.11).clamp(80.0, 210.0) as u64 } else { (170.0 + d * 0.24).clamp(180.0, 480.0) as u64 } }

fn place(win: &WebviewWindow, f: &Frame) {
    if cfg!(target_os = "macos") {
        let _ = win.set_size(tauri::LogicalSize::new(f.w, f.h));
        let _ = win.set_position(tauri::LogicalPosition::new(f.x, f.y));
    } else {
        let _ = win.set_position(tauri::PhysicalPosition::new(f.x as i32, f.y as i32));
        let _ = win.set_size(tauri::PhysicalSize::new(f.w as u32, f.h as u32));
    }
}

fn tell(app: &AppHandle, mut v: Value) { v["id"] = json!(seat::now()); let _ = app.emit_to(LABEL, "isle://hand", v); }

/// Isle starts working: its cursor comes out of the island. `look` is passed on to the page (colours, first words).
pub fn show(app: &AppHandle, mut look: Value) {
    if !crate::platform::SEES_THROUGH { return; }
    look["size"] = json!(crate::platform::pointer_size());
    TURN.fetch_add(1, SeqCst);
    let Some(f) = app.primary_monitor().ok().flatten().and_then(|m| { let p = m.position(); let all = frames(app); all.iter().find(|f| { let d = if cfg!(target_os = "macos") { m.scale_factor() } else { 1.0 }; f.x == p.x as f64 / d && f.y == p.y as f64 / d }).copied().or(all.first().copied()) }) else { return };
    let home = (f.x + f.w / 2.0, f.y + 16.0 * f.k);
    let first = {
        let mut h = hands();
        let others = h.all.keys().any(|s| *s != seat::now()) || !h.ink.is_empty();
        if !others { h.frame = f; }
        h.all.insert(seat::now(), Hand { app: app.clone(), look: look.clone(), at: home, aim: None });
        !others
    };
    if let Some(win) = app.get_webview_window(LABEL) {
        if first { place(&win, &f); }
        return tell(app, json!({ "t": "show", "look": look }));
    }
    // Another one is just making the window; its page asks for all that are out once it is there.
    if !first && !READY.load(SeqCst) { return; }
    open(app, f);
}

fn open(app: &AppHandle, f: Frame) {
    READY.store(false, SeqCst);
    let mut b = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("index.html?view=hand".into()))
        .title("Isle cursor").decorations(false).transparent(true).shadow(false).resizable(false).always_on_top(true)
        .skip_taskbar(true).focused(false).visible(false).visible_on_all_workspaces(true).inner_size(f.w / f.k, f.h / f.k);
    #[cfg(windows)]
    { b = b.additional_browser_args(crate::platform::BROWSER_ARGS); }
    #[cfg(not(windows))]
    { b = b.focusable(false); }
    let Ok(win) = b.build() else { return };
    let _ = win.set_ignore_cursor_events(true);
    let app = app.clone();
    let _ = app.clone().run_on_main_thread(move || {
        crate::platform::configure_window(&win);
        place(&win, &f);
        // `show` would make Isle the active app and take the keys away from the one it works in.
        crate::platform::show_quietly(&win);
    });
}

/// The page has loaded.
#[tauri::command]
pub fn hand_ready() -> Value {
    READY.store(true, SeqCst);
    let h = hands();
    json!({ "out": h.all.iter().map(|(id, h)| json!({ "id": id, "look": h.look })).collect::<Vec<_>>(), "ink": h.ink })
}

/// A mark in desktop units: a kind, four numbers (x, y, width, height, or two points for a line or an arrow) and words.
pub struct Mark { pub kind: String, pub at: [f64; 4], pub text: String, pub colour: String }
/// Goes up with every drawing, so only the newest one is watched.
static INK: AtomicU64 = AtomicU64::new(0);
/// A drawing nobody wiped goes by itself.
const DRIES: Duration = Duration::from_secs(90);

/// Draws on the screen, over whatever is there. It is only a picture: clicks go through it. `add`: keep what is drawn already.
pub fn draw(app: &AppHandle, marks: Vec<Mark>, add: bool) -> Result<(), String> {
    if !crate::platform::SEES_THROUGH { return Err("Drawing on the screen does not work on this system yet".into()); }
    let m = marks.first().ok_or("Nothing to draw")?;
    let line = |k: &str| matches!(k, "arrow" | "line");
    let mid = if line(&m.kind) { ((m.at[0] + m.at[2]) / 2.0, (m.at[1] + m.at[3]) / 2.0) } else { (m.at[0] + m.at[2] / 2.0, m.at[1] + m.at[3] / 2.0) };
    let f = frames(app).into_iter().find(|f| holds(f, mid.0, mid.1)).ok_or("That is not on a screen")?;
    let me = INK.fetch_add(1, SeqCst) + 1;
    TURN.fetch_add(1, SeqCst); // a window that was about to go stays
    let ink: Vec<Value> = marks.iter().map(|m| {
        let p = |x: f64, y: f64| ((x - f.x) / f.k, (y - f.y) / f.k);
        let (a, b) = (p(m.at[0], m.at[1]), if line(&m.kind) { p(m.at[2], m.at[3]) } else { (m.at[2] / f.k, m.at[3] / f.k) });
        json!({ "kind": m.kind, "at": [a.0, a.1, b.0, b.1], "text": m.text, "colour": m.colour })
    }).collect();
    let add = {
        let mut h = hands();
        let add = add && h.frame == f && !h.ink.is_empty();
        if h.frame != f && h.all.keys().any(|s| *s != 0) { return Err("Helpers are at work on the other display".into()); }
        h.frame = f;
        if !add { h.ink.clear(); }
        h.ink.extend(ink.iter().cloned());
        add
    };
    match app.get_webview_window(LABEL) {
        Some(win) => { place(&win, &f); let _ = app.emit_to(LABEL, "isle://hand", json!({ "t": "ink", "marks": ink, "add": add })); }
        None => open(app, f),
    }
    // It is about what is there now: when that has scrolled away or another app is in front, it goes.
    std::thread::spawn(move || {
        let (from, front) = (std::time::Instant::now(), crate::platform::control::front_app());
        loop {
            std::thread::sleep(Duration::from_millis(250));
            if INK.load(SeqCst) != me { return; }
            let gone = crate::platform::control::scrolled() < from.elapsed().as_secs_f64().min(0.4) || from.elapsed() > DRIES || (from.elapsed().as_millis() > 1200 && crate::platform::control::front_app() != front);
            if gone { return wipe(); }
        }
    });
    Ok(())
}
/// Takes the drawing off the screen.
pub fn wipe() {
    INK.fetch_add(1, SeqCst);
    let alone = { let mut h = hands(); if h.ink.is_empty() { return; } h.ink.clear(); h.all.is_empty() };
    let Some(app) = APP.get() else { return };
    let _ = app.emit_to(LABEL, "isle://hand", json!({ "t": "wipe" }));
    if alone { leave(app.clone(), Duration::from_millis(420)); }
}
/// The window goes when nothing has used it in the meantime.
fn leave(app: AppHandle, after: Duration) {
    let turn = TURN.fetch_add(1, SeqCst) + 1;
    std::thread::spawn(move || {
        std::thread::sleep(after);
        if TURN.load(SeqCst) == turn { if let Some(w) = app.get_webview_window(LABEL) { let _ = w.destroy(); } READY.store(false, SeqCst); }
    });
}

/// What Isle is doing, in a few words beside the cursor. `stay`: it shows the person something, so the words and the line around it wait for them.
pub fn say(text: &str, stay: bool) { if let Some(h) = hands().all.get(&seat::now()) { tell(&h.app, json!({ "t": "say", "text": text, "stay": stay })); } }
/// Goes up with every way the cursor goes. Something slow looks at it to see whether it is still the last to have asked.
static WAYS: AtomicU64 = AtomicU64::new(0);
pub fn ways() -> u64 { WAYS.load(SeqCst) }
pub fn on() -> bool { hands().all.contains_key(&seat::now()) }

/// Glide to a place on the desktop and wait until it has arrived. False when there is no cursor to show.
/// `ms`: a fixed time, for when the real pointer moves alongside; then it does not wait.
pub fn go(x: f64, y: f64, how: &str, ms: Option<u64>) -> bool {
    WAYS.fetch_add(1, SeqCst);
    let mut moved = false;
    let (app, msg, wait, ring) = {
        let mut g = hands();
        let (alone, mut f) = (g.all.len() == 1, g.frame);
        let Some(h) = g.all.get_mut(&seat::now()) else { return false };
        let target = h.aim.take();
        if !holds(&f, x, y) {
            // The window goes along to another display, but not while others are at work on this one.
            if !alone { return false; }
            if let Some(n) = frames(&h.app).into_iter().find(|f| holds(f, x, y)) {
                if let Some(w) = h.app.get_webview_window(LABEL) { let a = h.app.clone(); let _ = a.run_on_main_thread(move || place(&w, &n)); }
                f = n;
                moved = true;
            }
        }
        let t = ms.unwrap_or_else(|| pace(((x - h.at.0).powi(2) + (y - h.at.1).powi(2)).sqrt() / f.k, brisk()));
        h.at = (x, y);
        let out = (h.app.clone(), json!({ "t": "go", "x": (x - f.x) / f.k, "y": (y - f.y) / f.k, "ms": t, "how": how }), t, target.map(|r| json!({ "t": "aim", "x": (r.0 - f.x) / f.k, "y": (r.1 - f.y) / f.k, "w": r.2 / f.k, "h": r.3 / f.k })));
        g.frame = f;
        out
    };
    if moved { wipe(); }
    // The first time, the page may still be loading.
    for _ in 0..60 { if READY.load(SeqCst) { break } std::thread::sleep(Duration::from_millis(20)); }
    if let Some(r) = ring { tell(&app, r); }
    tell(&app, msg);
    if ms.is_none() { std::thread::sleep(Duration::from_millis(wait + if brisk() { 8 } else { 20 })); }
    true
}
/// Something that happens where the cursor already is: "press", "down", "up", "type", "scroll" or a key combination.
pub fn does(what: &str, detail: &str) { if let Some(h) = hands().all.get(&seat::now()) { tell(&h.app, json!({ "t": what, "text": detail })); } }

/// The work is over: the cursor flies back into the island and the window goes away.
pub fn rest() {
    let (h, last) = { let mut g = hands(); let Some(h) = g.all.remove(&seat::now()) else { return }; (h, g.all.is_empty() && g.ink.is_empty()) };
    tell(&h.app, json!({ "t": "rest" }));
    if last { leave(h.app, BYE); }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn short_ways_are_quick_and_long_ones_never_drag_on() {
        assert_eq!(pace(0.0, false), 180);
        assert!(pace(400.0, false) > pace(100.0, false));
        assert_eq!(pace(5000.0, false), 480);
        assert!(pace(5000.0, true) <= 210 && pace(0.0, true) >= 80);
    }
    #[test]
    fn a_point_belongs_to_one_display() {
        let (a, b) = (Frame { x: 0.0, y: 0.0, w: 1512.0, h: 982.0, k: 1.0 }, Frame { x: 1512.0, y: -200.0, w: 1920.0, h: 1080.0, k: 1.0 });
        assert!(holds(&a, 1511.0, 981.0) && !holds(&a, 1512.0, 5.0));
        assert!(holds(&b, 1512.0, -10.0) && !holds(&b, 10.0, 10.0));
    }
}
