//! The only place that knows which OS we are on (AGENTS.md platform rules). The UI asks for capabilities and data;
//! it never checks the OS name. Each OS file offers the same four functions.

use serde::{Deserialize, Serialize};

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Media {
    pub title: String,
    pub artist: String,
    pub album: Option<String>,
    pub playing: bool,
    pub position: f64,
    pub duration: f64,
    pub art: Option<String>,
    pub app: Option<String>,
    pub shuffle: Option<bool>,
    /// "off", "all" or "one".
    pub repeat: Option<&'static str>,
    pub loved: Option<bool>,
    pub url: Option<String>,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub enum MediaCommand {
    Playpause,
    Next,
    Prev,
    Shuffle,
    Repeat,
    Love,
    Seek(f64),
}

#[derive(Serialize, Clone, Copy, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Capabilities {
    pub hardware_notch: bool,
    pub haptics: bool,
    pub media: bool,
    pub blur: bool,
    /// No camera housing on this OS: the island hangs from the top edge and uses the middle itself.
    pub docked: bool,
    /// Can show the current lyric line in the empty left part of the taskbar (Windows).
    pub taskbar: bool,
    /// Can copy new screenshots to the clipboard by itself (macOS).
    pub screenshots: bool,
    /// Can read other apps' notifications and say which app uses the microphone or camera (Windows).
    pub notifications: bool,
    /// Where the UI's icon shapes come from: "symbols" (macOS), "font" (Windows' own icon font) or "own" (Isle's drawings).
    pub glyphs: &'static str,
    /// The OS layer says when the music or the microphone changes (`isle://media`, `isle://mic`), so the page need not keep asking.
    pub push: bool,
}

/// The hardware notch of the screen the window is on (logical points). `has: false` means draw a pill instead.
#[derive(Serialize, Clone, Copy, Debug, Default, PartialEq)]
pub struct Notch {
    pub has: bool,
    pub width: f64,
    pub height: f64,
}

