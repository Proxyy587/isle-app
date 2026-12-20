//! Voice: the few things a webview cannot do. The page records the microphone and decides what was meant; this file
//! sends one recording or one question to OpenAI with the owner's own key, and types text into the app in front.
//! No audio is kept: the clip lives in a temp file for the length of one request.
//!
//! The key is stored in `voice.json` in Isle's data folder (owner-only permissions) and is never sent back to the page.
//! It goes to curl through stdin, so it never appears in the process list. No new crate: curl is already used for lyrics.
use crate::platform;
use serde::Serialize;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

/// Voice is parked for the first release: no hotkey, no tray item, no settings page. Flip this and `VOICE` in src/voice/flag.ts together.
pub const ENABLED: bool = false;

const API: &str = "https://api.openai.com";

fn key_file() -> PathBuf {
    platform::app_data_dir().join("voice.json")
}

/// Keys are `sk-...` style tokens. Anything with a quote, backslash or control character could break the curl config.
fn clean_key(k: &str) -> Option<String> {
    let k = k.trim();
    (k.len() >= 20 && k.len() <= 300 && k.chars().all(|c| c.is_ascii_graphic() && c != '"' && c != '\\')).then(|| k.to_string())
}

fn read_key() -> Option<String> {
    let v: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(key_file()).ok()?).ok()?;
    clean_key(v.get("key")?.as_str()?)
}

#[tauri::command]
pub fn voice_has_key() -> bool {
    read_key().is_some()
}

/// Save (or, with an empty string, forget) the key.
#[tauri::command]
pub fn voice_set_key(key: String) -> Result<bool, String> {
    let path = key_file();
    if key.trim().is_empty() {
        let _ = std::fs::remove_file(&path);
        return Ok(false);
    }
    let key = clean_key(&key).ok_or("That does not look like an API key")?;
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, serde_json::json!({ "key": key }).to_string()).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o600));
    }
    std::fs::rename(&tmp, &path).map_err(|e| e.to_string())?;
    Ok(true)
}

fn model_ok(m: &str) -> bool {
    !m.is_empty() && m.len() <= 64 && m.chars().all(|c| c.is_ascii_alphanumeric() || "-._:".contains(c))
}

/// Run curl with the key supplied on stdin. Returns the response body.
fn curl(key: &str, args: &[&str]) -> Result<String, String> {
    let mut all: Vec<&str> = vec!["-sS", "--max-time", "30", "--config", "-"];
    all.extend_from_slice(args);
    let cfg = format!("header = \"Authorization: Bearer {key}\"\n");
    let out = platform::run_stdin("curl", &all, cfg.as_bytes()).ok_or("Could not reach OpenAI. Are you online?")?;
    if out.trim().is_empty() {
        return Err("Could not reach OpenAI. Are you online?".into());
    }
    Ok(out)
}

/// The text of an OpenAI error body, or None when the body is not an error.
fn api_error(v: &serde_json::Value) -> Option<String> {
    let e = v.get("error")?;
    let msg = e.get("message").and_then(|m| m.as_str()).unwrap_or("OpenAI refused the request");
    Some(match e.get("code").and_then(|c| c.as_str()) {
        Some("invalid_api_key") => "OpenAI did not accept the API key".to_string(),
        Some("insufficient_quota") => "The OpenAI account is out of credit".to_string(),
        _ => msg.chars().take(160).collect(),
    })
}

