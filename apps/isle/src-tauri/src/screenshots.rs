//! macOS: put every new screenshot on the clipboard by itself, so it can be pasted straight away instead of opening the
//! thumbnail and pressing Copy. macOS saves screenshots as files (Desktop, or the folder set in Screenshot options); this
//! looks a few times a second whether that folder changed, tells the page at once so the notch can show it, and copies the
//! screenshot as soon as the file is complete. Isle's clipboard history then picks it up like any other copied image. Either
//! can be turned off in settings. Nothing is read except
//! files named like screenshots, and nothing leaves the computer.
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, SystemTime};

static COPY: AtomicBool = AtomicBool::new(true);
static SHOW: AtomicBool = AtomicBool::new(true);

pub fn set_on(copy: bool, show: bool) {
    COPY.store(copy, Ordering::Relaxed);
    SHOW.store(show, Ordering::Relaxed);
}

/// The Mac's own picture in the corner after a screenshot. While it floats there the file is not written yet, so everything
/// that waits for the file is about five seconds late.
pub fn corner() -> bool {
    let said = crate::platform::run("defaults", &["read", "com.apple.screencapture", "show-thumbnail"]).unwrap_or_default();
    !matches!(said.trim().to_lowercase().as_str(), "0" | "false" | "no")
}
pub fn set_corner(on: bool) -> bool {
    crate::platform::run("defaults", &["write", "com.apple.screencapture", "show-thumbnail", "-bool", if on { "true" } else { "false" }]).is_some()
}

/// Is this file name a screenshot macOS just took ("Screenshot 2026-12-21 at 9.41.02 AM.png", "Screen Shot ...", or the
/// custom name the person chose)? Recordings and other files are left alone.
pub fn is_screenshot(name: &str, custom: Option<&str>) -> bool {
    let lower = name.to_lowercase();
    let kind = if lower.ends_with(".png") { "png" } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") { "jpeg" } else { return false };
    let _ = kind;
    if lower.starts_with('.') {
        return false;
    }
    let mut prefixes = vec!["screenshot".to_string(), "screen shot".to_string()];
    if let Some(c) = custom.map(|c| c.trim().to_lowercase()).filter(|c| !c.is_empty()) {
        prefixes.push(c);
    }
    prefixes.iter().any(|p| lower.starts_with(p.as_str()))
}

fn defaults(key: &str) -> Option<String> {
    crate::platform::preference("com.apple.screencapture", key)
}

/// Where macOS saves screenshots.
fn folder() -> Option<PathBuf> {
    let home = std::env::var_os("HOME").map(PathBuf::from)?;
    match defaults("location") {
        Some(p) if p.starts_with("~/") => Some(home.join(&p[2..])),
        Some(p) if p.starts_with('/') => Some(PathBuf::from(p)),
        _ => Some(home.join("Desktop")),
    }
}

/// Put the image file on the clipboard (PNG or JPEG), with no shell involved: the path is an argument, not script text.
fn copy_file(path: &Path) -> bool {
    let class = if path.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("png")) { "PNGf" } else { "JPEG" };
    let script = format!("on run argv\nset the clipboard to (read (POSIX file (item 1 of argv)) as «class {class}»)\nend run");
    let Some(p) = path.to_str() else { return false };
    crate::platform::run("osascript", &["-e", &script, p]).is_some()
}

pub fn spawn(app: tauri::AppHandle) {
    use tauri::Emitter;
    std::thread::spawn(move || {
        let mut started = SystemTime::now();
        let mut seen: HashSet<PathBuf> = HashSet::new();
        // A file whose size has not changed since the last look is finished: macOS writes it in one go, but the floating
        // thumbnail can hold the file back for a few seconds.
        let mut sizes: std::collections::HashMap<PathBuf, u64> = std::collections::HashMap::new();
        let (mut dir, mut custom, mut checked) = (None::<PathBuf>, None::<String>, std::time::Instant::now() - Duration::from_secs(60));
        // The folder's own change time moves whenever a file appears in it: its contents are read only then, or while a
        // new screenshot is still being written.
        let mut changed = None::<SystemTime>;
        loop {
            // A quick second look at a file that just appeared, so the preview follows the screenshot closely.
            std::thread::sleep(Duration::from_millis(if sizes.is_empty() { 300 } else { 100 }));
            let (copy, show) = (COPY.load(Ordering::Relaxed), SHOW.load(Ordering::Relaxed));
            if !copy && !show {
                sizes.clear();
                changed = None;
                started = SystemTime::now(); // shots taken while it is off are never copied later
                continue;
            }
            if checked.elapsed() > Duration::from_secs(30) {
                let now = (folder(), defaults("name"));
                if (&now.0, &now.1) != (&dir, &custom) { changed = None; }
                (dir, custom) = now;
                checked = std::time::Instant::now();
            }
            let Some(d) = dir.as_ref() else { continue };
            let at = std::fs::metadata(d).and_then(|m| m.modified()).ok();
            if sizes.is_empty() && at.is_some() && at == changed { continue; }
            let Ok(entries) = std::fs::read_dir(d) else { continue };
            changed = at;
            sizes.retain(|p, _| p.exists()); // one that was deleted half way must not keep us reading
            for e in entries.flatten() {
                let path = e.path();
                let Some(name) = path.file_name().and_then(|n| n.to_str()) else { continue };
                if seen.contains(&path) || !is_screenshot(name, custom.as_deref()) {
                    continue;
                }
                let Ok(meta) = e.metadata() else { continue };
                // Only screenshots taken since Isle started (or since the switch was turned on), never the old ones.
                let made = meta.created().or_else(|_| meta.modified()).unwrap_or(SystemTime::UNIX_EPOCH);
                let empty = meta.len() == 0;
                if made < started - Duration::from_secs(2) || (empty && made.elapsed().is_ok_and(|t| t > Duration::from_secs(10))) {
                    sizes.remove(&path);
                    seen.insert(path);
                    continue;
                }
                if sizes.insert(path.clone(), meta.len()) != Some(meta.len()) || empty {
                    continue; // still being written: look again next time
                }
                seen.insert(path.clone());
                sizes.remove(&path);
                crate::shelf::hold(std::slice::from_ref(&path));
                let _ = app.emit("isle://shot", path.to_string_lossy());
                if copy {
                    copy_file(&path);
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::is_screenshot;

    #[test]
    fn only_screenshots_are_matched() {
        assert!(is_screenshot("Screenshot 2026-12-21 at 9.41.02 AM.png", None));
        assert!(is_screenshot("Screen Shot 2020-01-01 at 1.00.00 PM.png", None));
        assert!(is_screenshot("Shot 1.jpg", Some("Shot")));
        assert!(!is_screenshot("Screen Recording 2026-12-21.mov", None));
        assert!(!is_screenshot("Screenshot notes.txt", None));
        assert!(!is_screenshot(".Screenshot hidden.png", None));
        assert!(!is_screenshot("holiday.png", None));
    }
}
