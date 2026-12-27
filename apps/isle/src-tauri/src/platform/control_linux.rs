//! Doing things in other apps on Linux: open, type, press. Apps come from their `.desktop` files; keys go through a helper the
//! person has installed (`xdotool` on X11, `wtype` or `ydotool` on Wayland). UNVERIFIED: never run on Linux yet.
use super::voice_types::*;
use pure::{best, Entry};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> { m.lock().unwrap_or_else(|e| e.into_inner()) }
fn env(k: &str) -> String { std::env::var(k).unwrap_or_default() }
fn wayland() -> bool { !env("WAYLAND_DISPLAY").is_empty() || env("XDG_SESSION_TYPE").eq_ignore_ascii_case("wayland") }

/// Is this program installed? Looks along PATH without starting anything.
fn has(program: &str) -> bool {
    use std::os::unix::fs::PermissionsExt;
    let ok = |p: &Path| std::fs::metadata(p).is_ok_and(|m| m.is_file() && m.permissions().mode() & 0o111 != 0);
    if program.contains('/') { return ok(Path::new(program)); }
    std::env::split_paths(&env("PATH")).any(|d| ok(&d.join(program)))
}

/// An AppImage points library and data paths at its own files. Other apps must not inherit those, or they may not start.
fn clean(c: &mut Command) {
    let home = env("APPDIR");
    if home.is_empty() { return; }
    for (k, v) in std::env::vars() {
        if !v.contains(&home) { continue; }
        let kept: Vec<&str> = v.split(':').filter(|p| !p.starts_with(&home)).collect();
        if kept.iter().all(|p| p.is_empty()) { c.env_remove(&k); } else { c.env(&k, kept.join(":")); }
    }
    c.env_remove("APPIMAGE");
}

/// Programs Isle started. They keep running on their own; this only collects the ones that ended.
static STARTED: Mutex<Vec<Child>> = Mutex::new(Vec::new());

/// Start a program from its argument list. No shell, so nothing in a name or address can run as a command.
fn start(argv: &[String], dir: Option<&str>) -> bool {
    use std::os::unix::process::CommandExt;
    let Some((program, args)) = argv.split_first() else { return false };
    let mut c = Command::new(program);
    c.args(args).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).process_group(0);
    if let Some(d) = dir.filter(|d| Path::new(d).is_dir()) { c.current_dir(d); }
    clean(&mut c);
    let mut all = lock(&STARTED);
    all.retain_mut(|p| matches!(p.try_wait(), Ok(None)));
    match c.spawn() { Ok(p) => { all.push(p); true } Err(_) => false }
}

/// Run a helper to its end; its text goes in through stdin, so it never shows in the process list.
fn feed(program: &str, args: &[&str], text: &str) -> bool {
    use std::io::Write;
    let Ok(mut c) = Command::new(program).args(args).stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::null()).spawn() else { return false };
    let wrote = c.stdin.take().is_some_and(|mut i| i.write_all(text.as_bytes()).is_ok());
    c.wait().is_ok_and(|s| s.success()) && wrote
}

// ---- Apps ----
static APPS: Mutex<Option<(Instant, Vec<Entry>)>> = Mutex::new(None);

/// Where `.desktop` files live, most important first.
fn dirs() -> Vec<PathBuf> {
    let or = |k: &str, d: String| { let v = env(k); if v.is_empty() { d } else { v } };
    let home = env("HOME");
    let mut all = vec![or("XDG_DATA_HOME", format!("{home}/.local/share"))];
    all.extend(or("XDG_DATA_DIRS", "/usr/local/share:/usr/share".into()).split(':').map(String::from));
    all.extend([format!("{home}/.local/share/flatpak/exports/share"), "/var/lib/flatpak/exports/share".into(), "/var/lib/snapd/desktop".into()]);
    let mut seen = std::collections::HashSet::new();
    all.into_iter().filter(|d| d.starts_with('/') && seen.insert(d.trim_end_matches('/').to_string())).map(|d| Path::new(&d).join("applications")).collect()
}

fn collect(root: &Path, dir: &Path, depth: u8, out: &mut Vec<(String, PathBuf)>) {
    for e in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        let p = e.path();
        if p.is_dir() {
            if depth > 0 { collect(root, &p, depth - 1, out); }
        } else if p.extension().is_some_and(|x| x == "desktop") {
            // The id is the path below "applications" with dashes: that is how one folder overrides another.
            if let Ok(r) = p.strip_prefix(root) { out.push((r.to_string_lossy().replace('/', "-"), p)); }
        }
    }
}

fn read_apps() -> Vec<Entry> {
    let (lang, desktop) = ([env("LC_ALL"), env("LC_MESSAGES"), env("LANG")].into_iter().find(|v| !v.is_empty()).unwrap_or_default(), env("XDG_CURRENT_DESKTOP"));
    let (mut ids, mut names, mut out) = (std::collections::HashSet::new(), std::collections::HashSet::new(), Vec::new());
    for d in dirs() {
        let mut files = Vec::new();
        collect(&d, &d, 3, &mut files);
        files.sort();
        for (id, p) in files {
            // A hidden entry in the person's own folder also hides the system's one, so the id counts either way.
            if !ids.insert(id) { continue; }
            let Some(e) = std::fs::read_to_string(&p).ok().and_then(|t| pure::parse(&t, &lang, &desktop)) else { continue };
            if e.needs.as_deref().is_some_and(|n| !has(n)) { continue; }
            if names.insert(e.name.to_lowercase()) { out.push(e); }
        }
    }
    out.sort_by_cached_key(|e| e.name.to_lowercase());
    out
}

fn app_list(oldest: Duration) -> Vec<Entry> {
    let mut c = lock(&APPS);
    match &*c {
        Some((at, list)) if at.elapsed() < oldest => list.clone(),
        _ => { let list = read_apps(); *c = Some((Instant::now(), list.clone())); list }
    }
}

fn find(name: &str) -> Option<Entry> {
    let pick = |l: Vec<Entry>| best(name, l.iter().map(|e| e.name.as_str())).map(|i| l[i].clone());
    pick(app_list(Duration::from_secs(300))).or_else(|| pick(app_list(Duration::from_secs(5)))) // just installed?
}

