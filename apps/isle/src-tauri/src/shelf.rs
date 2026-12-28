//! The shelf and the tools for files: what a file looks like, carrying it out of the island, reading it for a tool, and
//! saving what the tool made beside it. Only files the person put on the shelf, and places `files.rs` allows anyway.
use crate::{files, platform};
use serde::Serialize;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::Emitter;

static HELD: Mutex<Option<HashSet<PathBuf>>> = Mutex::new(None);
static KEPT: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();
/// Files dropped from places `files.rs` keeps out of (another disk) stay usable after a restart: their paths are remembered here.
pub fn start(dir: PathBuf) { let f = dir.join("shelf.txt"); if let Ok(t) = std::fs::read_to_string(&f) { hold(&t.lines().map(PathBuf::from).collect::<Vec<_>>()); } let _ = KEPT.set(f); }
/// The person dropped these on the island themselves, so Isle may use them wherever they are.
pub fn hold(paths: &[PathBuf]) {
    let mut h = HELD.lock().unwrap(); let h = h.get_or_insert_default(); if h.len() > 2000 { h.clear(); } let was = h.len();
    h.extend(paths.iter().filter_map(|p| p.canonicalize().ok()));
    let Some(f) = KEPT.get().filter(|_| h.len() > was) else { return };
    let far: Vec<String> = h.iter().map(|p| p.to_string_lossy().into_owned()).filter(|p| !p.contains('\n') && files::place(p).is_err()).take(200).collect();
    if !far.is_empty() { let _ = f.parent().map(std::fs::create_dir_all); let _ = std::fs::write(f, far.join("\n")); }
}
pub(crate) fn mine(said: &str) -> Result<PathBuf, String> {
    let p = Path::new(said);
    if p.is_absolute() { if let Ok(r) = p.canonicalize() { if HELD.lock().unwrap().as_ref().is_some_and(|h| h.contains(&r)) { return Ok(r); } } }
    files::place(said)
}
async fn off<T: Send + 'static>(f: impl FnOnce() -> T + Send + 'static) -> Option<T> { tauri::async_runtime::spawn_blocking(f).await.ok() }

#[derive(Serialize)]
pub struct Look { path: String, folder: bool, bytes: u64, gone: bool }
/// What is on the shelf now: files may have been moved or thrown away since. `path` comes back as it was said.
#[tauri::command]
pub async fn shelf_look(paths: Vec<String>) -> Vec<Look> {
    off(move || paths.into_iter().map(|path| { let m = mine(&path).ok().and_then(|p| std::fs::metadata(p).ok()); Look { folder: m.as_ref().is_some_and(|m| m.is_dir()), bytes: m.as_ref().filter(|m| m.is_file()).map_or(0, |m| m.len()), gone: m.is_none(), path } }).collect()).await.unwrap_or_default()
}

#[derive(Serialize)]
pub struct Thumb { url: String, shows: bool }
fn kind(b: &[u8]) -> &'static str { if b.starts_with(b"\x89PNG") { "png" } else if b.starts_with(&[0xff, 0xd8]) { "jpeg" } else if b.starts_with(b"GIF8") { "gif" } else if b.starts_with(b"RIFF") { "webp" } else if b.starts_with(b"BM") { "bmp" } else { "svg+xml" } }
#[tauri::command]
pub async fn shelf_thumb(path: String, side: u32) -> Option<Thumb> {
    off(move || { let p = platform::shelf::picture(&mine(&path).ok()?, side.clamp(32, 512))?; Some(Thumb { url: format!("data:image/{};base64,{}", kind(&p.bytes), platform::base64(&p.bytes)), shows: p.shows }) }).await.flatten()
}

