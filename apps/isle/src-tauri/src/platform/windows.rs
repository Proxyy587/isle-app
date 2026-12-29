//! Windows. Window: tool window, topmost, not in the taskbar.
//! Media: read from the System Media Transport Controls (SMTC), so Spotify, browsers and the Media app all show up.
use super::{Notch, Capabilities, Media, MediaCommand};
use tauri::{AppHandle, WebviewWindow};

pub fn prepare_app(_app: &AppHandle) {}

pub fn configure_window(win: &WebviewWindow) {
    let _ = win.set_always_on_top(true);
    let _ = win.set_skip_taskbar(true);
}

/// A window may be see-through and let clicks pass: Isle's own cursor can be shown.
pub const SEES_THROUGH: bool = true;
/// How much bigger than usual the person has made their pointer (Accessibility, Mouse pointer): 1 to 4.
pub fn pointer_size() -> f64 {
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD};
    let (mut v, mut n) = (32u32, 4u32);
    let _ = unsafe { RegGetValueW(HKEY_CURRENT_USER, windows::core::w!("Control Panel\\Cursors"), windows::core::w!("CursorBaseSize"), RRF_RT_REG_DWORD, None, Some(&mut v as *mut u32 as *mut _), Some(&mut n)) };
    (v as f64 / 32.0).clamp(1.0, 4.0)
}
/// Puts a window on the screen without making Isle the active app.
pub fn show_quietly(win: &WebviewWindow) {
    use windows::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_SHOWNOACTIVATE};
    if let Ok(h) = win.hwnd() { let _ = unsafe { ShowWindow(windows::Win32::Foundation::HWND(h.0 as _), SW_SHOWNOACTIVATE) }; }
}
pub fn capabilities() -> Capabilities {
    Capabilities { hardware_notch: false, haptics: false, media: true, blur: false, docked: true, taskbar: true, screenshots: false, notifications: true, glyphs: "font", push: false }
}

// ---- Lyrics on the taskbar: a small click-through window over the empty left part of the taskbar ----
/// Logical size and left offset of that strip. The offset clears the weather/widgets button; the width stops before the centred icons.
const TB_W: f64 = 300.0;
const TB_X: f64 = 150.0;

/// Must equal "additionalBrowserArgs" in tauri.conf.json: WebView2 refuses a second window with other arguments. They stop
/// Chromium from freezing the page's timers when it believes the window is covered (the taskbar does that to the strip).
pub const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,CalculateNativeWinOcclusion --autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows";

use std::sync::atomic::{AtomicBool, Ordering};
static STRIP_ON: AtomicBool = AtomicBool::new(false);
static STRIP_RUNNING: AtomicBool = AtomicBool::new(false);

/// Where the strip belongs (physical x, y, w, h). None when the taskbar is not along the bottom or is auto-hidden.
fn strip_rect(app: &AppHandle) -> Option<((i32, i32, i32, i32), (i32, i32, i32, i32))> {
    let mon = app.primary_monitor().ok()??;
    let (s, mp, ms, wa) = (mon.scale_factor(), mon.position(), mon.size(), mon.work_area());
    let screen = (mp.x, mp.y, mp.x + ms.width as i32, mp.y + ms.height as i32);
    let work_bottom = wa.position.y + wa.size.height as i32;
    let bar_h = screen.3 - work_bottom;
    if bar_h < 8 || wa.position.y > mp.y + 8 {
        return None;
    }
    Some(((mp.x + (TB_X * s) as i32, work_bottom, (TB_W * s) as i32, bar_h), screen))
}

/// A video, game or presentation fills the primary screen: the taskbar is out of sight, so the strip must be too.
fn fullscreen_app(screen: (i32, i32, i32, i32)) -> bool {
    use windows::Win32::Foundation::RECT;
    use windows::Win32::UI::WindowsAndMessaging::{GetClassNameW, GetForegroundWindow, GetWindowRect};
    unsafe {
        let fg = GetForegroundWindow();
        let mut r = RECT::default();
        if fg.is_invalid() || GetWindowRect(fg, &mut r).is_err() {
            return false;
        }
        if r.left > screen.0 || r.top > screen.1 || r.right < screen.2 || r.bottom < screen.3 {
            return false;
        }
        let mut name = [0u16; 64];
        let n = GetClassNameW(fg, &mut name).max(0) as usize;
        // The desktop, and Start / Search / Task View, cover the screen too but leave the taskbar visible.
        !matches!(String::from_utf16_lossy(&name[..n]).as_str(), "Progman" | "WorkerW" | "Windows.UI.Core.CoreWindow" | "XamlExplorerHostIslandWindow")
    }
}

