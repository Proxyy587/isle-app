//! "Send feedback": what somebody wrote, and the pictures they picked, go to isleapp.site, which passes them on to the team
//! (apps/web/api/feedback.ts). Only when they press Send. The team's own address is not in the app, because its code is public.
use crate::{brain, platform};
use std::io::Read;

/// With the slash at the end: without it the site sends the app on to this address, and the pictures go up twice.
const TO: &str = "https://www.isleapp.site/api/feedback/";
/// A photo from a camera fits; a film does not. The page makes it small before it is sent.
const BIGGEST: u64 = 40 << 20;

/// The kind of picture by its first bytes, or None for anything else. So no other file is ever read any further.
fn kind_of(b: &[u8]) -> Option<&'static str> {
    if b.starts_with(&[0xff, 0xd8, 0xff]) { return Some("jpeg"); }
    if b.starts_with(b"\x89PNG") { return Some("png"); }
    if b.starts_with(b"GIF8") { return Some("gif"); }
    if b.starts_with(b"BM") { return Some("bmp"); }
    if b.len() < 12 { return None; }
    if b.starts_with(b"RIFF") && &b[8..12] == b"WEBP" { return Some("webp"); }
    if &b[4..8] == b"ftyp" { return match &b[8..12] { b"heic" | b"heix" | b"mif1" | b"msf1" => Some("heic"), b"avif" => Some("avif"), _ => None }; }
    None
}

fn picture(path: &str) -> Result<String, String> {
    let mut f = std::fs::File::open(path).map_err(|_| "Could not open that file")?;
    if !f.metadata().is_ok_and(|m| m.is_file()) { return Err("Only pictures can be added".into()); }
    let mut head = Vec::new();
    f.by_ref().take(12).read_to_end(&mut head).map_err(|_| "Could not read that file")?;
    let kind = kind_of(&head).ok_or("Only pictures can be added")?;
    if f.metadata().map_or(0, |m| m.len()) > BIGGEST { return Err("That picture is too big".into()); }
    f.read_to_end(&mut head).map_err(|_| "Could not read that file")?;
    Ok(format!("data:image/{kind};base64,{}", platform::base64(&head)))
}

/// A picture somebody chose or dropped, for the page to show and make smaller.
#[tauri::command]
pub async fn feedback_picture(path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || picture(&path)).await.map_err(|e| e.to_string())?
}

#[derive(serde::Deserialize)]
pub struct Note { kind: String, text: String, email: String, pictures: Vec<String> }

/// Exactly what goes out: their words, the email if they gave one, the pictures, and which Isle on which system.
fn body(n: &Note, version: &str) -> String {
    serde_json::json!({ "kind": n.kind, "text": n.text, "email": n.email, "pictures": n.pictures, "v": version, "os": std::env::consts::OS, "arch": std::env::consts::ARCH }).to_string()
}

fn send(to: &str, body: &str) -> Result<(), String> {
    match brain::post_json(to, body, 90)? {
        200..=299 => Ok(()),
        413 => Err("Those pictures are too big. Take one out and try again".into()),
        429 => Err("That is a lot of feedback at once. Try again in ten minutes".into()),
        _ => Err("It could not be delivered. Your words are still here, try again later".into()),
    }
}

#[tauri::command]
pub async fn feedback_send(app: tauri::AppHandle, note: Note) -> Result<(), String> {
    let b = body(&note, &app.package_info().version.to_string());
    tauri::async_runtime::spawn_blocking(move || send(TO, &b)).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_pictures_are_read() {
        assert_eq!(kind_of(b"\x89PNG\r\n\x1a\n0000"), Some("png"));
        assert_eq!(kind_of(&[0xff, 0xd8, 0xff, 0xe0]), Some("jpeg"));
        assert_eq!(kind_of(b"\0\0\0\x18ftypheic"), Some("heic"));
        assert_eq!(kind_of(b"\0\0\0\x18ftypmp42"), None, "a film is not a picture");
        for no in [&b""[..], b"-----BEGIN KEY", b"%PDF-1.7 0000"] { assert_eq!(kind_of(no), None); }
        let p = std::env::temp_dir().join(format!("isle-feedback-{}.png", std::process::id()));
        std::fs::write(&p, b"secret words, not a picture").unwrap();
        assert!(picture(p.to_str().unwrap()).is_err(), "the name does not count");
        std::fs::write(&p, b"\x89PNG\r\n\x1a\nrest of it").unwrap();
        assert!(picture(p.to_str().unwrap()).unwrap().starts_with("data:image/png;base64,iVBORw0KGgpyZXN0"));
        let _ = std::fs::remove_file(&p);
        assert!(picture(std::env::temp_dir().to_str().unwrap()).is_err());
    }

    #[test]
    fn sends_only_what_it_says() {
        let v: serde_json::Value = serde_json::from_str(&body(&Note { kind: "idea".into(), text: "Hi \"you\"".into(), email: String::new(), pictures: vec![] }, "2.0.5")).unwrap();
        let mut k: Vec<_> = v.as_object().unwrap().keys().map(String::as_str).collect(); k.sort();
        assert_eq!(k, ["arch", "email", "kind", "os", "pictures", "text", "v"]);
        assert_eq!(v["text"], "Hi \"you\"");
    }

    /// The whole way to a server on this computer: `ISLE_FEEDBACK_TO=http://localhost:PORT cargo test --lib feedback -- --ignored`
    #[test]
    #[ignore = "needs the site's function running here"]
    fn reaches_the_server() {
        let to = std::env::var("ISLE_FEEDBACK_TO").unwrap();
        let big = platform::base64(&[&[0xff, 0xd8, 0xff][..], &vec![7u8; 700_000][..]].concat());
        let note = |n: usize| Note { kind: "problem".into(), text: "From the app: äöü 👋\nsecond line".into(), email: "sam@example.com".into(), pictures: vec![big.clone(); n] };
        assert_eq!(send(&to, &body(&note(4), "2.0.5")), Ok(()));
        assert!(send(&to, &body(&note(5), "2.0.5")).is_err());
        assert!(send("http://localhost:9", "{}").unwrap_err().contains("online"));
    }
}
