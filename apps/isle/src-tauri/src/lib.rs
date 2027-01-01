//! Isle's native shell. It does three things: keep one transparent window pinned to the top-center of the screen the
//! cursor is on, tell the UI where the cursor is (the window is click-through outside the island, so the page cannot
//! see it), and answer data requests. No product logic lives here; OS code lives in `platform/`.
mod agents;
mod approvals;
mod assist;
mod belayd;
mod brain;
mod feedback;
mod files;
mod limits;
mod clean;
mod downloads;
mod office;
mod guest;
mod hand;
mod share;
mod shelf;
mod web;
mod memos;
mod ear;
mod natural;
mod platform;
mod seat;
mod tokens;
mod thismac;
mod updater;
#[cfg(target_os = "macos")]
mod screenshots;

use platform::{Capabilities, Media, MediaCommand};
use serde::{Deserialize, Serialize};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, State};

/// Logical size of the stage window; must match STAGE in src/platform/bridge.ts.
const STAGE_W: f64 = 820.0;
const STAGE_H: f64 = 470.0;

#[derive(Deserialize, Clone, Copy, Debug, PartialEq)]
struct Rect {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

#[derive(Default)]
struct Shared {
    hit: Mutex<Option<Rect>>,
    notch: Mutex<platform::Notch>,
}

struct Sampler {
    sys: sysinfo::System,
    nets: sysinfo::Networks,
    last: Instant,
    rx: u64,
    tx: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Stats {
    cpu: f32,
    ram_used: f64,
    ram_total: f64,
    net_down: f64,
    net_up: f64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Battery {
    percent: f32,
    charging: bool,
    /// Full-charge capacity as a share of the design capacity (0..1), when the OS reports it.
    health: Option<f32>,
    cycles: Option<u32>,
}

#[derive(Serialize, Clone)]
struct Pointer {
    x: f64,
    y: f64,
    inside: bool,
    down: bool,
}

#[tauri::command]
fn capabilities() -> Capabilities {
    platform::capabilities()
}

#[tauri::command]
fn set_hit_rect(state: State<Shared>, rect: Option<Rect>) {
    *state.hit.lock().unwrap() = rect;
}

#[tauri::command]
fn notch(state: State<Shared>) -> platform::Notch {
    *state.notch.lock().unwrap()
}

// Off the main thread: the Windows reader waits on system calls, and a slow player must never stall the island.
#[tauri::command]
async fn media(window: tauri::WebviewWindow) -> Option<Media> {
    // Cover art is handed out once per track: only the island may take it, the taskbar strip never shows it.
    let want_art = window.label() == "main";
    tauri::async_runtime::spawn_blocking(move || platform::media(want_art)).await.ok().flatten()
}

#[derive(serde::Serialize)]
struct Lyrics {
    synced: Option<String>,
    plain: Option<String>,
}

/// Look a song up on LRCLIB (open lyrics service). Only called after the owner opts in; sends title, artist and length.
/// Uses curl with an argv array (no shell), so there is no new crate and nothing to escape.
/// `Ok(None)`: the service has none for this song. `Err`: it could not be asked (offline, timeout), so try again later.
#[tauri::command]
async fn lyrics(title: String, artist: String, duration: f64) -> Result<Option<Lyrics>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dur = (duration.round() as i64).to_string();
        let body = platform::run(
            "curl",
            &["-s", "--max-time", "6", "-G", "https://lrclib.net/api/get", "--data-urlencode", &format!("track_name={title}"), "--data-urlencode", &format!("artist_name={artist}"), "--data-urlencode", &format!("duration={dur}"), "-H", "User-Agent: Isle (notch app)"],
        )
        .ok_or("lyrics lookup failed")?;
        let v: serde_json::Value = serde_json::from_str(&body).map_err(|e| e.to_string())?;
        // Errors come back as {"statusCode": 404, ...}; only 404 means "no such song".
        if let Some(code) = v.get("statusCode").or_else(|| v.get("code")).and_then(|c| c.as_i64()) {
            return if code == 404 { Ok(None) } else { Err(format!("lyrics service answered {code}")) };
        }
        let pick = |k: &str| v.get(k).and_then(|x| x.as_str()).filter(|x| !x.trim().is_empty()).map(String::from);
        let (synced, plain) = (pick("syncedLyrics"), pick("plainLyrics"));
        Ok(if synced.is_none() && plain.is_none() { None } else { Some(Lyrics { synced, plain }) })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// One question to a web service that answers with JSON. curl with an argv array (no shell), like lyrics.
fn ask_json(url: &str, fields: &[(&str, String)]) -> Result<serde_json::Value, String> {
    let mut args: Vec<String> = ["-s", "-f", "--max-time", "8", "-G", url, "-H", "User-Agent: Isle (notch app)"].map(String::from).to_vec();
    for (k, v) in fields { args.push("--data-urlencode".into()); args.push(format!("{k}={v}")); }
    let body = platform::run("curl", &args.iter().map(String::as_str).collect::<Vec<_>>()).ok_or("the service could not be reached")?;
    serde_json::from_str(&body).map_err(|e| e.to_string())
}
/// Today's weather, hour by hour, from Open-Meteo. The spot is rounded to about a kilometre: more is not needed.
#[tauri::command]
async fn weather(lat: f64, lon: f64) -> Result<serde_json::Value, String> {
    if !(lat.abs() <= 90.0 && lon.abs() <= 180.0) { return Err("no such place".into()); }
    let fields = [("latitude", format!("{lat:.2}")), ("longitude", format!("{lon:.2}")), ("hourly", "temperature_2m,weather_code,cloud_cover,wind_speed_10m,precipitation_probability".into()), ("daily", "sunrise,sunset".into()), ("timezone", "auto".into()), ("forecast_days", "1".into())];
    tauri::async_runtime::spawn_blocking(move || ask_json("https://api.open-meteo.com/v1/forecast", &fields)).await.map_err(|e| e.to_string())?
}
#[derive(serde::Serialize)]
struct Town { name: String, #[serde(rename = "where")] place: String, lat: f64, lon: f64 }
/// Towns by name, for choosing where the weather is for.
#[tauri::command]
async fn places(name: String) -> Result<Vec<Town>, String> {
    let name: String = name.trim().chars().take(60).collect();
    if name.chars().count() < 2 { return Ok(vec![]); }
    let v = tauri::async_runtime::spawn_blocking(move || ask_json("https://geocoding-api.open-meteo.com/v1/search", &[("name", name), ("count", "5".into()), ("format", "json".into())])).await.map_err(|e| e.to_string())??;
    let text = |t: &serde_json::Value, k: &str| t[k].as_str().unwrap_or("").to_string();
    Ok(v["results"].as_array().map(|l| l.iter().filter_map(|t| Some(Town {
        name: text(t, "name"), place: [text(t, "admin1"), text(t, "country")].into_iter().filter(|s| !s.is_empty()).collect::<Vec<_>>().join(", "), lat: t["latitude"].as_f64()?, lon: t["longitude"].as_f64()?,
    })).collect()).unwrap_or_default())
}

/// What one euro is worth today, by the European Central Bank. Nothing about the person or the sum is sent.
#[tauri::command]
async fn rates() -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(|| ask_json("https://api.frankfurter.dev/v1/latest", &[])).await.map_err(|e| e.to_string())?
}
/// Puts an event into the calendar this computer uses for new ones. "no": not allowed. None: there is no such calendar here.
#[tauri::command]
async fn calendar_add(title: String, start: i64, end: i64) -> Option<&'static str> {
    if title.trim().is_empty() || end <= start { return None; }
    tauri::async_runtime::spawn_blocking(move || platform::calendar_add(&title, start, end)).await.ok().flatten()
}
#[tauri::command]
async fn shortcuts() -> Vec<String> { tauri::async_runtime::spawn_blocking(platform::shortcuts).await.unwrap_or_default() }
#[tauri::command]
async fn run_shortcut(name: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || if platform::shortcuts().contains(&name) { platform::run_shortcut(&name) } else { Err("there is no such shortcut".into()) }).await.map_err(|e| e.to_string())?
}
#[tauri::command]
fn set_downloads(app: AppHandle, on: bool) { downloads::set_on(app, on); }

/// Opt-in install ping (the person turned on "Share anonymous usage"; the UI only calls this then). Sends exactly
/// {id, v, os, arch} to the website's counter and nothing else: no machine name, no usage, no files. curl with an argv
/// array (no shell), like lyrics. `id` is the random install id made by the UI; anything that is not a UUID is refused.
/// True when the server answered 2xx; any failure is silent.
#[tauri::command]
async fn usage_ping(app: AppHandle, id: String) -> bool {
    let ok_id = id.len() == 36 && id.chars().all(|c| c.is_ascii_hexdigit() || c == '-');
    if !ok_id {
        return false;
    }
    let os = if cfg!(target_os = "macos") { "macos" } else if cfg!(target_os = "windows") { "windows" } else { "linux" };
    let arch = if cfg!(target_arch = "aarch64") { "aarch64" } else { "x86_64" };
    let body = serde_json::json!({ "id": id, "v": app.package_info().version.to_string(), "os": os, "arch": arch }).to_string();
    tauri::async_runtime::spawn_blocking(move || {
        // -f: an HTTP error status makes curl exit non-zero, which `run` reports as None.
        platform::run("curl", &["-s", "-f", "--max-time", "8", "-X", "POST", "https://stats.isleapp.site/api/app", "-H", "Content-Type: application/json", "-H", "User-Agent: Isle (notch app)", "--data-binary", &body]).is_some()
    })
    .await
    .unwrap_or(false)
}

/// Show or hide the current lyric line beside the taskbar widgets (Windows). Async: the window is built off the main thread.
#[tauri::command]
async fn taskbar_lyrics(app: AppHandle, on: bool) -> bool {
    platform::taskbar_lyrics(&app, on)
}

#[tauri::command]
async fn media_command(command: MediaCommand) {
    let _ = tauri::async_runtime::spawn_blocking(move || platform::media_command(command)).await;
}

/// Events of today and tomorrow. `ask` may show the system's permission question.
#[tauri::command]
async fn calendar(ask: bool) -> Option<Vec<platform::CalEvent>> {
    tauri::async_runtime::spawn_blocking(move || platform::calendar(ask)).await.ok().flatten()
}

/// The screens, in the order of `mons`. Where the system says nothing more, a screen is known by its name.
fn screens_of(app: &AppHandle, mons: &[tauri::Monitor]) -> Vec<platform::Screen> {
    let known = platform::screens();
    let main = app.primary_monitor().ok().flatten().map(|m| *m.position());
    mons.iter().map(|m| {
        let (p, k) = (m.position(), m.scale_factor());
        let (x, y) = (p.x as f64 / k, p.y as f64 / k);
        known.iter().find(|s| (s.x - x).abs() < 2.0 && (s.y - y).abs() < 2.0).cloned().unwrap_or_else(|| {
            let name = m.name().cloned().unwrap_or_else(|| "Display".into());
            platform::Screen { id: name.clone(), name, main: main == Some(*p), builtin: false, x, y }
        })
    }).collect()
}
/// Which screen the island goes on. `pointer`: the one the pointer is on. A screen that is gone gives way to the main one.
fn choose(want: &str, screens: &[platform::Screen], pointer: Option<usize>) -> Option<usize> {
    let main = || screens.iter().position(|s| s.main).or(if screens.is_empty() { None } else { Some(0) });
    match want {
        "pointer" | "" => pointer,
        "main" => main(),
        "builtin" => screens.iter().position(|s| s.builtin).or_else(main),
        id => screens.iter().position(|s| s.id == id).or_else(main),
    }
}
/// The screens the island can live on. On the main thread: only there does macOS tell their names.
#[tauri::command]
fn displays(app: AppHandle) -> Vec<platform::Screen> { let m = app.available_monitors().unwrap_or_default(); screens_of(&app, &m) }

/// What was chosen, and how often it changed.
static PLACE: Mutex<(String, u32)> = Mutex::new((String::new(), 0));
/// The screen the island is on: left, top, width, height in points.
static SCREEN: Mutex<[f64; 4]> = Mutex::new([0.0; 4]);
static HIDE_FULL: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
static WATCHING_FULL: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
/// Which screen the island is on ("pointer", "main", "builtin" or an id) and whether it leaves while an app fills it.
#[tauri::command]
fn set_placement(app: AppHandle, display: String, hide_full: bool) {
    use std::sync::atomic::Ordering::SeqCst;
    { let mut p = PLACE.lock().unwrap(); if p.0 != display { *p = (display, p.1 + 1); } }
    HIDE_FULL.store(hide_full, SeqCst);
    if !hide_full || WATCHING_FULL.swap(true, SeqCst) { return; }
    // Looks once a second, and only while this is switched on.
    std::thread::spawn(move || {
        let mut was = false;
        loop {
            let on = HIDE_FULL.load(SeqCst);
            if !platform::screen_off() || !on {
                let now = on && platform::covered(*SCREEN.lock().unwrap());
                if now != was { was = now; let _ = app.emit("isle://covered", now); }
            }
            if !on { WATCHING_FULL.store(false, SeqCst); if !HIDE_FULL.load(SeqCst) || WATCHING_FULL.swap(true, SeqCst) { return; } }
            std::thread::sleep(Duration::from_secs(1));
        }
    });
}

// `(async)`: these ask the system things that can take a few milliseconds, and the main thread draws the island.
#[tauri::command(async)]
fn stats(s: State<Mutex<Sampler>>) -> Option<Stats> {
    let mut s = s.lock().ok()?;
    s.sys.refresh_cpu_usage();
    s.sys.refresh_memory();
    s.nets.refresh(true);
    let (rx, tx) = s.nets.iter().fold((0u64, 0u64), |a, (_, d)| (a.0 + d.total_received(), a.1 + d.total_transmitted()));
    let dt = s.last.elapsed().as_secs_f64().max(0.2);
    let down = if s.rx == 0 { 0.0 } else { rx.saturating_sub(s.rx) as f64 / dt };
    let up = if s.tx == 0 { 0.0 } else { tx.saturating_sub(s.tx) as f64 / dt };
    s.rx = rx;
    s.tx = tx;
    s.last = Instant::now();
    let gb = 1024.0 * 1024.0 * 1024.0;
    Some(Stats { cpu: s.sys.global_cpu_usage(), ram_used: s.sys.used_memory() as f64 / gb, ram_total: s.sys.total_memory() as f64 / gb, net_down: down, net_up: up })
}

#[tauri::command(async)]
fn battery() -> Option<Battery> {
    let m = battery::Manager::new().ok()?;
    let b = m.batteries().ok()?.next()?.ok()?;
    let charging = matches!(b.state(), battery::State::Charging | battery::State::Full);
    Some(Battery { percent: b.state_of_charge().value * 100.0, charging, health: Some(b.state_of_health().value).filter(|h| *h > 0.0), cycles: b.cycle_count() })
}

#[tauri::command]
fn copy_text(text: String, last: State<ClipLast>) {
    *last.0.lock().unwrap() = Some(text.clone());
    if let Ok(mut cb) = arboard::Clipboard::new() {
        let _ = cb.set_text(text);
    }
}

#[tauri::command]
fn reveal(path: String) {
    platform::reveal(&path);
}

#[tauri::command]
fn open_path(path: String) {
    platform::open_path(&path);
}

#[derive(Default)]
pub(crate) struct ClipLast(pub(crate) Mutex<Option<String>>);

#[derive(Serialize, Clone)]
struct ClipEvent {
    text: String,
}

#[derive(Serialize, Clone)]
struct ClipImage {
    /// It is a screenshot: only that is announced in the notch.
    shot: bool,
}

/// The picture that was just copied, until the page has fetched it.
static COPIED: Mutex<Option<Vec<u8>>> = Mutex::new(None);
/// It goes over as bytes. Inside the event it would be megabytes of script, and the page's engine never gives that memory back.
#[tauri::command]
fn clip_picture() -> Result<tauri::ipc::Response, String> {
    COPIED.lock().unwrap().take().map(tauri::ipc::Response::new).ok_or_else(|| "No copied picture".into())
}

/// Watches the clipboard. On Mac a cheap change counter decides when to read; elsewhere the text is compared at 2 Hz.
fn spawn_clipboard(app: AppHandle) {
    std::thread::spawn(move || {
        let last = app.state::<ClipLast>();
        let mut token = platform::clipboard_change_token();
        let mut first = true;
        loop {
            std::thread::sleep(Duration::from_millis(500));
            let now = platform::clipboard_change_token();
            if now.is_some() && now == token && !first {
                continue;
            }
            token = now;
            if platform::clipboard_is_private() || platform::clipboard_handed_back() {
                continue;
            }
            let Ok(mut cb) = arboard::Clipboard::new() else { continue };
            let text = cb.get_text().unwrap_or_default();
            if text.trim().is_empty() {
                // No text: maybe an image (a screenshot). Only when the change counter told us something was copied.
                if !first && now.is_some() {
                    if let Some(png) = platform::clipboard_png() {
                        *COPIED.lock().unwrap() = Some(png);
                        let _ = app.emit("isle://clipimage", ClipImage { shot: platform::clipboard_is_shot() });
                    }
                }
                first = false;
                continue;
            }
            let mut l = last.0.lock().unwrap();
            if l.as_deref() == Some(text.as_str()) || text.trim().is_empty() {
                first = false;
                continue;
            }
            *l = Some(text.clone());
            if !first {
                let _ = app.emit("isle://clipboard", ClipEvent { text: text.chars().take(20_000).collect() });
            }
            first = false;
        }
    });
}

#[tauri::command(async)]
fn agent_scan(scanner: State<Mutex<agents::Scanner>>) -> Vec<agents::AgentProc> {
    scanner.lock().map(|mut s| s.scan()).unwrap_or_default()
}

#[tauri::command]
fn belayd_send(line: String, link: State<Arc<belayd::Link>>) -> bool {
    belayd::send(&link, &line)
}

#[tauri::command]
fn belayd_connected(link: State<Arc<belayd::Link>>) -> bool {
    belayd::connected(&link)
}

/// The system's own icon shapes by name (macOS). A plain command, so it runs on the main thread as AppKit needs.
#[tauri::command]
fn symbols(names: Vec<String>) -> std::collections::HashMap<String, String> {
    platform::symbols(&names)
}

#[tauri::command]
fn haptic(kind: String) {
    platform::haptic(&kind);
}

/// Start or stop the beat sensor for a player ("Spotify", "Music"); returns whether it is running.
#[tauri::command]
fn beat_listen(app: AppHandle, player: Option<String>) -> bool {
    platform::beat_listen(&app, player.as_deref())
}

#[tauri::command]
async fn volume() -> Option<platform::Volume> {
    tauri::async_runtime::spawn_blocking(platform::volume).await.ok().flatten()
}

#[tauri::command]
async fn set_volume(level: u8, muted: bool) {
    let _ = tauri::async_runtime::spawn_blocking(move || platform::set_volume(level, muted)).await;
}

/// Which app uses the microphone / camera now (names only; neither device is opened).
#[tauri::command]
async fn in_use() -> platform::InUse {
    tauri::async_runtime::spawn_blocking(platform::in_use).await.unwrap_or_default()
}

/// Free disk space in GB (a `df` call; nothing is stored).
#[tauri::command]
async fn disk_free() -> Option<f64> {
    tauri::async_runtime::spawn_blocking(platform::disk_free_gb).await.ok().flatten()
}

/// The colour under the pointer (macOS only; None elsewhere or when permission is missing).
#[tauri::command]
async fn pick_colour() -> Option<String> {
    tauri::async_runtime::spawn_blocking(platform::pick_colour).await.ok().flatten()
}

/// The system's notifications. Only called after the owner turned them on in the widget; nothing is stored or sent.
#[tauri::command]
async fn notifications(ask: bool) -> Option<Vec<platform::SysNotice>> {
    tauri::async_runtime::spawn_blocking(move || platform::notifications(ask)).await.ok().flatten()
}

/// Watch for new screenshots (macOS): copy them, show them in the notch, both or neither.
#[tauri::command]
fn set_screenshots(copy: bool, show: bool) {
    #[cfg(target_os = "macos")]
    screenshots::set_on(copy, show);
    #[cfg(not(target_os = "macos"))]
    let _ = (copy, show);
}

/// The Mac's own picture in the corner after a screenshot: whether it is on, and turning it on or off.
#[tauri::command]
async fn shot_corner(on: Option<bool>) -> bool {
    #[cfg(target_os = "macos")]
    return tauri::async_runtime::spawn_blocking(move || { if let Some(on) = on { screenshots::set_corner(on); } screenshots::corner() }).await.unwrap_or(true);
    #[cfg(not(target_os = "macos"))]
    { let _ = on; false }
}

/// Is any app recording from the microphone right now (drives the glow)?
#[tauri::command]
async fn mic_active() -> bool {
    tauri::async_runtime::spawn_blocking(platform::mic_active).await.unwrap_or(false)
}

/// Show the native blur behind the island rectangle (page coordinates), or hide it with no rect.
#[tauri::command]
fn glass(app: AppHandle, rect: Option<Rect>, radius: f64, round_top: bool) {
    let a = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(win) = a.get_webview_window("main") {
            platform::glass_main(&win, rect.map(|r| (r.x, r.y, r.w, r.h)), radius, round_top, STAGE_H);
        }
    });
}