/// A whole picture, for Beautify. A kind the page cannot show (HEIC) comes as the system draws it.
#[tauri::command]
pub async fn shelf_picture(path: String) -> Result<tauri::ipc::Response, String> {
    off(move || {
        let p = mine(&path)?; if std::fs::metadata(&p).map_err(|e| files::plainly(&e))?.len() > 80_000_000 { return Err("That picture is too large".into()); }
        let b = std::fs::read(&p).map_err(|e| files::plainly(&e))?; if ["png", "jpeg", "gif", "webp"].contains(&kind(&b)) && known(&b) { return Ok(tauri::ipc::Response::new(b)); }
        platform::shelf::picture(&p, 4096).filter(|x| x.shows).map(|x| tauri::ipc::Response::new(x.bytes)).ok_or_else(|| "That is not a picture".into())
    }).await.ok_or("That did not work")?
}
fn known(b: &[u8]) -> bool { b.starts_with(b"\x89PNG") || b.starts_with(&[0xff, 0xd8]) || b.starts_with(b"GIF8") || (b.starts_with(b"RIFF") && b.get(8..12) == Some(b"WEBP")) }
/// Keeps a finished picture (PNG, base64) beside the one it was made from, or in Pictures. Says where.
#[tauri::command]
pub async fn shelf_keep(name: String, data: String, beside: Option<String>) -> Result<String, String> {
    off(move || {
        let b = crate::brain::unbase64(&data).filter(|b| b.starts_with(b"\x89PNG")).ok_or("The picture could not be made")?;
        let name: String = name.chars().map(|c| if matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') || c.is_control() { '-' } else { c }).take(140).collect(); let name = name.trim_start_matches('.'); if !name.ends_with(".png") { return Err("The picture could not be made".into()); }
        let dir = match beside.as_deref().and_then(|p| mine(p).ok()).and_then(|p| p.parent().map(Path::to_path_buf)).filter(|d| d.is_dir()) { Some(d) => d, None => files::into("Pictures")? };
        let to = files::free(&dir, name); std::fs::write(&to, b).map_err(|e| files::plainly(&e))?; hold(std::slice::from_ref(&to)); Ok(to.to_string_lossy().into_owned())
    }).await.ok_or("That did not work")?
}

/// Files leave the island with the pointer. `isle://carried` says whether another app took them.
#[tauri::command]
pub fn shelf_carry(win: tauri::WebviewWindow, paths: Vec<String>) -> Result<(), String> {
    let l: Vec<PathBuf> = paths.iter().filter_map(|p| mine(p).ok()).filter(|p| p.exists()).collect(); if l.is_empty() { return Err("That file is not there any more".into()); }
    let w = win.clone(); platform::shelf::carry(&win, &l, Box::new(move |taken| { let _ = w.emit("isle://carried", taken); }))
}

/// The files selected in the file manager right now.
#[tauri::command]
pub async fn shelf_selected() -> Vec<String> {
    off(|| { let l: Vec<PathBuf> = platform::tidy::selected().into_iter().filter_map(|p| files::place(&p.to_string_lossy()).ok()).filter(|p| p.is_file()).take(50).collect(); hold(&l); l.iter().map(|p| p.to_string_lossy().into_owned()).collect() }).await.unwrap_or_default()
}

/// The basics, done by what the system already has: `jpg`, `png`, `small`, `pdf` (images as pages), `zip`, `unzip`.
/// Results go beside the first file under a name that is free. Everything bigger is Flick's.
#[tauri::command]
pub async fn shelf_make(what: String, paths: Vec<String>) -> Result<Vec<String>, String> {
    off(move || {
        let l = paths.iter().map(|p| mine(p)).collect::<Result<Vec<_>, _>>()?; if l.is_empty() { return Err("Which file?".into()); }
        if let Some(p) = l.iter().find(|p| !p.exists()) { return Err(format!("{} is not there any more", p.file_name().unwrap_or_default().to_string_lossy())); }
        let made = make(&what, &l)?; hold(&made); Ok(made.iter().map(|p| p.to_string_lossy().into_owned()).collect())
    }).await.ok_or("That did not work")?
}
fn stem(p: &Path) -> String { (if p.is_dir() { p.file_name() } else { p.file_stem() }).unwrap_or_default().to_string_lossy().into_owned() }
fn make(what: &str, l: &[PathBuf]) -> Result<Vec<PathBuf>, String> {
    let dir = l[0].parent().ok_or("That did not work")?; let named = |ext: &str| files::free(dir, &format!("{}{}.{ext}", stem(&l[0]), if l.len() > 1 { format!(" and {} more", l.len() - 1) } else { String::new() }));
    match what {
        "jpg" | "png" | "small" => l.iter().map(|p| files::change(p, &files::How { to: if what == "small" { String::new() } else { what.into() }, width: 0, kb: 0 }).map(|x| x.0)).collect(),
        "pdf" => { let to = named("pdf"); platform::shelf::pages(l, &to)?; Ok(vec![to]) }
        "zip" => {
            // Two files of one name would become one inside.
            let mut names = HashSet::new(); if let Some(p) = l.iter().find(|p| !names.insert(p.file_name())) { return Err(format!("Two of them are called {}", p.file_name().unwrap_or_default().to_string_lossy())); }
            let to = named("zip"); platform::shelf::zip(l, &to)?; if to.exists() { Ok(vec![to]) } else { Err("The zip could not be made".into()) }
        }
        "unzip" => l.iter().map(|p| {
            let to = files::free(p.parent().unwrap_or(dir), &stem(p)); std::fs::create_dir(&to).map_err(|e| files::plainly(&e))?; platform::shelf::unzip(p, &to);
            // A zip of one thing gives that thing; an empty folder means it did not open.
            match std::fs::read_dir(&to).map(|d| d.flatten().filter(|e| e.file_name() != "__MACOSX").count()).unwrap_or(0) { 0 => { let _ = std::fs::remove_dir(&to); Err("That zip cannot be opened. It may need a password".into()) } _ => Ok(to) }
        }).collect(),
        _ => Err("Isle cannot make that".into()),
    }
}

// ---- Flick, the app beside this one: it gets the files, and what is saved there comes back to the shelf
static ROUND: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
static OPEN: Mutex<Vec<u32>> = Mutex::new(vec![]);
/// Opens the files in Flick with one of its moves, and looks out for what it saves beside the first one. Says which round that is;
/// `isle://flick` brings the results, and the end of the round. None: Flick is not on this computer.
#[tauri::command]
pub async fn flick_send(win: tauri::WebviewWindow, action: String, paths: Vec<String>) -> Result<Option<u32>, String> {
    if action.is_empty() || !action.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b':') { return Err("There is no such tool".into()); }
    off(move || {
        let l = paths.iter().map(|p| mine(p)).collect::<Result<Vec<_>, _>>()?; let Some(dir) = l.first().and_then(|p| p.parent()).map(Path::to_path_buf) else { return Err("Which file?".into()) };
        if l.iter().any(|p| !p.is_file()) { return Err("Flick takes files, not folders".into()); }
        let Some(app) = platform::shelf::flick() else { return Ok(None) };
        let had = names(&dir); if !platform::shelf::start(&app, &action, &l) { return Err("Flick did not open".into()); }
        let id = ROUND.fetch_add(1, std::sync::atomic::Ordering::Relaxed) + 1; OPEN.lock().unwrap().push(id); std::thread::spawn(move || watch(win, id, dir, l, had)); Ok(Some(id))
    }).await.ok_or("That did not work")?
}
#[tauri::command]
pub fn flick_stop(id: u32) { OPEN.lock().unwrap().retain(|x| *x != id); }
#[derive(Serialize, Clone)]
struct Back { id: u32, paths: Vec<String>, over: bool }
fn names(dir: &Path) -> HashSet<std::ffi::OsString> { std::fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.file_name()).collect() }
/// Looks at one folder a little more than once a second, for twenty minutes at most; a minute after a result it is over.
fn watch(win: tauri::WebviewWindow, id: u32, dir: PathBuf, from: Vec<PathBuf>, mut had: HashSet<std::ffi::OsString>) {
    use std::time::{Duration, Instant}; let mut till = Instant::now() + Duration::from_secs(1200); let mut size = std::collections::HashMap::new();
    while Instant::now() < till && OPEN.lock().unwrap().contains(&id) {
        std::thread::sleep(Duration::from_millis(1200)); let mut back = vec![];
        for n in names(&dir) {
            if had.contains(&n) { continue; } let p = dir.join(&n); if !made_of(&n.to_string_lossy(), &from) { had.insert(n); continue; }
            // Whole once it stops growing.
            let now = std::fs::metadata(&p).map(|m| m.len()).unwrap_or(0); if now > 0 && size.insert(n.clone(), now) == Some(now) { had.insert(n); back.push(p); }
        }
        if !back.is_empty() { hold(&back); till = Instant::now() + Duration::from_secs(60); let _ = win.emit("isle://flick", Back { id, paths: back.iter().map(|p| p.to_string_lossy().into_owned()).collect(), over: false }); }
    }
    flick_stop(id); let _ = win.emit("isle://flick", Back { id, paths: vec![], over: true });
}
/// Flick calls what it makes after the file ("plan-compressed.pdf"), or by one of a few fixed names. Anything else that turns up in the folder is somebody else's.
fn made_of(name: &str, from: &[PathBuf]) -> bool {
    let only = |s: &str| s.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_lowercase).collect::<String>();
    let (s, ext) = name.rsplit_once('.').unwrap_or((name, "")); if name.starts_with('.') || matches!(ext, "crdownload" | "part" | "download" | "tmp" | "") { return false; }
    let whole = only(s); let bare = whole.trim_end_matches(|c: char| c.is_ascii_digit());
    ["merged", "images", "archive", "extracted", "combined", "collage", "contactsheet", "processedimages", "appicons", "favicons", "favicon", "gifframes", "animation", "summary", "difference"].contains(&bare)
        || from.iter().any(|p| { let f = only(&stem(p)); !f.is_empty() && if f.chars().count() < 4 { whole.starts_with(&f) } else { whole.contains(&f) } })
}

