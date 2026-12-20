//! Auto-update. Isle checks GitHub Releases (a signed `latest.json`) shortly after launch and every 6 hours, downloads a
//! newer version in the background, and tells the island, which shows one quiet line in the notch ("Isle 0.2 is ready").
//! macOS and Linux install straight away (the running copy keeps going until restart); Windows quits to install, so it
//! keeps the download until you press Restart. Updates are verified against the public key in tauri.conf.json.
//! Each event says how big the jump is: a "minor" update (a patch) is a quiet alert line; a "major" one (a new 0.x or x.0
//! release) gets a pop-up with the release notes.
use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_updater::UpdaterExt;

#[derive(Default)]
pub struct State {
    /// Off when the person turned automatic updates off in settings: then Isle only says one is available.
    pub off: AtomicBool,
    pending: Mutex<Option<(tauri_plugin_updater::Update, Option<Vec<u8>>)>>,
    busy: AtomicBool,
    /// The pending update is already installed on disk (macOS, Linux): only a relaunch is left.
    installed: AtomicBool,
}

#[derive(Serialize, Clone)]
pub struct UpdateEvent {
    /// "available" (found, not downloaded), "downloading" (`percent` says how far), "ready" (installed or downloaded:
    /// restart applies it).
    pub stage: &'static str,
    pub version: String,
    /// The version running now.
    pub current: String,
    /// "major" or "minor": see `kind_of`.
    pub kind: &'static str,
    /// Release notes from the release (plain text, may be empty).
    pub notes: String,
    /// Download progress 0-100 while `stage` is "downloading".
    pub percent: Option<u8>,
}

/// A new release line (0.1 -> 0.2, 1.x -> 2.0) is "major" and gets a pop-up; a patch (0.1.4 -> 0.1.5) is "minor" and gets
/// a quiet alert. While the app is 0.x the middle number counts as the big one, as is usual for 0.x projects.
pub fn kind_of(current: &str, next: &str) -> &'static str {
    let parse = |v: &str| -> Vec<u64> { v.trim_start_matches('v').split(['-', '+']).next().unwrap_or("").split('.').map(|p| p.parse().unwrap_or(0)).collect() };
    let (a, b) = (parse(current), parse(next));
    let at = |v: &[u64], i: usize| v.get(i).copied().unwrap_or(0);
    if at(&b, 0) > at(&a, 0) || (at(&b, 0) == at(&a, 0) && at(&b, 1) > at(&a, 1) && at(&a, 0) == 0) {
        "major"
    } else if at(&b, 0) == at(&a, 0) && at(&b, 1) > at(&a, 1) {
        "major" // 1.x -> 1.y is a feature release: also worth a pop-up
    } else {
        "minor"
    }
}

fn emit(app: &AppHandle, stage: &'static str, update: &tauri_plugin_updater::Update, percent: Option<u8>) {
    let current = app.package_info().version.to_string();
    let notes = update.body.clone().unwrap_or_default().chars().take(4000).collect();
    let kind = kind_of(&current, &update.version);
    let _ = app.emit("isle://update", UpdateEvent { stage, version: update.version.clone(), current, kind, notes, percent });
}

/// Look for a newer version; download it unless automatic updates are off. `Ok(true)`: a newer version exists.
pub async fn check(app: &AppHandle) -> Result<bool, String> {
    let st = app.state::<State>();
    if st.busy.swap(true, Ordering::SeqCst) {
        return Ok(st.pending.lock().unwrap().is_some());
    }
    let result = run_check(app, &st).await;
    st.busy.store(false, Ordering::SeqCst);
    if let Err(e) = &result {
        eprintln!("isle: update check failed: {e}"); // offline is normal; stay quiet
    }
    result
}

async fn run_check(app: &AppHandle, st: &State) -> Result<bool, String> {
    let updater = app.updater().map_err(|e| e.to_string())?;
    let Some(update) = updater.check().await.map_err(|e| e.to_string())? else { return Ok(false) };
    let version = update.version.clone();
    let told = st.pending.lock().unwrap().as_ref().is_some_and(|(u, b)| u.version == version && (b.is_some() || st.installed.load(Ordering::SeqCst) || st.off.load(Ordering::Relaxed)));
    if told {
        return Ok(true); // already told the island about this one
    }
    if st.off.load(Ordering::Relaxed) {
        emit(app, "available", &update, None);
        *st.pending.lock().unwrap() = Some((update, None));
        return Ok(true);
    }
    apply(app, st, update).await.map(|_| true)
}