/// Something about the computer changed (`isle://system`). The page has the same type in bridge.ts.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(tag = "kind", rename_all = "camelCase")]
#[allow(dead_code)] // so far only macOS tells
pub enum SystemEvent {
    Volume { level: u8, muted: bool, device: Option<String> },
    Brightness { level: u8 },
    /// `what`: plugged, unplugged, low, full, saver-on, saver-off.
    Power { what: &'static str, percent: u8 },
    /// `type`: headphones, speaker, display, other.
    Device { name: String, r#type: &'static str, on: bool, percent: Option<u8> },
}

/// `start` and `end`: Unix milliseconds. `join`: the video call link found in the event.
#[derive(Serialize, serde::Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CalEvent {
    pub id: String,
    pub title: String,
    pub start: i64,
    pub end: i64,
    pub all_day: bool,
    pub place: Option<String>,
    pub calendar: String,
    pub colour: String,
    pub join: Option<String>,
}

/// A screen the island can live on. `id` stays the same after a restart; `x`, `y`: its corner in the system's own points.
#[derive(Serialize, serde::Deserialize, Clone, Debug, PartialEq)]
pub struct Screen { pub id: String, pub name: String, pub main: bool, pub builtin: bool, #[serde(skip_serializing)] pub x: f64, #[serde(skip_serializing)] pub y: f64 }

pub mod keepawake;
pub mod shelf;
pub mod tidy;
pub mod voice_types;
#[cfg(target_os = "macos")]
mod ear_macos;
#[cfg_attr(target_os = "macos", path = "speech_macos.rs")]
#[cfg_attr(target_os = "windows", path = "speech_windows.rs")]
#[cfg_attr(all(unix, not(target_os = "macos")), path = "speech_linux.rs")]
pub mod speech;
#[cfg_attr(target_os = "macos", path = "control_macos.rs")]
#[cfg_attr(target_os = "windows", path = "control_windows.rs")]
#[cfg_attr(all(unix, not(target_os = "macos")), path = "control_linux.rs")]
pub mod control;

#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "macos")]
pub use macos::*;

#[cfg(target_os = "windows")]
mod windows;
#[cfg(target_os = "windows")]
pub use windows::*;

#[cfg(all(unix, not(target_os = "macos")))]
mod linux;
#[cfg(all(unix, not(target_os = "macos")))]
pub use linux::*;

#[derive(serde::Serialize)]
pub struct Volume {
    pub level: u8,
    pub muted: bool,
}

/// Which app is using the microphone or the camera right now (a readable name), read from the system's own usage record.
/// Never opens either device.
#[derive(serde::Serialize, Default, Debug)]
pub struct InUse {
    pub mic: Option<String>,
    pub camera: Option<String>,
}

/// One system notification, for the Notifications widget. `at`: Unix milliseconds.
#[derive(serde::Serialize, Debug)]
pub struct SysNotice {
    pub id: u32,
    pub app: String,
    pub title: String,
    pub text: String,
    pub at: i64,
}

/// Run a program with an argv array (no shell), return trimmed stdout when it exits 0.
pub(crate) fn run(program: &str, args: &[&str]) -> Option<String> {
    let mut cmd = std::process::Command::new(program);
    cmd.args(args);
    // A console program started by a windowed app opens a terminal on Windows unless told not to.
    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        std::os::windows::process::CommandExt::creation_flags(&mut cmd, CREATE_NO_WINDOW);
    }
    let out = cmd.output().ok()?;
    if !out.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

/// Files and folders in the usual places whose name has all these words. For systems without a search index to ask.
#[cfg(not(target_os = "macos"))]
pub(crate) fn walk_for(name: &str) -> Vec<std::path::PathBuf> {
    let want: Vec<String> = name.to_lowercase().split_whitespace().map(Into::into).collect();
    let Some(home) = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")).map(std::path::PathBuf::from) else { return vec![] };
    if want.is_empty() { return vec![]; }
    let until = std::time::Instant::now() + std::time::Duration::from_millis(1500);
    let mut next: std::collections::VecDeque<_> = ["Desktop", "Documents", "Downloads", "Pictures", "Videos", "Music"].iter().map(|d| home.join(d)).collect();
    let mut out = vec![];
    while let Some(dir) = next.pop_front() {
        if out.len() >= 200 || std::time::Instant::now() > until { break; }
        for e in std::fs::read_dir(&dir).into_iter().flatten().flatten() {
            let n = e.file_name().to_string_lossy().to_lowercase();
            if n.starts_with('.') || n == "node_modules" { continue; }
            if want.iter().all(|w| n.contains(w)) { out.push(e.path()); }
            if e.file_type().is_ok_and(|t| t.is_dir()) { next.push_back(e.path()); }
        }
    }
    out
}

/// Standard base64 (no external crate): used to hand cover art to the page as a data URL.
pub(crate) fn base64(bytes: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len() * 4 / 3 + 4);
    for c in bytes.chunks(3) {
        let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
        out.push(T[(n >> 18 & 63) as usize] as char);
        out.push(T[(n >> 12 & 63) as usize] as char);
        out.push(if c.len() > 1 { T[(n >> 6 & 63) as usize] as char } else { '=' });
        out.push(if c.len() > 2 { T[(n & 63) as usize] as char } else { '=' });
    }
    out
}

pub(crate) fn image_data_url(bytes: &[u8]) -> String {
    let mime = if bytes.starts_with(&[0x89, 0x50]) { "image/png" } else if bytes.starts_with(&[0x49, 0x49, 0x2A]) || bytes.starts_with(&[0x4D, 0x4D, 0x00]) { "image/tiff" } else { "image/jpeg" };
    format!("data:{mime};base64,{}", base64(bytes))
}

#[cfg(test)]
mod tests {
    use super::base64;
    #[test]
    fn base64_matches_the_standard() {
        assert_eq!(base64(b""), "");
        assert_eq!(base64(b"f"), "Zg==");
        assert_eq!(base64(b"fo"), "Zm8=");
        assert_eq!(base64(b"foo"), "Zm9v");
        assert_eq!(base64(b"hello!"), "aGVsbG8h");
    }
}

/// Positional file I/O (read or write at an offset without moving a shared cursor), the one call that differs by OS.
pub fn read_at(f: &std::fs::File, buf: &mut [u8], off: u64) -> std::io::Result<usize> {
    #[cfg(unix)]
    { std::os::unix::fs::FileExt::read_at(f, buf, off) }
    #[cfg(windows)]
    { std::os::windows::fs::FileExt::seek_read(f, buf, off) }
}
pub fn write_all_at(f: &std::fs::File, mut buf: &[u8], mut off: u64) -> std::io::Result<()> {
    while !buf.is_empty() {
        #[cfg(unix)]
        let n = std::os::unix::fs::FileExt::write_at(f, buf, off)?;
        #[cfg(windows)]
        let n = std::os::windows::fs::FileExt::seek_write(f, buf, off)?;
        if n == 0 { return Err(std::io::ErrorKind::WriteZero.into()); }
        buf = &buf[n..];
        off += n as u64;
    }
    Ok(())
}
pub fn read_exact_at(f: &std::fs::File, mut buf: &mut [u8], mut off: u64) -> std::io::Result<()> {
    while !buf.is_empty() {
        let n = read_at(f, buf, off)?;
        if n == 0 { return Err(std::io::ErrorKind::UnexpectedEof.into()); }
        let t = buf; buf = &mut t[n..]; off += n as u64;
    }
    Ok(())
}

/// Isle's own data folder (the hook's port and token live here). Per-OS paths stay in this file.
pub fn app_data_dir() -> std::path::PathBuf {
    use std::path::PathBuf;
    let env = |k: &str| std::env::var(k).map(PathBuf::from).unwrap_or_default();
    if cfg!(target_os = "windows") {
        env("APPDATA").join("Isle")
    } else if cfg!(target_os = "macos") {
        env("HOME").join("Library/Application Support/Isle")
    } else {
        std::env::var("XDG_DATA_HOME").map(PathBuf::from).unwrap_or_else(|_| env("HOME").join(".local/share")).join("isle")
    }
}

/// Free space in GB from `df -k` output (the last line's "Available" column, in KiB).
pub(crate) fn parse_df_free_gb(out: &str) -> Option<f64> {
    let line = out.lines().filter(|l| !l.trim().is_empty()).last()?;
    let cols: Vec<&str> = line.split_whitespace().collect();
    // "Filesystem 1024-blocks Used Available Capacity Mounted on": Available is the 4th column.
    let kb: f64 = cols.get(3)?.parse().ok()?;
    Some((kb / 1024.0 / 1024.0 * 10.0).round() / 10.0)
}

#[cfg(test)]
mod df_tests {
    use super::parse_df_free_gb;
    #[test]
    fn reads_available_column() {
        let out = "Filesystem 1024-blocks Used Available Capacity Mounted on\n/dev/disk3s1s1 488245288 20000000 104857600 17% /\n";
        assert_eq!(parse_df_free_gb(out), Some(100.0));
        assert_eq!(parse_df_free_gb(""), None);
        assert_eq!(parse_df_free_gb("garbage"), None);
    }
}

/// First pixel of an uncompressed BMP (24 or 32 bit) as "#rrggbb". Used to read one screen pixel from `screencapture`.
pub(crate) fn bmp_first_pixel_hex(b: &[u8]) -> Option<String> {
    if b.get(0..2)? != b"BM" {
        return None;
    }
    let off = u32::from_le_bytes(b.get(10..14)?.try_into().ok()?) as usize;
    let bpp = u16::from_le_bytes(b.get(28..30)?.try_into().ok()?);
    if bpp != 24 && bpp != 32 {
        return None;
    }
    let p = b.get(off..off + 3)?;
    Some(format!("#{:02x}{:02x}{:02x}", p[2], p[1], p[0]))
}

#[cfg(test)]
mod bmp_tests {
    use super::bmp_first_pixel_hex;
    #[test]
    fn reads_blue_green_red_order() {
        let mut b = vec![0u8; 54 + 4];
        b[0] = b'B'; b[1] = b'M';
        b[10] = 54; b[28] = 24;
        b[54] = 0x30; b[55] = 0x20; b[56] = 0x10; // B, G, R
        assert_eq!(bmp_first_pixel_hex(&b).as_deref(), Some("#102030"));
        assert_eq!(bmp_first_pixel_hex(b"nope"), None);
    }
}

/// Where a dragged file is, in the page's own measure. Only Windows reports it in the screen's dots.
pub fn drag_point(x: f64, y: f64, scale: f64) -> [f64; 2] { let k = if cfg!(target_os = "windows") { scale.max(0.5) } else { 1.0 }; [x / k, y / k] }

/// What goes on the clipboard for one paste.
#[cfg(not(target_os = "macos"))]
pub enum Lent { Text(String), #[allow(dead_code)] Png(Vec<u8>) }
#[cfg(not(target_os = "macos"))]
pub fn clipboard_handed_back() -> bool { false }
/// Without a way to give the clipboard back everything it held: one line is typed, more is copied and pasted.
#[cfg(not(target_os = "macos"))]
fn paste_simply(what: Option<Lent>, press: impl Fn() -> Result<(), String>, write: impl Fn(&str) -> Result<(), String>) -> Result<(), String> {
    match what {
        None => press(),
        Some(Lent::Png(_)) => Err("Pasting an older picture works on a Mac only".into()),
        Some(Lent::Text(t)) if !t.contains(['\n', '\r', '\t']) && t.chars().count() <= 2000 => write(&t),
        Some(Lent::Text(t)) => { arboard::Clipboard::new().and_then(|mut c| c.set_text(t)).map_err(|_| "The clipboard could not be used".to_string())?; press() }
    }
}
