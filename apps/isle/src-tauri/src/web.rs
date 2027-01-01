//! Files for the Flick website, when the Flick app is not here. The browser opens a tool with a port and a secret word after the
//! `#`, which never leaves the computer, and the page takes the files from this small server: only from this computer, only with
//! the word, only for that site, and only for some minutes. Nothing is sent anywhere.
use crate::share::code::random;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering::SeqCst};
use std::time::{Duration, Instant};

#[cfg(not(test))]
const SITES: &[&str] = &["https://www.useflick.site", "https://useflick.site"];
#[cfg(test)]
const SITES: &[&str] = &["https://www.useflick.site", "https://useflick.site", "http://localhost:3100"];
const KEEP: Duration = Duration::from_secs(600);
static NOW: AtomicU32 = AtomicU32::new(0);

/// Holds these files ready and says where: "port.word". The next offer ends this one.
pub fn offer(files: Vec<PathBuf>) -> Option<String> { serve(files, KEEP).map(|(at, _)| at) }
fn serve(files: Vec<PathBuf>, keep: Duration) -> Option<(String, u32)> {
    let l = TcpListener::bind("127.0.0.1:0").ok()?; let port = l.local_addr().ok()?.port(); l.set_nonblocking(true).ok()?;
    let word: String = random::<16>().iter().map(|b| format!("{b:02x}")).collect(); let at = format!("{port}.{word}"); let mine = NOW.fetch_add(1, SeqCst) + 1;
    let files = std::sync::Arc::new(files);
    std::thread::spawn(move || {
        let end = Instant::now() + keep;
        while Instant::now() < end && NOW.load(SeqCst) == mine {
            let Ok((c, _)) = l.accept() else { std::thread::sleep(Duration::from_millis(60)); continue };
            let (files, word) = (files.clone(), word.clone());
            std::thread::spawn(move || { let _ = c.set_nonblocking(false); let _ = c.set_read_timeout(Some(Duration::from_secs(5))); let _ = c.set_write_timeout(Some(Duration::from_secs(60))); let _ = answer(c, port, &word, &files); });
        }
    });
    Some((at, mine))
}