/// Put the strip in place and above the taskbar. The taskbar raises itself over other topmost windows when it is used, and
/// the window library's "always on top" is a no-op once set, so the real z-order is checked and corrected here.
fn keep_strip_up(hwnd: windows::Win32::Foundation::HWND, at: (i32, i32, i32, i32)) {
    use windows::core::w;
    use windows::Win32::Foundation::RECT;
    use windows::Win32::UI::WindowsAndMessaging::{FindWindowW, GetWindow, GetWindowRect, IsWindowVisible, SetWindowPos, GW_HWNDPREV, HWND_TOPMOST, SWP_NOACTIVATE, SWP_SHOWWINDOW};
    unsafe {
        let mut r = RECT::default();
        let placed = GetWindowRect(hwnd, &mut r).is_ok() && (r.left, r.top, r.right - r.left, r.bottom - r.top) == at;
        let mut covered = false;
        if let Ok(bar) = FindWindowW(w!("Shell_TrayWnd"), None) {
            let mut h = hwnd;
            for _ in 0..1000 {
                match GetWindow(h, GW_HWNDPREV) {
                    Ok(p) if !p.is_invalid() => h = p,
                    _ => break,
                }
                if h == bar {
                    covered = true;
                    break;
                }
            }
        }
        if !placed || covered || !IsWindowVisible(hwnd).as_bool() {
            let _ = SetWindowPos(hwnd, Some(HWND_TOPMOST), at.0, at.1, at.2, at.3, SWP_NOACTIVATE | SWP_SHOWWINDOW);
        }
    }
}

fn build_strip(app: &AppHandle) -> Option<WebviewWindow> {
    use tauri::{WebviewUrl, WebviewWindowBuilder};
    let win = WebviewWindowBuilder::new(app, "taskbar", WebviewUrl::App("index.html?view=taskbar".into()))
        .title("Isle lyrics")
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        .visible(false)
        .additional_browser_args(BROWSER_ARGS)
        .inner_size(TB_W, 40.0)
        .build()
        .ok()?;
    let _ = win.set_ignore_cursor_events(true);
    Some(win)
}

/// Show or hide the lyrics strip. One thread owns the window for as long as the setting is on: it builds it, rebuilds it if
/// it ever goes away, and keeps it above the taskbar.
pub fn taskbar_lyrics(app: &AppHandle, on: bool) -> bool {
    STRIP_ON.store(on, Ordering::SeqCst);
    if on && !STRIP_RUNNING.swap(true, Ordering::SeqCst) {
        let app = app.clone();
        std::thread::spawn(move || loop {
            run_strip(&app);
            STRIP_RUNNING.store(false, Ordering::SeqCst);
            // Switched on again while we were closing: carry on, unless a new thread already took over.
            if !STRIP_ON.load(Ordering::SeqCst) || STRIP_RUNNING.swap(true, Ordering::SeqCst) {
                break;
            }
        });
    }
    on
}

fn run_strip(app: &AppHandle) {
    use std::time::Duration;
    use tauri::Manager;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_HIDE};
    while STRIP_ON.load(Ordering::SeqCst) {
        let Some(win) = app.get_webview_window("taskbar").or_else(|| build_strip(app)) else {
            std::thread::sleep(Duration::from_secs(2));
            continue;
        };
        if let Ok(h) = win.hwnd() {
            let hwnd = HWND(h.0 as _);
            match strip_rect(app) {
                Some((at, screen)) if !fullscreen_app(screen) => keep_strip_up(hwnd, at),
                _ => { let _ = unsafe { ShowWindow(hwnd, SW_HIDE) }; }
            }
        }
        std::thread::sleep(Duration::from_millis(150));
    }
    if let Some(win) = app.get_webview_window("taskbar") {
        let _ = win.destroy();
        for _ in 0..100 {
            if app.get_webview_window("taskbar").is_none() {
                break;
            }
            std::thread::sleep(Duration::from_millis(20));
        }
    }
}

// ---- Media: System Media Transport Controls (what Spotify, browsers, the Media app and most players publish) ----
use std::sync::Mutex;
use windows::Media::Control::{GlobalSystemMediaTransportControlsSession as Session, GlobalSystemMediaTransportControlsSessionManager as Manager, GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status};
use windows::Storage::Streams::{Buffer, InputStreamOptions};

/// Cover art is read once per track and handed to the page once (the page keeps it), so polling stays cheap.
struct ArtCache { key: String, art: Option<String>, sent: bool, tries: u8 }
static ART: Mutex<ArtCache> = Mutex::new(ArtCache { key: String::new(), art: None, sent: false, tries: 0 });

/// Wait for a WinRT call, but never for ever: a player that hangs or quits mid-call must not block music for good.
macro_rules! wait {
    ($op:expr) => {{
        let op = $op;
        let until = std::time::Instant::now() + std::time::Duration::from_secs(3);
        while op.Status()?.0 == 0 {
            if std::time::Instant::now() > until {
                let _ = op.Cancel();
                return Err(windows::core::Error::from_hresult(windows::core::HRESULT(0x800705B4u32 as i32))); // ERROR_TIMEOUT
            }
            std::thread::sleep(std::time::Duration::from_millis(3));
        }
        op.GetResults()
    }};
}

fn winrt_ready() {
    use windows::Win32::System::WinRT::{RoInitialize, RO_INIT_MULTITHREADED};
    // Ignore the result: "already initialised" is fine, and a thread that is already in another apartment still works.
    let _ = unsafe { RoInitialize(RO_INIT_MULTITHREADED) };
}

/// The session to show: one that is playing wins, otherwise the system's current one.
fn pick_session(mgr: &Manager) -> Option<Session> {
    if let Ok(list) = mgr.GetSessions() {
        for s in list {
            if s.GetPlaybackInfo().and_then(|i| i.PlaybackStatus()).map(|st| st == Status::Playing).unwrap_or(false) {
                return Some(s);
            }
        }
    }
    mgr.GetCurrentSession().ok()
}

