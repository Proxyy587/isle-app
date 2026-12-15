//! macOS. Window: accessory app (no Dock icon), above other windows on every Space.
//! Media: asks Spotify and Music through AppleScript, only when they are running (UNVERIFIED on macOS 15.4+ for other
//! players; the Swift notch has a MediaRemote adapter to port later, see docs/isle/architecture.md).
use super::{run, Capabilities, Media, MediaCommand, Notch};
use tauri::{AppHandle, WebviewWindow};

pub fn prepare_app(app: &AppHandle) {
    let _ = app.set_activation_policy(tauri::ActivationPolicy::Accessory);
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

pub fn capabilities() -> Capabilities {
    Capabilities { hardware_notch: false, haptics: true, media: true, blur: false }
}

const PLAYERS: [&str; 2] = ["Spotify", "Music"];

fn running(app: &str) -> bool {
    run("osascript", &["-e", &format!("application \"{app}\" is running")]).as_deref() == Some("true")
}

pub fn media() -> Option<Media> {
    for app in PLAYERS {
        if !running(app) {
            continue;
        }
        let script = format!(
            "tell application \"{app}\"\nif player state is stopped then return \"\"\nset d to (duration of current track)\nif \"{app}\" is \"Spotify\" then set d to d / 1000\nreturn (name of current track) & \"\\n\" & (artist of current track) & \"\\n\" & (album of current track) & \"\\n\" & (player state as string) & \"\\n\" & (player position as string) & \"\\n\" & (d as string)\nend tell"
        );
        let Some(out) = run("osascript", &["-e", &script]) else { continue };
        let l: Vec<&str> = out.lines().collect();
        if l.len() < 6 {
            continue;
        }
        let num = |s: &str| s.replace(',', ".").parse::<f64>().unwrap_or(0.0);
        return Some(Media {
            title: l[0].into(),
            artist: l[1].into(),
            album: Some(l[2].into()),
            playing: l[3] == "playing",
            position: num(l[4]),
            duration: num(l[5]),
            art: None,
            app: Some(app.into()),
        });
    }
    None
}

pub fn media_command(c: MediaCommand) {
    for app in PLAYERS {
        if !running(app) {
            continue;
        }
        let cmd = match &c {
            MediaCommand::Playpause => "playpause".to_string(),
            MediaCommand::Next => "next track".into(),
            MediaCommand::Prev => "previous track".into(),
            MediaCommand::Seek(s) => format!("set player position to {s}"),
        };
        let _ = run("osascript", &["-e", &format!("tell application \"{app}\" to {cmd}")]);
        return;
    }
}

/// Is the primary mouse button held? Used to tell a drag (files being carried to the island) from a hover.
pub fn pointer_down() -> bool {
    use objc2_app_kit::NSEvent;
    NSEvent::pressedMouseButtons() & 1 != 0
}

/// Changes on every copy, so Isle can check for a new clipboard item without reading the contents.
pub fn clipboard_change_token() -> Option<i64> {
    use objc2_app_kit::NSPasteboard;
    Some(NSPasteboard::generalPasteboard().changeCount() as i64)
}

/// Password managers mark what they copy as concealed or transient; those never enter history.
pub fn clipboard_is_private() -> bool {
    use objc2_app_kit::NSPasteboard;
    let pb = NSPasteboard::generalPasteboard();
    let Some(types) = pb.types() else { return false };
    types.iter().any(|t| {
        let t = t.to_string();
        t == "org.nspasteboard.ConcealedType" || t == "org.nspasteboard.TransientType" || t == "com.agilebits.onepassword"
    })
}

pub fn reveal(path: &str) {
    let _ = run("open", &["-R", path]);
}

pub fn open_path(path: &str) {
    let _ = run("open", &[path]);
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
