//! Files, when the person asks for them: write, make a PDF, find, read, move, throw away, show. Everything stays inside
//! the home folder (and plugged-in drives); keys, app data and hidden folders are never touched, whoever asks. Nothing is
//! overwritten or deleted for good: a taken name gets a number, and "delete" means the Trash.
use crate::platform;
use serde::Serialize;
use std::path::{Component, Path, PathBuf};

async fn off<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}
fn home() -> Result<PathBuf, String> {
    std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE")).map(PathBuf::from).ok_or_else(|| "There is no home folder".into())
}

const PRIVATE: &str = "Isle leaves that place alone";
/// Places and names that hold keys, passwords or the insides of apps.
fn private(inside: &Path) -> bool {
    let mut parts = inside.components().filter_map(|c| if let Component::Normal(n) = c { Some(n.to_string_lossy().to_lowercase()) } else { None });
    let first = parts.clone().next().unwrap_or_default();
    first == "library" || first == "appdata" || parts.any(|p| {
        p.starts_with('.') || matches!(p.rsplit('.').next().unwrap_or(""), "pem" | "key" | "p12" | "pfx" | "keychain" | "keychain-db" | "kdbx" | "ovpn" | "mobileprovision")
            || matches!(p.as_str(), "id_rsa" | "id_ed25519" | "id_ecdsa" | "credentials")
    })
}
/// The real place behind a path that may not exist yet: links are followed as far as there is something to follow.
fn real(p: &Path) -> PathBuf {
    let mut tail = vec![];
    let mut at = p;
    loop {
        if let Ok(r) = std::fs::canonicalize(at) { return tail.iter().rev().fold(r, |r, t| r.join(t)); }
        match (at.file_name(), at.parent()) { (Some(n), Some(up)) => { tail.push(n.to_os_string()); at = up; } _ => return p.to_path_buf() }
    }
}
/// "~/Downloads/a.pdf", "Downloads/a.pdf", "/Users/me/a.pdf", or a bare name, as a place Isle may use.
pub(crate) fn place(said: &str) -> Result<PathBuf, String> {
    let (said, home) = (said.trim(), real(&home()?));
    if said.is_empty() { return Err("Which file?".into()); }
    let p = match said.strip_prefix('~') { Some(r) => home.join(r.trim_start_matches(['/', '\\'])), None if Path::new(said).is_absolute() => PathBuf::from(said), None => home.join(said) };
    if p.components().any(|c| matches!(c, Component::ParentDir)) { return Err(PRIVATE.into()); }
    let p = real(&p);
    match p.strip_prefix(&home) {
        Ok(inside) => if private(inside) { Err(PRIVATE.into()) } else { Ok(p) },
        Err(_) => { let v = ["/Volumes", "/media", "/mnt"].iter().find_map(|v| p.strip_prefix(v).ok()); match v { Some(i) if i.components().count() > 1 && !private(i) => Ok(p), _ => Err("Isle works with the files in your home folder".into()) } }
    }
}
/// A name that is only a name.
pub(crate) fn plain(name: &str) -> String {
    let s: String = name.trim().chars().map(|c| if c.is_control() || r#"/\:*?"<>|"#.contains(c) { ' ' } else { c }).collect();
    let s = s.split_whitespace().collect::<Vec<_>>().join(" ");
    s.trim_start_matches('.').chars().take(120).collect()
}
/// `name` in `folder`; "Resume 2.pdf" when "Resume.pdf" is taken.
pub(crate) fn free(folder: &Path, name: &str) -> PathBuf {
    let (stem, ext) = match name.rsplit_once('.') { Some((s, e)) if !s.is_empty() && e.len() <= 8 => (s.to_string(), format!(".{e}")), _ => (name.to_string(), String::new()) };
    (1..).map(|n| folder.join(if n == 1 { format!("{stem}{ext}") } else { format!("{stem} {n}{ext}") })).find(|p| !p.exists()).unwrap()
}
pub(crate) fn into(folder: &str) -> Result<PathBuf, String> {
    let f = place(if folder.trim().is_empty() { "Downloads" } else { folder })?;
    std::fs::create_dir_all(&f).map_err(|e| plainly(&e))?;
    Ok(f)
}
pub(crate) fn plainly(e: &std::io::Error) -> String {
    match e.kind() {
        std::io::ErrorKind::PermissionDenied => "The system does not let Isle into that folder. Allow it in System Settings > Privacy & Security > Files and Folders".into(),
        std::io::ErrorKind::NotFound => "That is not there".into(),
        _ => format!("That did not work: {e}"),
    }
}
/// The way people write it: "~/Downloads/Resume.pdf".
fn short(p: &Path) -> String {
    match home().ok().map(|h| real(&h)).and_then(|h| p.strip_prefix(&h).ok().map(|r| r.to_path_buf())) { Some(r) => format!("~/{}", r.display()), None => p.display().to_string() }
}

#[tauri::command]
pub async fn file_write(folder: String, name: String, text: String) -> Result<String, String> {
    off(move || {
        let n = plain(&name);
        if n.is_empty() || text.len() > 4_000_000 { return Err("What should the file be called?".into()); }
        let n = if n.contains('.') { n } else { format!("{n}.txt") };
        let dir = into(&folder)?;
        let p = place(&free(&dir, &n).to_string_lossy())?;
        std::fs::OpenOptions::new().write(true).create_new(true).open(&p).and_then(|mut f| std::io::Write::write_all(&mut f, text.as_bytes())).map_err(|e| plainly(&e))?;
        Ok(short(&p))
    }).await
}

/// Type and spacing for a document whose words come from a model, so that every one of them looks made with care.
const PAPER: &str = "@page{margin:46pt 50pt}*{box-sizing:border-box}html{-webkit-print-color-adjust:exact}body{margin:0;font:10.6pt/1.5 -apple-system,'Helvetica Neue',Arial,sans-serif;color:#1c1c1e;hyphens:none}h1{font-size:25pt;line-height:1.1;letter-spacing:-.022em;margin:0 0 5pt;font-weight:680}h2{font-size:9.4pt;letter-spacing:.075em;text-transform:uppercase;color:#6b6b70;margin:19pt 0 7pt;padding-bottom:4pt;border-bottom:.75pt solid #dcdce0;font-weight:640}h3{font-size:11.4pt;margin:11pt 0 2pt;font-weight:640}p{margin:0 0 7pt}ul,ol{margin:3pt 0 8pt;padding-left:15pt}li{margin:0 0 3pt}a{color:inherit}small,.quiet{color:#6b6b70;font-size:9.4pt}table{width:100%;border-collapse:collapse;margin:6pt 0 10pt}th,td{text-align:left;vertical-align:top;padding:5pt 8pt 5pt 0;border-bottom:.5pt solid #dcdce0}th{font-size:9pt;color:#6b6b70;font-weight:600}h1,h2,h3{break-after:avoid;page-break-after:avoid}li,tr,h3+p{break-inside:avoid;page-break-inside:avoid}blockquote{margin:8pt 0;padding-left:10pt;border-left:2pt solid #dcdce0;color:#48484c}hr{border:0;border-top:.75pt solid #dcdce0;margin:12pt 0}pre,code{font:9.2pt/1.45 ui-monospace,Menlo,monospace}";

#[tauri::command]
pub async fn file_pdf(folder: String, name: String, html: String) -> Result<String, String> {
    off(move || {
        let n = plain(name.trim().trim_end_matches(".pdf"));
        if n.is_empty() || html.trim().is_empty() || html.len() > 2_000_000 { return Err("What should be in the PDF?".into()); }
        let dir = into(&folder)?;
        let p = place(&free(&dir, &format!("{n}.pdf")).to_string_lossy())?;
        // The page can load nothing and run nothing: it is only words and their look.
        let page = format!("<!doctype html><meta charset=utf-8><meta http-equiv=Content-Security-Policy content=\"default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:\"><style>{PAPER}</style><body>{html}</body>");
        platform::pdf(&page, &p)?;
        if !p.exists() { return Err("The PDF could not be made".into()); }
        Ok(short(&p))
    }).await
}

/// A real Excel file.
#[tauri::command]
pub async fn file_sheet(folder: String, name: String, sheets: Vec<crate::office::Sheet>) -> Result<String, String> {
    off(move || {
        let n = plain(name.trim().trim_end_matches(".xlsx"));
        if n.is_empty() || sheets.is_empty() || sheets.len() > 20 { return Err("What should be in the sheet?".into()); }
        let dir = into(&folder)?;
        let p = place(&free(&dir, &format!("{n}.xlsx")).to_string_lossy())?;
        std::fs::OpenOptions::new().write(true).create_new(true).open(&p).and_then(|mut f| std::io::Write::write_all(&mut f, &crate::office::xlsx(&sheets))).map_err(|e| plainly(&e))?;
        Ok(short(&p))
    }).await
}

/// A path for people, or nothing when it is no place for Isle.
pub fn shown(p: &Path) -> Option<String> { place(&p.to_string_lossy()).ok().map(|p| short(&p)) }
const IMAGES: [&str; 9] = ["jpg", "jpeg", "png", "heic", "webp", "tiff", "tif", "gif", "bmp"];
fn is_image(p: &Path) -> bool { p.extension().is_some_and(|e| IMAGES.contains(&e.to_string_lossy().to_lowercase().as_str())) }
/// "This image": what is selected in Finder or Explorer, else the newest one that was saved in the last quarter of an hour.
fn this_image() -> Vec<PathBuf> {
    let l: Vec<PathBuf> = platform::tidy::selected().into_iter().filter_map(|p| place(&p.to_string_lossy()).ok()).filter(|p| is_image(p)).take(50).collect();
    if !l.is_empty() { return l; }
    let Ok(h) = home() else { return vec![] };
    ["Desktop", "Downloads", "Pictures", "Pictures/Screenshots"].iter().flat_map(|d| std::fs::read_dir(h.join(d)).into_iter().flatten().flatten()).map(|e| e.path()).filter(|p| is_image(p))
        .filter_map(|p| Some((std::fs::metadata(&p).ok()?.modified().ok()?, p))).filter(|(t, _)| t.elapsed().is_ok_and(|d| d.as_secs() < 900)).max().map(|(_, p)| vec![p]).unwrap_or_default()
}
#[derive(serde::Deserialize)]
pub struct How { pub(crate) to: String, pub(crate) width: u32, pub(crate) kb: u64 }
#[derive(Serialize)]
pub struct Image { path: String, was: u64, now: u64 }
/// A smaller or different copy beside each image. With `kb` it goes down in steps until it fits.
#[tauri::command]
pub async fn file_image(path: String, how: How) -> Result<Vec<Image>, String> {
    off(move || {
        let all = if matches!(path.trim(), "" | "selected" | "selection" | "this") { this_image() } else { vec![place(&path)?] };
        if all.is_empty() { return Err("Which image? Select it first, or say its name".into()); }
        all.iter().map(|a| { let (to, was, now) = change(a, &how)?; Ok(Image { path: short(&place(&to.to_string_lossy())?), was, now }) }).collect()
    }).await
}
/// The copy, and how big both are. `a` was allowed by the caller; the copy lands in the same folder.
pub(crate) fn change(a: &Path, how: &How) -> Result<(PathBuf, u64, u64), String> {
    let was = std::fs::metadata(a).map_err(|e| plainly(&e))?.len(); if !is_image(a) { return Err("That is no image".into()); }
    let had = a.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    // A photo in a format that cannot be made smaller becomes a jpg, unless they said what it should be.
    let ext = if !how.to.is_empty() { how.to.clone() } else if matches!(had.as_str(), "jpg" | "jpeg" | "heic") { had.replace("jpeg", "jpg") } else if how.width > 0 { "png".into() } else { "jpg".into() };
    let squeeze = how.to.is_empty() || how.kb > 0; let stem = a.file_stem().ok_or(PRIVATE)?.to_string_lossy().into_owned(); let dir = a.parent().ok_or(PRIVATE)?;
    let to = free(dir, &format!("{stem}{}.{ext}", if squeeze || ext == had { " small" } else { "" }));
    let goal = how.kb.saturating_mul(1000);
    for (max, quality) in [(how.width, if squeeze { 62 } else { 88 }), (2400, 50), (1800, 42), (1280, 38), (960, 34), (640, 30)] {
        let max = if how.width > 0 { how.width.min(max.max(1)) } else { max }; let _ = std::fs::remove_file(&to);
        platform::tidy::image(a, &to, max, quality)?; if goal == 0 || std::fs::metadata(&to).is_ok_and(|m| m.len() <= goal) { break; }
    }
    let mut now = std::fs::metadata(&to).map_err(|e| plainly(&e))?.len();
    if goal == 0 && squeeze && how.width == 0 && now >= was { let _ = std::fs::remove_file(&to); platform::tidy::image(a, &to, 1800, 45)?; now = std::fs::metadata(&to).map_err(|e| plainly(&e))?.len(); }
    if squeeze && now >= was { let _ = std::fs::remove_file(&to); return Err("It is as small as it gets".into()); }
    Ok((to, was, now))
}

#[derive(Serialize)]
pub struct Item { path: String, folder: bool, bytes: u64 }
fn item(p: &Path) -> Option<Item> { let m = std::fs::metadata(p).ok()?; Some(Item { path: short(p), folder: m.is_dir(), bytes: if m.is_dir() { 0 } else { m.len() } }) }

/// Files and folders whose name has these words, newest first.
#[tauri::command]
pub async fn file_find(name: String) -> Vec<Item> {
    off(move || {
        let mut all: Vec<(std::time::SystemTime, PathBuf)> = platform::find_files(name.trim()).into_iter().filter_map(|p| place(&p.to_string_lossy()).ok()).filter_map(|p| Some((std::fs::metadata(&p).ok()?.modified().ok()?, p))).collect();
        all.sort_by(|a, b| b.0.cmp(&a.0));
        all.dedup_by(|a, b| a.1 == b.1);
        Ok(all.iter().take(25).filter_map(|(_, p)| item(p)).collect())
    }).await.unwrap_or_default()
}
#[tauri::command]
pub async fn file_list(folder: String) -> Result<Vec<Item>, String> {
    off(move || {
        let dir = place(&folder)?;
        let mut all: Vec<_> = std::fs::read_dir(&dir).map_err(|e| plainly(&e))?.flatten().filter(|e| !e.file_name().to_string_lossy().starts_with('.')).filter_map(|e| Some((e.metadata().ok()?.modified().ok()?, e.path()))).collect();
        all.sort_by(|a, b| b.0.cmp(&a.0));
        Ok(all.iter().filter(|(_, p)| place(&p.to_string_lossy()).is_ok()).take(80).filter_map(|(_, p)| item(p)).collect())
    }).await
}
/// The words in a file, up to what a model can use.
#[tauri::command]
pub async fn file_read(path: String) -> Result<String, String> {
    off(move || {
        let p = place(&path)?;
        let m = std::fs::metadata(&p).map_err(|e| plainly(&e))?;
        if m.is_dir() { return Err("That is a folder".into()); }
        if m.len() > 60_000_000 { return Err("That file is too big to read".into()); }
        let ext = p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
        let text = if matches!(ext.as_str(), "pdf" | "docx" | "doc" | "rtf" | "odt" | "pages") { platform::document_text(&p).ok_or("Isle cannot read that kind of file")? } else {
            let b = std::fs::read(&p).map_err(|e| plainly(&e))?;
            if b.iter().take(4000).any(|c| *c == 0) { return Err("There is no text in that file".into()); }
            String::from_utf8_lossy(&b).into_owned()
        };
        Ok(text.chars().take(24_000).collect())
    }).await
}
/// Move, copy or rename. `to` is a folder, or a new name or place.
#[tauri::command]
pub async fn file_move(from: String, to: String, copy: bool) -> Result<String, String> {
    off(move || {
        let a = place(&from)?;
        if !a.exists() { return Err("That is not there".into()); }
        if a.components().count() <= real(&home()?).components().count() + 1 && a.is_dir() && !copy { return Err("Isle does not move your main folders".into()); }
        let name = a.file_name().ok_or(PRIVATE)?.to_string_lossy().to_string();
        let bare = !to.contains(['/', '\\']) && !to.starts_with('~');
        let main = matches!(to.trim().to_lowercase().as_str(), "downloads" | "desktop" | "documents" | "pictures" | "movies" | "music" | "videos");
        let b = if bare && !main { // a new name, in the same folder, that keeps its kind
            let n = plain(&to); let ext = a.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
            free(a.parent().ok_or(PRIVATE)?, &if n.contains('.') || a.is_dir() { n } else { n + &ext })
        } else {
            let t = place(&to)?;
            if t.is_dir() || t.extension().is_none() { std::fs::create_dir_all(&t).map_err(|e| plainly(&e))?; free(&t, &name) } else { let up = t.parent().ok_or(PRIVATE)?; std::fs::create_dir_all(up).map_err(|e| plainly(&e))?; free(up, &t.file_name().ok_or(PRIVATE)?.to_string_lossy()) }
        };
        let b = place(&b.to_string_lossy())?;
        if copy || std::fs::rename(&a, &b).is_err() {
            if a.is_dir() { return Err("Isle can only copy files, not whole folders".into()); }
            std::fs::copy(&a, &b).map_err(|e| plainly(&e))?;
            if !copy { platform::trash(&a)?; } // moved to another drive: the first one stays recoverable
        }
        Ok(short(&b))
    }).await
}
#[tauri::command]
pub async fn file_trash(path: String) -> Result<String, String> {
    off(move || {
        let p = place(&path)?;
        if !p.exists() { return Err("That is not there".into()); }
        if p.components().count() <= real(&home()?).components().count() + 1 && p.is_dir() { return Err("Isle does not throw away your main folders".into()); }
        platform::trash(&p)?;
        Ok(p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default())
    }).await
}
#[tauri::command]
pub async fn folder_make(path: String) -> Result<String, String> { off(move || { let p = place(&path)?; std::fs::create_dir_all(&p).map_err(|e| plainly(&e))?; Ok(short(&p)) }).await }
/// Things that would run instead of open.
fn runs(p: &Path) -> bool {
    matches!(p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default().as_str(), "app" | "command" | "sh" | "zsh" | "bash" | "tool" | "terminal" | "scpt" | "applescript" | "workflow" | "action" | "pkg" | "mpkg" | "dmg" | "jar" | "exe" | "msi" | "bat" | "cmd" | "ps1" | "vbs" | "js" | "lnk" | "scr" | "reg" | "desktop" | "appimage" | "webloc" | "inetloc" | "fileloc" | "url" | "py" | "rb" | "pl")
}
/// Open a file in its app, or show it in its folder.
#[tauri::command]
pub async fn file_open(path: String, show: bool) -> Result<String, String> {
    off(move || {
        let p = place(&path)?;
        if !p.exists() { return Err("That is not there".into()); }
        let s = p.to_string_lossy().to_string();
        if show { platform::reveal(&s); } else if runs(&p) { return Err("That is a program. Isle does not start those from a file".into()); } else { platform::open_path(&s); }
        Ok(short(&p))
    }).await
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn keys_and_the_insides_of_apps_are_out_of_reach() {
        for p in ["~/.ssh/id_rsa", "~/.claude/x.json", ".codex/auth", "~/Library/Keychains/a", "Documents/../.ssh/a", "/etc/passwd", "~/Documents/server.pem", "~/Projects/site/.env", "/Users/someone-else/a.txt", ""] { assert!(place(p).is_err(), "{p}"); }
        for p in ["~/Downloads/a.pdf", "Documents/Work/b.txt", "~/Desktop"] { assert!(place(p).is_ok(), "{p}"); }
    }
    #[test]
    fn a_link_does_not_lead_out() {
        let d = std::env::temp_dir().join(format!("isle-files-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        #[cfg(unix)]
        { let l = d.join("way"); let _ = std::fs::remove_file(&l); std::os::unix::fs::symlink("/etc", &l).unwrap(); assert_eq!(real(&l.join("new.txt")), real(Path::new("/etc")).join("new.txt")); }
        // A taken name gets a number.
        std::fs::write(d.join("a.pdf"), "x").unwrap();
        assert_eq!(free(&d, "a.pdf"), d.join("a 2.pdf"));
        std::fs::remove_dir_all(&d).unwrap();
    }
    #[test]
    fn names_and_programs() {
        assert_eq!(plain("  My: résumé/2026?.pdf "), "My résumé 2026 .pdf");
        assert_eq!(plain("..hidden"), "hidden");
        assert!(runs(Path::new("a.command")) && runs(Path::new("x/Y.APP")) && !runs(Path::new("a.pdf")));
    }
}