fn read_thumbnail(props: &windows::Media::Control::GlobalSystemMediaTransportControlsSessionMediaProperties) -> windows::core::Result<Option<String>> {
    let stream = wait!(props.Thumbnail()?.OpenReadAsync()?)?;
    let size = stream.Size()? as u32;
    if size == 0 || size > 6 * 1024 * 1024 {
        return Ok(None);
    }
    let buf = Buffer::Create(size)?;
    let buf = wait!(stream.ReadAsync(&buf, size, InputStreamOptions::None)?)?;
    let n = buf.Length()? as usize;
    // Buffer bytes through the DataReader-free path: IBuffer is also a byte array via the IBufferByteAccess interface.
    use windows::core::Interface;
    use windows::Win32::System::WinRT::IBufferByteAccess;
    let access: IBufferByteAccess = buf.cast()?;
    let ptr = unsafe { access.Buffer()? };
    let bytes = unsafe { std::slice::from_raw_parts(ptr, n) };
    Ok(Some(super::image_data_url(bytes)))
}

/// 100 ns ticks since 1601 (what SMTC timestamps use), for "now".
fn now_ticks() -> i64 {
    let unix = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos() / 100).unwrap_or(0) as i64;
    unix + 116_444_736_000_000_000
}

fn read_media(want_art: bool) -> windows::core::Result<Option<Media>> {
    winrt_ready();
    let mgr = wait!(Manager::RequestAsync()?)?;
    let Some(s) = pick_session(&mgr) else { return Ok(None) };
    let props = wait!(s.TryGetMediaPropertiesAsync()?)?;
    let title = props.Title()?.to_string();
    let artist = props.Artist()?.to_string();
    if title.is_empty() && artist.is_empty() {
        return Ok(None);
    }
    let album = props.AlbumTitle().map(|a| a.to_string()).ok().filter(|a| !a.is_empty());
    let playing = s.GetPlaybackInfo()?.PlaybackStatus()? == Status::Playing;
    let tl = s.GetTimelineProperties()?;
    let secs = |t: windows::Foundation::TimeSpan| t.Duration as f64 / 1e7;
    let (start, end) = (secs(tl.StartTime()?), secs(tl.EndTime()?));
    let duration = (end - start).max(0.0);
    let mut position = (secs(tl.Position()?) - start).max(0.0);
    if playing {
        // SMTC reports the position as of its last update: add the time since then.
        if let Ok(at) = tl.LastUpdatedTime() {
            let behind = (now_ticks() - at.UniversalTime) as f64 / 1e7;
            if (0.0..6.0 * 3600.0).contains(&behind) {
                position += behind;
            }
        }
    }
    if duration > 0.0 {
        position = position.min(duration);
    }
    let app = s.SourceAppUserModelId().ok().map(|a| friendly_app(&a.to_string()));

    let key = format!("{title}|{artist}");
    let art = if !want_art { None } else {
        let mut c = ART.lock().unwrap_or_else(|e| e.into_inner());
        if c.key != key {
            *c = ArtCache { key, art: None, sent: false, tries: 0 };
        }
        if c.art.is_none() && c.tries < 6 {
            c.tries += 1;
            c.art = read_thumbnail(&props).ok().flatten(); // some players publish the cover a moment after the title: try a few polls
        }
        if c.sent { None } else { let a = c.art.clone(); if a.is_some() { c.sent = true; } a }
    };
    let (shuffle, repeat) = modes(&s);
    Ok(Some(Media { title, artist, album, playing, position, duration, art, app, shuffle, repeat, ..Default::default() }))
}

/// "Spotify.exe" / "SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify" / "chrome.exe" -> a short name.
fn friendly_app(id: &str) -> String {
    let base = id.rsplit(['!', '\\', '/']).next().unwrap_or(id);
    let base = base.strip_suffix(".exe").unwrap_or(base);
    let mut c = base.chars();
    match c.next() { Some(f) => f.to_uppercase().collect::<String>() + c.as_str(), None => String::new() }
}

/// Shuffle and repeat, each only where the player both says how it is set and lets it be changed.
fn modes(s: &Session) -> (Option<bool>, Option<&'static str>) {
    use windows::Media::MediaPlaybackAutoRepeatMode as Mode;
    let Ok(info) = s.GetPlaybackInfo() else { return (None, None) };
    let Ok(can) = info.Controls() else { return (None, None) };
    let shuffle = if can.IsShuffleEnabled().unwrap_or(false) { info.IsShuffleActive().and_then(|v| v.Value()).ok() } else { None };
    let mode = if can.IsRepeatEnabled().unwrap_or(false) { info.AutoRepeatMode().and_then(|v| v.Value()).ok() } else { None };
    (shuffle, mode.map(|m| if m == Mode::List { "all" } else if m == Mode::Track { "one" } else { "off" }))
}

pub fn media(want_art: bool) -> Option<Media> {
    read_media(want_art).ok().flatten()
}

#[cfg(test)]
mod tests {
    #[test]
    fn device_users_get_readable_names() {
        assert_eq!(super::consent_name("C:#Program Files#Discord#discord.exe", false), "Discord");
        assert_eq!(super::consent_name("Microsoft.WindowsCamera_8wekyb3d8bbwe", true), "WindowsCamera");
    }