pub fn apps() -> Vec<String> { app_list(Duration::from_secs(300)).into_iter().map(|e| e.name).collect() }

/// X11 only: on Wayland `xdotool` sees nothing but old X11 apps and would name the wrong one.
pub fn front_app() -> Option<String> {
    if wayland() || !has("xdotool") { return None; }
    let class = super::run("xdotool", &["getactivewindow", "getwindowclassname"]).filter(|c| !c.is_empty())?;
    let known = app_list(Duration::from_secs(300)).into_iter().find(|e| e.classes().iter().any(|c| c.eq_ignore_ascii_case(&class)));
    Some(known.map(|e| e.name).unwrap_or(class))
}

/// The app's window on X11, newest first.
fn window_of(e: &Entry) -> Option<String> {
    if wayland() || !has("xdotool") { return None; }
    e.classes().iter().find_map(|c| super::run("xdotool", &["search", "--onlyvisible", "--class", &format!("^{}$", pure::literal(c))])).and_then(|ids| ids.lines().last().map(String::from)).filter(|i| !i.is_empty())
}

/// Opens (or brings forward) the app that best matches a spoken name; returns its real name.
pub fn open_app(name: &str) -> Result<String, String> {
    let e = find(name).ok_or_else(|| format!("No app called {} was found", name.trim()))?;
    if let Some(id) = window_of(&e) {
        if super::run("xdotool", &["windowactivate", &id]).is_some() { return Ok(e.name); }
    }
    if start(&e.argv, e.dir.as_deref()) { Ok(e.name) } else { Err(format!("{} did not start", e.name)) }
}

/// Asks its window to close, as the X button does, so the app can still offer to save. Nothing is ever forced.
pub fn quit_app(name: &str) -> Result<String, String> {
    if wayland() { return Err("Closing other apps is not possible on Wayland yet".into()); }
    if !has("xdotool") { return Err("Closing apps needs xdotool. Install it with your package manager".into()); }
    let e = find(name).ok_or_else(|| format!("No app called {} was found", name.trim()))?;
    let id = window_of(&e).ok_or_else(|| format!("{} is not open", e.name))?;
    if super::run("xdotool", &["windowquit", &id]).is_some() { Ok(e.name) } else { Err(format!("{} could not be closed. A newer xdotool may be needed", e.name)) }
}

/// `url` is already checked by the caller.
pub fn open_url(url: &str) -> Result<(), String> {
    if !has("xdg-open") { return Err("Opening addresses needs xdg-utils. Install it with your package manager".into()); }
    if start(&["xdg-open".into(), url.into()], None) { Ok(()) } else { Err("That address could not be opened".into()) }
}

// ---- Keys, text and scrolling ----
fn missing(what: &str) -> String {
    if wayland() { format!("{what} needs a helper on Wayland. Install wtype (Sway, Hyprland), or ydotool with its ydotoold service (any desktop)") }
    else { format!("{what} needs xdotool. Install it with your package manager") }
}
const REFUSED: &str = "The helper that sends keys did not work. On GNOME, use ydotool and start its ydotoold service";

/// "cmd+shift+t", "enter", "f5". `cmd` means Control on Windows and Linux.
pub fn keys(combo: &str, times: u32) -> Result<(), String> {
    let (mods, key) = pure::combo(combo).ok_or_else(|| format!("Isle does not know the key {}", combo.trim()))?;
    let times = times.clamp(1, 200) as usize;
    if !wayland() {
        if !has("xdotool") { return Err(missing("Pressing keys")); }
        let one = mods.iter().copied().chain([key.as_str()]).collect::<Vec<_>>().join("+");
        let mut args = vec!["key", "--clearmodifiers"];
        args.extend(std::iter::repeat_n(one.as_str(), times));
        return super::run("xdotool", &args).map(|_| ()).ok_or_else(|| "The key could not be sent".into());
    }
    let (w, y) = (has("wtype"), has("ydotool"));
    if !w && !y { return Err(missing("Pressing keys")); }
    // GNOME refuses wtype, so ydotool is the second try.
    if w && super::run("wtype", &refs(&pure::wtype_args(&mods, &key, times))).is_some() { return Ok(()); }
    if y {
        let codes = pure::ydotool_args(&mods, &key, times).ok_or_else(|| format!("Isle cannot press {} with ydotool", combo.trim()))?;
        if super::run("ydotool", &refs(&codes)).is_some() { return Ok(()); }
    }
    Err(REFUSED.into())
}
fn refs(v: &[String]) -> Vec<&str> { v.iter().map(String::as_str).collect() }

/// Something private is only taken by voice where it can be heard on the computer itself, which Linux offers no way for yet.
const NOT_HERE: &str = "Isle cannot hear something private on Linux yet. Use the saved sign-in of the browser or password manager, or let them type it";
pub fn private_spot(_n: Option<u32>) -> Result<PrivateSpot, String> { Err(NOT_HERE.into()) }
pub fn private_fill(_n: Option<u32>, _site: &str, _text: &str) -> Result<(), String> { Err(NOT_HERE.into()) }

/// Types into the app in front without touching the clipboard.
pub fn type_text(text: &str) -> Result<(), String> {
    let text: String = text.replace("\r\n", "\n").chars().filter(|c| !c.is_control() || matches!(c, '\n' | '\t')).collect();
    if text.is_empty() { return Ok(()); }
    if !wayland() {
        if !has("xdotool") { return Err(missing("Typing")); }
        return if feed("xdotool", &["type", "--clearmodifiers", "--delay", "2", "--file", "-"], &text) { Ok(()) } else { Err("The text could not be typed".into()) };
    }
    let (w, y) = (has("wtype"), has("ydotool"));
    if !w && !y { return Err(missing("Typing")); }
    if w && feed("wtype", &["-"], &text) { return Ok(()); }
    if y {
        // ydotool presses the keys of a US keyboard and silently skips everything else.
        if !text.is_ascii() { return Err("ydotool can only type plain English letters and signs. wtype types everything, where the desktop allows it".into()); }
        if feed("ydotool", &["type", "--key-delay", "3", "--key-hold", "3", "--file", "-"], &text) { return Ok(()); }
    }
    Err(REFUSED.into())
}

