//! macOS. Window: accessory app (no Dock icon), above other windows on every Space.
//! Media: asks Spotify and Music through AppleScript, only when they are running (UNVERIFIED on macOS 15.4+ for other
//! players; the Swift notch has a MediaRemote adapter to port later, see docs/isle/architecture.md).
use super::{run, Capabilities, Media, MediaCommand, Notch};
use tauri::{AppHandle, WebviewWindow};

#[path = "beat_macos.rs"]
mod beat;

pub use beat::mic_active;

/// Live audio levels from the player's own output (Core Audio process tap). True when a tap is running.
pub fn beat_listen(app: &AppHandle, player: Option<&str>) -> bool {
    beat::listen(app, player)
}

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
    Capabilities { hardware_notch: false, haptics: true, media: true, blur: true, docked: false, taskbar: false, screenshots: true, notifications: false, glyphs: "symbols" }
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

pub fn media(_want_art: bool) -> Option<Media> {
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

/// The PNG on the clipboard (a screenshot or a copied image), if there is one and it is under 12 MB.
pub fn clipboard_png() -> Option<Vec<u8>> {
    use objc2_app_kit::{NSPasteboard, NSPasteboardTypePNG};
    let pb = NSPasteboard::generalPasteboard();
    let data = unsafe { pb.dataForType(NSPasteboardTypePNG) }?;
    let bytes = data.to_vec();
    (!bytes.is_empty() && bytes.len() < 12 * 1024 * 1024).then_some(bytes)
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

// ---- glass: a native blur behind the island (NSVisualEffectView), like Belay's Glass surface ----------------------
use objc2::encode::{Encode, Encoding};
use objc2::msg_send;
use objc2::runtime::{AnyClass, AnyObject};

#[repr(C)]
#[derive(Clone, Copy)]
struct CGPoint {
    x: f64,
    y: f64,
}
#[repr(C)]
#[derive(Clone, Copy)]
struct CGSize {
    w: f64,
    h: f64,
}
#[repr(C)]
#[derive(Clone, Copy)]
struct CGRect {
    o: CGPoint,
    s: CGSize,
}
unsafe impl Encode for CGPoint {
    const ENCODING: Encoding = Encoding::Struct("CGPoint", &[Encoding::Double, Encoding::Double]);
}
unsafe impl Encode for CGSize {
    const ENCODING: Encoding = Encoding::Struct("CGSize", &[Encoding::Double, Encoding::Double]);
}
unsafe impl Encode for CGRect {
    const ENCODING: Encoding = Encoding::Struct("CGRect", &[CGPoint::ENCODING, CGSize::ENCODING]);
}

static GLASS: std::sync::Mutex<[usize; 2]> = std::sync::Mutex::new([0, 0]);

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGColorCreateGenericGray(gray: f64, alpha: f64) -> *mut AnyObject;
}

/// A dark HUD-material blur view placed under the web view, inside the window frame.
unsafe fn make_fx(parent: *mut AnyObject, cv: *mut AnyObject) -> *mut AnyObject {
    let cls = AnyClass::get(c"NSVisualEffectView").unwrap();
    let alloc: *mut AnyObject = msg_send![cls, alloc];
    let fx: *mut AnyObject = msg_send![alloc, init];
    let _: () = msg_send![fx, setMaterial: 13i64];
    let _: () = msg_send![fx, setBlendingMode: 0i64];
    let _: () = msg_send![fx, setState: 1i64];
    let _: () = msg_send![fx, setWantsLayer: true];
    let name: *mut AnyObject = msg_send![AnyClass::get(c"NSString").unwrap(), stringWithUTF8String: c"NSAppearanceNameDarkAqua".as_ptr()];
    let dark: *mut AnyObject = msg_send![AnyClass::get(c"NSAppearance").unwrap(), appearanceNamed: name];
    if !dark.is_null() {
        let _: () = msg_send![fx, setAppearance: dark];
    }
    let _: () = msg_send![parent, addSubview: fx, positioned: -1i64, relativeTo: cv];
    fx
}

/// `rect` is the island body (top-left origin, points). `round_top` is true for the floating pill (all corners round) and
/// false for the notch / flush shapes (flat top). A second, soft-edged frosted strip under the body fades out downwards,
/// so the island looks like it blurs what lies below it.
pub fn glass_main(win: &WebviewWindow, rect: Option<(f64, f64, f64, f64)>, radius: f64, round_top: bool, stage_h: f64) {
    const FADE: f64 = 34.0;
    unsafe {
        let mut slot = GLASS.lock().unwrap();
        let Some((x, y, w, h)) = rect else {
            for p in slot.iter() {
                if *p != 0 {
                    let _: () = msg_send![*p as *mut AnyObject, setHidden: true];
                }
            }
            return;
        };
        if slot[0] == 0 {
            let Ok(ptr) = win.ns_window() else { return };
            let nswin = ptr as *mut AnyObject;
            let cv: *mut AnyObject = msg_send![nswin, contentView];
            let parent: *mut AnyObject = msg_send![cv, superview];
            if cv.is_null() || parent.is_null() {
                return;
            }
            slot[0] = make_fx(parent, cv) as usize;
            let halo = make_fx(parent, cv);
            // Fade the strip out downwards with a gradient layer mask (layer space: y = 0 is the bottom).
            let gcls = AnyClass::get(c"CAGradientLayer").unwrap();
            let g: *mut AnyObject = msg_send![gcls, layer];
            let clear = CGColorCreateGenericGray(0.0, 0.0);
            let solid = CGColorCreateGenericGray(0.0, 0.8);
            let arr: *mut AnyObject = msg_send![AnyClass::get(c"NSArray").unwrap(), arrayWithObjects: [solid, clear].as_ptr(), count: 2usize];
            let _: () = msg_send![g, setColors: arr];
            // Radial from the top-centre: a half ellipse that feathers out on the sides and the bottom.
            let kind: *mut AnyObject = msg_send![AnyClass::get(c"NSString").unwrap(), stringWithUTF8String: c"radial".as_ptr()];
            let _: () = msg_send![g, setType: kind];
            let _: () = msg_send![g, setStartPoint: CGPoint { x: 0.5, y: 1.0 }];
            let _: () = msg_send![g, setEndPoint: CGPoint { x: 1.0, y: 0.0 }];
            let layer: *mut AnyObject = msg_send![halo, layer];
            if !layer.is_null() {
                let _: () = msg_send![layer, setMask: g];
            }
            slot[1] = halo as usize;
        }
        let fx = slot[0] as *mut AnyObject;
        let frame = CGRect { o: CGPoint { x, y: stage_h - y - h }, s: CGSize { w, h } };
        let _: () = msg_send![fx, setFrame: frame];
        let layer: *mut AnyObject = msg_send![fx, layer];
        if !layer.is_null() {
            let _: () = msg_send![layer, setCornerRadius: radius];
            let _: () = msg_send![layer, setMasksToBounds: true];
            // CALayer corners: 1 = min-x/min-y (bottom-left), 2 = bottom-right, 4 = top-left, 8 = top-right.
            let corners: u64 = if round_top { 15 } else { 3 };
            let _: () = msg_send![layer, setMaskedCorners: corners];
        }
        let _: () = msg_send![fx, setHidden: false];

        let halo = slot[1] as *mut AnyObject;
        let inset = 0.0_f64.max(radius * 0.25);
        let hf = CGRect { o: CGPoint { x: x + inset, y: stage_h - y - h - FADE + 2.0 }, s: CGSize { w: (w - 2.0 * inset).max(0.0), h: FADE } };
        let _: () = msg_send![halo, setFrame: hf];
        let hl: *mut AnyObject = msg_send![halo, layer];
        if !hl.is_null() {
            let g: *mut AnyObject = msg_send![hl, mask];
            if !g.is_null() {
                let gf = CGRect { o: CGPoint { x: 0.0, y: 0.0 }, s: hf.s };
                let _: () = msg_send![g, setFrame: gf];
            }
        }
        let _: () = msg_send![halo, setHidden: false];
    }
}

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

/// Global shortcut Control+Option+Space opens or closes the island from any app. Carbon's RegisterEventHotKey needs no
/// permission prompt (unlike an event tap) and no extra crate; the handler runs on the main thread.
pub fn register_hotkey(app: &AppHandle) {
    use std::ffi::c_void;
    use std::sync::OnceLock;
    use tauri::Emitter;
    #[repr(C)] struct EventTypeSpec { class: u32, kind: u32 }
    #[repr(C)] #[derive(Default)] struct EventHotKeyId { signature: u32, id: u32 }
    #[link(name = "Carbon", kind = "framework")]
    extern "C" {
        fn GetApplicationEventTarget() -> *mut c_void;
        fn InstallEventHandler(target: *mut c_void, handler: extern "C" fn(*mut c_void, *mut c_void, *mut c_void) -> i32, n: u32, types: *const EventTypeSpec, user: *mut c_void, out: *mut c_void) -> i32;
        fn RegisterEventHotKey(code: u32, mods: u32, id: EventHotKeyId, target: *mut c_void, options: u32, out: *mut *mut c_void) -> i32;
        fn GetEventKind(event: *mut c_void) -> u32;
        fn GetEventParameter(event: *mut c_void, name: u32, ty: u32, actual_ty: *mut u32, size: usize, actual_size: *mut usize, data: *mut c_void) -> i32;
    }
    static APP: OnceLock<AppHandle> = OnceLock::new();
    const KEYBOARD: u32 = 0x6b657962; // 'keyb'
    const HOTKEY_PRESSED: u32 = 5;
    const HOTKEY_RELEASED: u32 = 6;
    const DIRECT_OBJECT: u32 = 0x2d2d2d2d; // '----'
    const TYPE_HOTKEY_ID: u32 = 0x686b6964; // 'hkid'
    extern "C" fn handler(_: *mut c_void, event: *mut c_void, _: *mut c_void) -> i32 {
        let Some(a) = APP.get() else { return 0 };
        let mut id = EventHotKeyId::default();
        let ok = unsafe { GetEventParameter(event, DIRECT_OBJECT, TYPE_HOTKEY_ID, std::ptr::null_mut(), std::mem::size_of::<EventHotKeyId>(), std::ptr::null_mut(), &mut id as *mut _ as *mut c_void) };
        if ok != 0 { return 0; }
        let down = unsafe { GetEventKind(event) } == HOTKEY_PRESSED;
        match id.id {
            1 => { if down { let _ = a.emit("isle://toggle", ()); } } // Control+Option+Space: open or close
            2 => { let _ = a.emit("isle://voice", if down { "down" } else { "up" }); } // Control+Option+V: hold to talk
            _ => {}
        }
        0
    }
    if APP.set(app.clone()).is_err() { return; }
    const OPTION: u32 = 1 << 11;
    const CONTROL: u32 = 1 << 12;
    const SPACE: u32 = 49;
    const KEY_V: u32 = 9;
    unsafe {
        let specs = [EventTypeSpec { class: KEYBOARD, kind: HOTKEY_PRESSED }, EventTypeSpec { class: KEYBOARD, kind: HOTKEY_RELEASED }];
        let target = GetApplicationEventTarget();
        if InstallEventHandler(target, handler, 2, specs.as_ptr(), std::ptr::null_mut(), std::ptr::null_mut()) != 0 { return; }
        let mut out: *mut c_void = std::ptr::null_mut();
        let _ = RegisterEventHotKey(SPACE, CONTROL | OPTION, EventHotKeyId { signature: 0x49534c45, id: 1 }, target, 0, &mut out);
        let mut out2: *mut c_void = std::ptr::null_mut();
        if crate::voice::ENABLED { let _ = RegisterEventHotKey(KEY_V, CONTROL | OPTION, EventHotKeyId { signature: 0x49534c45, id: 2 }, target, 0, &mut out2); }
    }
}

/// System output volume (0..100) and mute, through AppleScript; no extra permission.
pub fn volume() -> Option<super::Volume> {
    let out = super::run("osascript", &["-e", "set v to get volume settings\nreturn (output volume of v as string) & \",\" & (output muted of v as string)"])?;
    let (lvl, muted) = out.split_once(',')?;
    Some(super::Volume { level: lvl.trim().parse().ok()?, muted: muted.trim() == "true" })
}

pub fn set_volume(level: u8, muted: bool) {
    let script = format!("set volume output volume {}\nset volume output muted {}", level.min(100), muted);
    let _ = super::run("osascript", &["-e", &script]);
}

/// Paste into the app in front (Cmd+V through System Events). Needs the Accessibility permission the first time.
pub fn paste() -> bool {
    super::run("osascript", &["-e", "tell application \"System Events\" to keystroke \"v\" using command down"]).is_some()
}

/// Press a named key `times` times in the app in front.
pub fn press(key: &str, times: u32) -> bool {
    let code = match key { "enter" => 36, "tab" => 48, "escape" => 53, "backspace" => 51, _ => return false };
    let script = format!("tell application \"System Events\"\nrepeat {times} times\nkey code {code}\nend repeat\nend tell");
    super::run("osascript", &["-e", &script]).is_some()
}

pub fn keys_hint() -> &'static str {
    "Allow Isle under System Settings > Privacy & Security > Accessibility, then try again"
}