    /// Prints what this PC reports, counts only: `cargo test sensors_smoke -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn sensors_smoke() {
        let v = super::volume().expect("no output device");
        println!("volume {} muted {}", v.level, v.muted);
        super::set_volume(v.level, v.muted);
        assert_eq!(super::volume().unwrap().level, v.level);
        println!("in use {:?}", super::in_use());
        println!("notifications {:?}", super::read_notifications(false).map(|o| o.map(|l| l.len())));
    }

    #[test]
    fn dib_gets_a_bmp_header() {
        let mut dib = vec![0u8; 40 + 4];
        dib[0] = 40; // header size
        dib[14] = 32; // bits per pixel
        let bmp = super::dib_to_bmp(&dib).unwrap();
        assert_eq!(&bmp[..2], b"BM");
        assert_eq!(u32::from_le_bytes(bmp[10..14].try_into().unwrap()), 54);
        dib[16] = 3; // BI_BITFIELDS: the masks push the pixels 12 bytes further
        assert_eq!(super::dib_to_bmp(&dib).unwrap()[10], 66);
        assert!(super::dib_to_bmp(&[1, 2, 3]).is_none());
    }

    /// Needs a player (Spotify, a browser tab) with something loaded: `cargo test media_smoke -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn media_smoke() {
        let m = super::read_media(true);
        println!("{:?}", m.as_ref().map(|o| o.as_ref().map(|m| (&m.title, &m.artist, m.playing, m.position, m.duration, &m.app, m.art.as_ref().map(|a| a.len())))));
        assert!(m.is_ok(), "SMTC call failed: {m:?}");
    }
}

pub fn media_command(c: MediaCommand) {
    winrt_ready();
    let run = || -> windows::core::Result<()> {
        let mgr = wait!(Manager::RequestAsync()?)?;
        let Some(s) = pick_session(&mgr) else { return Ok(()) };
        match c {
            MediaCommand::Playpause => { wait!(s.TryTogglePlayPauseAsync()?)?; }
            MediaCommand::Next => { wait!(s.TrySkipNextAsync()?)?; }
            MediaCommand::Prev => { wait!(s.TrySkipPreviousAsync()?)?; }
            MediaCommand::Seek(t) => { wait!(s.TryChangePlaybackPositionAsync((t.max(0.0) * 1e7) as i64)?)?; }
            MediaCommand::Shuffle => { if let Some(on) = modes(&s).0 { wait!(s.TryChangeShuffleActiveAsync(!on)?)?; } }
            MediaCommand::Repeat => {
                use windows::Media::MediaPlaybackAutoRepeatMode as Mode;
                let next = match modes(&s).1 { Some("off") => Mode::List, Some("all") => Mode::Track, Some(_) => Mode::None, None => return Ok(()) };
                wait!(s.TryChangeAutoRepeatModeAsync(next)?)?;
            }
            MediaCommand::Love => {} // Windows does not offer it
        }
        Ok(())
    };
    let _ = run();
}

pub fn pointer_down() -> bool {
    // Left button held (a drag in progress): the window must stop being click-through so a file drop can land on it.
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
    unsafe { GetAsyncKeyState(VK_LBUTTON.0 as i32) < 0 }
}

/// How many times a mouse button went down, as far as this was asked. The low bit remembers a press since the last look.
pub fn presses() -> u32 {
    use std::sync::atomic::{AtomicBool, AtomicU32, Ordering::Relaxed};
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_RBUTTON};
    static HELD: AtomicBool = AtomicBool::new(false);
    static COUNT: AtomicU32 = AtomicU32::new(0);
    let (l, r) = unsafe { (GetAsyncKeyState(VK_LBUTTON.0 as i32), GetAsyncKeyState(VK_RBUTTON.0 as i32)) };
    let (held, since) = (l < 0 || r < 0, (l | r) & 1 != 0);
    if (held || since) && !HELD.load(Relaxed) { COUNT.fetch_add(1, Relaxed); }
    HELD.store(held, Relaxed);
    COUNT.load(Relaxed)
}

/// Only macOS tells us; elsewhere the pointer watch simply keeps its slow pace.
pub fn screen_off() -> bool {
    false
}

/// No cheaper list here: the agent scan reads all processes, which Windows hands over in one call.
pub fn pids() -> Option<Vec<u32>> {
    None
}

pub fn clipboard_change_token() -> Option<i64> {
    match unsafe { windows::Win32::System::DataExchange::GetClipboardSequenceNumber() } {
        0 => None,
        n => Some(n as i64),
    }
}

/// The bytes of one clipboard format. The clipboard must be open.
unsafe fn clipboard_bytes(format: u32) -> Option<Vec<u8>> {
    use windows::Win32::Foundation::HGLOBAL;
    use windows::Win32::System::{DataExchange::GetClipboardData, Memory::{GlobalLock, GlobalSize, GlobalUnlock}};
    let h = HGLOBAL(GetClipboardData(format).ok()?.0);
    let n = GlobalSize(h);
    if n == 0 || n > 64 * 1024 * 1024 {
        return None;
    }
    let p = GlobalLock(h) as *const u8;
    if p.is_null() {
        return None;
    }
    let v = std::slice::from_raw_parts(p, n).to_vec();
    let _ = GlobalUnlock(h);
    Some(v)
}

