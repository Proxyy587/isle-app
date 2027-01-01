//! Linux. Media is in media_linux.rs, tested against a pretend player in CI. The window is UNVERIFIED: never run by hand on Linux yet.
//! Window: X11 dock hints and gtk-layer-shell for Wayland are Phase 1 follow-ups (docs/isle/architecture.md).
use super::{Notch, run, Capabilities, Media, MediaCommand};
#[path = "media_linux.rs"] // beside this file, not in a folder of its own
mod media_linux;
use tauri::{AppHandle, WebviewWindow};

pub fn prepare_app(app: &AppHandle) { media_linux::watch(app); }

pub fn configure_window(win: &WebviewWindow) {
    let _ = win.set_always_on_top(true);
    let _ = win.set_skip_taskbar(true);
}

/// Clicks do not pass through a window everywhere on Linux, so Isle's own cursor stays away.
pub const SEES_THROUGH: bool = false;
pub fn pointer_size() -> f64 { 1.0 }
pub fn show_quietly(win: &WebviewWindow) { let _ = win.show(); }
pub fn capabilities() -> Capabilities {
    let media = media_linux::can();
    Capabilities { hardware_notch: false, haptics: false, media, blur: false, docked: true, taskbar: false, screenshots: false, notifications: false, glyphs: "own", push: media }
}

/// The cover the player names, fetched beside the answer and handed to the page once per picture; the next look picks it up.
struct Art { url: String, data: Option<String>, sent: bool }
static ART: std::sync::Mutex<Art> = std::sync::Mutex::new(Art { url: String::new(), data: None, sent: false });

fn art_for(url: &str) -> Option<String> {
    let mut c = ART.lock().ok()?;
    if c.url != url {
        *c = Art { url: url.into(), data: None, sent: false };
        let url = url.to_string();
        if !url.is_empty() {
            std::thread::spawn(move || {
                let data = fetch_art(&url);
                let got = data.is_some();
                if let Ok(mut c) = ART.lock() { if c.url == url { c.data = data; } }
                if got { media_linux::changed(); }
            });
        }
        return None;
    }
    if c.sent { return None; }
    let d = c.data.clone();
    c.sent = d.is_some();
    d
}

/// A picture from the player: a file it wrote, or a web address. Anything that is not a picture is left alone.
fn fetch_art(url: &str) -> Option<String> {
    const MOST: u64 = 8_000_000;
    let bytes = if let Some(p) = url.strip_prefix("file://") {
        let p = std::path::PathBuf::from(unescape(p)?);
        let m = std::fs::metadata(&p).ok()?;
        if !m.is_file() || m.len() > MOST { return None; }
        std::fs::read(p).ok()?
    } else if url.starts_with("https://") {
        let out = std::process::Command::new("curl").args(["-sfL", "--proto", "=https", "--proto-redir", "=https", "--max-time", "6", "--max-filesize", "8000000", "--", url]).output().ok()?;
        if !out.status.success() { return None; }
        out.stdout
    } else { return None };
    let picture = bytes.starts_with(&[0xFF, 0xD8, 0xFF]) || bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47]);
    picture.then(|| super::image_data_url(&bytes))
}

/// "%20" -> " ", as players write file addresses.
fn unescape(s: &str) -> Option<String> {
    let (b, mut out, mut i) = (s.as_bytes(), Vec::new(), 0);
    while i < b.len() {
        if b[i] == b'%' { out.push(u8::from_str_radix(s.get(i + 1..i + 3)?, 16).ok()?); i += 3; } else { out.push(b[i]); i += 1; }
    }
    String::from_utf8(out).ok()
}

pub fn media(_want_art: bool) -> Option<Media> { media_linux::media() }
pub fn media_command(c: MediaCommand) { media_linux::command(c) }

pub fn pointer_down() -> bool {
    false // UNVERIFIED stub: X11 button-state query not written yet, so file drops need the island to be open first
}

/// Not known here: the page goes by its window losing the keyboard instead (bridge.ts, onOutside).
pub fn presses() -> u32 {
    0
}

/// Only macOS tells us; elsewhere the pointer watch simply keeps its slow pace.
pub fn screen_off() -> bool {
    false
}

/// Every process id, from the names in /proc.
pub fn pids() -> Option<Vec<u32>> {
    Some(std::fs::read_dir("/proc").ok()?.flatten().filter_map(|e| e.file_name().to_str()?.parse().ok()).collect())
}

pub fn clipboard_change_token() -> Option<i64> {
    None // no cheap change counter: the watcher compares text instead
}

/// Images on the clipboard are read on macOS only for now.
pub fn clipboard_png() -> Option<Vec<u8>> {
    None
}

