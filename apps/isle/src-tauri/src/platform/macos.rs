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

/// Cover art is fetched once per track and sent to the page once (then the page keeps it), so polling stays cheap.
static ART: std::sync::Mutex<(String, Option<String>, bool)> = std::sync::Mutex::new((String::new(), None, false));

fn fetch_art(app: &str) -> Option<String> {
    let dir = std::env::temp_dir();
    let raw = dir.join("isle-art-raw");
    let small = dir.join("isle-art.jpg");
    let (raw_s, small_s) = (raw.to_str()?, small.to_str()?);
    let _ = std::fs::remove_file(&raw);
    if app == "Spotify" {
        let url = run("osascript", &["-e", "tell application \"Spotify\" to return artwork url of current track"])?;
        if !url.starts_with("https://") {
            return None;
        }
        run("curl", &["-sfL", "--max-time", "4", &url, "-o", raw_s])?;
    } else {
        let script = format!(
            "tell application \"Music\"\nif (count of artworks of current track) is 0 then return \"none\"\nset d to raw data of artwork 1 of current track\nset f to open for access POSIX file \"{raw_s}\" with write permission\nset eof f to 0\nwrite d to f\nclose access f\nreturn \"ok\"\nend tell"
        );
        if run("osascript", &["-e", &script])? != "ok" {
            return None;
        }
    }
    // Shrink to a 256 px JPEG with the system's own `sips`; fall back to the original bytes.
    let bytes = if run("sips", &["-s", "format", "jpeg", "-Z", "256", raw_s, "--out", small_s]).is_some() { std::fs::read(&small).ok()? } else { std::fs::read(&raw).ok()? };
    let _ = std::fs::remove_file(&raw);
    let _ = std::fs::remove_file(&small);
    if bytes.is_empty() {
        return None;
    }
    Some(super::image_data_url(&bytes))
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
        let key = format!("{app}|{}|{}", l[0], l[1]);
        let art = {
            let mut c = ART.lock().ok()?;
            if c.0 != key {
                *c = (key, None, false);
            }
            if c.1.is_none() {
                c.1 = fetch_art(app);
            }
            // Send it once; the page keeps it until the track changes.
            if c.1.is_some() && !c.2 {
                c.2 = true;
                c.1.clone()
            } else {
                None
            }
        };
        return Some(Media {
            title: l[0].into(),
            artist: l[1].into(),
            album: Some(l[2].into()),
            playing: l[3] == "playing",
            position: num(l[4]),
            duration: num(l[5]),
            art,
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