/// A clipboard bitmap (DIB) has no file header: put one in front so the page can decode it as a .bmp.
fn dib_to_bmp(dib: &[u8]) -> Option<Vec<u8>> {
    let u32_at = |i: usize| dib.get(i..i + 4).map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]));
    let header = u32_at(0)?;
    if header < 40 {
        return None;
    }
    let bits = u16::from_le_bytes([*dib.get(14)?, *dib.get(15)?]);
    let (compression, used) = (u32_at(16)?, u32_at(32)?);
    let palette = if used > 0 { used.min(256) } else if bits <= 8 { 1 << bits } else { 0 } * 4;
    // BI_BITFIELDS after a plain 40-byte header: three colour masks follow it.
    let masks = if header == 40 && compression == 3 { 12 } else { 0 };
    let mut out = Vec::with_capacity(dib.len() + 14);
    out.extend_from_slice(b"BM");
    out.extend_from_slice(&(dib.len() as u32 + 14).to_le_bytes());
    out.extend_from_slice(&[0; 4]);
    out.extend_from_slice(&(14 + header + masks + palette).to_le_bytes());
    out.extend_from_slice(dib);
    Some(out)
}

/// The copied picture: PNG when the app offers one (browsers, Snipping Tool), else the plain bitmap as a .bmp file.
pub fn clipboard_png() -> Option<Vec<u8>> {
    use windows::core::w;
    use windows::Win32::System::DataExchange::{CloseClipboard, IsClipboardFormatAvailable, OpenClipboard, RegisterClipboardFormatW};
    const CF_DIB: u32 = 8;
    unsafe {
        let png = RegisterClipboardFormatW(w!("PNG"));
        if IsClipboardFormatAvailable(png).is_err() && IsClipboardFormatAvailable(CF_DIB).is_err() {
            return None;
        }
        // The app that copied may still hold the clipboard for a moment.
        for _ in 0..10 {
            if OpenClipboard(None).is_ok() {
                let img = clipboard_bytes(png).or_else(|| clipboard_bytes(CF_DIB).and_then(|d| dib_to_bmp(&d)));
                let _ = CloseClipboard();
                return img;
            }
            std::thread::sleep(std::time::Duration::from_millis(30));
        }
        None
    }
}

/// Is the copied picture a screenshot? The snipping tools put a bare picture there; browsers add a page, Explorer a file,
/// and Paint and Office an object of their own.
pub fn clipboard_is_shot() -> bool {
    use windows::core::w;
    use windows::Win32::System::DataExchange::{IsClipboardFormatAvailable, RegisterClipboardFormatW};
    const CF_UNICODETEXT: u32 = 13;
    const CF_HDROP: u32 = 15;
    unsafe {
        let own = [RegisterClipboardFormatW(w!("HTML Format")), RegisterClipboardFormatW(w!("Embed Source")), RegisterClipboardFormatW(w!("Rich Text Format")), CF_UNICODETEXT, CF_HDROP];
        own.iter().all(|f| IsClipboardFormatAvailable(*f).is_err())
    }
}

pub fn clipboard_is_private() -> bool {
    // Password managers mark what they copy with this format so clipboard histories leave it alone.
    use windows::core::w;
    use windows::Win32::System::DataExchange::{IsClipboardFormatAvailable, RegisterClipboardFormatW};
    unsafe { IsClipboardFormatAvailable(RegisterClipboardFormatW(w!("ExcludeClipboardContentFromMonitorProcessing"))).is_ok() }
}

pub fn reveal(path: &str) {
    let _ = std::process::Command::new("explorer").arg(format!("/select,{path}")).spawn();
}

pub fn pdf(html: &str, to: &std::path::Path) -> Result<(), String> { super::tidy::browser_pdf(html, to) }
pub fn trash(p: &std::path::Path) -> Result<(), String> {
    use windows::core::{HSTRING, PCWSTR};
    use windows::Win32::UI::Shell::{SHFileOperationW, FOF_ALLOWUNDO, FOF_NOCONFIRMATION, FOF_NOERRORUI, FOF_SILENT, FO_DELETE, SHFILEOPSTRUCTW};
    let from: Vec<u16> = HSTRING::from(p.as_os_str()).iter().copied().chain([0, 0]).collect();
    let mut op = SHFILEOPSTRUCTW { wFunc: FO_DELETE, pFrom: PCWSTR(from.as_ptr()), fFlags: (FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_NOERRORUI | FOF_SILENT).0 as u16, ..Default::default() };
    if unsafe { SHFileOperationW(&mut op) } == 0 { Ok(()) } else { Err("It could not be put in the Recycle Bin".into()) }
}
pub fn find_files(name: &str) -> Vec<std::path::PathBuf> { super::walk_for(name) }
pub fn document_text(_p: &std::path::Path) -> Option<String> { None }

pub fn open_path(path: &str) {
    // The shell opens it directly: no cmd window, and nothing in a file name can be read as a command.
    use windows::core::{w, HSTRING, PCWSTR};
    use windows::Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL};
    let _ = unsafe { ShellExecuteW(None, w!("open"), &HSTRING::from(path), PCWSTR::null(), PCWSTR::null(), SW_SHOWNORMAL) };
}

pub fn notch_main(_win: &WebviewWindow) -> Option<Notch> {
    Some(Notch::default())
}

/// No trackpad haptics here; the UI draws its visual stand-ins (pulse, squash) instead.
pub fn haptic(_kind: &str) {}

/// No audio tap here yet: the page animates the bars from the play state.
pub fn mic_active() -> bool {
    consent_user("microphone").is_some()
}

/// Somebody else is using a microphone, so there is a call or a recording going on.
pub fn on_call() -> bool { consent_user("microphone").is_some() }

