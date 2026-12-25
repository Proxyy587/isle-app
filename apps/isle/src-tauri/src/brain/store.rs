//! Keys: one owner-only file, `brain.json`. Nothing here ever goes back to the page or into a log.
use super::tools::private_file;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(default)]
pub struct Store {
    pub keys: BTreeMap<String, String>,
    /// Address of the "custom" provider, without a slash at the end.
    pub base: String,
    /// What that address said it can run, asked once when it was saved.
    pub models: Vec<String>,
}
static WRITING: Mutex<()> = Mutex::new(());

fn file() -> PathBuf { crate::platform::app_data_dir().join("brain.json") }
pub fn load() -> Store { load_from(&file()) }

pub fn load_from(path: &Path) -> Store {
    match std::fs::read_to_string(path) {
        Ok(t) => serde_json::from_str(&t).unwrap_or_default(),
        Err(_) => {
            // First run with this file: the key given to the older voice feature counts as the OpenAI key.
            let mut s = Store::default();
            let old = std::fs::read_to_string(path.with_file_name("voice.json")).ok().and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok());
            if let Some(k) = old.and_then(|v| clean_key(v["key"].as_str()?)) { s.keys.insert("openai".into(), k); }
            s
        }
    }
}

pub fn change(f: impl FnOnce(&mut Store)) -> Result<(), String> { change_at(&file(), f) }
pub fn change_at(path: &Path, f: impl FnOnce(&mut Store)) -> Result<(), String> {
    let _one = WRITING.lock().unwrap();
    let mut s = load_from(path);
    f(&mut s);
    write_private(path, &serde_json::to_vec(&s).unwrap_or_default()).map_err(|_| "Isle could not save the key. Is the disk full?".to_string())
}
/// Replaces a file in one step, readable by its owner only.
pub fn write_private(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    if let Some(d) = path.parent() { std::fs::create_dir_all(d)?; }
    let tmp = path.with_extension("tmp");
    let _ = std::fs::remove_file(&tmp); // so the new file gets its own permissions, not those of a leftover
    let mut out = private_file(&tmp)?;
    out.write_all(bytes).and_then(|_| out.sync_all())?;
    std::fs::rename(&tmp, path)
}

/// Keys are plain tokens. A quote, backslash, space or control character could break out of the curl config.
pub fn clean_key(k: &str) -> Option<String> {
    let k = k.trim();
    (k.len() >= 8 && k.len() <= 500 && k.chars().all(|c| c.is_ascii_graphic() && c != '"' && c != '\\')).then(|| k.to_string())
}

/// This computer or the home or office network, where plain http is fine.
pub fn is_near(host: &str) -> bool {
    let h = host.trim_matches(['[', ']']).to_ascii_lowercase();
    match h.parse::<std::net::IpAddr>() {
        Ok(std::net::IpAddr::V4(a)) => a.is_loopback() || a.is_private(),
        Ok(std::net::IpAddr::V6(a)) => a.is_loopback() || a.segments()[0] & 0xfe00 == 0xfc00,
        Err(_) => h == "localhost" || h.ends_with(".localhost") || h.ends_with(".local"),
    }
}

/// The address of an OpenAI-compatible server, tidied: people paste it with or without the last part.
pub fn clean_base(base: &str) -> Result<String, String> {
    let b = base.trim();
    let b = if b.contains("://") { b.to_string() } else { format!("https://{b}") };
    let u = tauri::Url::parse(&b).map_err(|_| "That address does not look right")?;
    let host = u.host_str().unwrap_or("");
    if host.is_empty() || !u.username().is_empty() || u.password().is_some() || u.query().is_some() || u.fragment().is_some() || b.len() > 500 {
        return Err("That address does not look right".into());
    }
    match u.scheme() {
        "https" => {}
        "http" if is_near(host) => {}
        "http" => return Err("Use an address that starts with https, so nobody can read your key on the way".into()),
        _ => return Err("That address does not look right".into()),
    }
    let s = u.as_str().trim_end_matches('/');
    Ok(s.strip_suffix("/chat/completions").unwrap_or(s).trim_end_matches('/').to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn dir(n: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("isle-brain-store-{}-{n}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }
    #[test]
    fn keys_are_saved_privately_and_forgotten() {
        let d = dir("save");
        let f = d.join("brain.json");
        change_at(&f, |s| { s.keys.insert("groq".into(), "gsk_12345678".into()); }).unwrap();
        assert_eq!(load_from(&f).keys["groq"], "gsk_12345678");
        #[cfg(unix)]
        assert_eq!(std::os::unix::fs::PermissionsExt::mode(&std::fs::metadata(&f).unwrap().permissions()) & 0o777, 0o600);
        change_at(&f, |s| { s.keys.remove("groq"); }).unwrap();
        assert!(load_from(&f).keys.is_empty());
        assert_eq!(std::fs::read_dir(&d).unwrap().count(), 1, "no leftovers");
        let _ = std::fs::remove_dir_all(d);
    }
    #[test]
    fn the_old_voice_key_is_adopted_once() {
        let d = dir("adopt");
        let f = d.join("brain.json");
        std::fs::write(d.join("voice.json"), r#"{"key":"sk-abcdefghijklmnop"}"#).unwrap();
        assert_eq!(load_from(&f).keys["openai"], "sk-abcdefghijklmnop");
        change_at(&f, |s| { s.keys.remove("openai"); }).unwrap();
        assert!(load_from(&f).keys.is_empty(), "a forgotten key must not come back");
        let _ = std::fs::remove_dir_all(d);
    }
    #[test]
    fn keys_and_addresses_are_checked() {
        assert!(clean_key(" sk-proj-abcdefgh ").is_some());
        for k in ["short", "sk-abcdefgh\"; evil", "sk-abcdefgh\nheader = x", "sk abcdefgh", "sk-abcdefgh\\"] { assert!(clean_key(k).is_none(), "{k}"); }
        for (a, b) in [("https://api.x.ai/v1/", "https://api.x.ai/v1"), ("api.x.ai/v1", "https://api.x.ai/v1"), ("http://localhost:8080/v1/chat/completions", "http://localhost:8080/v1"), ("http://192.168.1.5:1234/v1", "http://192.168.1.5:1234/v1"), ("http://[::1]:9/v1", "http://[::1]:9/v1"), ("http://studio.local/v1", "http://studio.local/v1")] {
            assert_eq!(clean_base(a).as_deref(), Ok(b), "{a}");
        }
        for a in ["http://example.com/v1", "http://8.8.8.8/v1", "http://169.254.169.254/v1", "file:///etc/passwd", "https://u:p@x.com", "", "https://x.com/v1?key=1", "http://localhost.evil.com"] { assert!(clean_base(a).is_err(), "{a}"); }
    }
}