fn answer(mut c: TcpStream, port: u16, word: &str, files: &[PathBuf]) -> std::io::Result<()> {
    let (mut head, mut b) = (Vec::new(), [0u8; 2048]);
    while !head.windows(4).any(|w| w == b"\r\n\r\n") { let n = c.read(&mut b)?; if n == 0 || head.len() > 16_384 { return Ok(()); } head.extend_from_slice(&b[..n]); }
    let head = String::from_utf8_lossy(&head).into_owned(); let mut lines = head.lines(); let mut first = lines.next().unwrap_or("").split(' ');
    let (how, path) = (first.next().unwrap_or(""), first.next().unwrap_or(""));
    let field = |k: &str| head.lines().skip(1).take_while(|l| !l.is_empty()).filter_map(|l| l.split_once(':')).find(|(n, _)| n.eq_ignore_ascii_case(k)).map(|(_, v)| v.trim());
    let site = field("origin").and_then(|o| SITES.iter().find(|s| **s == o));
    // Another name for this address would be a page trying to pass as ours.
    if field("host") != Some(&format!("127.0.0.1:{port}")) || (field("origin").is_some() && site.is_none()) { return say(&mut c, "403 Forbidden", "", "text/plain", b""); }
    let cross = site.map(|s| format!("Access-Control-Allow-Origin: {s}\r\nVary: Origin\r\nAccess-Control-Allow-Private-Network: true\r\nAccess-Control-Allow-Local-Network: true\r\n")).unwrap_or_default();
    if how == "OPTIONS" { return say(&mut c, "204 No Content", &format!("{cross}Access-Control-Allow-Methods: GET\r\n"), "text/plain", b""); }
    let rest = path.strip_prefix('/').and_then(|p| p.strip_prefix(word)).filter(|r| r.is_empty() || r.starts_with('/')); let Some(rest) = rest.filter(|_| how == "GET") else { return say(&mut c, "404 Not Found", &cross, "text/plain", b"") };
    match rest.trim_start_matches('/') {
        "" => say(&mut c, "200 OK", "Content-Security-Policy: default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'\r\n", "text/html; charset=utf-8", PAGE.replace("SITES", &serde_json::json!(SITES).to_string()).as_bytes()),
        "list" => { let l: Vec<_> = files.iter().map(|p| serde_json::json!({ "name": p.file_name().unwrap_or_default().to_string_lossy(), "type": mime(p) })).collect(); say(&mut c, "200 OK", &cross, "application/json", serde_json::Value::from(l).to_string().as_bytes()) }
        n => match n.parse::<usize>().ok().and_then(|i| files.get(i)).and_then(|p| std::fs::File::open(p).ok()) {
            Some(f) => { let len = f.metadata()?.len(); top(&mut c, "200 OK", &cross, "application/octet-stream", len)?; std::io::copy(&mut f.take(len), &mut c)?; c.flush() }
            None => say(&mut c, "404 Not Found", &cross, "text/plain", b""),
        },
    }
}
fn top(c: &mut TcpStream, code: &str, more: &str, kind: &str, len: u64) -> std::io::Result<()> { write!(c, "HTTP/1.1 {code}\r\nContent-Type: {kind}\r\nContent-Length: {len}\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n{more}\r\n") }
fn say(c: &mut TcpStream, code: &str, more: &str, kind: &str, body: &[u8]) -> std::io::Result<()> { top(c, code, more, kind, body.len() as u64)?; c.write_all(body)?; c.flush() }
fn mime(p: &Path) -> &'static str {
    match p.extension().map(|e| e.to_string_lossy().to_lowercase()).as_deref().unwrap_or("") {
        "pdf" => "application/pdf", "png" => "image/png", "jpg" | "jpeg" => "image/jpeg", "webp" => "image/webp", "gif" => "image/gif", "bmp" => "image/bmp", "svg" => "image/svg+xml", "heic" => "image/heic",
        "mp4" | "m4v" => "video/mp4", "mov" => "video/quicktime", "webm" => "video/webm", "mkv" => "video/x-matroska", "mp3" => "audio/mpeg", "m4a" => "audio/mp4", "wav" => "audio/wav", "ogg" | "opus" => "audio/ogg", "flac" => "audio/flac",
        "json" => "application/json", "csv" => "text/csv", "tsv" => "text/tab-separated-values", "txt" | "log" => "text/plain", "md" => "text/markdown", "html" => "text/html", "zip" => "application/zip",
        "docx" => "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "xlsx" => "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "pptx" => "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        _ => "application/octet-stream",
    }
}
/// For browsers that keep a site from reaching this computer: this window belongs to Isle, so it can read the files and pass them to
/// the page that opened it, and to no other.
const PAGE: &str = r#"<!doctype html><meta charset="utf-8"><title>Isle</title><style>html{color-scheme:light dark;font:15px system-ui;height:100%}body{height:100%;margin:0;display:grid;place-items:center;text-align:center}p{max-width:30ch}</style><p>Passing your file to Flick…</p>
<script>(async()=>{const say=t=>document.querySelector("p").textContent=t,at=location.pathname.replace(/\/$/,"");try{if(!opener)return say("Go back to Flick and press Bring it in.");
const l=await(await fetch(at+"/list")).json(),files=await Promise.all(l.map(async(f,i)=>{const r=await fetch(at+"/"+i);if(!r.ok)throw 0;return new File([await r.blob()],f.name,{type:f.type})}));
const ok=SITES;addEventListener("message",e=>{if(ok.includes(e.origin)&&e.data&&e.data.isle==="got")close()});for(const o of ok)opener.postMessage({isle:"files",files},o)}catch{say("That file is not there any more. Send it again from Isle.")}})()</script>"#;