pub fn in_use() -> super::InUse {
    super::InUse { mic: consent_user("microphone"), camera: consent_user("webcam") }
}

/// Windows keeps, per app, when it last started and stopped using a device (what its own tray icon shows). A start with no
/// stop means "in use now". Isle itself is left out, so its own camera mirror does not announce itself.
fn consent_user(device: &str) -> Option<String> {
    use windows::core::{HSTRING, PWSTR};
    use windows::Win32::System::Registry::{RegCloseKey, RegEnumKeyExW, RegGetValueW, RegOpenKeyExW, HKEY, HKEY_CURRENT_USER, KEY_READ, RRF_RT_REG_QWORD};
    let me = std::env::current_exe().map(|p| p.to_string_lossy().to_lowercase()).unwrap_or_default();
    let root = format!("Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\{device}");
    for (path, packaged) in [(root.clone(), true), (format!("{root}\\NonPackaged"), false)] {
        unsafe {
            let mut key = HKEY::default();
            if RegOpenKeyExW(HKEY_CURRENT_USER, &HSTRING::from(path), None, KEY_READ, &mut key).is_err() {
                continue;
            }
            let mut found = None;
            for i in 0.. {
                let mut name = [0u16; 512];
                let mut len = name.len() as u32;
                if RegEnumKeyExW(key, i, Some(PWSTR(name.as_mut_ptr())), &mut len, None, None, None, None).is_err() {
                    break;
                }
                let sub = String::from_utf16_lossy(&name[..len as usize]);
                let time = |value: &str| {
                    let (mut v, mut n) = (0u64, 8u32);
                    RegGetValueW(key, &HSTRING::from(sub.as_str()), &HSTRING::from(value), RRF_RT_REG_QWORD, None, Some(&mut v as *mut u64 as *mut _), Some(&mut n)).is_ok().then_some(v)
                };
                if time("LastUsedTimeStop") != Some(0) || time("LastUsedTimeStart").unwrap_or(0) == 0 {
                    continue;
                }
                // Desktop apps are stored by path with # for \. An app that crashed leaves its entry open: check it still runs.
                if !packaged {
                    let exe = sub.replace('#', "\\").to_lowercase();
                    if exe == me || !is_running(&exe) {
                        continue;
                    }
                }
                found = Some(consent_name(&sub, packaged));
                break;
            }
            let _ = RegCloseKey(key);
            if found.is_some() {
                return found;
            }
        }
    }
    None
}

/// "C:#Apps#Discord.exe" -> "Discord"; "Microsoft.WindowsCamera_8wekyb3d8bbwe" -> "WindowsCamera".
fn consent_name(key: &str, packaged: bool) -> String {
    if packaged {
        let family = key.split('_').next().unwrap_or(key);
        return family.rsplit('.').next().unwrap_or(family).to_string();
    }
    let file = key.rsplit('#').next().unwrap_or(key);
    friendly_app(file.strip_suffix(".EXE").unwrap_or(file))
}

fn is_running(exe_lower: &str) -> bool {
    use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
    let mut s = System::new();
    s.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing().with_exe(UpdateKind::Always));
    // Processes of other users or elevated ones hide their path; compare the file name for those.
    let file = exe_lower.rsplit('\\').next().unwrap_or(exe_lower);
    s.processes().values().any(|p| match p.exe() {
        Some(e) => e.to_string_lossy().to_lowercase() == exe_lower,
        None => p.name().to_string_lossy().to_lowercase() == file,
    })
}

// ---- Notifications: what is in the Windows notification centre, read only ----
/// `ask`: the owner pressed the button, so Windows may ask for permission. None: not allowed or not available.
pub fn notifications(ask: bool) -> Option<Vec<super::SysNotice>> {
    read_notifications(ask).ok().flatten()
}

fn read_notifications(ask: bool) -> windows::core::Result<Option<Vec<super::SysNotice>>> {
    use windows::UI::Notifications::{KnownNotificationBindings, Management::{UserNotificationListener, UserNotificationListenerAccessStatus as Access}, NotificationKinds};
    winrt_ready();
    let l = UserNotificationListener::Current()?;
    let mut access = l.GetAccessStatus()?;
    if access != Access::Allowed && ask {
        access = wait!(l.RequestAccessAsync()?)?;
    }
    if access != Access::Allowed {
        return Ok(None);
    }
    let mut out = Vec::new();
    for n in wait!(l.GetNotificationsAsync(NotificationKinds::Toast)?)? {
        // One odd notification must not hide the others.
        let one = || -> windows::core::Result<super::SysNotice> {
            let app = n.AppInfo().and_then(|a| a.DisplayInfo()).and_then(|d| d.DisplayName()).map(|s| s.to_string()).unwrap_or_default();
            let texts = n.Notification()?.Visual()?.GetBinding(&KnownNotificationBindings::ToastGeneric()?)?.GetTextElements()?;
            let mut lines = texts.into_iter().filter_map(|t| t.Text().ok()).map(|t| t.to_string());
            let title = lines.next().unwrap_or_default();
            Ok(super::SysNotice { id: n.Id()?, app, title, text: lines.collect::<Vec<_>>().join(" "), at: (n.CreationTime()?.UniversalTime - 116_444_736_000_000_000) / 10_000 })
        };
        if let Ok(x) = one() {
            out.push(x);
        }
    }
    out.sort_by_key(|n| std::cmp::Reverse(n.at));
    out.truncate(30);
    Ok(Some(out))
}