/// Takes back `text`, which was just typed.
pub fn erase(text: &str) -> Result<bool, String> { keys("backspace", text.chars().count() as u32).map(|_| true) }

/// Positive scrolls down, negative up.
pub fn scroll(lines: i32) -> Result<(), String> {
    if lines == 0 { return Ok(()); }
    let notches = (lines.abs() + 2) / 3; // one wheel notch usually moves three lines
    if !wayland() {
        if !has("xdotool") { return Err(missing("Scrolling")); }
        return super::run("xdotool", &["click", "--repeat", &notches.to_string(), "--delay", "8", if lines > 0 { "5" } else { "4" }]).map(|_| ()).ok_or_else(|| "Scrolling did not work".into());
    }
    if !has("ydotool") { return Err("Scrolling on Wayland needs ydotool and its ydotoold service".into()); }
    // The wheel counts up as positive.
    super::run("ydotool", &["mousemove", "--wheel", "-x", "0", "-y", &(-lines.signum() * notches).to_string()]).map(|_| ()).ok_or_else(|| REFUSED.into())
}

/// What the front window shows, from the accessibility tree. Password fields are never read.
pub fn read_screen() -> Result<Screen, String> { Err("Reading the screen does not work on Linux yet".into()) }
/// Act on element `n` of the last `read_screen`: "press", "focus" or "set" (with `text`). Refuses if it changed.
pub fn act(_n: u32, _action: &str, _text: &str) -> Result<String, String> { Err("Pressing buttons in other apps does not work on Linux yet".into()) }
/// True when the system lets Isle type and read other apps: here, when a helper that sends keys is installed.
pub fn allowed(_ask: bool) -> bool { if wayland() { has("wtype") || has("ydotool") } else { has("xdotool") } }

/// Brings one window of an app forward, by a word from its title.
pub fn raise_window(app: &str, title: &str) -> Result<String, String> {
    let name = open_app(app)?;
    if title.trim().is_empty() { return Ok(name); }
    if wayland() || !has("xdotool") { return Err("Choosing one window of an app needs X11 and xdotool".into()); }
    let id = super::run("xdotool", &["search", "--onlyvisible", "--name", &pure::literal(title.trim())]).and_then(|ids| ids.lines().last().map(String::from)).filter(|i| !i.is_empty()).ok_or_else(|| format!("No window is called {title}"))?;
    super::run("xdotool", &["windowactivate", "--sync", &id]).map(|_| format!("{name}, {title}")).ok_or_else(|| "That window could not be brought forward".into())
}

/// Opens a terminal in `dir` with `program` working on `prompt`. Arguments go over one by one, so no shell reads the prompt.
pub fn in_terminal(dir: &Path, program: &Path, prompt: &str) -> Result<(), String> {
    for (t, e) in [("x-terminal-emulator", "-e"), ("gnome-terminal", "--"), ("ptyxis", "--"), ("konsole", "-e"), ("kitty", ""), ("ghostty", "-e"), ("alacritty", "-e"), ("foot", ""), ("xfce4-terminal", "-x"), ("xterm", "-e")] {
        if !has(t) { continue; }
        let argv: Vec<String> = [t, e].into_iter().filter(|a| !a.is_empty()).map(String::from).chain([program.to_string_lossy().to_string()]).chain((!prompt.is_empty()).then(|| prompt.to_string())).collect();
        if start(&argv, Some(&dir.to_string_lossy())) { return Ok(()); }
    }
    Err("No terminal was found".into())
}

// ---- Eyes and pointer: X11 with xdotool and ImageMagick. Wayland gives no app a picture without asking every time. ----

/// The part of the screen that was last looked at. Points in its picture mean nothing without it.
#[derive(Clone, Default, PartialEq)]
struct View { id: String, x: i32, y: i32, w: i32, h: i32, px: (i32, i32), grey: Vec<u8> }
static VIEW: Mutex<Option<View>> = Mutex::new(None);
const NO_PICTURE: &str = "The screen could not be captured";

/// What a helper writes, as it is.
fn bytes(program: &str, args: &[&str]) -> Option<Vec<u8>> {
    let mut c = Command::new(program);
    c.args(args).stdin(Stdio::null()).stderr(Stdio::null());
    clean(&mut c);
    c.output().ok().filter(|o| o.status.success() && !o.stdout.is_empty()).map(|o| o.stdout)
}

impl View {
    fn crop(&self) -> String { format!("{}x{}+{}+{}", self.w, self.h, self.x, self.y) }
    fn glance(&self) -> Option<Vec<u8>> { bytes("import", &["-silent", "-window", "root", "-crop", &self.crop(), "+repage", "-resize", "96x60!", "-colorspace", "Gray", "-depth", "8", "gray:-"]).filter(|g| g.len() == 96 * 60) }
    fn point(&self, x: f64, y: f64) -> Option<(i32, i32)> {
        (x >= 0.0 && y >= 0.0 && x <= self.px.0 as f64 && y <= self.px.1 as f64 && self.px.0 > 0 && self.px.1 > 0)
            .then(|| (self.x + (x / self.px.0 as f64 * self.w as f64) as i32, self.y + (y / self.px.1 as f64 * self.h as f64) as i32))
    }
}

pub fn access() -> Access { let see = sight_allowed(false); Access { touch: allowed(false), see, reopen: false } }
pub fn print_access() {}
pub fn give_back() {}
pub fn sight_allowed(_ask: bool) -> bool { !wayland() && has("xdotool") && has("import") }

/// Where a window is, or the whole screen without one.
fn place(id: Option<&str>) -> Option<(i32, i32, i32, i32)> {
    let (sw, sh) = { let s = super::run("xdotool", &["getdisplaygeometry"])?; let mut n = s.split_whitespace().filter_map(|v| v.parse::<i32>().ok()); (n.next()?, n.next()?) };
    let Some(id) = id else { return Some((0, 0, sw, sh)) };
    let g = super::run("xdotool", &["getwindowgeometry", "--shell", id])?;
    let of = |k: &str| g.lines().find_map(|l| l.strip_prefix(k)?.strip_prefix('=')?.trim().parse::<i32>().ok());
    let (x, y, w, h) = (of("X")?, of("Y")?, of("WIDTH")?, of("HEIGHT")?);
    let (l, t) = (x.max(0), y.max(0));
    Some((l, t, (x + w).min(sw) - l, (y + h).min(sh) - t)).filter(|r| r.2 > 8 && r.3 > 8)
}