// ---- sharing files (src/share) ----
static SHARE: tokio::sync::OnceCell<Arc<share::Share>> = tokio::sync::OnceCell::const_new();

fn share_dir(app: &AppHandle) -> Result<std::path::PathBuf, String> { Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join("share")) }
/// Nothing listens or looks around until sharing is used for the first time, or a computer connected earlier may come by.
async fn share_get(app: &AppHandle) -> Result<Arc<share::Share>, String> {
    SHARE.get_or_try_init(|| async {
        let folder = app.path().download_dir().map_err(|e| e.to_string())?.join("Isle");
        let (a, b) = (app.clone(), app.clone());
        let emit: share::Emit = Arc::new(move |v| { let _ = a.emit("isle://share", v); });
        let hold = Arc::new(move |on: bool| { let h = &b.state::<Holding>().0; if on { h.start(None); } else { h.stop(); } });
        share::Share::start(share_dir(app)?, folder, emit, hold).await
    }).await.cloned()
}
/// Keeps the computer awake during a transfer, apart from the Keep awake tool so that neither ends the other.
#[derive(Default)]
struct Holding(platform::keepawake::Awake);

/// Files the system handed over ("Send with Isle" in Finder). Kept until the page asks, which may only just be starting.
static GIVEN: std::sync::Mutex<(Vec<String>, Option<AppHandle>)> = std::sync::Mutex::new((Vec::new(), None));
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub(crate) fn given(paths: Vec<String>) {
    let app = { let mut g = GIVEN.lock().unwrap_or_else(|e| e.into_inner()); g.0.extend(paths); g.1.clone() };
    if let Some(a) = app { let _ = a.emit("isle://given", ()); }
}
#[tauri::command]
fn share_given(app: AppHandle) -> Vec<String> { let mut g = GIVEN.lock().unwrap_or_else(|e| e.into_inner()); g.1 = Some(app); std::mem::take(&mut g.0) }

