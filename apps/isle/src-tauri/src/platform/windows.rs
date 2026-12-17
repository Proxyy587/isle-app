//! Windows. Window: tool window, topmost, not in the taskbar. UNVERIFIED: never run on Windows yet.
//! Media: the System Media Transport Controls (SMTC) reader is not written yet; `media` reports nothing until it is
//! (docs/isle/phases.md, Phase 1 item 5). Everything else works without it.
use super::{Notch, run, Capabilities, Media, MediaCommand};
use tauri::{AppHandle, WebviewWindow};

pub fn prepare_app(_app: &AppHandle) {}

pub fn configure_window(win: &WebviewWindow) {
    let _ = win.set_always_on_top(true);
    let _ = win.set_skip_taskbar(true);
}

pub fn capabilities() -> Capabilities {
    Capabilities { hardware_notch: false, haptics: false, media: false, blur: false, docked: true }
}

pub fn media() -> Option<Media> {
    None
}

pub fn media_command(_c: MediaCommand) {}

pub fn pointer_down() -> bool {
    false // UNVERIFIED stub: GetAsyncKeyState(VK_LBUTTON) needs the `windows` crate; not added yet
}

pub fn clipboard_change_token() -> Option<i64> {
    None
}

/// Images on the clipboard are read on macOS only for now.
pub fn clipboard_png() -> Option<Vec<u8>> {
    None
}

pub fn clipboard_is_private() -> bool {
    false // Windows "ExcludeClipboardContentFromMonitorProcessing" format check not written yet
}

pub fn reveal(path: &str) {
    let _ = std::process::Command::new("explorer").arg(format!("/select,{path}")).spawn();
}

pub fn open_path(path: &str) {
    let _ = run("cmd", &["/C", "start", "", path]);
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

pub fn beat_listen(_app: &AppHandle, _player: Option<&str>) -> bool {
    false
}

/// No native blur here; the page draws a translucent surface instead.
pub fn glass_main(_win: &WebviewWindow, _rect: Option<(f64, f64, f64, f64)>, _radius: f64, _round_top: bool, _stage_h: f64) {}

/// No global shortcut yet on this OS (macOS only); the tray menu and the other open modes work.
pub fn register_hotkey(_app: &AppHandle) {}

/// System volume is macOS only for now; the Tools page hides the control when this is None.
pub fn volume() -> Option<super::Volume> {
    None
}

pub fn set_volume(_level: u8, _muted: bool) {}
