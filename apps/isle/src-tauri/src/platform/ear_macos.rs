//! The better ear on macOS: keeps the model of ear_macos.swift ready while it is needed, and the sound of a session until
//! it has been heard. Nothing of that is ever written anywhere.
use std::ffi::{c_char, c_void, CStr, CString};
use std::sync::atomic::{AtomicBool, Ordering::SeqCst};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

unsafe extern "C" {
    fn isle_ear_open(dir: *const c_char) -> *mut c_void;
    fn isle_ear_hear(e: *mut c_void, p: *const f32, n: isize, rate: f64, to: *mut c_void, say: extern "C" fn(*mut c_void, *const c_char)) -> bool;
    fn isle_ear_drop(e: *mut c_void);
}
struct Model(*mut c_void);
unsafe impl Send for Model {}
impl Drop for Model { fn drop(&mut self) { unsafe { isle_ear_drop(self.0) } } }

struct Loaded { model: Model, used: Instant }
static LOADED: Mutex<Option<Loaded>> = Mutex::new(None);
/// It is loaded. Asked without waiting for whoever is loading or listening.
static UP: AtomicBool = AtomicBool::new(false);
/// It leaves when nobody has spoken for a while. Loading it again takes half a second, while the person is still talking.
const IDLE: Duration = Duration::from_secs(300);
fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> { m.lock().unwrap_or_else(|e| e.into_inner()) }

/// The model runs on Apple's own chips, from macOS 14.
pub fn can() -> bool {
    static OLD: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    cfg!(target_arch = "aarch64") && !*OLD.get_or_init(|| super::run("/usr/bin/sw_vers", &["-productVersion"]).and_then(|v| v.split('.').next()?.parse::<u32>().ok()).is_none_or(|v| v < 14))
}
/// The languages it learned.
pub fn speaks(locale: &str) -> bool {
    let l = locale.split(['-', '_']).next().unwrap_or("").to_lowercase();
    ["bg", "hr", "cs", "da", "nl", "en", "et", "fi", "fr", "de", "el", "hu", "it", "lv", "lt", "mt", "pl", "pt", "ro", "sk", "sl", "es", "sv", "ru", "uk"].contains(&l.as_str())
}
/// Has it ready. Waits until it is.
pub fn warm() -> bool {
    if !can() || !crate::ear::whole() { return false; }
    let mut l = lock(&LOADED);
    if let Some(x) = l.as_mut() { x.used = Instant::now(); return true; }
    let Ok(d) = CString::new(crate::ear::folder().to_string_lossy().as_bytes()) else { return false };
    let m = unsafe { isle_ear_open(d.as_ptr()) };
    if m.is_null() { return false; }
    *l = Some(Loaded { model: Model(m), used: Instant::now() });
    UP.store(true, SeqCst);
    drop(l);
    std::thread::spawn(|| loop {
        let wait = { let mut l = lock(&LOADED); match l.as_ref().map(|x| x.used.elapsed()) { None => return, Some(t) if t >= IDLE => { UP.store(false, SeqCst); *l = None; return; } Some(t) => IDLE - t } };
        std::thread::sleep(wait + Duration::from_millis(50));
    });
    true
}
pub fn leave() { UP.store(false, SeqCst); *lock(&LOADED) = None; }
pub fn awake() -> bool { UP.load(SeqCst) }

extern "C" fn put(to: *mut c_void, words: *const c_char) { unsafe { *(to as *mut String) = CStr::from_ptr(words).to_string_lossy().trim().to_string() } }
/// The words in this sound, or None when it could not listen.
pub fn hear(x: &[f32], rate: f64) -> Option<String> {
    let mut l = lock(&LOADED);
    let m = l.as_mut()?;
    let mut out = String::new();
    let ok = unsafe { isle_ear_hear(m.model.0, x.as_ptr(), x.len() as isize, rate, &mut out as *mut String as *mut c_void, put) };
    m.used = Instant::now();
    ok.then_some(out)
}

// ---- the sound of one session ---------------------------------------------------------------------------------------

/// A step for judging how loud it is, in seconds.
const STEP: f64 = 0.03;
/// So much quiet after words is a pause: what has been said so far can be heard as a whole.
pub const PAUSE: f64 = 0.55;
/// So much quiet, and the last word is whole.
pub const HUSH: f64 = 0.18;