/// Reading a game board without a model is not there on Linux yet.
pub fn board(_x: f64, _y: f64, _size: f64, _n: usize) -> Result<Vec<u8>, String> { Err("Isle cannot see the screen on Linux yet".into()) }
/// A picture of the window in front (or of the whole screen), taken once it has stopped moving.
/// Looking closer at a part is not there on Linux yet.
pub fn shot(whole: bool, part: Option<[f64; 4]>) -> Result<Shot, String> {
    if part.is_some() { return Err("Isle cannot look closer on Linux yet".into()); }
    if !sight_allowed(false) { return Err("Seeing the screen needs X11 with xdotool and ImageMagick".into()); }
    let app = front_app().unwrap_or_default().to_lowercase();
    if ["1password", "bitwarden", "keepass", "seahorse", "kwalletmanager", "enpass"].iter().any(|s| app.contains(s)) { return Err("Isle does not look at password managers".into()); }
    let id = super::run("xdotool", &["getactivewindow"]).filter(|i| !i.is_empty()).ok_or("No app is in front")?;
    let (x, y, w, h) = place((!whole).then_some(id.as_str())).ok_or(NO_PICTURE)?;
    let before = lock(&VIEW).take();
    let k = (1280.0 / w.max(h) as f64).min(1.0);
    let mut v = View { id: if whole { String::new() } else { id }, x, y, w, h, px: (((w as f64 * k) as i32).max(1), ((h as f64 * k) as i32).max(1)), grey: vec![] };
    let until = Instant::now() + Duration::from_millis(1300);
    v.grey = v.glance().ok_or(NO_PICTURE)?;
    while Instant::now() < until {
        std::thread::sleep(Duration::from_millis(60));
        let now = v.glance().ok_or(NO_PICTURE)?;
        let still = differ(&v.grey, &now) == 0;
        v.grey = now;
        if still { break; }
    }
    let (width, height) = v.px;
    let jpeg = bytes("import", &["-silent", "-window", "root", "-crop", &v.crop(), "+repage", "-resize", &format!("{width}x{height}!"), "-quality", "65", "jpeg:-"]).ok_or(NO_PICTURE)?;
    let changed = before.is_none_or(|b| b.id != v.id || b.crop() != v.crop() || differ(&b.grey, &v.grey) > 0);
    *lock(&VIEW) = Some(v);
    Ok(Shot { jpeg, width, height, changed })
}

/// Goes up when nobody waits for a change any more.
static WATCH: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
pub fn unwatch() { WATCH.fetch_add(1, std::sync::atomic::Ordering::Relaxed); }

/// Waits until what was last looked at changes, without a model in the loop. True when it did.
pub fn watch(most: Duration) -> bool {
    let me = WATCH.fetch_add(1, std::sync::atomic::Ordering::Relaxed) + 1;
    let Some(mut v) = lock(&VIEW).clone() else { std::thread::sleep(Duration::from_millis(500)); return false };
    let mut until = Instant::now() + most;
    // What Isle did itself just before does not count: let that come to rest and wait for the next change. That one may
    // already have come and gone, so then the wait is short and a new look tells.
    std::thread::sleep(Duration::from_millis(120));
    if v.glance().is_some_and(|g| differ(&v.grey, &g) > 0) {
        until = Instant::now() + most.min(Duration::from_secs(6));
        let mut last = vec![];
        for _ in 0..12 { let Some(g) = v.glance() else { break }; let still = differ(&last, &g) == 0; last = g; if still { break; } std::thread::sleep(Duration::from_millis(90)); }
        v.grey = last;
    }
    while Instant::now() < until && WATCH.load(std::sync::atomic::Ordering::Relaxed) == me {
        if v.glance().is_some_and(|g| differ(&v.grey, &g) > 0) { return true; }
        std::thread::sleep(Duration::from_millis(900));
    }
    false
}

/// X11 cannot tell the person's input from Isle's own, so this never makes Isle wait.
pub fn untouched() -> f64 { 1e6 }
pub fn scrolled() -> f64 { 1e6 }
/// Isle's see-through window does not work here yet, so nothing is drawn.
pub fn desk(_x: f64, _y: f64) -> Option<(f64, f64)> { None }
pub fn outline_of(_n: u32) -> Option<(f64, f64, f64, f64)> { None }

/// The window that has the keys. What kind of place the cursor is in is not known here, so it counts as a text box: better one question too many.
pub fn focus_spot() -> Option<Spot> {
    let title = if wayland() { None } else { super::run("xdotool", &["getactivewindow", "getwindowname"]) }?;
    Some(Spot { app: front_app().unwrap_or_default(), title, role: "field", ..Default::default() })
}
/// Linux tells only which window is in front, so Isle asks more often here.
pub fn field_here() -> Result<Field, String> {
    if !allowed(false) { return Err(missing("Pasting")); }
    Ok(focus_spot().map(|s| Field { app: s.app, title: s.title, ..Default::default() }).unwrap_or_default())
}
/// One line is typed, which leaves the clipboard alone. More is pasted and stays on it.
pub fn paste(what: Option<super::Lent>) -> Result<(), String> { super::paste_simply(what, || keys("ctrl+v", 1), type_text) }
pub fn under(_x: f64, _y: f64) -> Option<Spot> { None }