#[tauri::command]
async fn share_view(app: AppHandle) -> Result<share::View, String> { Ok(share_get(&app).await?.view()) }
#[tauri::command]
async fn share_invite(app: AppHandle, own: bool) -> Result<share::Ticket, String> {
    let s = share_get(&app).await?;
    let own = own || !tauri::async_runtime::spawn_blocking(phone_page_is_up).await.unwrap_or(false);
    s.invite(own)
}
/// Whether isleapp.site has the page a phone opens. Without it (no internet, or the site is down) the phone gets the same
/// page from this computer. Asked at most every ten minutes, and sooner after a no.
fn phone_page_is_up() -> bool {
    static LAST: Mutex<Option<(Instant, bool)>> = Mutex::new(None);
    if let Some((at, up)) = *LAST.lock().unwrap() { if at.elapsed() < Duration::from_secs(if up { 600 } else { 45 }) { return up; } }
    let up = platform::run("curl", &["-s", "-f", "-L", "--max-time", "3", "-H", "User-Agent: Isle (notch app)", share::PAGE]).is_some_and(|b| b.contains(share::PAGE_MARK));
    *LAST.lock().unwrap() = Some((Instant::now(), up));
    up
}
/// The system's own window for choosing files. Empty: nothing was chosen.
#[tauri::command]
async fn choose_files() -> Vec<String> { tauri::async_runtime::spawn_blocking(platform::choose_files).await.unwrap_or_default() }
#[tauri::command]
async fn share_close(app: AppHandle) { if SHARE.initialized() { if let Ok(s) = share_get(&app).await { s.close(); } } }
#[tauri::command]
async fn share_enter(app: AppHandle, text: String, which: Option<String>) -> Result<share::Entered, String> { share_get(&app).await?.enter(&text, which).await }
#[tauri::command]
async fn share_send(app: AppHandle, peer: String, paths: Vec<String>) -> Result<(), String> { share_get(&app).await?.send(&peer, paths).await }
#[tauri::command]
async fn share_text(app: AppHandle, peer: String, text: String) -> Result<(), String> { share_get(&app).await?.text(&peer, &text) }
#[tauri::command]
async fn share_answer(app: AppHandle, id: String, yes: bool) -> Result<(), String> { share_get(&app).await?.answer(&id, yes); Ok(()) }
#[tauri::command]
async fn share_stop(app: AppHandle, id: String) -> Result<(), String> { share_get(&app).await?.stop(&id); Ok(()) }
#[tauri::command]
async fn share_clear(app: AppHandle) -> Result<(), String> { share_get(&app).await?.clear(); Ok(()) }
#[tauri::command]
async fn share_forget(app: AppHandle, id: String) -> Result<(), String> { share_get(&app).await?.forget(&id); Ok(()) }
#[tauri::command]
async fn share_ask(app: AppHandle, on: bool) -> Result<(), String> { share_get(&app).await?.set_ask(on); Ok(()) }