/// Free space on the system drive in GB, when the OS tool can say.
pub fn disk_free_gb() -> Option<f64> {
    run("df", &["-k", "/"]).and_then(|o| super::parse_df_free_gb(&o))
}

/// The colour of the screen pixel under the pointer, as "#rrggbb". Uses the system `osascript` (pointer position) and
/// `screencapture` (one pixel); macOS asks for Screen Recording permission the first time. Nothing is saved.
pub fn pick_colour() -> Option<String> {
    let pos = run(
        "osascript",
        &["-l", "JavaScript", "-e", "ObjC.import('AppKit'); var p=$.NSEvent.mouseLocation; var h=$.NSScreen.screens.objectAtIndex(0).frame.size.height; Math.round(p.x)+','+Math.round(h-p.y)"],
    )?;
    let file = std::env::temp_dir().join(format!("isle-pick-{}.bmp", std::process::id()));
    let region = format!("{},1,1", pos.trim()); // "x,y" + ",1,1"
    let ok = run("screencapture", &["-x", "-t", "bmp", "-R", &region, file.to_str()?]).is_some();
    let bytes = std::fs::read(&file).ok();
    let _ = std::fs::remove_file(&file);
    if !ok { return None; }
    super::bmp_first_pixel_hex(&bytes?)
}