/// "click", "double", "right", "move" or "drag" (from the first point to the second), in the pixels of the last picture.
/// `held`: keys held down meanwhile; not on Linux yet.
pub fn pointer(kind: &str, from: (f64, f64), to: (f64, f64), held: &str) -> Result<(), String> {
    if !held.trim().is_empty() { return Err("Holding a key while clicking does not work on Linux yet".into()); }
    if kind == "show" { return Err("Pointing something out does not work on Linux yet".into()); }
    let v = lock(&VIEW).clone().ok_or("Look at the screen first")?;
    if !v.id.is_empty() && super::run("xdotool", &["getactivewindow"]).as_deref() != Some(v.id.as_str()) { return Err("The window changed, so Isle left it alone".into()); }
    let outside = || "That point is outside the picture".to_string();
    let (a, b) = (v.point(from.0, from.1).ok_or_else(outside)?, v.point(to.0, to.1).ok_or_else(outside)?);
    if kind != "move" && [a, b].into_iter().any(|p| crate::on_island(p.0 as f64, p.1 as f64)) { return Err(crate::OWN.into()); }
    let s = |n: i32| n.to_string();
    let (ax, ay, mx, my, bx, by) = (s(a.0), s(a.1), s((a.0 + b.0) / 2), s((a.1 + b.1) / 2), s(b.0), s(b.1));
    let mut args = vec!["mousemove", &ax, &ay, "sleep", "0.03"];
    match kind {
        "move" => {}
        "right" => args.extend(["click", "3"]),
        "double" => args.extend(["click", "--repeat", "2", "--delay", "60", "1"]),
        "triple" => args.extend(["click", "--repeat", "3", "--delay", "60", "1"]),
        "drag" => args.extend(["mousedown", "1", "sleep", "0.09", "mousemove", &mx, &my, "sleep", "0.06", "mousemove", &bx, &by, "sleep", "0.08", "mouseup", "1"]),
        _ => args.extend(["click", "1"]),
    }
    super::run("xdotool", &args).map(|_| ()).ok_or_else(|| "The pointer could not be moved".into())
}

/// Everything that can be tested without Linux.
/// Helpers with a window each: only on macOS so far.
pub fn seats() -> bool { false }
pub fn sit(_app: &str, _url: &str, _slot: usize, _of: usize) -> Result<String, String> { Err("Several helpers at once work only on macOS so far".into()) }
pub fn leave() {}
pub fn seated() -> bool { false }
pub fn tidy_up() -> usize { 0 }
/// Not known here yet.
pub fn locked() -> bool { false }
pub fn menu(_path: &[String]) -> Result<String, String> { Err("Menus by name work only on macOS so far. Use the keyboard or a click".into()) }

mod pure {
    // ---- .desktop files ----
    #[derive(Clone, Debug, Default, PartialEq)]
    pub struct Entry { pub name: String, pub argv: Vec<String>, pub dir: Option<String>, pub needs: Option<String>, class: Option<String> }
    impl Entry {
        /// Names its windows may carry: what the file says, else the program's own name.
        pub fn classes(&self) -> Vec<String> {
            let file = |s: &String| s.rsplit('/').next().unwrap_or("").to_string();
            // Runners and wrappers say nothing about the app.
            let exe = self.argv.first().map(file).filter(|f| !matches!(f.as_str(), "" | "env" | "sh" | "bash" | "flatpak" | "snap" | "python" | "python3" | "java" | "gjs" | "electron"));
            self.class.iter().cloned().chain(exe).collect()
        }
    }

    /// One app, or None for anything that should not be offered: hidden, not an app, needs a terminal, for another desktop, Isle.
    pub fn parse(text: &str, locale: &str, desktop: &str) -> Option<Entry> {
        let mut keys = std::collections::HashMap::new();
        let mut inside = false;
        for line in text.lines().map(str::trim) {
            if line.starts_with('[') { inside = line == "[Desktop Entry]"; continue; }
            if !inside || line.starts_with('#') { continue; }
            if let Some((k, v)) = line.split_once('=') { keys.entry(k.trim()).or_insert(v.trim()); }
        }
        let get = |k: &str| keys.get(k).map(|v| unescape(v)).filter(|v| !v.is_empty());
        let yes = |k: &str| keys.get(k).is_some_and(|v| v.eq_ignore_ascii_case("true"));
        let here = |k: &str| keys.get(k).map(|v| v.split(';').any(|d| !d.is_empty() && desktop.split(':').any(|x| x.eq_ignore_ascii_case(d))));
        if keys.get("Type") != Some(&"Application") || yes("NoDisplay") || yes("Hidden") || yes("Terminal") { return None; }
        if here("OnlyShowIn") == Some(false) || here("NotShowIn") == Some(true) { return None; }
        // "de_AT.UTF-8@euro": try Name[de_AT], then Name[de], then Name.
        let lang = locale.split(['.', '@']).next().unwrap_or("");
        let short = lang.split('_').next().unwrap_or("");
        let name = [lang, short].iter().filter(|l| !l.is_empty()).find_map(|l| get(&format!("Name[{l}]"))).or_else(|| get("Name"))?;
        let argv = exec(&get("Exec")?)?;
        let own = argv[0].rsplit('/').next() == Some("isle");
        (!own && !name.to_lowercase().contains("uninstall")).then_some(Entry { name, argv, dir: get("Path"), needs: get("TryExec"), class: get("StartupWMClass") })
    }

    fn unescape(v: &str) -> String {
        let (mut out, mut c) = (String::new(), v.chars());
        while let Some(x) = c.next() {
            if x != '\\' { out.push(x); continue; }
            match c.next() { Some('s') => out.push(' '), Some('n') => out.push('\n'), Some('t') => out.push('\t'), Some('r') => out.push('\r'), Some('\\') | None => out.push('\\'), Some(o) => { out.push('\\'); out.push(o); } }
        }
        out
    }

    /// The Exec line as an argument list, without its field codes (%U and friends stand for files Isle does not pass).
    pub fn exec(line: &str) -> Option<Vec<String>> {
        let (mut out, mut word, mut open, mut quoted) = (Vec::new(), String::new(), false, false);
        let mut c = line.chars();
        while let Some(x) = c.next() {
            match x {
                '"' => { quoted = !quoted; open = true; }
                '\\' if quoted => word.push(c.next()?),
                '%' => match c.next()? { '%' => { word.push('%'); open = true; } _ => {} },
                x if x.is_whitespace() && !quoted => { if open || !word.is_empty() { out.push(std::mem::take(&mut word)); } open = false; }
                x => word.push(x),
            }
        }
        if quoted { return None; } // broken line: better not to guess
        if open || !word.is_empty() { out.push(word); }
        out.first().is_some_and(|p| !p.is_empty()).then_some(out)
    }