/// What came of a call from another agent (guest.rs).
#[tauri::command]
fn tool_answer(id: String, reply: serde_json::Value, guests: State<Arc<guest::Guests>>) -> bool { guest::answer(&guests, &id, reply) }

#[tauri::command]
fn ask_answer(id: String, allow: bool, asks: State<Arc<approvals::Asks>>) -> bool {
    approvals::answer(&asks, &id, allow)
}

/// What the Agents page shows to set up Allow / Deny: whether the socket is up and the hook command to paste.
#[tauri::command]
fn hook_info(asks: State<Arc<approvals::Asks>>) -> serde_json::Value {
    serde_json::json!({ "listening": approvals::listening(&asks), "connected": approvals::connected(), "command": approvals::hook_command(), "exe": approvals::exe() })
}

/// What Claude Code says about its own limits, a line for each. Nothing when it is not installed.
#[tauri::command]
async fn claude_use() -> Result<Option<serde_json::Value>, String> { tauri::async_runtime::spawn_blocking(limits::claude).await.map_err(|e| e.to_string())? }

/// What Codex says about its own limits. Nothing when it is not installed.
#[tauri::command]
async fn codex_use() -> Result<Option<serde_json::Value>, String> { tauri::async_runtime::spawn_blocking(limits::codex).await.map_err(|e| e.to_string())? }

