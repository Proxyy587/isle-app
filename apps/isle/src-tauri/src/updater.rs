//! Auto-update. Isle checks GitHub Releases (a signed `latest.json`) shortly after launch and every 6 hours, downloads a
//! newer version in the background, and tells the island, which shows one quiet line in the notch ("Isle 0.2 is ready").
//! macOS and Linux install straight away (the running copy keeps going until restart); Windows quits to install, so it
//! keeps the download until you press Restart. Updates are verified against the public key in tauri.conf.json.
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
    /// "available" (found, not downloaded), "ready" (installed or downloaded: restart applies it), "error".
    pub stage: &'static str,
    pub version: String,
}

fn emit(app: &AppHandle, stage: &'static str, version: &str) {
    let _ = app.emit("isle://update", UpdateEvent { stage, version: version.to_string() });
}

/// Look for a newer version; download it unless automatic updates are off.
pub async fn check(app: &AppHandle) {
    let st = app.state::<State>();
    if st.busy.swap(true, Ordering::SeqCst) {
        return;
    }
    let result = run_check(app, &st).await;
    st.busy.store(false, Ordering::SeqCst);
    if let Err(e) = result {
        eprintln!("isle: update check failed: {e}"); // offline is normal; stay quiet
    }
}

async fn run_check(app: &AppHandle, st: &State) -> Result<(), String> {
    let updater = app.updater().map_err(|e| e.to_string())?;
    let Some(update) = updater.check().await.map_err(|e| e.to_string())? else { return Ok(()) };
    let version = update.version.clone();
    if st.pending.lock().unwrap().as_ref().is_some_and(|(u, b)| u.version == version && (b.is_some() || st.installed.load(Ordering::SeqCst) || st.off.load(Ordering::Relaxed))) {
        return Ok(()); // already told the island about this one
    }
    if st.off.load(Ordering::Relaxed) {
        *st.pending.lock().unwrap() = Some((update, None));
        emit(app, "available", &version);
        return Ok(());
    }
    apply(app, st, update).await
}

/// Download (unless already downloaded) and, where the OS allows, install.
async fn apply(app: &AppHandle, st: &State, update: tauri_plugin_updater::Update) -> Result<(), String> {
    let version = update.version.clone();
    let bytes = update.download(|_, _| {}, || {}).await.map_err(|e| e.to_string())?;
    if cfg!(windows) {
        // The installer ends the app: keep the download and let the person choose the moment.
        *st.pending.lock().unwrap() = Some((update, Some(bytes)));
    } else {
        update.install(&bytes).map_err(|e| e.to_string())?;
        st.installed.store(true, Ordering::SeqCst);
        *st.pending.lock().unwrap() = Some((update, None));
    }
    emit(app, "ready", &version);
    Ok(())
}

/// Poll in the background for as long as Isle runs.
pub fn spawn(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(25)).await; // never compete with start-up
        loop {
            check(&app).await;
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
        check(&app).await;
        return Ok(());
    };
    if bytes.is_none() && st.installed.swap(false, Ordering::SeqCst) {
        app.restart(); // macOS and Linux: already installed, relaunch into it
    }
    let bytes = match bytes {
        Some(b) => b,
        None => update.download(|_, _| {}, || {}).await.map_err(|e| e.to_string())?,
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