    /// Text as itself inside a search pattern.
    pub fn literal(s: &str) -> String {
        s.chars().flat_map(|c| if "\\.^$*+?()[]{}|".contains(c) { vec!['\\', c] } else { vec![c] }).collect()
    }

    // ---- Matching a spoken name. Kept the same as in control_windows.rs. ----
    /// Lower case words only: "Notepad++" -> "notepad plus plus".
    fn words(s: &str) -> String {
        let s = s.to_lowercase().replace('+', " plus ").replace('&', " and ");
        s.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).collect::<Vec<_>>().join(" ")
    }

    fn typos(a: &str, b: &str) -> usize {
        let b: Vec<char> = b.chars().collect();
        let mut row: Vec<usize> = (0..=b.len()).collect();
        for (i, x) in a.chars().enumerate() {
            let mut diag = row[0];
            row[0] = i + 1;
            for (j, y) in b.iter().enumerate() {
                let next = (diag + (x != *y) as usize).min(row[j] + 1).min(row[j + 1] + 1);
                diag = row[j + 1];
                row[j + 1] = next;
            }
        }
        row[b.len()]
    }

    /// 0: no match. Higher is better.
    fn score(q: &str, name: &str) -> i32 {
        let n = words(name);
        if q.is_empty() || n.is_empty() { return 0; }
        let (qt, nt): (Vec<&str>, Vec<&str>) = (q.split(' ').collect(), n.split(' ').collect());
        let (qc, nc) = (qt.concat(), nt.concat());
        let len = qc.chars().count();
        let spare = (nt.len() as i32 - qt.len() as i32).clamp(0, 9);
        if q == n { return 100; }
        if qc == nc { return 97; }
        if qt.iter().all(|t| nt.contains(t)) { return 90 - spare; }
        if len >= 3 && nc.starts_with(&qc) { return 78 - spare; }
        if len >= 3 && qt.iter().all(|t| nt.iter().any(|w| w.starts_with(t))) { return 70 - spare; }
        if nc.chars().count() >= 4 && nt.iter().all(|t| qt.contains(t)) { return 62; }
        if len >= 3 && nt.len() >= 3 && nt.iter().filter_map(|t| t.chars().next()).collect::<String>() == qc { return 60; }
        // Misheard: one wrong letter in five, against the whole name or, for a single word, any word of it.
        let slack = len / 5;
        let d = if qt.len() == 1 { nt.iter().map(|t| typos(&qc, t)).min().unwrap_or(99).min(typos(&qc, &nc)) } else { typos(&qc, &nc) };
        if slack > 0 && d <= slack { 50 - 4 * d as i32 - spare } else { 0 }
    }

    /// Which name a person most likely meant. The shorter name wins a tie.
    pub fn best<'a>(spoken: &str, names: impl Iterator<Item = &'a str>) -> Option<usize> {
        let mut q = words(spoken);
        for lead in ["the ", "my "] { if let Some(r) = q.strip_prefix(lead) { q = r.to_string(); } }
        for tail in [" app", " application"] { if let Some(r) = q.strip_suffix(tail) { q = r.to_string(); } }
        // What people call it, next to what they said: "files" may also be the real name.
        let also = match q.as_str() { "vs code" | "vscode" | "v s code" | "code" => "visual studio code", "explorer" | "files" => "file explorer", "cmd" => "command prompt", _ => "" };
        names.enumerate().map(|(i, n)| (score(&q, n).max(score(also, n) - 1), std::cmp::Reverse(n.len()), std::cmp::Reverse(i))).filter(|x| x.0 > 0).max().map(|x| x.2.0)
    }

    // ---- Keys ----
    /// "cmd+shift+t" -> (["ctrl", "shift"], "t"). The key is an X keysym name, which xdotool and wtype both use.
    pub fn combo(s: &str) -> Option<(Vec<&'static str>, String)> {
        let s = s.trim().to_lowercase();
        // "ctrl++" means the plus key.
        let (front, last) = if s == "+" { ("", "+") } else if let Some(f) = s.strip_suffix("++") { (f, "+") } else { s.rsplit_once('+').unwrap_or(("", &s)) };
        let mut mods = Vec::new();
        for m in front.split('+').map(str::trim).filter(|m| !m.is_empty()) {
            let v = modifier(m)?;
            if !mods.contains(&v) { mods.push(v); }
        }
        let last = last.trim();
        let key = match modifier(last) {
            Some("ctrl") => "Control_L".into(), Some("shift") => "Shift_L".into(), Some("alt") => "Alt_L".into(), Some(_) => "Super_L".into(),
            None => named(last)?,
        };
        Some((mods, key))
    }

    fn modifier(s: &str) -> Option<&'static str> {
        Some(match s {
            "cmd" | "command" | "ctrl" | "control" | "cmdorctrl" => "ctrl",
            "shift" => "shift",
            "alt" | "option" | "opt" => "alt",
            "win" | "windows" | "super" | "meta" => "super",
            _ => return None,
        })
    }

    /// (what people say, keysym, evdev code on a US keyboard). The code is what ydotool wants.
    const KEYS: &[(&str, &str, u16)] = &[
        ("enter", "Return", 28), ("return", "Return", 28), ("tab", "Tab", 15), ("escape", "Escape", 1), ("esc", "Escape", 1), ("space", "space", 57),
        ("backspace", "BackSpace", 14), ("delete", "Delete", 111), ("del", "Delete", 111), ("forwarddelete", "Delete", 111), ("insert", "Insert", 110),
        ("left", "Left", 105), ("right", "Right", 106), ("up", "Up", 103), ("down", "Down", 108), ("home", "Home", 102), ("end", "End", 107),
        ("pageup", "Page_Up", 104), ("page up", "Page_Up", 104), ("pagedown", "Page_Down", 109), ("page down", "Page_Down", 109),
        ("printscreen", "Print", 99), ("print screen", "Print", 99), ("menu", "Menu", 127), ("capslock", "Caps_Lock", 58), ("caps lock", "Caps_Lock", 58),
        ("volumemute", "XF86AudioMute", 113), ("mute", "XF86AudioMute", 113), ("volumedown", "XF86AudioLowerVolume", 114), ("volumeup", "XF86AudioRaiseVolume", 115),
        ("nexttrack", "XF86AudioNext", 163), ("previoustrack", "XF86AudioPrev", 165), ("playpause", "XF86AudioPlay", 164),
        ("plus", "plus", 0), ("+", "plus", 0), ("minus", "minus", 12), ("-", "minus", 12), ("=", "equal", 13), ("[", "bracketleft", 26), ("]", "bracketright", 27),
        (";", "semicolon", 39), ("'", "apostrophe", 40), ("`", "grave", 41), ("\\", "backslash", 43), (",", "comma", 51), ("comma", "comma", 51),
        (".", "period", 52), ("period", "period", 52), ("dot", "period", 52), ("/", "slash", 53), ("slash", "slash", 53), ("?", "question", 0),
        ("ctrl", "Control_L", 29), ("shift", "Shift_L", 42), ("alt", "Alt_L", 56), ("super", "Super_L", 125),
    ];

    fn named(s: &str) -> Option<String> {
        if s.len() == 1 && s.as_bytes()[0].is_ascii_alphanumeric() { return Some(s.into()); }
        if let Some(n) = s.strip_prefix('f').and_then(|n| n.parse::<u16>().ok()) { return (1..=24).contains(&n).then(|| format!("F{n}")); }
        KEYS.iter().find(|k| k.0 == s).map(|k| k.1.to_string())
    }

    pub fn wtype_args(mods: &[&str], key: &str, times: usize) -> Vec<String> {
        // wtype calls the Windows key "logo".
        let m = |flag: &str, m: &str| [flag.to_string(), if m == "super" { "logo".into() } else { m.to_string() }];
        let mut a: Vec<String> = mods.iter().flat_map(|x| m("-M", x)).collect();
        for _ in 0..times { a.extend(["-P", key, "-p", key].map(String::from)); }
        a.extend(mods.iter().rev().flat_map(|x| m("-m", x)));
        a
    }

    fn evdev(key: &str) -> Option<(u16, bool)> {
        if key == "plus" { return Some((13, true)); } // Shift and "="
        if key == "question" { return Some((53, true)); }
        if let Some(n) = key.strip_prefix('F').and_then(|n| n.parse::<u16>().ok()) { return Some((match n { 1..=10 => 58 + n, 11 | 12 => 76 + n, _ => 170 + n }, false)); }
        if let [b] = key.as_bytes() {
            // Where the letters and digits sit, row by row.
            for (row, first) in [("1234567890", 2u16), ("qwertyuiop", 16), ("asdfghjkl", 30), ("zxcvbnm", 44)] {
                if let Some(i) = row.bytes().position(|x| x == *b) { return Some((first + i as u16, false)); }
            }
        }
        KEYS.iter().find(|k| k.1 == key && k.2 != 0).map(|k| (k.2, false))
    }

    /// "key 29:1 20:1 20:0 29:0": code, then 1 for down and 0 for up.
    pub fn ydotool_args(mods: &[&str], key: &str, times: usize) -> Option<Vec<String>> {
        let (code, shift) = evdev(key)?;
        let mut held: Vec<u16> = mods.iter().filter_map(|m| KEYS.iter().find(|k| k.0 == *m).map(|k| k.2)).collect();
        if shift && !held.contains(&42) { held.push(42); }
        let mut a = vec!["key".to_string()];
        a.extend(held.iter().map(|h| format!("{h}:1")));
        for _ in 0..times { a.extend([format!("{code}:1"), format!("{code}:0")]); }
        a.extend(held.iter().rev().map(|h| format!("{h}:0")));
        Some(a)
    }