/// The tokens of the coding agents for the days that begin at `starts`. Only asked once the person has switched it on.
#[tauri::command]
async fn agent_tokens(starts: Vec<u64>) -> Result<serde_json::Value, String> { tauri::async_runtime::spawn_blocking(move || tokens::days(starts.into_iter().take(400).collect())).await.map_err(|e| e.to_string()) }

/// Switched off again: what was counted is deleted.
#[tauri::command]
async fn agent_tokens_forget() -> Result<(), String> { tauri::async_runtime::spawn_blocking(tokens::forget).await.map_err(|e| e.to_string())? }

/// A pretend question through the real hook command, so Allow and Deny can be tried end to end without an agent.
#[tauri::command]
async fn hook_test() -> String {
    tauri::async_runtime::spawn_blocking(approvals::test).await.unwrap_or("failed").to_string()
}

#[tauri::command]
fn keep_awake(awake: State<platform::keepawake::Awake>, on: bool, secs: Option<u64>) -> platform::keepawake::Status {
    if on { awake.start(secs) } else { awake.stop() }
}

#[tauri::command]
fn keep_awake_status(awake: State<platform::keepawake::Awake>) -> platform::keepawake::Status {
    awake.status()
}

#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0);
}

/// How far (in points) the cursor is from where the island is or can appear; 0 means inside. Generous on purpose: the page
/// decides what counts as a hover, this only decides whether it needs to hear about the cursor at all.
fn zone_distance(rx: f64, ry: f64, hit: Option<Rect>) -> f64 {
    let (half, bottom) = hit.map_or((0.0, 0.0), |r| (r.w / 2.0, r.y + r.h));
    let dx = (rx - STAGE_W / 2.0).abs() - (half.max(150.0) + 48.0);
    let dy = ry - (bottom.max(64.0) + 48.0);
    dx.max(0.0).hypot(dy.max(0.0))
}

/// How long to sleep before the next look at the cursor, in ms. Fast on the island, about 30 ms near it so a hover opens at
/// once, slow far away (a flick needs longer than that to get here) and slower still when the cursor is not moving.
fn tracker_wait(distance: f64, still: Duration) -> u64 {
    let resting = still > Duration::from_secs(1);
    match distance {
        d if d <= 0.0 => if resting { 30 } else { 16 },
        d if d < 400.0 => if resting { 60 } else { 30 },
        _ => if resting { 125 } else { 80 },
    }
}

/// The customise window is open: a press outside the island closes it, so the page must hear about one.
static OUTSIDE: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
#[tauri::command]
fn watch_outside(on: bool) { OUTSIDE.store(on, std::sync::atomic::Ordering::Relaxed); }

