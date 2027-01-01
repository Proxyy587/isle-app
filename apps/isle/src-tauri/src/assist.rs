//! The commands the page uses to hear, speak and act. Thin: OS code is in `platform/`, the models are in `brain.rs`.
use crate::platform::{control, speech, voice_types::*};
use crate::seat;
use tauri::AppHandle;
use crate::platform::voice_types as control_types;

async fn off<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

/// The same for one helper; without a seat it is Isle itself.
async fn at<T: Send + 'static>(s: Option<u32>, f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> { off(move || seat::with(s.unwrap_or(0), f)).await }

#[tauri::command]
pub async fn speech_support() -> SpeechSupport { tauri::async_runtime::spawn_blocking(speech::support).await.unwrap_or_default() }
#[tauri::command]
pub async fn speech_start(app: AppHandle, lang: String, vocab: Vec<String>, over: bool, here: Option<bool>) -> Result<(), String> { off(move || speech::start(&app, &lang, &vocab, over, here.unwrap_or(false))).await }
/// Where something private would go, and putting it there. What is put there is never logged or kept.
#[tauri::command]
pub async fn control_private_spot(n: Option<u32>) -> Result<control_types::PrivateSpot, String> { off(move || control::private_spot(n)).await }
#[tauri::command]
pub async fn control_private_fill(n: Option<u32>, site: String, text: String) -> Result<(), String> { off(move || control::private_fill(n, &site, &text.chars().filter(|c| !c.is_control()).take(256).collect::<String>())).await }
#[tauri::command]
pub async fn speech_stop() { let _ = off(|| { speech::stop(); Ok(()) }).await; }
#[tauri::command]
pub async fn speech_cancel() { let _ = off(|| { speech::cancel(); Ok(()) }).await; }
#[tauri::command]
pub async fn say(text: String, voice: String) { let _ = off(move || { if text.is_empty() { speech::say_stop() } else { speech::say(&text.chars().take(1500).collect::<String>(), &voice) } Ok(()) }).await; }
/// Open the system's own page for the microphone, for speech or for sound.
#[tauri::command]
pub async fn speech_settings(which: String) -> Result<(), String> { off(move || speech::open_settings(&which)).await }
#[tauri::command]
pub fn saying() -> bool { speech::saying() }

/// Only addresses that open something for the person to look at. No `file:`, no `javascript:`, no unknown schemes.
pub fn safe_url(url: &str) -> bool {
    let u = url.trim();
    u.len() < 4000 && !u.chars().any(|c| c.is_control() || c == '"' || c == '\\' || c == ' ')
        && ["https://", "http://", "mailto:", "spotify:", "music://", "https:"].iter().any(|p| u.to_ascii_lowercase().starts_with(p))
}