#[cfg(test)]
    mod tests {
        use super::*;
        fn v(a: &[&str]) -> Vec<String> { a.iter().map(|s| s.to_string()).collect() }

        #[test]
        fn exec_lines_become_arguments() {
            assert_eq!(exec("firefox %u"), Some(v(&["firefox"])));
            assert_eq!(exec("\"/opt/My App/run\" --name \"a \\\"b\\\"\" %F"), Some(v(&["/opt/My App/run", "--name", "a \"b\""])));
            assert_eq!(exec("/usr/bin/flatpak run --file-forwarding org.x.Y @@u %U @@"), Some(v(&["/usr/bin/flatpak", "run", "--file-forwarding", "org.x.Y", "@@u", "@@"])));
            assert_eq!(exec("calc --scale=100%% \"\""), Some(v(&["calc", "--scale=100%", ""])));
            assert_eq!(exec("env A=1 app; rm -rf x"), Some(v(&["env", "A=1", "app;", "rm", "-rf", "x"]))); // no shell: just odd arguments
            for bad in ["", "  ", "\"open", "%U"] { assert_eq!(exec(bad), None, "{bad}"); }
        }

        const ENTRY: &str = "# hi\n[Desktop Entry]\nType=Application\nName=Files\nName[de]=Dateien\nExec=nautilus --new-window %U\nTryExec=nautilus\nStartupWMClass=org.gnome.Nautilus\n[Desktop Action new]\nName=New window\nExec=other\n";
        #[test]
        fn desktop_files_are_read() {
            let e = parse(ENTRY, "en_US.UTF-8", "GNOME").unwrap();
            assert_eq!((e.name.as_str(), &e.argv, e.needs.as_deref()), ("Files", &v(&["nautilus", "--new-window"]), Some("nautilus")));
            assert_eq!(e.classes(), v(&["org.gnome.Nautilus", "nautilus"]));
            assert_eq!(parse(ENTRY, "de_AT.UTF-8", "").unwrap().name, "Dateien");
        }
        #[test]
        fn hidden_and_foreign_entries_are_left_out() {
            let with = |extra: &str, desk: &str| parse(&ENTRY.replace("TryExec=nautilus\n", extra), "", desk).is_some();
            assert!(with("", "KDE") && with("NoDisplay=false\n", "") && with("OnlyShowIn=GNOME;Unity;\n", "ubuntu:GNOME") && with("NotShowIn=KDE;\n", "GNOME"));
            for x in ["NoDisplay=true\n", "Hidden=true\n", "Terminal=true\n", "OnlyShowIn=GNOME;\n", "NotShowIn=KDE;\n"] { assert!(!with(x, "KDE"), "{x}"); }
            assert!(parse("[Desktop Entry]\nType=Link\nName=x\nExec=x\n", "", "").is_none());
            assert!(parse("[Desktop Entry]\nType=Application\nName=Isle\nExec=/usr/bin/isle\n", "", "").is_none());
            assert!(parse("[Desktop Entry]\nType=Application\nName=x\n", "", "").is_none());
        }

        #[test]
        fn spoken_names_find_the_right_app() {
            const APPS: &[&str] = &["Calculator", "Files", "Firefox Web Browser", "GNU Image Manipulation Program", "Google Chrome", "LibreOffice Writer", "Spotify", "Terminal", "Visual Studio Code", "VLC media player"];
            for (q, a) in [("chrome", "Google Chrome"), ("firefox", "Firefox Web Browser"), ("gimp", "GNU Image Manipulation Program"), ("vlc", "VLC media player"), ("vs code", "Visual Studio Code"),
                ("libre office writer", "LibreOffice Writer"), ("the terminal app", "Terminal"), ("spotfy", "Spotify"), ("files", "Files"), ("code", "Visual Studio Code"), ("photoshop", "-")] {
                assert_eq!(best(q, APPS.iter().copied()).map(|i| APPS[i]).unwrap_or("-"), a, "{q}");
            }
        }

        #[test]
        fn shortcuts_are_understood() {
            assert_eq!(combo("cmd+shift+T"), Some((vec!["ctrl", "shift"], "t".into())));
            assert_eq!(combo("enter"), Some((vec![], "Return".into())));
            assert_eq!(combo("cmd++"), Some((vec!["ctrl"], "plus".into())));
            assert_eq!(combo("win"), Some((vec![], "Super_L".into())));
            assert_eq!(combo("f5"), Some((vec![], "F5".into())));
            for bad in ["", "cmd+", "cmd+banana", "f25", "banana+c"] { assert_eq!(combo(bad), None, "{bad}"); }
        }
        #[test]
        fn helpers_get_their_own_spelling() {
            assert_eq!(wtype_args(&["ctrl", "super"], "t", 1), v(&["-M", "ctrl", "-M", "logo", "-P", "t", "-p", "t", "-m", "logo", "-m", "ctrl"]));
            assert_eq!(ydotool_args(&["ctrl", "shift"], "t", 2), Some(v(&["key", "29:1", "42:1", "20:1", "20:0", "20:1", "20:0", "42:0", "29:0"])));
            assert_eq!(ydotool_args(&["ctrl"], "plus", 1), Some(v(&["key", "29:1", "42:1", "13:1", "13:0", "42:0", "29:0"])));
            for (k, c) in [("a", 30), ("m", 50), ("0", 11), ("F1", 59), ("F10", 68), ("F11", 87), ("F12", 88), ("F13", 183), ("Super_L", 125)] { assert_eq!(evdev(k), Some((c, false)), "{k}"); }
            assert_eq!(literal("org.x+y"), "org\\.x\\+y");
        }
        /// Every key a person can name has a code, so the ydotool path never fails on a known key.
        #[test]
        fn every_named_key_has_a_code() { for k in KEYS { assert!(evdev(k.1).is_some(), "{}", k.0); } }
    }
}

