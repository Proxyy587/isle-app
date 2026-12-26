//! The natural voice: fetched once when the person asks for it, checked, and then spoken on this computer without the
//! network. The model itself is in the package `isle-voice`; the page plays the sound.
use crate::brain::tools;
use isle_voice::{Model, Voice, Weights};
use serde::Serialize;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::SeqCst};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::ipc::{Channel, InvokeResponseBody};

/// One exact version, so what is downloaded is what was checked. Weights by Kyutai, CC BY 4.0.
const FROM: &str = "https://huggingface.co/kyutai/pocket-tts-without-voice-cloning/resolve/0fc18535ef60b43603130f82832a2b6dbbe6b04b/languages/english_18m_2026-10";
pub struct Piece { pub name: &'static str, pub path: &'static str, pub part: Option<(u64, u64)>, pub size: u64, pub sha: &'static str }
/// The rest of the model file is for copying somebody's voice, which Isle does not do: it is never fetched.
const TAIL: u64 = 111_695_760;
const BASE: [Piece; 3] = [
    Piece { name: "words.json", path: "tokenizer.json", part: None, size: 245_020, sha: "f498428e1eafee50492f7be13dc9bfafcfc12e508cd0eb1b01c92ecd5d8c6687" },
    Piece { name: "model.tail", path: "model.safetensors", part: Some((TAIL, TAIL + 32_767)), size: 32_768, sha: "d39d5656e7868d06cc356a51c860ba5c398cef5c5a92ddb1459bf2ba4610f629" },
    Piece { name: "model.head", path: "model.safetensors", part: Some((0, 72_699_663)), size: 72_699_664, sha: "bd140fa49e5b45863726328983bc7b6b5e0ab34768619477acf4812a4ee472f4" },
];
macro_rules! voice { ($n:literal, $s:literal, $h:literal) => { Piece { name: concat!($n, ".voice"), path: concat!("embeddings/", $n, ".safetensors"), part: None, size: $s, sha: $h } } }
/// Only voices anyone may use, for anything: VCTK (CC BY 4.0), Alba Mackenna (CC BY 4.0) and Caro Davy (public domain).
const VOICES: [Piece; 10] = [
    voice!("anna", 5_081_496, "d4c2f3660183b58d6fedd428ad59ba07ff4ea9f26a16295aba127e281c746450"),
    voice!("vera", 4_458_904, "ff3de83fed9e40fa04f16ecf4b49fa0e535edf7ff4bcb9a4143c4006790af53c"),
    voice!("eve", 4_098_456, "2c586e8153137a129dd79d9e4405bb7fc98a499f7026dcb60f7fa59d27a082d3"),
    voice!("jane", 4_884_888, "5893d033a611f18b3b12fd6deb199532373e136244c92d993da0d26c61fce4ca"),
    voice!("mary", 3_967_384, "6b4346c5614e2f3702492fb0791272941fa3845e89a32caabdde27810a010f57"),
    voice!("alba", 4_163_992, "11554cbe9f3d3a3e10722932df9952bb44928e534f7af3200524659166b5627a"),
    voice!("fantine", 4_295_064, "8d696e34736e9405659307543f510433a82482bfe81cca11a4f55b4f2427b791"),
    voice!("eponine", 4_622_744, "dd41dac481a1a698a932decb3b809634cd8fba3f6446c30436e9d0eefc0a7145"),
    voice!("azelma", 4_786_584, "5e9c5834a22bb9ac7f87e57115a7490c7ddb52fdeb38b69613e63d950a2e3892"),
    voice!("caro_davy", 3_377_560, "8af057128e10c559e34a0f7f0b3c30daa31ecc8b2b84613b0416356b4af920d0"),
];

fn folder() -> PathBuf { crate::platform::app_data_dir().join("voice") }
pub fn here(dir: &Path, p: &Piece) -> bool { std::fs::metadata(dir.join(p.name)).is_ok_and(|m| m.len() == p.size) }
fn known(voice: &str) -> Result<&'static Piece, String> { VOICES.iter().find(|p| p.name.strip_suffix(".voice") == Some(voice)).ok_or_else(|| "Isle does not know that voice".into()) }
fn hex(b: &[u8]) -> String { b.iter().map(|x| format!("{x:02x}")).collect() }

#[derive(Serialize)]
pub struct State { ready: bool, have: Vec<&'static str>, bytes: u64 }
#[tauri::command]
pub async fn natural_state() -> State {
    let d = folder();
    let have: Vec<&'static Piece> = VOICES.iter().filter(|p| here(&d, p)).collect();
    let ready = BASE.iter().all(|p| here(&d, p));
    State { ready: ready && !have.is_empty(), bytes: BASE.iter().filter(|p| here(&d, p)).chain(have.iter().copied()).map(|p| p.size).sum(), have: have.iter().filter_map(|p| p.name.strip_suffix(".voice")).collect() }
}

/// One download at a time, and a way to end it.
static BUSY: AtomicBool = AtomicBool::new(false);
static STOP: AtomicBool = AtomicBool::new(false);

/// Fetches what is missing for a voice. `on` hears how far it is, from 0 to 1.
#[tauri::command]
pub async fn natural_get(voice: String, on: Channel<f64>) -> Result<(), String> {
    let v = known(&voice)?;
    if BUSY.swap(true, SeqCst) { return Err("A voice is already being downloaded".into()); }
    STOP.store(false, SeqCst);
    let r = tauri::async_runtime::spawn_blocking(move || get(&folder(), FROM, v, &mut |x| { let _ = on.send(x); })).await.map_err(|e| e.to_string());
    BUSY.store(false, SeqCst);
    r?
}
#[tauri::command]
pub fn natural_get_stop() { STOP.store(true, SeqCst); }

fn get(dir: &Path, from: &str, voice: &Piece, on: &mut dyn FnMut(f64)) -> Result<(), String> {
    std::fs::create_dir_all(dir).map_err(|_| "Isle could not make a folder for the voice")?;
    let need: Vec<&Piece> = BASE.iter().chain([voice]).filter(|p| !here(dir, p)).collect();
    let all = need.iter().map(|p| p.size).sum::<u64>().max(1);
    let mut done = 0;
    for p in need { fetch(dir, from, p, &STOP, &mut |n| on((done + n) as f64 / all as f64))?; done += p.size; }
    Ok(())
}
/// Into a file with another name first: only what is complete and the very file that was expected gets its real name.
pub fn fetch(dir: &Path, from: &str, p: &Piece, stop: &AtomicBool, on: &mut dyn FnMut(u64)) -> Result<(), String> {
    let part = dir.join(format!("{}.part", p.name));
    let _ = std::fs::remove_file(&part);
    let mut c = tools::command(Path::new("curl"), dir);
    c.args(["-sfL", "--connect-timeout", "15", "--speed-limit", "1000", "--speed-time", "30", "--retry", "2", "--proto", "=https", "--proto-redir", "=https", "--max-filesize", &(p.size + 1).to_string()]);
    if let Some((a, b)) = p.part { c.args(["--range", &format!("{a}-{b}")]); }
    c.args(["-o", &format!("{}.part", p.name), &format!("{from}/{}", p.path)]);
    let (me, stdin, _out) = tools::spawn(c, false).map_err(|_| "Isle needs curl, and it is missing on this computer")?;
    drop(stdin);
    while me.0.alive() {
        std::thread::sleep(Duration::from_millis(150));
        if stop.load(SeqCst) { me.0.kill(); let _ = std::fs::remove_file(&part); return Err("Stopped".into()); }
        on(std::fs::metadata(&part).map_or(0, |m| m.len().min(p.size)));
    }
    let bad = |s: &str| { let _ = std::fs::remove_file(&part); Err(s.to_string()) };
    match me.0.code() {
        Some(0) => {}
        Some(23) => return bad("There is not enough space on this computer for it"),
        Some(5..=7) => return bad("Could not reach the download. Are you online?"),
        _ => return bad("The download broke off. Try again"),
    }
    let (size, sha) = print_of(&part).map_err(|_| "The download could not be read")?;
    if size != p.size || sha != p.sha { return bad("What arrived is not what Isle expected, so it was thrown away"); }
    std::fs::rename(&part, dir.join(p.name)).map_err(|_| "It could not be saved".into())
}

/// Size and SHA-256 of a file, read bit by bit: some are bigger than what should be in memory at once.
fn print_of(f: &Path) -> std::io::Result<(u64, String)> {
    let (mut f, mut d, mut b, mut n) = (std::fs::File::open(f)?, ring::digest::Context::new(&ring::digest::SHA256), vec![0; 1 << 20], 0);
    loop { let k = std::io::Read::read(&mut f, &mut b)?; if k == 0 { return Ok((n, hex(d.finish().as_ref()))); } d.update(&b[..k]); n += k as u64; }
}

/// Takes only Isle's own files away, so nothing else in there can be lost.
#[tauri::command]
pub async fn natural_remove() -> Result<(), String> {
    TURN.fetch_add(1, SeqCst);
    *lock(&LOADED) = None;
    let d = folder();
    for p in BASE.iter().chain(&VOICES) { let f = d.join(p.name); if f.exists() { std::fs::remove_file(f).map_err(|_| "Isle could not remove the voice")?; } }
    let _ = std::fs::remove_dir(d);
    Ok(())
}

// ---- speaking

struct Loaded { model: Arc<Model>, voice: Arc<Voice>, name: String, used: Instant }
static LOADED: Mutex<Option<Loaded>> = Mutex::new(None);
/// Goes up with everything new to say, and with every stop: whoever speaks under an older number falls silent.
static TURN: AtomicU64 = AtomicU64::new(0);
/// It weighs about 75 MB, so it leaves when nothing has been said for a while.
const IDLE: Duration = Duration::from_secs(120);

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> { m.lock().unwrap_or_else(|e| e.into_inner()) }

fn open(dir: &Path) -> Result<Model, String> {
    let read = |n: &str| std::fs::read(dir.join(n)).map_err(|_| "The voice is not on this computer yet".to_string());
    let w = Weights::new(vec![(0, read("model.head")?), (TAIL as usize, read("model.tail")?)])?;
    Model::new(&w, &String::from_utf8_lossy(&read("words.json")?))
}
fn load(dir: &Path, name: &str) -> Result<(Arc<Model>, Arc<Voice>), String> {
    let p = known(name)?;
    let mut l = lock(&LOADED);
    if let Some(x) = l.as_mut().filter(|x| x.name == name) { x.used = Instant::now(); return Ok((x.model.clone(), x.voice.clone())); }
    let (model, fresh) = match l.as_ref() { Some(x) => (x.model.clone(), false), None => (Arc::new(open(dir)?), true) };
    let voice = Arc::new(model.voice(&std::fs::read(dir.join(p.name)).map_err(|_| "That voice is not on this computer yet")?)?);
    *l = Some(Loaded { model: model.clone(), voice: voice.clone(), name: name.into(), used: Instant::now() });
    drop(l);
    if fresh { std::thread::spawn(leave); }
    Ok((model, voice))
}
/// Waits until it has not been used for a while; ends with it.
fn leave() {
    loop {
        let wait = { let mut l = lock(&LOADED); match l.as_ref().map(|x| x.used.elapsed()) { None => return, Some(t) if t >= IDLE => { *l = None; return; } Some(t) => IDLE - t } };
        std::thread::sleep(wait + Duration::from_millis(50));
    }
}

/// Speaks: sends the sound in pieces (16 bit, one channel, 24000 a second) as fast as it is made, and returns after the last.
#[tauri::command]
pub async fn natural_say(text: String, voice: String, on: Channel<InvokeResponseBody>) -> Result<(), String> {
    let turn = TURN.fetch_add(1, SeqCst) + 1;
    tauri::async_runtime::spawn_blocking(move || {
        let (m, v) = load(&folder(), &voice)?;
        let seed = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(1, |d| d.as_nanos() as u64);
        let text: String = text.chars().take(1500).collect();
        m.speak(&v, &text, seed, &mut |s| {
            let mut b = Vec::with_capacity(s.len() * 2);
            for x in s { let _ = b.write_all(&((x.clamp(-1.0, 1.0) * 32767.0) as i16).to_le_bytes()); }
            TURN.load(SeqCst) == turn && on.send(InvokeResponseBody::Raw(b)).is_ok()
        });
        if let Some(l) = lock(&LOADED).as_mut() { l.used = Instant::now(); }
        Ok(())
    }).await.map_err(|e| e.to_string())?
}
#[tauri::command]
pub fn natural_stop() { TURN.fetch_add(1, SeqCst); }

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_known_voices() { assert!(known("anna").is_ok() && known("cosette").is_err() && known("../x").is_err() && known("").is_err()); }
    /// Downloads 0.3 MB: `cargo test --lib natural::tests::live -- --ignored`
    #[test]
    #[ignore]
    fn live_download() {
        let d = std::env::temp_dir().join(format!("isle-voice-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        let mut last = 0;
        for p in &BASE[..2] { fetch(&d, FROM, p, &STOP, &mut |n| last = n).unwrap(); assert!(here(&d, p)); }
        let wrong = Piece { sha: "00", ..BASE[1] };
        assert!(fetch(&d, FROM, &wrong, &STOP, &mut |_| {}).unwrap_err().contains("not what Isle expected"));
        assert!(!d.join("model.tail.part").exists());
        std::fs::remove_dir_all(&d).unwrap();
    }
}