pub fn beat_listen(_app: &AppHandle, _player: Option<&str>) -> bool {
    false
}

/// No native blur here; the page draws a translucent surface instead.
pub fn glass_main(_win: &WebviewWindow, _rect: Option<(f64, f64, f64, f64)>, _radius: f64, _round_top: bool, _stage_h: f64) {}

// ---- Global shortcuts: one thread that sleeps in Windows' message queue until a key or a message arrives ----
use std::sync::atomic::AtomicU32;
/// The shortcut thread's id, once it can receive messages. Windows ties a shortcut to the thread that registered it.
static KEYS_THREAD: AtomicU32 = AtomicU32::new(0);
/// Posted to that thread: wParam 1 takes the Escape key, 0 gives it back.
const TAKE_ESCAPE: u32 = 0x8000 + 0x15; // WM_APP + n
/// wParam: 1 takes the shortcut for pasting, 2 also the keys for picking.
const TAKE_PASTE: u32 = 0x8000 + 0x16;
/// (id, key, what the page hears). The first is Ctrl+Alt+P; the others are only taken while there is something to pick.
const PASTE_KEYS: [(usize, u32, &str); 12] = [(20, 'P' as u32, "text"), (21, '1' as u32, "1"), (22, '2' as u32, "2"), (23, '3' as u32, "3"), (24, '4' as u32, "4"), (25, '5' as u32, "5"), (26, '6' as u32, "6"), (27, 0x0D, "enter"), (28, 0x26, "up"), (29, 0x28, "down"), (30, 0x25, "left"), (31, 0x27, "right")];
/// `on`: the shortcut. `pick`: also the numbers, arrows and Enter, for half a minute at most. Escape comes with `escape_hotkey`.
pub fn paste_hotkeys(app: &AppHandle, on: bool, pick: bool) {
    use windows::Win32::Foundation::{LPARAM, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::PostThreadMessageW;
    static PICKING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
    if PICKING.swap(pick, Ordering::SeqCst) || pick { escape_hotkey(app, pick); }
    let thread = KEYS_THREAD.load(Ordering::SeqCst);
    if thread != 0 { let _ = unsafe { PostThreadMessageW(thread, TAKE_PASTE, WPARAM(on as usize | (pick as usize) << 1), LPARAM(0)) }; }
}

/// Ctrl+Alt+Space opens or closes the island. Ctrl+Alt+V (talk) and Ctrl+Alt+D (dictate) are held, so they report both ends.
/// Ctrl+Alt+M turns the microphone off and on.
/// A combination another app already took is skipped; the tray menu does the same things.
pub fn register_hotkey(app: &AppHandle) {
    let app = app.clone();
    let _ = std::thread::Builder::new().name("isle-keys".into()).spawn(move || unsafe { keys_loop(&app) });
}

unsafe fn keys_loop(app: &AppHandle) {
    use tauri::Emitter;
    use windows::Win32::System::Threading::GetCurrentThreadId;
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, RegisterHotKey, UnregisterHotKey, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT, VK_ESCAPE, VK_SPACE};
    use windows::Win32::UI::WindowsAndMessaging::{GetMessageW, KillTimer, PeekMessageW, SetTimer, MSG, PM_NOREMOVE, WM_HOTKEY, WM_TIMER};
    const TOGGLE: usize = 1;
    const ESCAPE: usize = 4;
    const MUTE: usize = 5;
    /// (id, key, what the page hears when it goes down and up)
    const HELD: [(usize, i32, &str, &str); 2] = [(2, 'V' as i32, "down", "up"), (3, 'D' as i32, "dictate-down", "dictate-up")];
    let voice = |what: &str| { let _ = app.emit("isle://voice", what); };
    let mut m = MSG::default();
    let _ = PeekMessageW(&mut m, None, 0, 0, PM_NOREMOVE); // makes the queue exist, so no posted message is lost
    let mods = MOD_CONTROL | MOD_ALT | MOD_NOREPEAT;
    let _ = RegisterHotKey(None, TOGGLE as i32, mods, VK_SPACE.0 as u32);
    for (id, key, ..) in HELD { let _ = RegisterHotKey(None, id as i32, mods, key as u32); }
    let _ = RegisterHotKey(None, MUTE as i32, mods, 'M' as u32);
    KEYS_THREAD.store(GetCurrentThreadId(), Ordering::SeqCst);

    let mut down = [false; HELD.len()];
    let (mut poll, mut escape_off, mut pick_off) = (0usize, 0usize, 0usize); // timer ids; 0: not running
    let mut taken = [false; PASTE_KEYS.len()];
    // Windows reports a shortcut going down but not up: look at the key itself, only while one is held.
    while GetMessageW(&mut m, None, 0, 0).0 > 0 {
        match m.message {
            WM_HOTKEY if m.wParam.0 == TOGGLE => { let _ = app.emit("isle://toggle", ()); }
            WM_HOTKEY if m.wParam.0 == ESCAPE => voice("escape"),
            WM_HOTKEY if m.wParam.0 == MUTE => voice("mute"),
            WM_HOTKEY if m.wParam.0 >= PASTE_KEYS[0].0 => if let Some(k) = PASTE_KEYS.iter().find(|k| k.0 == m.wParam.0) { let _ = app.emit("isle://paste", k.2); },
            WM_HOTKEY => if let Some(i) = HELD.iter().position(|h| h.0 == m.wParam.0) {
                if !down[i] { down[i] = true; voice(HELD[i].2); }
                if poll == 0 { poll = SetTimer(None, 0, 15, None); }
            },
            WM_TIMER if m.wParam.0 == poll && poll != 0 => {
                for (i, h) in HELD.iter().enumerate() {
                    if down[i] && GetAsyncKeyState(h.1) >= 0 { down[i] = false; voice(h.3); }
                }
                if !down.contains(&true) { let _ = KillTimer(None, poll); poll = 0; }
            }
            _ if m.message == TAKE_PASTE || (m.message == WM_TIMER && pick_off != 0 && m.wParam.0 == pick_off) => {
                let (on, pick) = if m.message == TAKE_PASTE { (m.wParam.0 & 1 != 0, m.wParam.0 & 2 != 0) } else { (taken[0], false) };
                if pick_off != 0 { let _ = KillTimer(None, pick_off); pick_off = 0; }
                for (i, k) in PASTE_KEYS.iter().enumerate() {
                    let want = if i == 0 { on } else { pick };
                    if want && !taken[i] { taken[i] = RegisterHotKey(None, k.0 as i32, if i == 0 { mods } else { MOD_NOREPEAT }, k.1).is_ok(); }
                    else if !want && taken[i] { let _ = UnregisterHotKey(None, k.0 as i32); taken[i] = false; }
                }
                if pick { pick_off = SetTimer(None, 0, 30_000, None); }
            }
            // Off when asked, or by itself: Escape belongs to the other apps, whatever happens to the page.
            WM_TIMER | TAKE_ESCAPE => {
                let on = m.message == TAKE_ESCAPE && m.wParam.0 == 1;
                if m.message == WM_TIMER && m.wParam.0 != escape_off { continue; }
                let was = escape_off != 0;
                if was { let _ = KillTimer(None, escape_off); escape_off = 0; }
                if on && (was || RegisterHotKey(None, ESCAPE as i32, MOD_NOREPEAT, VK_ESCAPE.0 as u32).is_ok()) { escape_off = SetTimer(None, 0, 90_000, None); }
                if escape_off == 0 && (was || on) { let _ = UnregisterHotKey(None, ESCAPE as i32); }
            }
            _ => {}
        }
    }
}