/// One recording to text. `wav` is base64 of a 16 kHz mono WAV. `prompt` biases spelling toward the owner's own words.
#[tauri::command]
pub async fn voice_transcribe(app: AppHandle, wav: String, model: String, language: String, prompt: String) -> Result<String, String> {
    let key = read_key().ok_or("Add your OpenAI key in Settings > Voice")?;
    if !model_ok(&model) {
        return Err("Bad model name".into());
    }
    let bytes = unbase64(&wav).ok_or("Bad audio")?;
    if bytes.len() > 20 * 1024 * 1024 {
        return Err("Recording is too long".into());
    }
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("voice-tmp");
    tauri::async_runtime::spawn_blocking(move || {
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let file = dir.join(format!("{}.wav", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0)));
        std::fs::write(&file, &bytes).map_err(|e| e.to_string())?;
        let path = file.to_string_lossy().to_string();
        let url = format!("{API}/v1/audio/transcriptions");
        let (file_arg, model_arg) = (format!("file=@{path};type=audio/wav"), format!("model={model}"));
        let mut args: Vec<&str> = vec![&url, "--form-string", &model_arg, "-F", &file_arg, "--form-string", "response_format=json"];
        let (lang_arg, prompt_arg) = (format!("language={language}"), format!("prompt={prompt}"));
        if language.len() == 2 && language.chars().all(|c| c.is_ascii_lowercase()) {
            args.extend(["--form-string", &lang_arg]);
        }
        let p: String = prompt.chars().take(600).collect();
        let prompt_arg = if p.is_empty() { prompt_arg } else { format!("prompt={p}") };
        if !p.is_empty() {
            args.extend(["--form-string", &prompt_arg]);
        }
        let res = curl(&key, &args);
        let _ = std::fs::remove_file(&file);
        let v: serde_json::Value = serde_json::from_str(&res?).map_err(|_| "OpenAI sent something unexpected".to_string())?;
        if let Some(e) = api_error(&v) {
            return Err(e);
        }
        Ok(v.get("text").and_then(|t| t.as_str()).unwrap_or("").trim().to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// A chat completion, for the assistant. Only this one endpoint is reachable; `body` is the JSON the page built.
#[tauri::command]
pub async fn voice_chat(app: AppHandle, body: String) -> Result<String, String> {
    let key = read_key().ok_or("Add your OpenAI key in Settings > Voice")?;
    if body.len() > 64 * 1024 || serde_json::from_str::<serde_json::Value>(&body).is_err() {
        return Err("Bad request".into());
    }
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("voice-tmp");
    tauri::async_runtime::spawn_blocking(move || {
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let file = dir.join(format!("chat-{}.json", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0)));
        std::fs::write(&file, &body).map_err(|e| e.to_string())?;
        let (url, data) = (format!("{API}/v1/chat/completions"), format!("@{}", file.to_string_lossy()));
        let res = curl(&key, &[&url, "-H", "Content-Type: application/json", "--data-binary", &data]);
        let _ = std::fs::remove_file(&file);
        let text = res?;
        let v: serde_json::Value = serde_json::from_str(&text).map_err(|_| "OpenAI sent something unexpected".to_string())?;
        if let Some(e) = api_error(&v) {
            return Err(e);
        }
        Ok(text)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Serialize)]
pub struct Inserted {
    pub ok: bool,
    pub why: Option<String>,
}

/// Type `text` where the cursor is in the app in front: put it on the clipboard, paste, then give the clipboard back.
/// Isle's own panel never takes focus, so the paste lands in the other app.
pub fn insert(app: &AppHandle, text: &str) -> Inserted {
    let last = app.state::<crate::ClipLast>();
    let Ok(mut cb) = arboard::Clipboard::new() else { return Inserted { ok: false, why: Some("Could not open the clipboard".into()) } };
    let before = cb.get_text().ok();
    *last.0.lock().unwrap() = Some(text.to_string()); // so the clipboard history does not record what was dictated
    if cb.set_text(text.to_string()).is_err() {
        return Inserted { ok: false, why: Some("Could not use the clipboard".into()) };
    }
    let ok = platform::paste();
    std::thread::sleep(std::time::Duration::from_millis(750)); // apps do not say when they have read the paste
    if let Some(b) = before {
        if cb.get_text().ok().as_deref() == Some(text) {
            *last.0.lock().unwrap() = Some(b.clone());
            let _ = cb.set_text(b);
        }
    }
    Inserted { ok, why: (!ok).then(|| platform::keys_hint().to_string()) }
}

#[tauri::command]
pub async fn voice_insert(app: AppHandle, text: String) -> Inserted {
    let text: String = text.chars().take(20_000).collect();
    tauri::async_runtime::spawn_blocking(move || insert(&app, &text)).await.unwrap_or(Inserted { ok: false, why: Some("Failed".into()) })
}

#[tauri::command]
pub async fn voice_press(key: String, times: u32) -> Inserted {
    let ok = tauri::async_runtime::spawn_blocking(move || platform::press(&key, times.clamp(1, 5000))).await.unwrap_or(false);
    Inserted { ok, why: (!ok).then(|| platform::keys_hint().to_string()) }
}

/// Standard base64 decode (no crate), the inverse of `platform::base64`.
fn unbase64(s: &str) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(s.len() / 4 * 3);
    let (mut acc, mut bits) = (0u32, 0u32);
    for c in s.bytes() {
        let v = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            b'=' | b'\n' | b'\r' => continue,
            _ => return None,
        } as u32;
        acc = acc << 6 | v;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
            acc &= (1 << bits) - 1;
        }
    }
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn base64_round_trip() {
        for s in [&b""[..], b"f", b"fo", b"foo", b"hello world!!", &[0u8, 255, 128, 7, 9][..]] {
            assert_eq!(unbase64(&platform::base64(s)).unwrap(), s);
        }
        assert!(unbase64("a$b").is_none());
    }
    #[test]
    fn keys_are_checked() {
        assert!(clean_key("sk-proj-abcdefghijklmnopqrstuvwxyz").is_some());
        assert!(clean_key("short").is_none());
        assert!(clean_key("sk-abcdefghijklmnopqrstuvwxyz\"; evil").is_none());
        assert!(clean_key("sk-abcdefghijklmnopqrstuvwxyz\nheader = x").is_none());
    }
    #[test]
    fn models_are_checked() {
        assert!(model_ok("gpt-4o-mini-transcribe"));
        assert!(!model_ok("a b"));
        assert!(!model_ok("x;y"));
    }
    #[test]
    fn api_errors_read_well() {
        let v: serde_json::Value = serde_json::from_str(r#"{"error":{"message":"x","code":"invalid_api_key"}}"#).unwrap();
        assert_eq!(api_error(&v).unwrap(), "OpenAI did not accept the API key");
        assert!(api_error(&serde_json::json!({"text":"hi"})).is_none());
    }
}
