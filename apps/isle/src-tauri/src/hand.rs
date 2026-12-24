//! Isle's own cursor: a see-through window over the display Isle is working on, in which a pointer glides, presses and
//! writes where Isle does. It is only a picture. The real clicks are made by `platform/control_*`, which call `go` first
//! and wait until the picture has arrived. The window exists only while Isle is at work, so it costs nothing otherwise.
#![cfg_attr(not(target_os = "macos"), allow(dead_code))]
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::SeqCst};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

const LABEL: &str = "hand";
/// After the work is done the cursor flies home; then the window goes.
const BYE: Duration = Duration::from_millis(900);

struct Hand { app: AppHandle, look: Value, frame: Frame, at: (f64, f64) }
/// A display, in the units clicks are made in: points on macOS, pixels elsewhere. `k` turns them into the page's own.
#[derive(Clone, Copy, PartialEq, Default, Debug)]
struct Frame { x: f64, y: f64, w: f64, h: f64, k: f64 }

static HAND: Mutex<Option<Hand>> = Mutex::new(None);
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
pub fn pace(d: f64) -> u64 { (190.0 + d * 0.26).clamp(200.0, 560.0) as u64 }

fn place(win: &WebviewWindow, f: &Frame) {
    if cfg!(target_os = "macos") {
        let _ = win.set_size(tauri::LogicalSize::new(f.w, f.h));
        let _ = win.set_position(tauri::LogicalPosition::new(f.x, f.y));
    } else {
        let _ = win.set_position(tauri::PhysicalPosition::new(f.x as i32, f.y as i32));
        let _ = win.set_size(tauri::PhysicalSize::new(f.w as u32, f.h as u32));
    }
}

fn tell(app: &AppHandle, v: Value) { let _ = app.emit_to(LABEL, "isle://hand", v); }

/// Isle starts working: its cursor comes out of the island. `look` is passed on to the page (colours, first words).
pub fn show(app: &AppHandle, look: Value) {
    if !crate::platform::SEES_THROUGH { return; }
    TURN.fetch_add(1, SeqCst);
    let Some(f) = app.primary_monitor().ok().flatten().and_then(|m| { let p = m.position(); let all = frames(app); all.iter().find(|f| { let d = if cfg!(target_os = "macos") { m.scale_factor() } else { 1.0 }; f.x == p.x as f64 / d && f.y == p.y as f64 / d }).copied().or(all.first().copied()) }) else { return };
    let home = (f.x + f.w / 2.0, f.y + 16.0 * f.k);
    *HAND.lock().unwrap_or_else(|e| e.into_inner()) = Some(Hand { app: app.clone(), look: look.clone(), frame: f, at: home });
    if let Some(win) = app.get_webview_window(LABEL) {
        place(&win, &f);
        return tell(app, json!({ "t": "show", "look": look }));
    }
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
    HAND.lock().unwrap_or_else(|e| e.into_inner()).as_ref().map_or(Value::Null, |h| h.look.clone())
}

/// What Isle is doing, in a few words beside the cursor.
pub fn say(text: &str) { if let Some(h) = HAND.lock().unwrap_or_else(|e| e.into_inner()).as_ref() { tell(&h.app, json!({ "t": "say", "text": text })); } }
pub fn on() -> bool { HAND.lock().unwrap_or_else(|e| e.into_inner()).is_some() }

/// Glide to a place on the desktop and wait until it has arrived. False when there is no cursor to show.
/// `ms`: a fixed time, for when the real pointer moves alongside; then it does not wait.
pub fn go(x: f64, y: f64, how: &str, ms: Option<u64>) -> bool {
    let (app, msg, wait) = {
        let mut g = HAND.lock().unwrap_or_else(|e| e.into_inner());
        let Some(h) = g.as_mut() else { return false };
        if !holds(&h.frame, x, y) {
            if let Some(f) = frames(&h.app).into_iter().find(|f| holds(f, x, y)) {
                if let Some(w) = h.app.get_webview_window(LABEL) { let a = h.app.clone(); let _ = a.run_on_main_thread(move || place(&w, &f)); }
                h.frame = f;
            }
        }
        let t = ms.unwrap_or_else(|| pace(((x - h.at.0).powi(2) + (y - h.at.1).powi(2)).sqrt() / h.frame.k));
        h.at = (x, y);
        let f = h.frame;
        (h.app.clone(), json!({ "t": "go", "x": (x - f.x) / f.k, "y": (y - f.y) / f.k, "ms": t, "how": how }), t)
    };
    // The first time, the page may still be loading.
    for _ in 0..60 { if READY.load(SeqCst) { break } std::thread::sleep(Duration::from_millis(20)); }
    tell(&app, msg);
    if ms.is_none() { std::thread::sleep(Duration::from_millis(wait + 20)); }
    true
}
/// Something that happens where the cursor already is: "press", "down", "up", "type", "scroll" or a key combination.
pub fn does(what: &str, detail: &str) { if let Some(h) = HAND.lock().unwrap_or_else(|e| e.into_inner()).as_ref() { tell(&h.app, json!({ "t": what, "text": detail })); } }

/// The work is over: the cursor flies back into the island and the window goes away.
pub fn rest() {
    let Some(h) = HAND.lock().unwrap_or_else(|e| e.into_inner()).take() else { return };
    let turn = TURN.fetch_add(1, SeqCst) + 1;
    tell(&h.app, json!({ "t": "rest" }));
    std::thread::spawn(move || {
        std::thread::sleep(BYE);
        if TURN.load(SeqCst) == turn { if let Some(w) = h.app.get_webview_window(LABEL) { let _ = w.destroy(); } READY.store(false, SeqCst); }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn short_ways_are_quick_and_long_ones_never_drag_on() {
        assert_eq!(pace(0.0), 200);
        assert!(pace(400.0) > pace(100.0));
        assert_eq!(pace(5000.0), 560);
    }
    #[test]
    fn a_point_belongs_to_one_display() {
        let (a, b) = (Frame { x: 0.0, y: 0.0, w: 1512.0, h: 982.0, k: 1.0 }, Frame { x: 1512.0, y: -200.0, w: 1920.0, h: 1080.0, k: 1.0 });
        assert!(holds(&a, 1511.0, 981.0) && !holds(&a, 1512.0, 5.0));
        assert!(holds(&b, 1512.0, -10.0) && !holds(&b, 10.0, 10.0));
    }
}