/// Take the plain Escape key while Isle listens or works (the page hears "escape"), and give it back after. Safe to repeat;
/// it also lets go by itself 90 seconds after the last `on`.
pub fn escape_hotkey(_app: &AppHandle, on: bool) {
    use windows::Win32::Foundation::{LPARAM, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::PostThreadMessageW;
    let thread = KEYS_THREAD.load(Ordering::SeqCst);
    if thread != 0 { let _ = unsafe { PostThreadMessageW(thread, TAKE_ESCAPE, WPARAM(on as usize), LPARAM(0)) }; }
}

/// Master volume of the default output device.
fn endpoint_volume() -> windows::core::Result<windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume> {
    use windows::Win32::Media::Audio::{eMultimedia, eRender, IMMDeviceEnumerator, MMDeviceEnumerator};
    use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_ALL};
    winrt_ready();
    unsafe {
        let all: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        all.GetDefaultAudioEndpoint(eRender, eMultimedia)?.Activate(CLSCTX_ALL, None)
    }
}

/// None when there is no output device.
pub fn volume() -> Option<super::Volume> {
    let v = endpoint_volume().ok()?;
    unsafe { Some(super::Volume { level: (v.GetMasterVolumeLevelScalar().ok()? * 100.0).round() as u8, muted: v.GetMute().ok()?.as_bool() }) }
}

pub fn set_volume(level: u8, muted: bool) {
    let Ok(v) = endpoint_volume() else { return };
    unsafe {
        let _ = v.SetMasterVolumeLevelScalar(level.min(100) as f32 / 100.0, std::ptr::null());
        let _ = v.SetMute(muted, std::ptr::null());
    }
}

/// Free space on the system drive in GB, when the OS tool can say.
pub fn disk_free_gb() -> Option<f64> {
    None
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

/// The system's window for choosing files, on a thread of its own.
pub fn choose_files() -> Vec<String> {
    std::thread::spawn(|| unsafe { choose().unwrap_or_default() }).join().unwrap_or_default()
}
unsafe fn choose() -> windows::core::Result<Vec<String>> {
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED};
    use windows::Win32::UI::Shell::{FileOpenDialog, IFileOpenDialog, FOS_ALLOWMULTISELECT, FOS_FILEMUSTEXIST, FOS_FORCEFILESYSTEM, SIGDN_FILESYSPATH};
    CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
    let got = (|| {
        let d: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER)?;
        d.SetOptions(FOS_ALLOWMULTISELECT | FOS_FILEMUSTEXIST | FOS_FORCEFILESYSTEM)?;
        d.SetTitle(windows::core::w!("Choose files to send"))?;
        d.Show(None)?;
        let list = d.GetResults()?;
        let mut out = vec![];
        for i in 0..list.GetCount()? {
            let name = list.GetItemAt(i)?.GetDisplayName(SIGDN_FILESYSPATH)?;
            if let Ok(s) = name.to_string() { out.push(s); }
            CoTaskMemFree(Some(name.0 as _));
        }
        Ok(out)
    })();
    CoUninitialize();
    got
}