pub fn clipboard_is_shot() -> bool {
    false
}

pub fn clipboard_is_private() -> bool {
    false
}

pub fn reveal(path: &str) {
    let dir = std::path::Path::new(path).parent().map(|p| p.to_string_lossy().to_string()).unwrap_or_else(|| path.to_string());
    let _ = run("xdg-open", &[&dir]);
}

pub fn pdf(html: &str, to: &std::path::Path) -> Result<(), String> { super::tidy::browser_pdf(html, to) }
pub fn trash(p: &std::path::Path) -> Result<(), String> { run("gio", &["trash", "--", &p.to_string_lossy()]).map(|_| ()).ok_or_else(|| "It could not be put in the Trash".into()) }
pub fn find_files(name: &str) -> Vec<std::path::PathBuf> { super::walk_for(name) }
pub fn document_text(p: &std::path::Path) -> Option<String> { if p.extension().is_some_and(|e| e.eq_ignore_ascii_case("pdf")) { run("pdftotext", &["-layout", &p.to_string_lossy(), "-"]) } else { None }.filter(|s| !s.is_empty()) }

pub fn open_path(path: &str) {
    let _ = run("xdg-open", &[path]);
}

pub fn notch_main(_win: &WebviewWindow) -> Option<Notch> {
    Some(Notch::default())
}

/// No trackpad haptics here; the UI draws its visual stand-ins (pulse, squash) instead.
pub fn haptic(_kind: &str) {}

/// No audio tap here yet: the page animates the bars from the play state.
/// Mic-in-use detection is macOS only for now.
pub fn mic_active() -> bool {
    false
}

/// Not known here yet.
pub fn on_call() -> bool { false }

pub fn beat_listen(_app: &AppHandle, _player: Option<&str>) -> bool {
    false
}

/// No native blur here; the page draws a translucent surface instead.
pub fn glass_main(_win: &WebviewWindow, _rect: Option<(f64, f64, f64, f64)>, _radius: f64, _round_top: bool, _stage_h: f64) {}

/// No global shortcuts here. X11 needs key grabs whose errors end the whole program unless GTK's own error handling is
/// replaced, and Wayland only offers them through a D-Bus portal: both need a library Isle does not have. The tray's Toggle and
/// Talk items do the same things.
pub fn register_hotkey(_app: &AppHandle) {}

/// Smart paste comes from a shortcut of the desktop: `isle --isle-voice paste`.
pub fn paste_hotkeys(_app: &AppHandle, _on: bool, _pick: bool) {}

/// Escape as a global key while voice is listening: macOS and Windows only.
pub fn escape_hotkey(_app: &AppHandle, _on: bool) {}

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

/// System volume is macOS only for now; the Tools page hides the control when this is None.
pub fn volume() -> Option<super::Volume> {
    None
}

pub fn set_volume(_level: u8, _muted: bool) {}

/// Free space on the system drive in GB, when the OS tool can say.
pub fn disk_free_gb() -> Option<f64> {
    run("df", &["-k", "/"]).and_then(|o| super::parse_df_free_gb(&o))
}

/// Picking a screen pixel is macOS only for now; the UI falls back to typing a colour.
pub fn pick_colour() -> Option<String> {
    None
}

/// Only macOS hands out its symbols as pictures.
pub fn symbols(_names: &[String]) -> std::collections::HashMap<String, String> {
    Default::default()
}

/// The calendar is macOS only for now.
pub fn calendar(_ask: bool) -> Option<Vec<super::CalEvent>> { None }
pub fn calendar_add(_title: &str, _start: i64, _end: i64) -> Option<&'static str> { None }
/// Shortcuts are an app of macOS.
pub fn shortcuts() -> Vec<String> { Vec::new() }
pub fn run_shortcut(_name: &str) -> Result<(), String> { Err("Shortcuts are only on a Mac".into()) }

/// Nothing beyond what the window library already says about the screens (lib.rs).
pub fn screens() -> Vec<super::Screen> { vec![] }
/// Hiding while an app fills the screen is macOS only for now.
pub fn covered(_screen: [f64; 4]) -> bool { false }

/// The desktop's window for choosing files: GNOME's, else KDE's.
pub fn choose_files() -> Vec<String> {
    let list = run("zenity", &["--file-selection", "--multiple", "--separator=\n", "--title=Choose files to send"])
        .or_else(|| run("kdialog", &["--getopenfilename", ".", "--multiple", "--separate-output", "--title", "Choose files to send"]));
    list.unwrap_or_default().lines().filter(|l| l.starts_with('/')).map(String::from).collect()
}
