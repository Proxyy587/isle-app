//! Linux. Media through `playerctl` (MPRIS over D-Bus) when installed. UNVERIFIED: never run on Linux yet.
//! Window: X11 dock hints and gtk-layer-shell for Wayland are Phase 1 follow-ups (docs/isle/architecture.md).
use super::{Notch, run, Capabilities, Media, MediaCommand};
use tauri::{AppHandle, WebviewWindow};

pub fn prepare_app(_app: &AppHandle) {}

pub fn configure_window(win: &WebviewWindow) {
    let _ = win.set_always_on_top(true);
    let _ = win.set_skip_taskbar(true);
}

/// Clicks do not pass through a window everywhere on Linux, so Isle's own cursor stays away.
pub const SEES_THROUGH: bool = false;
pub fn pointer_size() -> f64 { 1.0 }
pub fn show_quietly(win: &WebviewWindow) { let _ = win.show(); }
pub fn capabilities() -> Capabilities {
    Capabilities { hardware_notch: false, haptics: false, media: run("playerctl", &["--version"]).is_some(), blur: false, docked: true, taskbar: false, screenshots: false, notifications: false, glyphs: "own", push: false }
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
                if let Ok(mut c) = ART.lock() { if c.url == url { c.data = data; } }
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

pub fn media(_want_art: bool) -> Option<Media> {
    let out = run("playerctl", &["metadata", "--format", "{{title}}\n{{artist}}\n{{album}}\n{{status}}\n{{position}}\n{{mpris:length}}\n{{mpris:artUrl}}\n{{playerName}}\n{{shuffle}}\n{{loop}}\n{{xesam:url}}"])?;
    let l: Vec<&str> = out.lines().collect();
    if l.len() < 6 || l[0].is_empty() {
        return None;
    }
    let more = |i: usize| l.get(i).copied().unwrap_or("").trim(); // empty where the player does not offer it
    let micros = |s: &str| s.parse::<f64>().unwrap_or(0.0) / 1e6;
    Some(Media {
        title: l[0].into(),
        artist: l[1].into(),
        album: Some(l[2].into()),
        playing: l[3] == "Playing",
        position: micros(l[4]),
        duration: micros(l[5]),
        art: art_for(l.get(6).copied().unwrap_or("")),
        app: l.get(7).map(|s| s.to_string()),
        shuffle: match more(8).to_ascii_lowercase().as_str() { "true" | "on" => Some(true), "false" | "off" => Some(false), _ => None },
        repeat: match more(9) { "None" => Some("off"), "Playlist" => Some("all"), "Track" => Some("one"), _ => None },
        loved: None,
        url: Some(more(10)).filter(|u| u.starts_with("https://") || u.starts_with("http://")).map(|u| u.to_string()),
    })
}

pub fn media_command(c: MediaCommand) {
    let _ = match c {
        MediaCommand::Playpause => run("playerctl", &["play-pause"]),
        MediaCommand::Next => run("playerctl", &["next"]),
        MediaCommand::Prev => run("playerctl", &["previous"]),
        MediaCommand::Seek(s) => run("playerctl", &["position", &format!("{s}")]),
        MediaCommand::Shuffle => run("playerctl", &["shuffle", "Toggle"]),
        MediaCommand::Repeat => {
            let next = match run("playerctl", &["loop"]).as_deref() { Some("None") => "Playlist", Some("Playlist") => "Track", Some(_) => "None", None => return };
            run("playerctl", &["loop", next])
        }
        MediaCommand::Love => None, // MPRIS has no such thing
    };
}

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

pub fn pdf(_html: &str, _to: &std::path::Path) -> Result<(), String> { Err("Isle can make PDFs only on a Mac so far. Write it as a web page (.html) instead".into()) }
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
