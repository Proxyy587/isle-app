//! Where each system keeps what can go: only copies that come back by themselves. A place that is not on these lists is
//! never touched. Also the Trash, the biggest files, the pictures and files the person has selected, and their images.
use std::path::{Path, PathBuf};

pub enum How { /** Everything in it. */ Whole, /** What has not changed for so many days. */ Older(u64), /** Installers that old, to the Trash. */ Installers(u64) }
pub struct Spot { pub group: &'static str, pub dir: PathBuf, pub how: How }
fn home() -> PathBuf { std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE")).map(PathBuf::from).unwrap_or_default() }

pub fn spots() -> Vec<Spot> {
    let h = home(); if h.as_os_str().is_empty() || !h.is_absolute() { return vec![]; }
    let mut out = vec![Spot { group: "installers", dir: h.join("Downloads"), how: How::Installers(7) }];
    for p in [".npm/_cacache", ".bun/install/cache", ".cargo/registry/cache", ".cargo/registry/src", ".gradle/caches"] { out.push(Spot { group: "dev", dir: h.join(p), how: How::Whole }); }
    own(&h, &mut out);
    out.retain(|s| s.dir.is_dir()); out
}

#[cfg(target_os = "macos")]
fn own(h: &Path, out: &mut Vec<Spot>) {
    let lib = h.join("Library");
    for p in ["Developer/Xcode/DerivedData", "Developer/CoreSimulator/Caches", "Caches/Homebrew", "Caches/pip", "Caches/go-build", "Caches/Yarn", "Caches/CocoaPods", "Caches/node-gyp", "Caches/typescript", "Caches/deno", "Caches/electron"] { out.push(Spot { group: "dev", dir: lib.join(p), how: How::Whole }); }
    for p in ["Logs", "Logs/DiagnosticReports"] { out.push(Spot { group: "logs", dir: lib.join(p), how: How::Older(7) }); }
    // Only folders that are named after an app, never Apple's own, and only while that app is closed.
    let known = [("Google", "com.google.Chrome"), ("BraveSoftware", "com.brave.Browser"), ("Firefox", "org.mozilla.firefox"), ("Mozilla", "org.mozilla.firefox"), ("Microsoft Edge", "com.microsoft.edgemac"), ("Arc", "company.thebrowser.Browser")];
    for e in std::fs::read_dir(lib.join("Caches")).into_iter().flatten().flatten() {
        let n = e.file_name().to_string_lossy().into_owned();
        let app = known.iter().find(|(d, _)| *d == n).map(|(_, id)| id.to_string()).or_else(|| (n.matches('.').count() >= 2 && !n.starts_with('.')).then(|| n.trim_end_matches(".ShipIt").to_string()));
        if let Some(id) = app.filter(|id| !id.to_lowercase().starts_with("com.apple.") && !id.starts_with("app.isle")) { if !super::running(&id) { out.push(Spot { group: "caches", dir: e.path(), how: How::Whole }); } }
    }
}
#[cfg(target_os = "windows")]
fn own(h: &Path, out: &mut Vec<Spot>) {
    let local = std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_else(|| h.join("AppData").join("Local"));
    for p in ["npm-cache\\_cacache", "pip\\Cache", "Yarn\\Cache", "go-build"] { out.push(Spot { group: "dev", dir: local.join(p), how: How::Whole }); }
    out.push(Spot { group: "logs", dir: std::env::temp_dir(), how: How::Older(7) });
    out.push(Spot { group: "logs", dir: local.join("CrashDumps"), how: How::Older(7) });
    out.push(Spot { group: "caches", dir: local.join("Microsoft\\Windows\\INetCache\\IE"), how: How::Older(7) });
    out.push(Spot { group: "caches", dir: local.join("D3DSCache"), how: How::Older(30) });
}
#[cfg(all(unix, not(target_os = "macos")))]
fn own(h: &Path, out: &mut Vec<Spot>) {
    let c = std::env::var_os("XDG_CACHE_HOME").map(PathBuf::from).filter(|p| p.starts_with(h) && p != h).unwrap_or_else(|| h.join(".cache"));
    for p in ["pip", "go-build", "yarn", "node-gyp", "typescript", "deno", "electron"] { out.push(Spot { group: "dev", dir: c.join(p), how: How::Whole }); }
    for p in ["thumbnails", "fontconfig", "mesa_shader_cache"] { out.push(Spot { group: "caches", dir: c.join(p), how: How::Whole }); }
    out.push(Spot { group: "logs", dir: h.join(".local/share/xorg"), how: How::Older(7) });
}

/// The app a program belongs to, by the name people know. Null for the system's own.
pub fn app_of(exe: &Path) -> Option<String> {
    if cfg!(target_os = "macos") {
        let s = exe.to_string_lossy(); if s.starts_with("/System/") || s.starts_with("/usr/") || s.starts_with("/Library/Apple/") { return None; }
        let at = s.find(".app/")?; return s[..at].rsplit('/').next().map(Into::into); // the outermost one: helpers count for their app
    }
    if cfg!(target_os = "windows") && exe.to_string_lossy().to_lowercase().starts_with("c:\\windows\\") { return None; }
    let n = exe.file_stem()?.to_string_lossy().into_owned(); if cfg!(target_os = "linux") && exe.starts_with("/usr/lib/systemd") { return None; }
    Some(n)
}

/// Files bigger than `bytes` in the person's own folders.
#[cfg(target_os = "macos")]
pub fn big(bytes: u64) -> Vec<PathBuf> { super::run("/usr/bin/mdfind", &["-onlyin", &home().to_string_lossy(), &format!("kMDItemFSSize > {bytes}")]).unwrap_or_default().lines().map(PathBuf::from).filter(|p| !p.starts_with(home().join("Library")) && p.is_file()).take(200).collect() }
#[cfg(not(target_os = "macos"))]
pub fn big(bytes: u64) -> Vec<PathBuf> {
    let (h, until) = (home(), std::time::Instant::now() + std::time::Duration::from_secs(3));
    let (mut next, mut out): (Vec<PathBuf>, Vec<PathBuf>) = (["Desktop", "Documents", "Downloads", "Videos", "Pictures", "Music"].iter().map(|d| h.join(d)).collect(), vec![]);
    while let Some(d) = next.pop() {
        if std::time::Instant::now() > until || out.len() > 200 { break; }
        for e in std::fs::read_dir(&d).into_iter().flatten().flatten() { let Ok(m) = e.metadata() else { continue }; if m.is_dir() { next.push(e.path()); } else if m.len() > bytes { out.push(e.path()); } }
    }
    out
}

/// What is in the Trash. macOS tells that only to apps that may read the whole disk, so mostly nothing there.
#[cfg(target_os = "macos")]
pub fn trash_size() -> Option<u64> { None }
#[cfg(target_os = "macos")]
pub fn empty_trash() -> Result<(), String> { super::run("/usr/bin/osascript", &["-e", "tell application \"Finder\" to if (count of items of trash) > 0 then empty trash"]).map(|_| ()).ok_or_else(|| "Allow Isle to use Finder in System Settings, Privacy & Security, Automation".into()) }
#[cfg(target_os = "windows")]
pub fn trash_size() -> Option<u64> {
    use windows::Win32::UI::Shell::{SHQueryRecycleBinW, SHQUERYRBINFO};
    let mut i = SHQUERYRBINFO { cbSize: std::mem::size_of::<SHQUERYRBINFO>() as u32, ..Default::default() };
    unsafe { SHQueryRecycleBinW(windows::core::PCWSTR::null(), &mut i) }.ok()?; Some(i.i64Size.max(0) as u64)
}
#[cfg(target_os = "windows")]
pub fn empty_trash() -> Result<(), String> {
    use windows::Win32::UI::Shell::{SHEmptyRecycleBinW, SHERB_NOCONFIRMATION, SHERB_NOPROGRESSUI, SHERB_NOSOUND};
    if trash_size() == Some(0) { return Ok(()); }
    unsafe { SHEmptyRecycleBinW(None, windows::core::PCWSTR::null(), SHERB_NOCONFIRMATION | SHERB_NOPROGRESSUI | SHERB_NOSOUND) }.map_err(|_| "The Recycle Bin could not be emptied".into())
}
#[cfg(all(unix, not(target_os = "macos")))]
pub fn trash_size() -> Option<u64> { let mut n = 0; for e in std::fs::read_dir(home().join(".local/share/Trash/files")).ok()?.flatten() { n += e.metadata().map(|m| m.len()).unwrap_or(0); } Some(n) }
#[cfg(all(unix, not(target_os = "macos")))]
pub fn empty_trash() -> Result<(), String> { super::run("gio", &["trash", "--empty"]).map(|_| ()).ok_or_else(|| "The Trash could not be emptied".into()) }

/// The files selected in Finder or Explorer.
#[cfg(target_os = "macos")]
pub fn selected() -> Vec<PathBuf> {
    super::run("/usr/bin/osascript", &["-e", "tell application \"Finder\"\nset out to \"\"\nrepeat with f in (get selection)\nset out to out & POSIX path of (f as alias) & linefeed\nend repeat\nreturn out\nend tell"]).unwrap_or_default().lines().filter(|l| l.starts_with('/')).map(PathBuf::from).collect()
}
#[cfg(target_os = "windows")]
pub fn selected() -> Vec<PathBuf> { super::run("powershell", &["-NoProfile", "-NonInteractive", "-Command", "[Console]::OutputEncoding=[Text.Encoding]::UTF8; (New-Object -ComObject Shell.Application).Windows() | ForEach-Object { try { $_.Document.SelectedItems() | ForEach-Object { $_.Path } } catch {} }"]).unwrap_or_default().lines().map(str::trim).filter(|l| !l.is_empty()).map(PathBuf::from).collect() }
#[cfg(all(unix, not(target_os = "macos")))]
pub fn selected() -> Vec<PathBuf> { vec![] }

/// A copy of an image as `to` says by its ending, no wider or higher than `max` (0: as it is), at `quality` out of 100.
#[cfg(target_os = "macos")]
pub fn image(from: &Path, to: &Path, max: u32, quality: u32) -> Result<(), String> {
    let ext = to.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    let kind = match ext.as_str() { "jpg" | "jpeg" => "jpeg", "png" => "png", "heic" => "heic", "webp" => return Err("macOS cannot write webp images. jpg or heic is about as small".into()), "tiff" => "tiff", "gif" => "gif", _ => "jpeg" };
    let (q, m, f, t) = (quality.to_string(), max.to_string(), from.to_string_lossy().into_owned(), to.to_string_lossy().into_owned());
    let mut a = vec!["-s", "format", kind]; if matches!(kind, "jpeg" | "heic") { a.extend(["-s", "formatOptions", q.as_str()]); } if max > 0 && widest(from).is_some_and(|w| w > max) { a.extend(["-Z", m.as_str()]); }
    a.extend([f.as_str(), "--out", t.as_str()]); super::run("/usr/bin/sips", &a); if to.exists() { Ok(()) } else { Err("That image cannot be read".into()) }
}
#[cfg(target_os = "macos")]
fn widest(p: &Path) -> Option<u32> { super::run("/usr/bin/sips", &["-g", "pixelWidth", "-g", "pixelHeight", &p.to_string_lossy()])?.lines().filter_map(|l| l.split(':').nth(1)?.trim().parse().ok()).max() }
/// The script reads what to do from its arguments, so nothing in a file's name can be taken for a command.
#[cfg(target_os = "windows")]
pub fn image(from: &Path, to: &Path, max: u32, quality: u32) -> Result<(), String> {
    const DO: &str = "param($f,$t,$m,$q) Add-Type -AssemblyName System.Drawing; $i=[Drawing.Image]::FromFile($f); try { foreach($p in $i.PropertyItems){ if($p.Id -eq 0x0112){ switch($p.Value[0]){ 3 {$i.RotateFlip('Rotate180FlipNone')} 6 {$i.RotateFlip('Rotate90FlipNone')} 8 {$i.RotateFlip('Rotate270FlipNone')} } } }; $k=1; $b=[Math]::Max($i.Width,$i.Height); if([int]$m -gt 0 -and $b -gt [int]$m){$k=[int]$m/$b}; $w=[Math]::Max(1,[int]($i.Width*$k)); $h=[Math]::Max(1,[int]($i.Height*$k)); $n=New-Object Drawing.Bitmap $w,$h; $g=[Drawing.Graphics]::FromImage($n); $g.InterpolationMode='HighQualityBicubic'; if($t -like '*.jpg'){$g.Clear([Drawing.Color]::White)}; $g.DrawImage($i,0,0,$w,$h); if($t -like '*.jpg'){ $c=[Drawing.Imaging.ImageCodecInfo]::GetImageEncoders()|?{$_.MimeType -eq 'image/jpeg'}; $e=New-Object Drawing.Imaging.EncoderParameters 1; $e.Param[0]=New-Object Drawing.Imaging.EncoderParameter ([Drawing.Imaging.Encoder]::Quality),([long]$q); $n.Save($t,$c,$e) } else { $n.Save($t,[Drawing.Imaging.ImageFormat]::Png) }; $g.Dispose(); $n.Dispose() } finally { $i.Dispose() }";
    let ext = to.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default(); if !matches!(ext.as_str(), "jpg" | "png") { return Err("Windows can make jpg and png images".into()); }
    let script = std::env::temp_dir().join(format!("isle-image-{}.ps1", std::process::id())); std::fs::write(&script, DO).map_err(|e| e.to_string())?;
    super::run("powershell", &["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", &script.to_string_lossy(), &from.to_string_lossy(), &to.to_string_lossy(), &max.to_string(), &quality.to_string()]); let _ = std::fs::remove_file(&script);
    if to.exists() { Ok(()) } else { Err("That image cannot be read".into()) }
}
#[cfg(all(unix, not(target_os = "macos")))]
pub fn image(from: &Path, to: &Path, max: u32, quality: u32) -> Result<(), String> {
    let (f, t, q, m) = (from.to_string_lossy().into_owned(), to.to_string_lossy().into_owned(), quality.to_string(), format!("{max}x{max}>"));
    for program in ["magick", "convert"] { let mut a = vec![f.as_str(), "-auto-orient"]; if max > 0 { a.extend(["-resize", m.as_str()]); } a.extend(["-quality", q.as_str(), t.as_str()]); super::run(program, &a); if to.exists() { return Ok(()); } }
    let (scale, qv) = (format!("scale='min({max},iw)':-2"), ((100 - quality.min(100)) * 29 / 100 + 2).to_string()); let mut a = vec!["-v", "error", "-n", "-i", f.as_str()]; if max > 0 { a.extend(["-vf", scale.as_str()]); } a.extend(["-q:v", qv.as_str(), t.as_str()]); super::run("ffmpeg", &a);
    if to.exists() { Ok(()) } else { Err("For that Isle needs ImageMagick. Install it with your package manager".into()) }
}

/// A page of HTML as a PDF, by a browser that is on this computer, with no window and no way to the network.
#[cfg(not(target_os = "macos"))]
pub fn browser_pdf(html: &str, to: &Path) -> Result<(), String> {
    let dir = std::env::temp_dir().join(format!("isle-pdf-{}-{:x}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0)));
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?; let page = dir.join("page.html"); std::fs::write(&page, html).map_err(|e| e.to_string())?;
    let mut tries: Vec<String> = vec![];
    if cfg!(target_os = "windows") { for v in ["ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"] { if let Some(p) = std::env::var_os(v) { for b in ["Microsoft\\Edge\\Application\\msedge.exe", "Google\\Chrome\\Application\\chrome.exe", "BraveSoftware\\Brave-Browser\\Application\\brave.exe"] { let f = Path::new(&p).join(b); if f.exists() { tries.push(f.to_string_lossy().into_owned()); } } } } }
    else { tries.extend(["google-chrome", "chromium", "chromium-browser", "brave-browser", "microsoft-edge"].map(String::from)); }
    let (profile, out, url) = (format!("--user-data-dir={}", dir.join("p").display()), format!("--print-to-pdf={}", to.display()), format!("file:///{}", page.to_string_lossy().replace('\\', "/").trim_start_matches('/')));
    for b in &tries { super::run(b, &["--headless", "--disable-gpu", "--no-first-run", "--no-pdf-header-footer", &profile, &out, &url]); if to.exists() { break; } }
    let _ = std::fs::remove_dir_all(&dir); if to.exists() { Ok(()) } else { Err("For a PDF Isle needs Chrome, Chromium, Brave or Edge on this computer".into()) }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[cfg(target_os = "macos")]
    #[test]
    fn helpers_count_for_their_app() {
        assert_eq!(app_of(Path::new("/Applications/Brave Browser.app/Contents/Frameworks/X.framework/Helpers/Brave Browser Helper.app/Contents/MacOS/H")).as_deref(), Some("Brave Browser"));
        assert_eq!(app_of(Path::new("/System/Library/CoreServices/Finder.app/Contents/MacOS/Finder")), None); assert_eq!(app_of(Path::new("/opt/homebrew/bin/node")), None);
    }
    #[cfg(target_os = "macos")]
    #[test]
    fn an_image_gets_smaller() {
        let d = std::env::temp_dir().join(format!("isle-image-{}", std::process::id())); std::fs::create_dir_all(&d).unwrap();
        let (a, b) = (Path::new("icons/icon.png"), d.join("b.jpg")); let a = if a.exists() { a.to_path_buf() } else { PathBuf::from("icons/128x128@2x.png") };
        image(&a, &b, 64, 60).unwrap(); assert_eq!(widest(&b), Some(64)); assert!(image(&a, &d.join("c.webp"), 0, 60).is_err()); std::fs::remove_dir_all(&d).unwrap();
    }
}