/// The files as the shelf names them, held ready for the site.
#[tauri::command]
pub async fn flick_web(paths: Vec<String>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let l = paths.iter().map(|p| crate::shelf::mine(p)).collect::<Result<Vec<_>, _>>()?; if l.is_empty() { return Err("Which file?".to_string()); }
        if l.iter().any(|p| !p.is_file()) { return Err("Flick takes files, not folders".into()); }
        offer(l).ok_or_else(|| "The file could not be handed over".into())
    }).await.map_err(|_| "That did not work".to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    fn ask(port: u16, path: &str, how: &str, more: &str) -> String {
        let mut c = TcpStream::connect(("127.0.0.1", port)).unwrap(); write!(c, "{how} {path} HTTP/1.1\r\n{more}\r\n").unwrap(); let mut s = Vec::new(); let _ = c.read_to_end(&mut s); String::from_utf8_lossy(&s).into_owned()
    }
    #[test]
    fn only_the_site_with_the_word_gets_the_files() {
        let dir = std::env::temp_dir().join(format!("isle-web-{}", std::process::id())); std::fs::create_dir_all(&dir).unwrap(); let f = dir.join("a plan é.pdf"); std::fs::write(&f, b"%PDF-hello").unwrap();
        let (at, _) = serve(vec![f.clone()], KEEP).unwrap(); let (port, word) = at.split_once('.').unwrap(); let port: u16 = port.parse().unwrap(); assert_eq!(word.len(), 32);
        let host = format!("Host: 127.0.0.1:{port}\r\n"); let site = format!("{host}Origin: https://www.useflick.site\r\n");
        let l = ask(port, &format!("/{word}/list"), "GET", &site); assert!(l.starts_with("HTTP/1.1 200") && l.contains("Access-Control-Allow-Origin: https://www.useflick.site\r\n") && l.contains(r#""name":"a plan é.pdf""#), "{l}");
        assert!(ask(port, &format!("/{word}/0"), "GET", &site).ends_with("\r\n\r\n%PDF-hello")); assert!(ask(port, &format!("/{word}"), "GET", &host).contains("Passing your file"));
        for (path, more) in [(format!("/{word}/1"), &site), (format!("/{word}x/list"), &site), ("/list".into(), &site), (format!("/{}/list", "0".repeat(32)), &site), (format!("/{word}/../0"), &site)] { assert!(ask(port, &path, "GET", more).starts_with("HTTP/1.1 404"), "{path}"); }
        for more in [format!("{host}Origin: https://evil.example\r\n"), format!("{host}Origin: null\r\n"), format!("Host: useflick.site:{port}\r\n"), String::new()] { let r = ask(port, &format!("/{word}/0"), "GET", &more); assert!(r.starts_with("HTTP/1.1 403") && !r.contains("hello"), "{more}"); }
        assert!(ask(port, &format!("/{word}/0"), "POST", &site).starts_with("HTTP/1.1 404")); assert!(ask(port, &format!("/{word}/0"), "OPTIONS", &site).contains("Allow-Private-Network: true"));
        // The next offer ends this one, and time does too.
        let (_, _) = serve(vec![f], Duration::from_millis(200)).unwrap(); std::thread::sleep(Duration::from_millis(500)); assert!(TcpStream::connect(("127.0.0.1", port)).is_err()); std::fs::remove_dir_all(dir).unwrap();
    }
    /// By hand, for a try with a real browser: ISLE_FILES=a.pdf:b.pdf cargo test --lib hold_for_a_browser -- --ignored --nocapture
    #[test]
    #[ignore]
    fn hold_for_a_browser() { let l = std::env::var("ISLE_FILES").unwrap().split(':').map(PathBuf::from).collect(); println!("AT {}", offer(l).unwrap()); std::thread::sleep(Duration::from_secs(400)); }
}
