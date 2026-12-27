//! Speech on Linux: there is no system recogniser, so the page records and `brain.rs` turns the sound into text.
//! Reading aloud uses Speech Dispatcher (`spd-say`) or `espeak-ng` when installed. UNVERIFIED: never run on Linux yet.
use super::voice_types::*;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use tauri::AppHandle;

const NONE_HERE: &str = "Linux has no speech recogniser of its own. Add a key or start a local speech server, and Isle uses that";

pub fn support() -> SpeechSupport {
    SpeechSupport { available: false, on_device: false, here: false, sharp: false, permission: "ask", hint: NONE_HERE.into() }
}
/// Every desktop has its own settings app, so there is no one page to open.
pub fn open_settings(_which: &str) -> Result<(), String> { Err("Open your system's sound settings and choose a microphone there".into()) }
/// Open the microphone and stream `isle://speech` events. Returns at once.
pub fn start(_app: &AppHandle, _lang: &str, _vocab: &[String], _over: bool, _here: bool) -> Result<(), String> { Err(NONE_HERE.into()) }
/// The person finished: one last `final` event follows.
pub fn stop() {}
/// Forget everything: no event follows.
pub fn cancel() {}

/// Who is speaking for Isle: Speech Dispatcher (it returns at once and speaks by itself) or an espeak-ng we started.
enum Voice { Quiet, Dispatcher, Espeak(Child) }
static VOICE: Mutex<Voice> = Mutex::new(Voice::Quiet);

/// Read `text` aloud with the system voice, replacing whatever is being said.
/// The system chooses the voice here, so there is nothing to pick from yet.
pub fn saying() -> bool { false }
pub fn say(text: &str, _voice: &str) {
    let mut v = VOICE.lock().unwrap_or_else(|e| e.into_inner());
    hush(&mut v);
    let text = text.trim();
    if text.is_empty() { return; }
    if super::run("spd-say", &["--", text]).is_some() { *v = Voice::Dispatcher; return; }
    if let Ok(mut c) = Command::new("espeak-ng").arg("--stdin").stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::null()).spawn() {
        use std::io::Write;
        if let Some(mut i) = c.stdin.take() { let _ = i.write_all(text.as_bytes()); }
        *v = Voice::Espeak(c);
    }
}
pub fn say_stop() { hush(&mut VOICE.lock().unwrap_or_else(|e| e.into_inner())); }

/// Only ever silences what Isle started: a screen reader may share the same Speech Dispatcher.
fn hush(v: &mut Voice) {
    match std::mem::replace(v, Voice::Quiet) {
        Voice::Quiet => {}
        Voice::Dispatcher => { let _ = super::run("spd-say", &["--stop"]); }
        Voice::Espeak(mut c) => { let _ = c.kill(); let _ = c.wait(); }
    }
}

// The better ear runs on Apple's chips only so far (src/ear.rs).
pub fn ear_can() -> bool { false }
pub fn ear_warm() -> bool { false }
pub fn ear_leave() {}