/// Download with progress events (at most one per percent).
async fn download(app: &AppHandle, update: &tauri_plugin_updater::Update) -> Result<Vec<u8>, String> {
    let (got, last) = (std::sync::atomic::AtomicU64::new(0), std::sync::atomic::AtomicU8::new(255));
    update
        .download(
            |chunk, total| {
                let done = got.fetch_add(chunk as u64, Ordering::Relaxed) + chunk as u64;
                if let Some(t) = total.filter(|t| *t > 0) {
                    let pct = ((done * 100) / t).min(100) as u8;
                    if last.swap(pct, Ordering::Relaxed) != pct {
                        emit(app, "downloading", update, Some(pct));
                    }
                }
            },
            || {},
        )
        .await
        .map_err(|e| e.to_string())
}

/// Download (unless already downloaded) and, where the OS allows, install.
async fn apply(app: &AppHandle, st: &State, update: tauri_plugin_updater::Update) -> Result<(), String> {
    let bytes = download(app, &update).await?;
    if cfg!(windows) {
        // The installer ends the app: keep the download and let the person choose the moment.
        *st.pending.lock().unwrap() = Some((update, Some(bytes)));
    } else {
        update.install(&bytes).map_err(|e| e.to_string())?;
        st.installed.store(true, Ordering::SeqCst);
        *st.pending.lock().unwrap() = Some((update, None));
    }
    let shown = st.pending.lock().unwrap().as_ref().map(|(u, _)| u.clone());
    if let Some(u) = shown {
        emit(app, "ready", &u, None);
    }
    Ok(())
}

/// Poll in the background for as long as Isle runs.
pub fn spawn(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(25)).await; // never compete with start-up
        loop {
            let _ = check(&app).await;
            tokio::time::sleep(Duration::from_secs(6 * 3600)).await;
        }
    });
}

#[tauri::command]
pub fn set_auto_update(on: bool, st: tauri::State<State>) {
    st.off.store(!on, Ordering::Relaxed);
}

/// The person pressed "Update" (automatic updates off) or "Restart" (update ready).
#[tauri::command]
pub async fn update_now(app: AppHandle) -> Result<(), String> {
    let st = app.state::<State>();
    let pending = st.pending.lock().unwrap().take();
    let Some((update, bytes)) = pending else {
        check(&app).await?;
        return Ok(());
    };
    if bytes.is_none() && st.installed.swap(false, Ordering::SeqCst) {
        app.restart(); // macOS and Linux: already installed, relaunch into it
    }
    let bytes = match bytes {
        Some(b) => b,
        None => download(&app, &update).await?,
    };
    update.install(&bytes).map_err(|e| e.to_string())?; // Windows ends the app here and runs the installer
    app.restart()
}

/// Relaunch Isle (after an update was installed).
#[tauri::command]
pub fn restart(app: AppHandle) {
    app.restart();
}

#[tauri::command]
pub fn app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

/// The person pressed "Check for updates": true when a newer version exists (it is then announced like any other).
#[tauri::command]
pub async fn check_update(app: AppHandle) -> Result<bool, String> {
    check(&app).await
}

#[cfg(test)]
mod tests {
    use super::kind_of;

    #[test]
    fn patches_are_minor_and_new_lines_are_major() {
        assert_eq!(kind_of("0.1.4", "0.1.9"), "minor");
        assert_eq!(kind_of("0.1.9", "0.2.0"), "major");
        assert_eq!(kind_of("1.4.2", "1.4.3"), "minor");
        assert_eq!(kind_of("1.4.2", "1.5.0"), "major");
        assert_eq!(kind_of("1.9.9", "2.0.0"), "major");
        assert_eq!(kind_of("0.1.0", "v0.1.1-beta.1"), "minor");
    }
}