#[tauri::command]
pub async fn control_apps() -> Vec<String> { off(|| Ok(control::apps())).await.unwrap_or_default() }
#[tauri::command]
pub async fn control_front(seat: Option<u32>) -> Option<String> { at(seat, || Ok(control::front_app())).await.unwrap_or_default() }
#[tauri::command]
pub async fn control_open_app(name: String) -> Result<String, String> { off(move || control::open_app(&name)).await }
#[tauri::command]
pub async fn control_quit_app(name: String) -> Result<String, String> { off(move || control::quit_app(&name)).await }
#[tauri::command]
pub async fn control_open_url(url: String) -> Result<(), String> { off(move || if safe_url(&url) { control::open_url(url.trim()) } else { Err("That address cannot be opened".into()) }).await }
/// Something about the computer itself: light or dark, its windows, the brightness, its settings.
#[tauri::command]
pub async fn control_computer(what: String, to: f64, of: String) -> Result<String, String> { off(move || control::computer(&what, if to.is_finite() { to } else { 0.0 }, &of)).await }
#[tauri::command]
pub async fn control_arrive() { let _ = off(|| { control::arrive(); Ok(()) }).await; }
#[tauri::command]
pub async fn control_keys(seat: Option<u32>, combo: String, times: u32) -> Result<(), String> { at(seat, move || control::keys(&combo, times.clamp(1, 200))).await }
#[tauri::command]
pub async fn control_type(seat: Option<u32>, text: String) -> Result<(), String> { at(seat, move || control::type_text(&text.chars().take(20_000).collect::<String>())).await }
/// Takes back what was just typed. False when it is no longer what stands before the cursor.
#[tauri::command]
pub async fn control_erase(text: String) -> Result<bool, String> { off(move || if text.is_empty() { Ok(true) } else { control::erase(&text) }).await }
#[tauri::command]
pub async fn control_scroll(seat: Option<u32>, lines: i32) -> Result<(), String> { at(seat, move || control::scroll(lines.clamp(-200, 200))).await }
#[tauri::command]
pub async fn control_read(seat: Option<u32>) -> Result<Screen, String> { at(seat, control::read_screen).await }
#[tauri::command]
pub async fn control_act(seat: Option<u32>, n: u32, action: String, text: String) -> Result<String, String> { at(seat, move || control::act(n, &action, &text)).await }
#[tauri::command]
pub async fn control_allowed(ask: bool) -> bool { off(move || Ok(control::allowed(ask))).await.unwrap_or(false) }
/// Look at the app in front: what it says about itself and, with `picture`, how it looks. Games and drawings only have the second.
#[tauri::command]
pub async fn control_see(seat: Option<u32>, picture: bool, whole: bool, part: Option<[f64; 4]>) -> Result<Sight, String> {
    at(seat, move || {
        let shot = if picture { Some(control::shot(whole, part)?) } else { None };
        let screen = match control::read_screen() { Ok(s) => s, Err(_) if shot.is_some() => Screen { app: control::front_app().unwrap_or_default(), ..Default::default() }, Err(e) => return Err(e) };
        Ok(match shot { Some(s) => Sight { screen, image: crate::brain::pictures::put(s.jpeg), width: s.width, height: s.height, changed: s.changed }, None => Sight { screen, changed: true, ..Default::default() } })
    }).await
}
#[tauri::command]
pub async fn control_point(seat: Option<u32>, kind: String, x: f64, y: f64, x2: f64, y2: f64, held: String) -> Result<(), String> { at(seat, move || control::pointer(&kind, (x, y), (x2, y2), &held)).await }
#[tauri::command]
pub async fn control_under(seat: Option<u32>, x: f64, y: f64) -> Option<Spot> { at(seat, move || Ok(control::under(x, y))).await.unwrap_or_default() }
#[tauri::command]
pub async fn control_focus(seat: Option<u32>) -> Option<Spot> { at(seat, || Ok(control::focus_spot())).await.unwrap_or_default() }
#[tauri::command]
pub async fn control_watch(seat: Option<u32>, seconds: u64) -> bool { at(seat, move || Ok(control::watch(std::time::Duration::from_secs(seconds.clamp(1, 900))))).await.unwrap_or(false) }
/// The job ended or was stopped: nobody waits for the screen, and no picture of it is kept.
#[tauri::command]
pub fn control_wake(seat: Option<u32>) { seat::with(seat.unwrap_or(0), control::unwatch); }
#[tauri::command]
pub fn control_rest() { control::unwatch(); if !control::seated() { crate::brain::pictures::clear(); } crate::hand::rest(); std::thread::spawn(control::give_back); }
/// Can several helpers work side by side here?
#[tauri::command]
pub fn control_seats() -> bool { control::seats() }
#[tauri::command]
pub async fn control_tidy() -> usize { off(|| Ok(control::tidy_up())).await.unwrap_or(0) }
#[tauri::command]
pub async fn control_locked() -> bool { off(|| Ok(control::locked())).await.unwrap_or(false) }
/// A command from the menus of the app in front, by its path.
#[tauri::command]
pub async fn control_menu(seat: Option<u32>, path: Vec<String>) -> Result<String, String> { at(seat, move || control::menu(&path)).await }
/// A helper gets its window: an app, or a web page in a browser window of its own.
#[tauri::command]
pub async fn control_sit(tauri: AppHandle, seat: u32, app: String, url: String, slot: usize, of: usize) -> Result<String, String> {
    if !url.is_empty() && !(safe_url(&url) && url.trim().to_ascii_lowercase().starts_with("http")) { return Err("That address cannot be opened".into()); }
    crate::hand::know(&tauri);
    at(Some(seat), move || control::sit(&app, url.trim(), slot, of)).await
}
/// A helper is done: its pointer goes home, and a window that was the person's goes back to where it was.
#[tauri::command]
pub async fn control_leave(seat: u32) { let _ = at(Some(seat), || { crate::hand::rest(); control::leave(); if !control::seated() { control::give_back(); } Ok(()) }).await; }
/// Isle's own cursor comes out. Async, because a window cannot be built from the main thread's own command on Windows.
#[tauri::command]
pub async fn hand_show(app: AppHandle, seat: Option<u32>, look: serde_json::Value) { crate::hand::know(&app); seat::with(seat.unwrap_or(0), || crate::hand::show(&app, look)) }
#[tauri::command]
pub fn hand_brisk(on: bool) { crate::hand::set_brisk(on) }
/// A square of the last picture in shades of grey, `n` by `n`, as plain bytes.
#[tauri::command]
pub async fn control_board(seat: Option<u32>, x: f64, y: f64, size: f64, n: usize) -> Result<tauri::ipc::Response, String> { at(seat, move || control::board(x, y, size, n.clamp(16, 320))).await.map(tauri::ipc::Response::new) }
#[tauri::command]
pub fn hand_say(seat: Option<u32>, text: String, stay: Option<bool>) { seat::with(seat.unwrap_or(0), || crate::hand::say(&text.chars().take(90).collect::<String>(), stay == Some(true))) }
/// One thing to draw: around element `n` of the last look, or at places in the last picture.
#[derive(serde::Deserialize)]
pub struct Drawn { kind: String, #[serde(default)] n: Option<u32>, #[serde(default)] at: Vec<f64>, #[serde(default)] text: String, #[serde(default)] colour: String }
#[tauri::command]
pub async fn hand_draw(app: AppHandle, marks: Vec<Drawn>, add: bool) -> Result<(), String> {
    crate::hand::know(&app);
    off(move || {
        // Numbers for everything that can be pressed. What is gone meanwhile simply gets none.
        if marks.first().is_some_and(|m| m.kind == "tag") {
            let marks: Vec<_> = marks.into_iter().take(120).filter_map(|m| { let r = control::outline_of(m.n?)?; Some(crate::hand::Mark { kind: "tag".into(), at: [r.0, r.1, r.2, r.3], text: m.text.chars().filter(char::is_ascii_digit).take(3).collect(), colour: String::new() }) }).collect();
            return crate::hand::draw(&app, marks, add);
        }
        let marks = marks.into_iter().take(24).map(|m| {
            let kind = match m.kind.as_str() { "circle" | "box" | "underline" | "cross" | "arrow" | "line" | "note" => m.kind, _ => return Err("Isle does not know that shape".to_string()) };
            // An arrow that only has a target: the page picks the side it comes from.
            let line = kind == "arrow" || kind == "line";
            let kind = if line && m.at.len() != 4 { "point".to_string() } else { kind };
            let at = match (m.n, m.at.as_slice()) {
                (Some(n), []) => { let r = control::outline_of(n).ok_or("That is no longer there")?; [r.0, r.1, r.2, r.3] }
                (_, [x, y, w, h]) if !line => { let (a, b) = (control::desk(*x, *y).ok_or(OUTSIDE)?, control::desk(x + w, y + h).ok_or(OUTSIDE)?); [a.0, a.1, b.0 - a.0, b.1 - a.1] }
                (_, [x, y, w, h]) => { let (a, b) = (control::desk(*x, *y).ok_or(OUTSIDE)?, control::desk(*w, *h).ok_or(OUTSIDE)?); [a.0, a.1, b.0, b.1] }
                (_, [x, y]) => { let a = control::desk(*x, *y).ok_or(OUTSIDE)?; [a.0, a.1, 0.0, 0.0] }
                _ => return Err("Where should that go?".into()),
            };
            Ok(crate::hand::Mark { kind, at, text: m.text.chars().filter(|c| !c.is_control()).take(120).collect(), colour: m.colour.chars().take(12).collect() })
        }).collect::<Result<Vec<_>, String>>()?;
        crate::hand::draw(&app, marks, add)
    }).await
}
const OUTSIDE: &str = "That point is outside the picture";
#[tauri::command]
pub async fn hand_wipe() { let _ = off(|| { crate::hand::wipe(); Ok(()) }).await; }
/// Is another app using the microphone, as in a call?
#[tauri::command]
pub async fn on_call() -> bool { off(|| Ok(crate::platform::on_call())).await.unwrap_or(false) }
/// What the system lets Isle do now, and whether Isle has to start again before that counts.
#[tauri::command]
pub async fn control_access() -> control_types::Access { off(|| Ok(control::access())).await.unwrap_or_default() }
#[tauri::command]
pub async fn control_sight(ask: bool) -> bool { off(move || Ok(control::sight_allowed(ask))).await.unwrap_or(false) }
#[tauri::command]
pub async fn control_untouched() -> f64 { off(|| Ok(control::untouched())).await.unwrap_or(1e6) }
#[tauri::command]
pub async fn control_window(seat: Option<u32>, app: String, title: String) -> Result<String, String> { at(seat, move || control::raise_window(&app, &title)).await }

/// The field the cursor is in, for picking the copy that belongs there.
#[tauri::command]
pub async fn paste_field() -> Result<Field, String> {
    off(|| {
        let mut f = control::field_here()?;
        if !f.secure && !crate::platform::clipboard_is_private() { f.clip = arboard::Clipboard::new().ok().and_then(|mut c| c.get_text().ok()).unwrap_or_default().chars().take(20_000).collect(); }
        Ok(f)
    }).await
}
/// Pastes a text or a picture (PNG, base64) into that field; neither: what is on the clipboard already.
#[tauri::command]
pub async fn paste_put(text: Option<String>, png: Option<String>) -> Result<(), String> {
    use crate::platform::Lent;
    off(move || {
        let what = match (text, png) {
            (Some(t), _) => Some(Lent::Text(t.chars().take(20_000).collect())),
            (_, Some(p)) => Some(Lent::Png(crate::brain::unbase64(&p).filter(|b| b.starts_with(b"\x89PNG")).ok_or("That picture could not be read")?)),
            _ => { if crate::platform::clipboard_is_private() || crate::platform::clipboard_png().is_none() { return Err("There is no picture on the clipboard".into()); } None }
        };
        control::paste(what)
    }).await
}
#[tauri::command]
pub fn paste_keys(app: AppHandle, on: bool, pick: bool) { crate::platform::paste_hotkeys(&app, on, pick) }

/// Folders with code in them, by name: the usual places, a few levels deep. Documents and Desktop are left alone, because
/// looking there makes macOS ask.
#[tauri::command]
pub async fn projects() -> Vec<(String, String)> {
    off(|| {
        let Some(home) = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE")).map(std::path::PathBuf::from) else { return Ok(vec![]) };
        let until = std::time::Instant::now() + std::time::Duration::from_millis(500);
        let mut out = vec![];
        let mut next: std::collections::VecDeque<_> = ["Developer", "Projects", "projects", "Code", "code", "dev", "src", "repos", "work", "workspace", "git"].iter().map(|d| (home.join(d), 0)).collect();
        let mut been = std::collections::HashSet::new();
        while let Some((dir, depth)) = next.pop_front() {
            if out.len() >= 300 || std::time::Instant::now() > until { break; }
            // "Code" and "code" are one folder on most Macs.
            if !std::fs::canonicalize(&dir).is_ok_and(|d| been.insert(d)) { continue; }
            for e in std::fs::read_dir(&dir).into_iter().flatten().flatten() {
                let (p, name) = (e.path(), e.file_name().to_string_lossy().to_string());
                if name.starts_with('.') || matches!(name.as_str(), "node_modules" | "target" | "dist" | "build" | "vendor") || !e.file_type().is_ok_and(|t| t.is_dir()) { continue; }
                let own = p.join(".git").exists();
                out.push((name, p.to_string_lossy().to_string()));
                if depth < 2 && !own { next.push_back((p, depth + 1)); }
            }
        }
        Ok(out)
    }).await.unwrap_or_default()
}

/// Opens a terminal where the coding agent starts on `prompt` in `folder`. The person sees everything it does there, and
/// it asks for its own permissions as always. Isle reads and writes none of its files.
#[tauri::command]
pub async fn agent_start(agent: String, folder: String, prompt: String) -> Result<(), String> {
    off(move || {
        let agent = match agent.as_str() { "codex" => "codex", "opencode" => "opencode", "gemini" => "gemini", _ => "claude" };
        let program = crate::brain::program(agent).ok_or_else(|| format!("{agent} is not installed on this computer"))?;
        let dir = std::path::PathBuf::from(&folder);
        if !dir.is_dir() { return Err("That folder is not there".into()); }
        let prompt: String = prompt.chars().filter(|c| !c.is_control() || *c == '\n').take(8000).collect();
        let prompt = prompt.trim_start_matches(|c: char| c == '-' || c.is_whitespace()).trim_end(); // never read as an option
        control::in_terminal(&dir, &program, prompt)
    }).await
}

/// Take Escape as a "stop" key from every app while voice is busy, and give it back after.
#[tauri::command]
pub fn voice_escape(app: tauri::AppHandle, on: bool) { crate::platform::escape_hotkey(&app, on) }

#[cfg(test)]
mod tests {
    use super::safe_url;
    #[test]
    fn only_addresses_that_open_a_page_or_a_draft() {
        for u in ["https://a.b/c?d=e", "http://localhost:3000", "mailto:a@b.c?subject=Hi%20there", "spotify:search:lofi"] { assert!(safe_url(u), "{u}"); }
        for u in ["file:///etc/passwd", "javascript:alert(1)", "https://a.b/\"x", "x-apple:y", "", "https://a b"] { assert!(!safe_url(u), "{u}"); }
    }
}