/// Cursor tracking and window placement. Looks at the cursor often only while it is near the island, does nothing more when
/// it has not moved, and tells the page only about movement on or right around the island.
fn spawn_tracker(app: AppHandle) {
    std::thread::spawn(move || {
        let Some(win) = app.get_webview_window("main") else { return };
        let shared = app.state::<Shared>();
        let mut placed: Option<(i32, i32, u32, u32)> = None; // monitor origin and size we last placed on
        let mut ignoring: Option<bool> = None;
        let mut last_near = false; // in the zone, at the last look
        let mut last_inside = false;
        let mut last_pt = (f64::NAN, f64::NAN);
        let mut seen: Option<((f64, f64), Option<Rect>, bool)> = None; // what the last full look was based on
        let (mut full, mut moved) = (Instant::now(), Instant::now());
        let (mut wait, mut distance) = (0, f64::MAX);
        let (mut watching, mut presses) = (false, 0);
        let mut place = (String::new(), u32::MAX);
        let mut known: (Vec<(i32, i32, u32, u32)>, Vec<platform::Screen>) = Default::default(); // asked again only when a screen comes or goes
        loop {
            // Presses are counted, so a quick one is never missed. Looking more often only keeps "where" close to "when".
            std::thread::sleep(Duration::from_millis(if watching { wait.min(30) } else { wait }));
            let watch = OUTSIDE.load(std::sync::atomic::Ordering::Relaxed);
            let count = if watch { platform::presses() } else { 0 };
            let pressed = watch && watching && count != presses;
            (watching, presses) = (watch, count);
            if pressed { seen = None; }
            let Ok(pos) = app.cursor_position() else { wait = 125; continue };
            let hit = *shared.hit.lock().unwrap();
            { let p = PLACE.lock().unwrap(); if p.1 != place.1 { place = p.clone(); seen = None; } }
            let look = ((pos.x, pos.y), hit, last_inside && platform::pointer_down());
            let still = seen.is_some_and(|s| s.0 == look.0);
            // Dark or locked screen and nobody moving the pointer: once a second is plenty.
            if still && platform::screen_off() { wait = 1000; continue; }
            if !still { moved = Instant::now(); }
            // Nothing changed: skip the rest, but look at the screens again now and then (one may have been plugged in).
            if seen == Some(look) && full.elapsed() < Duration::from_secs(2) {
                wait = tracker_wait(distance, moved.elapsed());
                continue;
            }
            seen = Some(look);
            full = Instant::now();
            (wait, distance) = (125, f64::MAX);
            let mons = app.available_monitors().unwrap_or_default();
            let under = |m: &tauri::Monitor| {
                let p = m.position();
                let s = m.size();
                pos.x >= p.x as f64 && pos.x < (p.x + s.width as i32) as f64 && pos.y >= p.y as f64 && pos.y < (p.y + s.height as i32) as f64
            };
            let mon = if place.0.is_empty() || place.0 == "pointer" { mons.iter().find(|m| under(m)) } else {
                let keys: Vec<_> = mons.iter().map(|m| (m.position().x, m.position().y, m.size().width, m.size().height)).collect();
                if keys != known.0 { known = (keys, screens_of(&app, &mons)); }
                choose(&place.0, &known.1, None).and_then(|i| mons.get(i))
            };
            let Some(m) = mon else { continue };
            let key = (m.position().x, m.position().y, m.size().width, m.size().height);
            let scale = m.scale_factor();
            if placed != Some(key) {
                placed = Some(key);
                *SCREEN.lock().unwrap() = [key.0 as f64 / scale, key.1 as f64 / scale, key.2 as f64 / scale, key.3 as f64 / scale];
                let _ = win.set_size(tauri::LogicalSize::new(STAGE_W, STAGE_H));
                let x = m.position().x + ((m.size().width as f64 - STAGE_W * scale) / 2.0).round() as i32;
                let _ = win.set_position(PhysicalPosition::new(x, m.position().y));
                // Measure the notch of the screen we just moved to (on the main thread, after the move lands).
                let (a, w2) = (app.clone(), win.clone());
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_millis(200));
                    let (a2, w3) = (a.clone(), w2.clone());
                    let _ = a.run_on_main_thread(move || {
                        if let Some(n) = platform::notch_main(&w3) {
                            *a2.state::<Shared>().notch.lock().unwrap() = n;
                            let _ = a2.emit("isle://notch", n);
                        }
                    });
                });
            }
            let origin_x = m.position().x as f64 + (m.size().width as f64 - STAGE_W * scale) / 2.0;
            let rx = (pos.x - origin_x) / scale;
            let ry = (pos.y - m.position().y as f64) / scale;
            let inside = under(m) && rx >= 0.0 && rx < STAGE_W && ry >= 0.0 && ry < STAGE_H;
            distance = zone_distance(rx, ry, hit);
            let near = inside && distance <= 0.0;
            wait = tracker_wait(distance, moved.elapsed());
            // Click-through everywhere except the island's own shape.
            // In the units of the system's own pointer, for `on_island`.
            let unit = if cfg!(target_os = "macos") { scale } else { 1.0 };
            *ISLAND.lock().unwrap() = hit.map(|r| [(origin_x + r.x * scale) / unit, (m.position().y as f64 + r.y * scale) / unit, r.w * scale / unit, r.h * scale / unit]);
            let down = inside && (look.2 || platform::pointer_down());
            let on_it = inside && hit.is_some_and(|r| rx >= r.x && rx <= r.x + r.w && ry >= r.y && ry <= r.y + r.h);
            if pressed && !on_it { let _ = app.emit("isle://outside", ()); }
            // While a drag is in progress near the top-center, accept it: the window must stop being click-through.
            let drag_zone = down && (rx - STAGE_W / 2.0).abs() < 190.0 && ry < 150.0;
            let over = drag_zone || on_it;
            if ignoring != Some(!over) {
                ignoring = Some(!over);
                let _ = win.set_ignore_cursor_events(!over);
            }
            // The step out of the zone (or off the stage) is always told, so the page never thinks the cursor is still there.
            if near && (rx, ry) != last_pt || near != last_near || inside != last_inside {
                let _ = app.emit("isle://pointer", Pointer { x: rx, y: ry, inside, down });
                last_pt = (rx, ry);
            }
            last_near = near;
            last_inside = inside;
        }
    });
}

/// Where the island is on the screen right now.
static ISLAND: std::sync::Mutex<Option<[f64; 4]>> = std::sync::Mutex::new(None);
/// Isle's own buttons are the person's to press: whatever Isle clicks, for itself or for another agent, it never answers its own questions.
pub(crate) fn on_island(x: f64, y: f64) -> bool { ISLAND.lock().unwrap().is_some_and(|[l, t, w, h]| x >= l && x <= l + w && y >= t && y <= t + h) }
pub(crate) const OWN: &str = "That is Isle itself. Only the person presses anything there";