/// What has come in and is not finished yet, with how loud it was. Pure bookkeeping, tested without a microphone.
#[derive(Default)]
pub struct Take {
    pub rate: f64,
    sound: Vec<f32>,
    loud: Vec<f32>,
    /// The loudness of the room.
    room: f32,
    /// Words of what has already been let go of.
    done: Vec<String>,
    /// Steps with a voice in them since the last look, and the step after the last of them.
    fresh: usize,
    last: usize,
    /// Somebody spoke at some point.
    pub voiced: bool,
    /// What was made of the first so many samples the last time it was listened to.
    pub now: (usize, String),
    /// Steps with a voice in them since the last glance, and whether that glance came after the voice had stopped.
    lately: usize,
    calm: bool,
    /// What the glance before made of it: words that come out the same twice will stay.
    before: String,
}
impl Take {
    pub fn new(rate: f64) -> Take { Take { rate, room: -60.0, ..Take::default() } }
    fn step(&self) -> usize { (self.rate * STEP) as usize }
    pub fn push(&mut self, x: &[f32]) {
        self.sound.extend_from_slice(x);
        let n = self.step().max(1);
        while (self.loud.len() + 1) * n <= self.sound.len() {
            let s = &self.sound[self.loud.len() * n..(self.loud.len() + 1) * n];
            let db = 10.0 * (s.iter().map(|v| v * v).sum::<f32>() / n as f32 + 1e-10).log10();
            // The quiet of the room is learnt as it goes: down soon, up slowly.
            self.room += (db - self.room) * if db < self.room { 0.3 } else { 0.004 };
            self.loud.push(db);
            // A click of the key is loud too, but short.
            if db > (self.room + 9.0).max(-58.0) { self.fresh += 1; self.lately += 1; self.calm = false; self.last = self.loud.len(); }
        }
    }
    /// Seconds since somebody last spoke.
    pub fn quiet(&self) -> f64 { (self.loud.len() - self.last) as f64 * STEP }
    pub fn long(&self) -> f64 { self.sound.len() as f64 / self.rate.max(1.0) }
    /// Somebody said something that has not been listened to yet.
    pub fn news(&self) -> bool { self.fresh >= 5 }
    pub fn seen(&mut self) { self.voiced |= self.news(); self.fresh = 0; }
    /// Is a glance worth it: a few more syllables, or the voice has just stopped and its last word is whole now.
    pub fn stirs(&self) -> bool { !self.calm && (self.voiced || self.news()) && (self.lately >= 4 || self.quiet() >= HUSH) }
    /// Begins one. True when nobody is speaking any more, so what it hears is everything.
    pub fn glance(&mut self) -> bool { self.voiced |= self.news(); self.lately = 0; self.calm = self.quiet() >= HUSH; self.calm }
    /// All that was said has been heard already, by a glance into the quiet after it.
    pub fn heard_all(&self) -> bool { self.calm && self.now.0 > 0 }
    /// A new version of the words still open. Gives how many of them have come out the same twice, the newest never.
    pub fn agree(&mut self, words: &str) -> String {
        let bare = |w: &str| w.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_lowercase).collect::<String>();
        let all: Vec<&str> = words.split_whitespace().collect();
        let n = all.iter().zip(self.before.split_whitespace()).take_while(|(a, b)| bare(a) == bare(b)).count().min(all.len().saturating_sub(1));
        let sure = all[..n].join(" ");
        self.before = words.into();
        sure
    }
    /// What is left has to be listened to again: it was heard together with what has just been let go of.
    pub fn touch(&mut self) { if self.last > 0 { self.fresh = self.fresh.max(5); } }
    /// Another device, with nothing of the earlier one left.
    pub fn renew(&mut self, rate: f64) { self.rate = rate; self.sound.clear(); self.loud.clear(); (self.fresh, self.last, self.lately) = (0, 0, 0); self.calm = false; self.before.clear(); }
    pub fn sound(&self) -> &[f32] { &self.sound }
    /// Where to cut something long: the quietest place between 9 seconds and the last half.
    pub fn seam(&self) -> usize {
        let (from, to) = ((9.0 / STEP) as usize, self.loud.len().saturating_sub((0.5 / STEP) as usize));
        if to <= from + 6 { return self.sound.len(); }
        let at = (from + 3..to - 3).min_by(|&a, &b| { let s = |i: usize| self.loud[i - 3..i + 3].iter().sum::<f32>(); s(a).total_cmp(&s(b)) }).unwrap_or(to);
        at * self.step()
    }
    /// The first `n` samples have been turned into `words` for good.
    pub fn settle(&mut self, n: usize, words: &str) {
        if !words.is_empty() { self.done.push(words.into()); }
        let k = n / self.step().max(1);
        self.sound.drain(..n.min(self.sound.len()));
        self.loud.drain(..k.min(self.loud.len()));
        self.last = self.last.saturating_sub(k);
        self.now = Default::default();
        self.before.clear();
    }
    /// Everything so far, with `now` for what is still open.
    pub fn text(&self, now: &str) -> String { self.done.iter().map(String::as_str).chain([now]).filter(|t| !t.is_empty()).collect::<Vec<_>>().join(" ") }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn tone(t: &mut Take, secs: f64, loud: f32) { let n = (t.rate * secs) as usize; let x: Vec<f32> = (0..n).map(|i| (i as f32 * 0.07).sin() * loud).collect(); for c in x.chunks(480) { t.push(c); } }
    #[test]
    fn knows_a_pause_from_a_voice() {
        let mut t = Take::new(16000.0);
        tone(&mut t, 0.5, 0.001); assert!(!t.news());
        tone(&mut t, 1.0, 0.1); assert!(t.news() && t.quiet() < 0.1);
        tone(&mut t, 0.7, 0.001); assert!(t.quiet() >= PAUSE);
        t.seen(); tone(&mut t, 1.0, 0.001); assert!(!t.news());
    }
    #[test]
    fn a_steady_fan_becomes_the_room() {
        let mut t = Take::new(16000.0);
        tone(&mut t, 20.0, 0.01); t.seen(); tone(&mut t, 1.0, 0.01); assert!(!t.news());
        tone(&mut t, 0.5, 0.1); assert!(t.news());
    }
    #[test]
    fn long_speech_is_cut_where_it_is_quiet_and_nothing_is_lost() {
        let mut t = Take::new(16000.0);
        tone(&mut t, 11.0, 0.1); tone(&mut t, 0.3, 0.001); tone(&mut t, 3.0, 0.1);
        let (all, at) = (t.sound().len(), t.seam());
        assert!((11.0..11.4).contains(&(at as f64 / 16000.0)), "{}", at as f64 / 16000.0);
        t.settle(at, "one"); assert_eq!(t.sound().len(), all - at);
        assert_eq!(t.text("two"), "one two"); assert_eq!(t.text(""), "one");
    }
    #[test]
    fn a_glance_while_they_speak_and_one_when_they_stop() {
        let mut t = Take::new(16000.0);
        tone(&mut t, 0.5, 0.001); assert!(!t.stirs());
        tone(&mut t, 0.4, 0.1); assert!(t.stirs() && !t.glance() && !t.stirs() && !t.heard_all());
        tone(&mut t, 0.06, 0.1); assert!(!t.stirs(), "a syllable is not worth it yet"); assert!(!t.glance());
        tone(&mut t, 0.25, 0.001); assert!(t.stirs() && t.glance()); t.now = (1, "one".into());
        assert!(t.heard_all() && !t.stirs() && t.news(), "the pause still gets its own look");
        tone(&mut t, 0.1, 0.1); assert!(!t.heard_all(), "they went on");
    }
    #[test]
    fn words_that_came_out_the_same_twice_stay() {
        let mut t = Take::new(16000.0);
        assert_eq!(t.agree("Open"), ""); assert_eq!(t.agree("Open the no."), "Open"); assert_eq!(t.agree("Open the notes app"), "Open the"); assert_eq!(t.agree("Open the notes app"), "Open the notes");
        t.settle(0, "x"); assert_eq!(t.agree("Open the notes"), "", "a new stretch begins from nothing");
    }
    #[test]
    fn languages() { assert!(speaks("en-IN") && speaks("de") && speaks("PT-br") && !speaks("hi-IN") && !speaks("ja") && !speaks("")); }
    /// Needs the model: `ISLE_EAR_WAV=x.wav cargo test --lib ear_macos::tests::live -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn live() {
        assert!(warm());
        let b = std::fs::read(std::env::var("ISLE_EAR_WAV").unwrap()).unwrap(); // 16 bit, one channel, 32000
        let x: Vec<f32> = b[44..].chunks_exact(2).map(|c| i16::from_le_bytes([c[0], c[1]]) as f32 / 32768.0).collect();
        let t = Instant::now(); println!("{:?} {:?}", hear(&x, 32000.0), t.elapsed());
    }
}
