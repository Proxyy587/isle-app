//! The commands the page uses to hear, speak and act. Thin: OS code is in `platform/`, the models are in `brain.rs`.
use crate::platform::{control, speech, voice_types::*};
use tauri::AppHandle;

async fn off<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn speech_support() -> SpeechSupport { tauri::async_runtime::spawn_blocking(speech::support).await.unwrap_or_default() }
#[tauri::command]
pub async fn speech_start(app: AppHandle, lang: String, vocab: Vec<String>) -> Result<(), String> { off(move || speech::start(&app, &lang, &vocab)).await }
#[tauri::command]
pub async fn speech_stop() { let _ = off(|| { speech::stop(); Ok(()) }).await; }
#[tauri::command]
pub async fn speech_cancel() { let _ = off(|| { speech::cancel(); Ok(()) }).await; }
#[tauri::command]
pub async fn say(text: String) { let _ = off(move || { if text.is_empty() { speech::say_stop() } else { speech::say(&text.chars().take(1500).collect::<String>()) } Ok(()) }).await; }

/// Only addresses that open something for the person to look at. No `file:`, no `javascript:`, no unknown schemes.
pub fn safe_url(url: &str) -> bool {
    let u = url.trim();
    u.len() < 4000 && !u.chars().any(|c| c.is_control() || c == '"' || c == '\\' || c == ' ')
        && ["https://", "http://", "mailto:", "spotify:", "music://", "https:"].iter().any(|p| u.to_ascii_lowercase().starts_with(p))
}

#[tauri::command]
pub async fn control_apps() -> Vec<String> { off(|| Ok(control::apps())).await.unwrap_or_default() }
#[tauri::command]
pub async fn control_front() -> Option<String> { off(|| Ok(control::front_app())).await.unwrap_or_default() }
#[tauri::command]
pub async fn control_open_app(name: String) -> Result<String, String> { off(move || control::open_app(&name)).await }
#[tauri::command]
pub async fn control_quit_app(name: String) -> Result<String, String> { off(move || control::quit_app(&name)).await }
#[tauri::command]
pub async fn control_open_url(url: String) -> Result<(), String> { off(move || if safe_url(&url) { control::open_url(url.trim()) } else { Err("That address cannot be opened".into()) }).await }
#[tauri::command]
pub async fn control_keys(combo: String, times: u32) -> Result<(), String> { off(move || control::keys(&combo, times.clamp(1, 200))).await }
#[tauri::command]
pub async fn control_type(text: String) -> Result<(), String> { off(move || control::type_text(&text.chars().take(20_000).collect::<String>())).await }
#[tauri::command]
pub async fn control_scroll(lines: i32) -> Result<(), String> { off(move || control::scroll(lines.clamp(-200, 200))).await }
#[tauri::command]
pub async fn control_read() -> Result<Screen, String> { off(control::read_screen).await }
#[tauri::command]
pub async fn control_act(n: u32, action: String, text: String) -> Result<String, String> { off(move || control::act(n, &action, &text)).await }
#[tauri::command]
pub async fn control_allowed(ask: bool) -> bool { off(move || Ok(control::allowed(ask))).await.unwrap_or(false) }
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