/// Isle's own pointer goes to what was opened. Only on macOS so far.
pub fn arrive() {}

/// One of the words `src/voice/computer.ts` knows. Says in a few words what it did.
pub fn computer(what: &str, to: f64, of: &str) -> Result<String, String> {
    let run = |program: &str, args: &[&str], said: &str| super::run(program, args).map(|_| said.to_string()).ok_or_else(|| "That did not work on this desktop".to_string());
    let press = |combo: &str, said: &str| keys(combo, 1).map(|_| said.to_string());
    match what {
        "dark" => run("gsettings", &["set", "org.gnome.desktop.interface", "color-scheme", "prefer-dark"], "Dark mode"),
        "light" => run("gsettings", &["set", "org.gnome.desktop.interface", "color-scheme", "default"], "Light mode"),
        "bright" | "brighter" => {
            let n = to.clamp(-100.0, 100.0).round() as i32;
            if !has("brightnessctl") { return Err("Changing the brightness needs brightnessctl".into()); }
            let v = if what == "bright" { format!("{}%", n.max(2)) } else if n < 0 { format!("{}%-", -n) } else { format!("{n}%+") };
            run("brightnessctl", &["-n2", "set", &v], if n < 0 { "Darker" } else { "Brightness changed" })
        }
        "wifi.on" => run("nmcli", &["radio", "wifi", "on"], "Wi-Fi on"),
        "wifi.off" => run("nmcli", &["radio", "wifi", "off"], "Wi-Fi off"),
        "lock" => run("loginctl", &["lock-session"], "Locked"),
        "sleep" => run("systemctl", &["suspend"], "Going to sleep"),
        "shot" => press("printscreen", "Screenshot taken"),
        "desktop" => press("win+d", "Your desktop"),
        "win.min" | "win.hide" => press("win+h", "Minimised"),
        "win.close" => press("alt+f4", "Closed the window"),
        "win.full" => press("f11", "Full screen"),
        "win.max" => press("win+up", "As big as it goes"),
        "win.left" => press("win+left", "On the left"),
        "win.right" => press("win+right", "On the right"),
        "private" => press("ctrl+shift+n", "Private window"),
        "settings" => {
            let pane = match of { "displays" => "display", "battery" => "power", "appearance" | "wallpaper" => "background", "trackpad" => "mouse", "date" => "datetime", "update" | "storage" | "login" | "focus" => "", p => p };
            let mut argv = vec!["gnome-control-center".to_string()];
            if !pane.is_empty() { argv.push(pane.into()); }
            if has("gnome-control-center") && start(&argv, None) { Ok("Opened the settings".into()) } else { Err("Isle cannot open these settings on this desktop".into()) }
        }
        _ => Err("Isle cannot do that on Linux yet".into()),
    }
}