pub fn run() {
    // Started by Claude Code as its permission hook: answer and exit, no window.
    if std::env::args().any(|a| a == "--isle-hook") {
        approvals::run_hook();
        return;
    }
    // Started by an agent that may use Isle as a tool: speaks MCP until the agent is gone, no window.
    // Started by Claude Code as its status line: passes the numbers on, prints a line and exits.
    if let Some(i) = std::env::args().position(|a| a == "--isle-status") { limits::run_status(&std::env::args().skip(i + 1).collect::<Vec<_>>()); return; }
    if std::env::args().any(|a| a == "--isle-mcp") { guest::run(); return; }
    // Started by a keyboard shortcut of the system: passes it on and exits.
    if let Some(i) = std::env::args().position(|a| a == "--isle-voice") { guest::shortcut(&std::env::args().nth(i + 1).unwrap_or_default()); return; }
    // Started by Isle itself to learn what macOS allows it now: answer and exit.
    if std::env::args().any(|a| a == "--isle-access") { platform::control::print_access(); return; }
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(updater::State::default())
        // The camera mirror is the owner pressing Open in Isle's own page: no browser-style prompt on top of the system's setting.
        .on_permission_request(|webview, kind| match kind {
            tauri::webview::PermissionKind::Camera | tauri::webview::PermissionKind::Microphone if webview.label() == "main" => tauri::webview::PermissionResponse::Allow,
            _ => tauri::webview::PermissionResponse::Default,
        })
        .manage(Shared::default())
        .manage(platform::keepawake::Awake::default())
        .manage(Holding::default())
        .manage(Mutex::new(agents::Scanner::default()))
        .manage(ClipLast::default())
        .manage(Arc::new(belayd::Link::default()))
        .manage(Arc::new(approvals::Asks::default()))
        .manage(Arc::new(guest::Guests::default()))
        .manage(Mutex::new(Sampler {
            sys: sysinfo::System::new(),
            nets: sysinfo::Networks::new_with_refreshed_list(),
            last: Instant::now(),
            rx: 0,
            tx: 0,
        }))
        .invoke_handler(tauri::generate_handler![clip_picture, shelf::shelf_look, shelf::shelf_thumb, shelf::shelf_carry, shelf::shelf_selected, shelf::shelf_make, web::flick_web, shelf::flick_send, shelf::flick_stop, assist::paste_field, assist::paste_put, assist::paste_keys, feedback::feedback_picture, feedback::feedback_send, assist::speech_settings, assist::control_private_spot, assist::control_private_fill, calendar, displays, set_placement, tool_answer, capabilities, symbols, hook_test, set_hit_rect, watch_outside, media, media_command, taskbar_lyrics, lyrics, weather, places, usage_ping, stats, clean::memory_apps, battery, notch, belayd_send, belayd_connected, ask_answer, hook_info, claude_use, agent_tokens, agent_tokens_forget, codex_use, shot_corner, shelf::shelf_picture, shelf::shelf_keep, agent_scan, haptic, beat_listen, mic_active, set_screenshots, in_use, notifications, volume, set_volume, glass, share_view, share_invite, share_close, share_enter, share_send, share_text, share_given, share_answer, share_stop, share_clear, share_forget, share_ask, choose_files, quit, copy_text, reveal, open_path, updater::set_auto_update, updater::update_now, updater::check_update, updater::restart, updater::app_version, assist::speech_support, assist::speech_start, assist::speech_stop, assist::speech_cancel, assist::say, assist::control_apps, assist::control_front, assist::control_open_app, assist::control_quit_app, assist::control_open_url, assist::control_keys, assist::control_type, assist::control_erase, assist::control_scroll, assist::control_read, assist::control_act, assist::control_allowed, assist::control_see, assist::control_point, assist::control_under, assist::control_focus, assist::control_watch, assist::control_rest, assist::control_seats, assist::control_locked, assist::control_tidy, assist::control_menu, assist::control_sit, assist::control_leave, assist::control_sight, assist::control_untouched, assist::control_window, assist::control_access, assist::control_arrive, assist::control_computer, assist::control_wake, assist::saying, ear::ear_state, ear::ear_get, ear::ear_get_stop, ear::ear_remove, natural::natural_state, natural::natural_get, natural::natural_get_stop, natural::natural_remove, natural::natural_say, natural::natural_stop, assist::hand_show, assist::hand_say, assist::hand_brisk, assist::hand_draw, assist::hand_wipe, assist::on_call, assist::control_board, hand::hand_ready, files::file_write, files::file_sheet, files::file_image, clean::clean_scan, clean::clean_run, clean::clean_trash, files::file_pdf, files::file_find, files::file_list, files::file_read, files::file_move, files::file_trash, files::folder_make, files::file_open, assist::projects, assist::agent_start, assist::voice_escape, brain::brain_providers, brain::brain_set_key, brain::brain_warm, brain::brain_ask, brain::brain_cancel, brain::brain_usage, brain::brain_usage_clear, brain::brain_transcribe, brain::links::links_all, brain::links::link_add, brain::links::link_set, brain::links::link_remove, brain::links::link_check, brain::links::link_call, thismac::disk, keep_awake, keep_awake_status, memos::memo_save, memos::memo_list, memos::memo_read, memos::memo_delete, disk_free, pick_colour, rates, calendar_add, shortcuts, run_shortcut, set_downloads])
        .setup(|app| {
            platform::prepare_app(app.handle());
            if let Ok(d) = app.path().app_data_dir() { shelf::start(d); }
            if let Some(win) = app.get_webview_window("main") {
                platform::configure_window(&win);
                let _ = win.set_ignore_cursor_events(true);
            }
            // Isle lives in the menu bar / system tray: no Dock or taskbar icon, so this menu is how you open or quit it.
            use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
            use tauri::tray::TrayIconBuilder;
            let show_item = MenuItem::with_id(app, "toggle", "Open or close Isle", true, None::<&str>)?;
            let talk_item = MenuItem::with_id(app, "talk", "Tell Isle what to do", true, None::<&str>)?;
            let write_item = MenuItem::with_id(app, "dictate", "Type what I say", true, None::<&str>)?;
            let mute_item = MenuItem::with_id(app, "mute", "Turn the microphone off or on", true, None::<&str>)?;
            let feedback_item = MenuItem::with_id(app, "feedback", "Send feedback…", true, None::<&str>)?;
            #[cfg(target_os = "linux")] // no global shortcuts there
            let paste_item = MenuItem::with_id(app, "paste", "Paste what belongs here", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit Isle", true, None::<&str>)?;
            let menu = Menu::new(app)?;
            menu.append(&talk_item)?;
            menu.append(&write_item)?;
            menu.append(&mute_item)?;
            #[cfg(target_os = "linux")]
            menu.append(&paste_item)?;
            menu.append(&show_item)?;
            menu.append(&PredefinedMenuItem::separator(app)?)?;
            menu.append(&feedback_item)?;
            menu.append(&quit_item)?;
            // One colourless glyph: macOS tints a template image to match the menu bar; Windows and Linux get the white one.
            let glyph: &[u8] = if cfg!(target_os = "macos") { include_bytes!("../icons/tray/dark.rgba") } else { include_bytes!("../icons/tray/light.rgba") };
            let tray = TrayIconBuilder::with_id("isle")
                .icon_templated(tauri::image::Image::new_owned(glyph.to_vec(), 44, 44))
                .tooltip("Isle")
                .menu(&menu)
                .show_menu_on_left_click(true)
                .on_menu_event(|app, e| match e.id().as_ref() {
                    "quit" => app.exit(0),
                    "toggle" => { let _ = app.emit("isle://toggle", ()); }
                    "feedback" => { let _ = app.emit("isle://feedback", ()); }
                    "talk" => { let _ = app.emit("isle://voice", "tap"); }
                    "dictate" => { let _ = app.emit("isle://voice", "dictate-tap"); }
                    "paste" => { let _ = app.emit("isle://paste", "text"); }
                    "mute" => { let _ = app.emit("isle://voice", "mute"); }
                    _ => {}
                });
            tray.build(app)?;
            platform::register_hotkey(app.handle());
            if let Some(win) = app.get_webview_window("main") {
                let handle = app.handle().clone();
                win.on_window_event(move |ev| {
                    use tauri::{DragDropEvent, WindowEvent};
                    if let WindowEvent::DragDrop(d) = ev {
                        // Where the pointer is, in the page's own measure.
                        let at = |p: &tauri::PhysicalPosition<f64>| { let k = handle.get_webview_window("main").and_then(|w| w.scale_factor().ok()).unwrap_or(1.0); platform::drag_point(p.x, p.y, k) };
                        match d {
                            DragDropEvent::Enter { position, .. } | DragDropEvent::Over { position } => {
                                let _ = handle.emit("isle://drag", Some(at(position)));
                            }
                            DragDropEvent::Leave => {
                                let _ = handle.emit("isle://drag", None::<[f64; 2]>);
                            }
                            DragDropEvent::Drop { paths, position } => {
                                shelf::hold(paths);
                                let list: Vec<String> = paths.iter().map(|p| p.to_string_lossy().to_string()).collect();
                                let _ = handle.emit("isle://drop", serde_json::json!({ "paths": list, "at": at(position) }));
                                let _ = handle.emit("isle://drag", None::<[f64; 2]>);
                            }
                            _ => {}
                        }
                    }
                });
            }
            belayd::spawn(app.handle().clone(), app.state::<Arc<belayd::Link>>().inner().clone());
            approvals::spawn(app.handle().clone(), app.state::<Arc<approvals::Asks>>().inner().clone(), app.state::<Arc<guest::Guests>>().inner().clone());
            spawn_clipboard(app.handle().clone());
            // A computer that was connected before may come by; without one nothing starts until Share is opened.
            if share_dir(app.handle()).is_ok_and(|d| share::wanted(&d)) {
                let a = app.handle().clone();
                tauri::async_runtime::spawn(async move { if let Err(why) = share_get(&a).await { eprintln!("share: {why}"); } });
            }
            #[cfg(target_os = "macos")]
            screenshots::spawn(app.handle().clone());
            spawn_tracker(app.handle().clone());
            updater::spawn(app.handle().clone());
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Isle")
        .run(|app, ev| {
            // Release the keep-awake hold however Isle ends (a child process would otherwise outlive it).
            if matches!(ev, tauri::RunEvent::Exit) {
                app.state::<platform::keepawake::Awake>().stop();
                app.state::<Holding>().0.stop();
                brain::links::stop_all();
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_cursor_is_watched_closely_only_near_the_island() {
        let closed = Some(Rect { x: 310.0, y: 0.0, w: 200.0, h: 37.0 });
        let open = Some(Rect { x: 130.0, y: 0.0, w: 560.0, h: 320.0 });
        assert_eq!(zone_distance(410.0, 10.0, None), 0.0, "a hidden island still opens on hover");
        assert_eq!(zone_distance(410.0, 60.0, closed), 0.0);
        assert!(zone_distance(410.0, 300.0, closed) > 0.0 && zone_distance(410.0, 300.0, open) == 0.0);
        // The page counts 10 px beside and 16 px under an open island as "on it": all of that must be inside the zone.
        assert_eq!(zone_distance(410.0 + 280.0 + 10.0, 320.0 + 16.0, open), 0.0);
        let now = Duration::ZERO;
        assert_eq!(tracker_wait(0.0, now), 16);
        assert_eq!(tracker_wait(120.0, now), 30);
        assert!((66..=100).contains(&tracker_wait(900.0, now)));
        assert!(tracker_wait(900.0, Duration::from_secs(5)) <= 125);
    }
}

#[cfg(test)]
mod place_tests {
    use super::{choose, platform::Screen};
    fn s(id: &str, main: bool, builtin: bool) -> Screen { Screen { id: id.into(), name: id.into(), main, builtin, x: 0.0, y: 0.0 } }

    #[test]
    fn the_island_goes_where_it_was_put() {
        let two = [s("lap", false, true), s("desk", true, false)];
        assert_eq!(choose("pointer", &two, Some(0)), Some(0));
        assert_eq!(choose("pointer", &two, None), None);
        assert_eq!(choose("main", &two, Some(0)), Some(1));
        assert_eq!(choose("builtin", &two, Some(1)), Some(0));
        assert_eq!(choose("desk", &two, Some(0)), Some(1));
        // The lid is closed or the cable is out: the main screen, until it is back.
        assert_eq!(choose("lap", &two[1..], Some(0)), Some(0));
        assert_eq!(choose("builtin", &two[1..], None), Some(0));
        assert_eq!(choose("main", &[], None), None);
    }
}
