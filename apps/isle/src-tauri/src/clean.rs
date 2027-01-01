//! Room on the disk. Looks only in places that hold nothing but copies (caches, logs, what developer tools fetch again,
//! old installers), says how much is there, and clears what the person picked. Which places those are is the system's
//! business (`platform/tidy.rs`). Documents, photos and settings are never among them, and links are never followed.
use crate::platform::tidy::{self, How, Spot};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime};

#[derive(Serialize, Clone, Debug)]
pub struct Group { id: &'static str, name: &'static str, about: &'static str, bytes: u64, /** Goes to the Trash instead of being cleared. */ trash: bool }
#[derive(Serialize)]
pub struct Big { path: String, bytes: u64 }
#[derive(Serialize)]
pub struct Busy { name: String, bytes: u64, cpu: f32 }
#[derive(Serialize)]
pub struct Report { total: u64, free: u64, groups: Vec<Group>, big: Vec<Big>, busy: Vec<Busy>, /** What is in the Trash; null when the system does not say. */ trash: Option<u64> }

/// What a file really takes on the disk.
#[cfg(unix)]
fn took(m: &std::fs::Metadata) -> u64 { std::os::unix::fs::MetadataExt::blocks(m) * 512 }
#[cfg(not(unix))]
fn took(m: &std::fs::Metadata) -> u64 { m.len() }

/// The size of everything under `p`, links not followed. Stops counting at `until`.
fn weigh(p: &Path, until: Instant) -> u64 {
    let Ok(m) = std::fs::symlink_metadata(p) else { return 0 };
    if !m.is_dir() { return took(&m); }
    let (mut sum, mut next) = (0, vec![p.to_path_buf()]);
    while let Some(d) = next.pop() {
        if Instant::now() > until { break; }
        for e in std::fs::read_dir(&d).into_iter().flatten().flatten() { let Ok(m) = e.metadata() else { continue }; if m.is_dir() { next.push(e.path()); } else { sum += took(&m); } } // the entry's own metadata, never what a link leads to
    }
    sum
}
fn old(m: &std::fs::Metadata, days: u64) -> bool { m.modified().ok().and_then(|t| SystemTime::now().duration_since(t).ok()).is_some_and(|d| d > Duration::from_secs(days * 86_400)) }
/// A folder keeps its own date when a file in it is written, so nothing in it may be newer either. Not sure in time: not old.
fn all_old(p: &Path, days: u64, until: Instant) -> bool {
    let Ok(m) = std::fs::symlink_metadata(p) else { return false };
    if !old(&m, days) { return false; }
    !m.is_dir() || (Instant::now() < until && std::fs::read_dir(p).is_ok_and(|l| l.flatten().all(|e| all_old(&e.path(), days, until))))
}
/// What would go from one place.
fn within(s: &Spot) -> Vec<PathBuf> {
    if std::fs::symlink_metadata(&s.dir).is_ok_and(|m| !m.is_dir()) { return vec![]; } // a link instead of a folder: somebody keeps it elsewhere, on purpose
    let all = std::fs::read_dir(&s.dir).into_iter().flatten().flatten();
    match s.how {
        How::Whole => all.map(|e| e.path()).collect(),
        How::Older(days) => { let until = Instant::now() + Duration::from_secs(5); all.map(|e| e.path()).filter(|p| all_old(p, days, until)).collect() }
        How::Installers(days) => all.filter(|e| { let n = e.file_name().to_string_lossy().to_lowercase(); [".dmg", ".pkg", ".msi", ".deb", ".rpm"].iter().any(|x| n.ends_with(x)) && e.metadata().is_ok_and(|m| m.is_file() && old(&m, days)) }).map(|e| e.path()).collect(),
    }
}

pub const GROUPS: [(&str, &str, &str); 4] = [
    ("caches", "App caches", "Copies that apps make again. Open apps are left alone"),
    ("dev", "Developer", "Old builds and packages, fetched again when needed"),
    ("logs", "Logs", "Logs and temporary files older than a week"),
    ("installers", "Installers", "In Downloads for over a week. They go to the Trash"),
];
fn spots(id: &str) -> Vec<Spot> { tidy::spots().into_iter().filter(|s| s.group == id).collect() }

/// Everything, looked at in one go.
#[tauri::command]
pub async fn clean_scan() -> Report {
    tauri::async_runtime::spawn_blocking(|| {
        let disk = crate::thismac::disk().map(|d| ((d.total * 1e9) as u64, (d.free * 1e9) as u64)).unwrap_or_default();
        let (all, until) = (tidy::spots(), Instant::now() + Duration::from_secs(20));
        // One thread for each kind: they mostly wait for the disk.
        let sizes: Vec<u64> = std::thread::scope(|t| { let l: Vec<_> = GROUPS.iter().map(|(id, ..)| { let mine: Vec<&Spot> = all.iter().filter(|s| s.group == *id).collect(); t.spawn(move || mine.iter().flat_map(|s| within(s)).map(|p| weigh(&p, until)).sum::<u64>()) }).collect(); l.into_iter().map(|h| h.join().unwrap_or(0)).collect() });
        let groups = GROUPS.iter().zip(sizes).filter(|(_, b)| *b > 1_000_000).map(|((id, name, about), bytes)| Group { id, name, about, bytes, trash: *id == "installers" }).collect();
        let mut big: Vec<Big> = tidy::big(400_000_000).into_iter().filter_map(|p| Some(Big { bytes: took(&std::fs::symlink_metadata(&p).ok()?), path: crate::files::shown(&p)? })).filter(|b| b.bytes >= 400_000_000).collect();
        big.sort_by(|a, b| b.bytes.cmp(&a.bytes)); big.truncate(6);
        Report { total: disk.0, free: disk.1, groups, big, busy: busy(), trash: tidy::trash_size() }
    }).await.unwrap_or(Report { total: 0, free: 0, groups: vec![], big: vec![], busy: vec![], trash: None })
}

#[derive(Serialize)]
pub struct Freed { bytes: u64, /** Went to the Trash. */ trashed: u64, /** Could not be cleared, because something uses it. */ left: u64 }
/// Clear the kinds named, and nothing else. Looked up afresh, so only what is there and allowed now goes.
#[tauri::command]
pub async fn clean_run(ids: Vec<String>) -> Result<Freed, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut f = Freed { bytes: 0, trashed: 0, left: 0 };
        for (id, ..) in GROUPS.iter().filter(|(id, ..)| ids.iter().any(|x| x == id)) {
            for s in spots(id) { for p in within(&s) {
                let (until, trash) = (Instant::now() + Duration::from_secs(10), matches!(s.how, How::Installers(_)));
                let had = weigh(&p, until);
                if trash { if crate::platform::trash(&p).is_ok() { f.trashed += had; } else { f.left += had; } continue; }
                let _ = if std::fs::symlink_metadata(&p).is_ok_and(|m| m.is_dir()) { std::fs::remove_dir_all(&p) } else { std::fs::remove_file(&p) };
                let now = if p.exists() { weigh(&p, until) } else { 0 }; f.bytes += had.saturating_sub(now); f.left += now;
            } }
        }
        Ok(f)
    }).await.map_err(|e| e.to_string())?
}
#[tauri::command]
pub async fn clean_trash() -> Result<(), String> { tauri::async_runtime::spawn_blocking(tidy::empty_trash).await.map_err(|e| e.to_string())? }