// ---- the system's own symbols (SF Symbols), drawn by macOS on request -------------------------------------------------
/// Each named symbol as a square PNG data URL. Nothing is bundled: the shapes come from the running system, and a name this
/// macOS does not have is left out. Must run on the main thread.
pub fn symbols(names: &[String]) -> std::collections::HashMap<String, String> {
    names.iter().filter_map(|n| unsafe { symbol(n) }.map(|png| (n.clone(), format!("data:image/png;base64,{}", super::base64(&png))))).collect()
}

unsafe fn symbol(name: &str) -> Option<Vec<u8>> {
    const SIDE: f64 = 48.0;
    let class = |c| AnyClass::get(c);
    let cname = std::ffi::CString::new(name).ok()?;
    let ns: *mut AnyObject = msg_send![class(c"NSString")?, stringWithUTF8String: cname.as_ptr()];
    let none: *mut AnyObject = std::ptr::null_mut();
    let img: *mut AnyObject = msg_send![class(c"NSImage")?, imageWithSystemSymbolName: ns, accessibilityDescription: none];
    if img.is_null() {
        return None;
    }
    let cfg: *mut AnyObject = msg_send![class(c"NSImageSymbolConfiguration")?, configurationWithPointSize: 34.0f64, weight: 0.0f64];
    let img: *mut AnyObject = msg_send![img, imageWithSymbolConfiguration: cfg];
    if img.is_null() {
        return None;
    }
    let size: CGSize = msg_send![img, size];
    let k = (SIDE / size.w.max(size.h)).min(1.0);
    let (w, h) = (size.w * k, size.h * k);
    let alloc: *mut AnyObject = msg_send![class(c"NSImage")?, alloc];
    let out: *mut AnyObject = msg_send![alloc, initWithSize: CGSize { w: SIDE, h: SIDE }];
    let _: () = msg_send![out, lockFocus];
    let _: () = msg_send![img, drawInRect: CGRect { o: CGPoint { x: (SIDE - w) / 2.0, y: (SIDE - h) / 2.0 }, s: CGSize { w, h } }];
    let _: () = msg_send![out, unlockFocus];
    let tiff: *mut AnyObject = msg_send![out, TIFFRepresentation];
    let _: () = msg_send![out, release];
    if tiff.is_null() {
        return None;
    }
    let rep: *mut AnyObject = msg_send![class(c"NSBitmapImageRep")?, imageRepWithData: tiff];
    if rep.is_null() {
        return None;
    }
    let props: *mut AnyObject = msg_send![class(c"NSDictionary")?, dictionary];
    let png: *mut AnyObject = msg_send![rep, representationUsingType: 4usize, properties: props];
    if png.is_null() {
        return None;
    }
    let len: usize = msg_send![png, length];
    let ptr: *const std::ffi::c_void = msg_send![png, bytes];
    (len > 0 && !ptr.is_null()).then(|| std::slice::from_raw_parts(ptr as *const u8, len).to_vec())
}