#[cfg(test)]
mod tests {
    use super::*;
    fn folder(n: &str) -> PathBuf { let d = std::env::temp_dir().join(format!("isle-shelf-{n}-{}", std::process::id())); let _ = std::fs::remove_dir_all(&d); std::fs::create_dir_all(&d).unwrap(); d.canonicalize().unwrap() }
    #[test]
    fn only_what_was_dropped_may_be_used() {
        let d = folder("held"); let a = d.join("a.png"); std::fs::write(&a, b"x").unwrap(); assert!(mine(a.to_str().unwrap()).is_err()); hold(&[a.clone()]); assert_eq!(mine(a.to_str().unwrap()).unwrap(), a); std::fs::remove_dir_all(&d).unwrap();
    }
    #[test]
    fn results_of_flick_are_told_from_other_files() {
        let f = [PathBuf::from("/x/My plan (v2).pdf")]; for n in ["My plan (v2)-compressed.pdf", "my-plan-v2.docx", "My plan (v2) (2).pdf", "merged.pdf", "merged (3).pdf"] { assert!(made_of(n, &f), "{n}"); }
        for n in ["invoice.pdf", ".DS_Store", "My plan (v2).pdf.crdownload", "Screenshot 2026-12-28.png", "plan.pdf"] { assert!(!made_of(n, &f), "{n}"); }
        assert!(made_of("a-square.png", &["/x/a.png".into()]) && !made_of("banana.png", &["/x/a.png".into()]));
    }
    #[cfg(not(target_os = "windows"))]
    #[test]
    fn zip_and_back() {
        let d = folder("zip"); let (a, b) = (d.join("-note é.txt"), d.join("Trip")); std::fs::write(&a, b"one").unwrap(); std::fs::create_dir_all(b.join("in")).unwrap(); std::fs::write(b.join("in/two.txt"), b"two").unwrap();
        let z = make("zip", &[a.clone(), b.clone()]).unwrap().remove(0); assert_eq!(z, d.join("-note é and 1 more.zip"));
        let o = make("unzip", &[z]).unwrap().remove(0); assert_eq!((std::fs::read(o.join("-note é.txt")).unwrap(), std::fs::read(o.join("Trip/in/two.txt")).unwrap()), (b"one".to_vec(), b"two".to_vec()));
        std::fs::create_dir(d.join("x")).unwrap(); std::fs::write(d.join("x/-note é.txt"), b"other").unwrap(); assert!(make("zip", &[a.clone(), d.join("x/-note é.txt")]).is_err());
        std::fs::write(d.join("bad.zip"), b"no").unwrap(); assert!(make("unzip", &[d.join("bad.zip")]).is_err() && !d.join("bad").exists()); std::fs::remove_dir_all(&d).unwrap();
    }
    #[cfg(target_os = "macos")]
    #[test]
    fn images_change_and_become_pages() {
        let d = folder("img"); let a = d.join("Logo.png"); std::fs::copy("icons/128x128@2x.png", &a).unwrap();
        let j = make("jpg", &[a.clone()]).unwrap().remove(0); assert_eq!(j, d.join("Logo.jpg")); assert!(std::fs::read(&j).unwrap().starts_with(&[0xff, 0xd8]));
        let p = make("pdf", &[a.clone(), j]).unwrap().remove(0); assert_eq!(p, d.join("Logo and 1 more.pdf")); let t = String::from_utf8_lossy(&std::fs::read(&p).unwrap()).into_owned(); assert!(t.starts_with("%PDF") && t.contains("/Count 2"));
        std::fs::write(d.join("no.png"), b"no").unwrap(); assert!(make("pdf", &[d.join("no.png")]).is_err()); std::fs::remove_dir_all(&d).unwrap();
    }
    #[cfg(target_os = "macos")]
    #[test]
    fn the_installed_flick_is_the_one() { let p = platform::shelf::flick(); if Path::new("/Applications/Flick.app").exists() { assert_eq!(p, Some("/Applications/Flick.app".into())); } }
    #[cfg(target_os = "macos")]
    #[test]
    fn any_file_has_a_picture() {
        let p = platform::shelf::picture(&Path::new("icons/128x128@2x.png").canonicalize().unwrap(), 96).unwrap(); assert!(p.shows && p.bytes.starts_with(b"\x89PNG"));
        let d = std::env::temp_dir().join(format!("isle-odd-{}.qqq", std::process::id())); std::fs::write(&d, b"\0\x01").unwrap(); let p = platform::shelf::picture(&d, 96).unwrap(); assert!(p.bytes.starts_with(b"\x89PNG")); std::fs::remove_file(&d).unwrap();
    }
}