/// The apps that take the most memory, with everything that belongs to each of them counted together.
fn busy() -> Vec<Busy> {
    use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
    let mut s = System::new();
    let kind = ProcessRefreshKind::nothing().with_memory().with_cpu().with_exe(UpdateKind::OnlyIfNotSet);
    s.refresh_processes_specifics(ProcessesToUpdate::All, true, kind);
    std::thread::sleep(Duration::from_millis(250));
    s.refresh_processes_specifics(ProcessesToUpdate::All, true, kind);
    let mut by: std::collections::HashMap<String, (u64, f32)> = Default::default();
    for p in s.processes().values() { let Some(name) = p.exe().and_then(tidy::app_of) else { continue }; let e = by.entry(name).or_default(); e.0 += p.memory(); e.1 += p.cpu_usage(); }
    let mut l: Vec<Busy> = by.into_iter().filter(|(n, _)| n != "Isle").map(|(name, (bytes, cpu))| Busy { name, bytes, cpu }).filter(|b| b.bytes > 300_000_000).collect();
    l.sort_by(|a, b| b.bytes.cmp(&a.bytes)); l.truncate(5); l
}

#[derive(Serialize)]
pub struct MemApp { name: String, bytes: u64 }
/// Who has the memory right now, biggest first. One quick look, for the picture in This Mac and System.
#[tauri::command]
pub async fn memory_apps() -> Vec<MemApp> {
    use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
    tauri::async_runtime::spawn_blocking(|| {
        let mut s = System::new();
        s.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing().with_memory().with_exe(UpdateKind::OnlyIfNotSet));
        let mut by: std::collections::HashMap<String, u64> = Default::default();
        for p in s.processes().values() { if let Some(name) = p.exe().and_then(tidy::app_of) { *by.entry(name).or_default() += p.memory(); } }
        let mut l: Vec<MemApp> = by.into_iter().map(|(name, bytes)| MemApp { name, bytes }).collect();
        l.sort_by(|a, b| b.bytes.cmp(&a.bytes)); l.truncate(4); l
    }).await.unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    fn dir(n: &str) -> PathBuf { let d = std::env::temp_dir().join(format!("isle-clean-{n}-{}", std::process::id())); let _ = std::fs::remove_dir_all(&d); std::fs::create_dir_all(&d).unwrap(); d }
    #[test]
    fn only_old_installers_count() {
        let d = dir("a"); for n in ["a.dmg", "b.pdf", "c.DMG"] { std::fs::write(d.join(n), "x").unwrap(); }
        let past = SystemTime::now() - Duration::from_secs(9 * 86_400);
        for n in ["a.dmg", "b.pdf"] { std::fs::File::options().write(true).open(d.join(n)).unwrap().set_modified(past).unwrap(); }
        let s = Spot { group: "installers", dir: d.clone(), how: How::Installers(7) };
        assert_eq!(within(&s), vec![d.join("a.dmg")]);
        assert_eq!(within(&Spot { group: "logs", dir: d.clone(), how: How::Older(7) }).len(), 2);
        // A folder that looks old with a file in it that was written today stays.
        #[cfg(unix)]
        for (n, when) in [("idle", past), ("used", SystemTime::now())] {
            let f = d.join(n); std::fs::create_dir(&f).unwrap(); std::fs::write(f.join("log"), "x").unwrap();
            std::fs::File::options().write(true).open(f.join("log")).unwrap().set_modified(when).unwrap(); std::fs::File::open(&f).unwrap().set_modified(past).unwrap();
        }
        #[cfg(unix)]
        { let l = within(&Spot { group: "logs", dir: d.clone(), how: How::Older(7) }); assert!(l.contains(&d.join("idle")) && !l.contains(&d.join("used")), "{l:?}"); }
        std::fs::remove_dir_all(&d).unwrap();
    }
    #[cfg(unix)]
    #[test]
    fn a_link_is_neither_counted_nor_followed() {
        let (d, away) = (dir("b"), dir("c")); std::fs::write(away.join("photo"), vec![1u8; 200_000]).unwrap();
        std::os::unix::fs::symlink(&away, d.join("way")).unwrap(); std::os::unix::fs::symlink(&away, d.with_extension("link")).unwrap();
        assert!(weigh(&d, Instant::now() + Duration::from_secs(2)) < 100_000);
        assert!(within(&Spot { group: "caches", dir: d.with_extension("link"), how: How::Whole }).is_empty());
        std::fs::remove_file(d.with_extension("link")).unwrap(); std::fs::remove_dir_all(&d).unwrap(); assert!(away.join("photo").exists()); std::fs::remove_dir_all(&away).unwrap();
    }
    #[test]
    fn every_place_is_one_of_copies() {
        let home = PathBuf::from(std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE")).unwrap());
        for s in tidy::spots() {
            assert!(GROUPS.iter().any(|(id, ..)| *id == s.group), "{}", s.group); assert!(s.dir.starts_with(&home) || s.dir.starts_with(std::env::temp_dir()), "{:?}", s.dir); assert_ne!(s.dir, home);
            if ["Documents", "Desktop", "Pictures", "Movies", "Music", "Downloads"].iter().any(|d| s.dir == home.join(d)) { assert!(matches!(s.how, How::Installers(_)), "{:?}", s.dir); }
        }
    }
}
