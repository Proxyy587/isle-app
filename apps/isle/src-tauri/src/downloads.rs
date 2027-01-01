//! Says when a file in the Downloads folder is finished. Reads only names and sizes, only while the person has it switched
//! on, and only looks into the folder when the folder's own time says that something changed.
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::Duration;
use tauri::{AppHandle, Emitter};

/// Goes up with every switch, so that an older watcher knows that it is over.
static TURN: AtomicU32 = AtomicU32::new(0);

fn folder() -> Option<PathBuf> { std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).map(|h| PathBuf::from(h).join("Downloads")) }

/// Names that browsers give to what is still on its way, and files nobody is to see.
fn unfinished(name: &str) -> bool {
    let n = name.to_lowercase();
    n.starts_with(['.', '~']) || n == "desktop.ini" || [".crdownload", ".download", ".part", ".partial", ".tmp", ".opdownload", ".aria2", ".!ut"].iter().any(|e| n.ends_with(e))
}

/// One look: `known` are the names already told or there before, `sizes` those still growing. The names that are finished now.
fn step(now: &[(String, u64)], known: &mut HashSet<String>, sizes: &mut HashMap<String, u64>) -> Vec<String> {
    let here: HashSet<&String> = now.iter().map(|(n, _)| n).collect();
    known.retain(|n| here.contains(n)); sizes.retain(|n, _| here.contains(n)); // the same name may come again
    let mut done = Vec::new();
    for (name, size) in now {
        if known.contains(name) || unfinished(name) { continue; }
        if *size > 0 && sizes.insert(name.clone(), *size) == Some(*size) { sizes.remove(name); known.insert(name.clone()); done.push(name.clone()); } else { sizes.insert(name.clone(), *size); }
    }
    done
}

pub fn set_on(app: AppHandle, on: bool) {
    let mine = TURN.fetch_add(1, Ordering::SeqCst) + 1;
    if !on { return; }
    std::thread::spawn(move || {
        let Some(dir) = folder() else { return };
        let read = || -> Option<Vec<(String, u64)>> {
            Some(std::fs::read_dir(&dir).ok()?.flatten().filter_map(|e| { let m = e.metadata().ok()?; m.is_file().then(|| (e.file_name().to_string_lossy().into_owned(), m.len())) }).collect())
        };
        let mut known: Option<HashSet<String>> = None;
        let (mut sizes, mut changed) = (HashMap::new(), None);
        while TURN.load(Ordering::SeqCst) == mine {
            let at = std::fs::metadata(&dir).and_then(|m| m.modified()).ok();
            if known.is_none() || at != changed || !sizes.is_empty() {
                if let Some(now) = read() {
                    changed = at;
                    match known.as_mut() {
                        None => known = Some(now.into_iter().map(|(n, _)| n).filter(|n| !unfinished(n)).collect()),
                        Some(k) => for name in step(&now, k, &mut sizes) { let _ = app.emit("isle://download", serde_json::json!({ "name": name, "path": dir.join(&name) })); },
                    }
                }
            }
            std::thread::sleep(Duration::from_millis(1000));
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn tells_each_file_once_when_it_stopped_growing() {
        let (mut k, mut s) = (HashSet::from(["old.pdf".to_string()]), HashMap::new());
        let mut go = |l: &[(&str, u64)]| step(&l.iter().map(|(n, z)| (n.to_string(), *z)).collect::<Vec<_>>(), &mut k, &mut s);
        assert!(go(&[("old.pdf", 5), ("a.zip.crdownload", 5)]).is_empty());
        assert!(go(&[("old.pdf", 5), ("a.zip", 9)]).is_empty());
        assert_eq!(go(&[("old.pdf", 5), ("a.zip", 9)]), ["a.zip"]);
        assert!(go(&[("old.pdf", 5), ("a.zip", 9), ("b.mov", 1)]).is_empty());
        assert!(go(&[("a.zip", 9), ("b.mov", 2)]).is_empty());
        assert_eq!(go(&[("a.zip", 9), ("b.mov", 2)]), ["b.mov"]);
        assert!(go(&[("a.zip", 9), (".DS_Store", 2), ("empty", 0)]).is_empty() && go(&[("a.zip", 9), ("empty", 0)]).is_empty());
        go(&[]); go(&[("a.zip", 4)]);
        assert_eq!(go(&[("a.zip", 4)]), ["a.zip"]); // deleted and downloaded again
    }
}
