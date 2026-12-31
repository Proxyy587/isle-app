//! Speech on macOS: the system recogniser, streamed, and the system voice.
//!
//! Two recognisers can listen: the newer one of macOS 26 (`Hear`, in native_macos.swift) whenever it speaks the language,
//! and the earlier one otherwise. One session at a time. The microphone opens first and what it hears waits for the
//! recogniser, so the first word is never clipped. Sound is recognised on this Mac
//! whenever the language allows it and is never written anywhere. After a session the engine is gone (no orange dot),
//! and nothing runs until the next one. The Speech and AVFoundation frameworks are loaded on first use, not at launch.
use super::ear_macos::{self as ear, Take};
use super::voice_types::*;
pub use ear::{can as ear_can, leave as ear_leave, warm as ear_warm};
use block2::RcBlock;
use objc2::rc::{autoreleasepool, Allocated, Retained};
use objc2::runtime::{AnyClass, AnyObject, Bool, Sel};
use objc2::{msg_send, sel};
use std::ffi::{c_char, c_void, CStr, CString};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Condvar, Mutex, MutexGuard, Once};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

const NO_PARTS: &str = "Speech is not available on this Mac";
const NO_MIC: &str = "Isle could not hear a microphone. Check that one is connected";
const SPEECH_DENIED: &str = "Isle is not allowed to turn speech into text. Allow it in System Settings > Privacy & Security > Speech Recognition";
const MIC_DENIED: &str = "Isle is not allowed to use the microphone. Allow it in System Settings > Privacy & Security > Microphone";
const DICTATION_OFF: &str = "Turn on Dictation in System Settings > Keyboard, then try again";

/// After the key is released: a last bit of sound, then the longest wait for the recogniser's final words.
const TAIL: Duration = Duration::from_millis(70);
const LAST_WAIT: Duration = Duration::from_millis(680);
/// With the better ear: people let go of the key while the last word is still in the air, so it listens until they are
/// quiet, this long at least and at most. What that takes, the ear wins back.
const RING: (Duration, Duration) = (Duration::from_millis(60), Duration::from_millis(420));
/// Nobody talks to a notch this long: closes a microphone that was forgotten open.
const LONGEST: Duration = Duration::from_secs(600);

// ---- small Objective-C helpers ------------------------------------------------------------------------------------

/// A retained object that may cross threads. Every class used here is documented or known to allow it.
struct Obj(Retained<AnyObject>);
unsafe impl Send for Obj {}
unsafe impl Sync for Obj {}

extern "C" {
    fn dlopen(path: *const c_char, mode: i32) -> *mut c_void;
}

fn class(name: &CStr) -> Result<&'static AnyClass, String> {
    static LOAD: Once = Once::new();
    LOAD.call_once(|| unsafe {
        for f in [c"/System/Library/Frameworks/AVFoundation.framework/AVFoundation", c"/System/Library/Frameworks/Speech.framework/Speech"] {
            dlopen(f.as_ptr(), 1); // RTLD_LAZY
        }
    });
    AnyClass::get(name).ok_or_else(|| NO_PARTS.to_string())
}

fn ns(s: &str) -> Retained<AnyObject> {
    let c = CString::new(s.replace('\0', "")).unwrap_or_default();
    unsafe { msg_send![AnyClass::get(c"NSString").expect("Foundation"), stringWithUTF8String: c.as_ptr()] }
}

unsafe fn text(s: *mut AnyObject) -> String {
    if s.is_null() {
        return String::new();
    }
    let p: *const c_char = msg_send![s, UTF8String];
    if p.is_null() { String::new() } else { CStr::from_ptr(p).to_string_lossy().into_owned() }
}

unsafe fn new(name: &CStr) -> Result<Retained<AnyObject>, String> {
    let o: Option<Retained<AnyObject>> = msg_send![class(name)?, new];
    o.ok_or_else(|| NO_PARTS.into())
}

/// Sends one message and turns an Objective-C exception into an error. The release build aborts when an exception
/// passes through a Rust frame, so the closure based `objc2::exception::catch` cannot help there: this jumps from the
/// `@try` helper straight into `objc_msgSend`, with no Rust frame in between. Pointer-sized arguments only.
unsafe fn guarded(target: &AnyObject, sel: Sel, args: [usize; 4]) -> Result<(), String> {
    #[repr(C)]
    struct Call(*const AnyObject, Sel, [usize; 4]);
    #[cfg(target_arch = "aarch64")]
    #[unsafe(naked)]
    extern "C-unwind" fn relay(_call: *mut c_void) {
        core::arch::naked_asm!("ldp x1, x2, [x0, #8]", "ldp x3, x4, [x0, #24]", "ldr x5, [x0, #40]", "ldr x0, [x0]", "b {send}", send = sym objc2::ffi::objc_msgSend)
    }
    #[cfg(target_arch = "x86_64")]
    #[unsafe(naked)]
    extern "C-unwind" fn relay(_call: *mut c_void) {
        core::arch::naked_asm!("mov rsi, [rdi + 8]", "mov rdx, [rdi + 16]", "mov rcx, [rdi + 24]", "mov r8, [rdi + 32]", "mov r9, [rdi + 40]", "mov rdi, [rdi]", "jmp {send}", send = sym objc2::ffi::objc_msgSend)
    }
    let mut call = Call(target, sel, args);
    let mut thrown: *mut c_void = std::ptr::null_mut();
    if objc2_exception_helper::try_catch(relay, &mut call as *mut Call as *mut c_void, &mut thrown) == 0 {
        return Ok(());
    }
    let why: Option<Retained<AnyObject>> = Retained::from_raw(thrown.cast());
    Err(why.map_or(String::new(), |e| {
        let reason: *mut AnyObject = msg_send![&*e, description];
        text(reason)
    }))
}

// ---- what was heard -----------------------------------------------------------------------------------------------

/// Joins what the recogniser says into one growing text. After a pause the on-device recogniser starts again with an
/// empty text, which would lose everything said before it, so a restart is noticed and the earlier part is kept.
#[derive(Default)]
struct Words {
    done: String,
    now: String,
    /// The recogniser marked `now` as a finished stretch: a restart is likely next.
    sealed: bool,
}

impl Words {
    fn bare(s: &str) -> Vec<String> {
        s.split_whitespace().map(|w| w.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_lowercase).collect::<String>()).filter(|w| !w.is_empty()).collect()
    }

    fn hear(&mut self, heard: &str, sealed: bool) {
        let heard = heard.trim();
        if heard.is_empty() {
            return;
        }
        let (old, new) = (Self::bare(&self.now), Self::bare(heard));
        let same_start = old.iter().zip(&new).take(3).filter(|(a, b)| a == b).count() >= old.len().min(new.len()).min(3).div_ceil(2);
        let restarted = if self.sealed { new.len() < old.len() || !same_start } else { old.len() >= 4 && new.len() * 3 <= old.len() && old.first() != new.first() };
        if restarted && !old.is_empty() {
            self.keep();
        }
        // The last result sometimes brings the whole text back: do not say it twice.
        let before = Self::bare(&self.done);
        if before.len() >= 2 && new.len() >= before.len() && new[..before.len()] == before[..] {
            self.done.clear();
        }
        self.now = heard.into();
        self.sealed = sealed;
    }

    /// `now` is final: what comes next is added after it.
    fn keep(&mut self) {
        self.done = self.all();
        self.now.clear();
        self.sealed = false;
    }

    fn all(&self) -> String {
        // Chinese and Japanese do not put spaces between sentences.
        let wide = |c: char| matches!(c as u32, 0x3000..=0x9fff | 0xff00..=0xffef);
        let gap = if self.done.is_empty() || self.now.is_empty() || self.done.chars().last().is_some_and(wide) { "" } else { " " };
        format!("{}{gap}{}", self.done, self.now)
    }
}

/// Loudness to a lively 0..1: quiet room near 0, normal speech in the upper half. Quick up, slower down.
#[derive(Default)]
struct Meter {
    level: f32,
}

impl Meter {
    fn hear(&mut self, samples: &[f32]) -> f32 {
        let rms = (samples.iter().map(|v| v * v).sum::<f32>() / samples.len().max(1) as f32).sqrt();
        let to = ((20.0 * (rms + 1e-7).log10() + 54.0) / 38.0).clamp(0.0, 1.0);
        self.level += (to - self.level) * if to > self.level { 0.75 } else { 0.3 };
        self.level
    }
}

// ---- the session --------------------------------------------------------------------------------------------------

type Emit = Arc<dyn Fn(SpeechEvent) + Send + Sync>;

// ---- the newer engine (macOS 26), in native_macos.swift -----------------------------------------------------------

unsafe extern "C" {
    fn isle_hear_ready(lang: *const c_char) -> i32;
    fn isle_hear_start(id: u64, lang: *const c_char, names: *const c_char, rate: f64, say: extern "C" fn(u64, i32, *const c_char)) -> *mut c_void;
    fn isle_hear_feed(h: *mut c_void, samples: *const f32, n: isize);
    fn isle_hear_finish(h: *mut c_void);
    fn isle_hear_drop(h: *mut c_void);
}

/// One run of the newer engine. It hears far better than the earlier one, needs no permission of its own beside the
/// microphone, and gives its last words about 50 ms after the sound ends.
struct Hear(*mut c_void);
unsafe impl Send for Hear {}
impl Hear {
    fn start(id: u64, lang: &str, names: &[String], rate: f64) -> Option<Hear> {
        let (lang, names) = (CString::new(lang).ok()?, CString::new(names.iter().map(|n| n.replace(['\n', '\0'], " ")).collect::<Vec<_>>().join("\n")).ok()?);
        let h = unsafe { isle_hear_start(id, lang.as_ptr(), names.as_ptr(), rate, sharp_said) };
        (!h.is_null()).then_some(Hear(h))
    }
}
impl Drop for Hear {
    fn drop(&mut self) { unsafe { isle_hear_drop(self.0) } }
}

/// Set when the newer engine failed once: until Isle starts again the earlier one is used.
static DULL: AtomicBool = AtomicBool::new(false);

/// The locale the newer engine would use for `lang`, when it can start right now.
fn sharp(lang: &str) -> Option<String> {
    static KNOWN: Mutex<Vec<String>> = Mutex::new(Vec::new());
    if DULL.load(Ordering::Relaxed) { return None; }
    let l = locales(lang, &system_locale()).into_iter().next()?;
    if lock(&KNOWN).contains(&l) { return Some(l); }
    let c = CString::new(l.as_str()).ok()?;
    if unsafe { isle_hear_ready(c.as_ptr()) } != 2 { return None; } // 1: it is being downloaded for the next time
    lock(&KNOWN).push(l.clone());
    Some(l)
}

/// Legs share a session's number: the sound of an earlier device must not add to what the new one hears.
const LEGS: u64 = 64;

extern "C" fn sharp_said(tag: u64, kind: i32, words: *const c_char) {
    let words = unsafe { std::ffi::CStr::from_ptr(words) }.to_string_lossy().into_owned();
    let (id, leg) = (tag / LEGS, (tag % LEGS) as u32);
    let end: Option<Option<&str>> = {
        let mut live = lock(&LIVE);
        let Some(s) = live.as_mut().filter(|s| s.id == id && s.leg == leg) else { return };
        match kind {
            2 | 4 if s.best.is_some() || (s.ear && s.stopping) => { if kind == 2 { s.words.now = words; } s.last = true; CHANGED.notify_all(); None }
            3 => { s.other = words; None }
            5 if s.ear => None, // the ear says what is certain
            5 => { s.firm = Words { done: s.words.done.clone(), now: words, sealed: false }.all(); None }
            4 => { DULL.store(true, Ordering::Relaxed); Some(Some("macOS could not turn that into text. Try again")) }
            _ => {
                s.words.now = words;
                let all = s.words.all();
                if kind == 1 && s.eared.is_none() { s.shown = all.clone(); (s.emit)(SpeechEvent::Partial { text: all, firm: s.firm.clone(), whole: false }); }
                (kind == 2).then_some(None)
            }
        }
    };
    // From another thread: ending the session lets go of the engine, which is still inside this call.
    if let Some(e) = end { std::thread::spawn(move || finish(id, true, e)); }
}

/// Where the microphone writes. It has its own lock, so closing the engine never waits for the session's lock.
#[derive(Default)]
struct Feed {
    hear: Mutex<Option<Hear>>,
    request: Mutex<Option<Obj>>,
    /// The sound for the better ear, when that listens too.
    take: Mutex<Option<Take>>,
    /// Held while the ear is at work on it.
    ear: Mutex<()>,
    /// Levels are sent only after `Ready`.
    open: AtomicBool,
    /// Sound has arrived.
    alive: AtomicBool,
}

impl Feed {
    fn end(&self) {
        if let Some(h) = lock(&self.hear).as_ref() { unsafe { isle_hear_finish(h.0) } }
        if let Some(r) = lock(&self.request).take() {
            let _: () = unsafe { msg_send![&*r.0, endAudio] };
        }
    }
}

struct Mic {
    engine: Obj,
    input: Obj,
    watcher: Option<Obj>,
    /// The sound of this computer is taken out.
    clean: bool,
}

impl Mic {
    /// Lets go of the microphone. Never called with a lock held: the engine waits for its last callback.
    fn close(self) {
        autoreleasepool(|_| unsafe {
            if let (Some(w), Ok(c)) = (&self.watcher, class(c"NSNotificationCenter")) {
                let center: Option<Retained<AnyObject>> = msg_send![c, defaultCenter];
                if let Some(center) = center {
                    let _: () = msg_send![&*center, removeObserver: &*w.0];
                }
            }
            let _ = guarded(&self.input.0, sel!(removeTapOnBus:), [0; 4]);
            let _ = guarded(&self.engine.0, sel!(stop), [0; 4]);
            drop(self);
        })
    }
}

struct Session {
    id: u64,
    emit: Emit,
    vocab: Vec<String>,
    /// Isle goes on speaking while this listens.
    over: bool,
    feed: Arc<Feed>,
    mic: Option<Mic>,
    /// The microphone was opened, or could not be: `stop` need not wait for it any more.
    settled: bool,
    recogniser: Option<Obj>,
    on_device: bool,
    task: Option<Obj>,
    /// Long dictation is several recognition tasks in a row. Callbacks of an earlier one are ignored.
    leg: u32,
    leg_from: Instant,
    short_legs: u32,
    reopened: u32,
    words: Words,
    /// What the second engine made of the same sound.
    other: String,
    /// The part of the words so far that the careful engine has already heard.
    firm: String,
    shown: String,
    stopping: bool,
    /// The locale of the newer engine, or None when the earlier one listens.
    sharp: Option<String>,
    /// The better ear listens too: its words count, those of the system are shown until it has some.
    ear: bool,
    /// When it last had words.
    eared: Option<Instant>,
    best: Option<String>,
    /// The system's engine has said its last word.
    last: bool,
}

static LIVE: Mutex<Option<Session>> = Mutex::new(None);
/// The live session's id, or 0. Read by the audio callback, which must not wait for `LIVE`.
static ID: AtomicU64 = AtomicU64::new(0);
static NEXT: AtomicU64 = AtomicU64::new(1);
static CHANGED: Condvar = Condvar::new();

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

/// Ends session `id` (0: whichever is live). With `say`, its one `Final` is sent. The microphone is closed either way.
fn finish(id: u64, say: bool, error: Option<&str>) {
    let gone = {
        let mut live = lock(&LIVE);
        if !live.as_ref().is_some_and(|s| id == 0 || s.id == id) {
            return;
        }
        ID.store(0, Ordering::SeqCst);
        let s = live.take();
        if let (true, Some(s)) = (say, &s) {
            if let Some(e) = error {
                (s.emit)(SpeechEvent::Error { text: e.into() });
            }
            (s.emit)(match &s.best {
                Some(b) => SpeechEvent::Final { text: b.clone(), other: s.words.all() },
                None => SpeechEvent::Final { text: s.words.all(), other: s.other.clone() },
            });
        }
        CHANGED.notify_all();
        s
    };
    let Some(mut s) = gone else { return };
    autoreleasepool(|_| {
        s.feed.end();
        if let Some(m) = s.mic.take() {
            m.close();
        }
        let hear = lock(&s.feed.hear).take();
        drop(hear);
        if let Some(t) = &s.task {
            let _: () = unsafe { msg_send![&*t.0, cancel] };
        }
        drop(s);
    });
}

/// One callback of the recogniser. Pure bookkeeping, so it is tested without a microphone.
fn heard(id: u64, leg: u32, said: Option<(String, bool, bool)>, error: Option<(String, i64)>) {
    let end: Option<Option<&str>> = {
        let mut live = lock(&LIVE);
        let Some(s) = live.as_mut().filter(|s| s.id == id && s.leg == leg) else { return };
        let mut last = error.is_some();
        if let Some((text, sealed, is_final)) = said {
            s.words.hear(&text, sealed);
            last |= is_final;
            let all = s.words.all();
            if all != s.shown && !(is_final && s.stopping) {
                s.shown = all.clone();
                (s.emit)(SpeechEvent::Partial { text: all, firm: String::new(), whole: false });
            }
        }
        if !last {
            return;
        }
        s.words.keep();
        if s.stopping && s.ear {
            s.last = true;
            CHANGED.notify_all();
            None
        } else if s.stopping {
            Some(None)
        } else {
            // The recogniser stopped by itself (silence, or its own time limit) while the person still holds the key.
            s.short_legs = if s.leg_from.elapsed() < Duration::from_millis(700) { s.short_legs + 1 } else { 0 };
            match error.as_ref().and_then(|(d, c)| plain(d, *c)) {
                Some(why) => Some(Some(why)),
                None if s.short_legs > 3 => Some(Some("macOS could not turn that into text. Try again")),
                None => {
                    next_leg(s);
                    None
                }
            }
        }
    };
    if let Some(error) = end {
        finish(id, true, error);
    }
}

/// What a recogniser error means for the person, or None when it only means silence.
fn plain(domain: &str, code: i64) -> Option<&'static str> {
    match (domain, code) {
        ("kAFAssistantErrorDomain", 203 | 216 | 1110) | ("kLSRErrorDomain", 301) => None,
        ("kLSRErrorDomain", 201) => Some(DICTATION_OFF),
        ("kAFAssistantErrorDomain", 1700) => Some(SPEECH_DENIED),
        ("kLSRErrorDomain", 102) | ("kAFAssistantErrorDomain", 1101 | 1107) => Some("macOS has not finished downloading speech for this language. Turn on Dictation in System Settings > Keyboard, or try again soon"),
        ("NSURLErrorDomain", _) => Some("This language needs the internet to turn speech into text. Are you online?"),
        _ => Some("macOS could not turn that into text. Try again"),
    }
}

/// Puts a fresh request under the microphone and starts recognising it.
fn next_leg(s: &mut Session) {
    s.feed.end();
    if s.recogniser.is_none() {
        return;
    }
    if let Ok(r) = unsafe { new_request(&s.vocab) } {
        *lock(&s.feed.request) = Some(r);
    }
    unsafe { recognise(s) }
}

unsafe fn new_request(vocab: &[String]) -> Result<Obj, String> {
    let r = new(c"SFSpeechAudioBufferRecognitionRequest")?;
    let _: () = msg_send![&*r, setShouldReportPartialResults: true];
    let _: () = msg_send![&*r, setTaskHint: 1isize]; // dictation
    let punctuation: bool = msg_send![&*r, respondsToSelector: sel!(setAddsPunctuation:)];
    if punctuation {
        let _: () = msg_send![&*r, setAddsPunctuation: true]; // macOS 13+
    }
    let list = new(c"NSMutableArray")?;
    for w in vocab.iter().map(|w| w.trim()).filter(|w| !w.is_empty()).take(100) {
        let _: () = msg_send![&*list, addObject: &*ns(w)];
    }
    let _: () = msg_send![&*r, setContextualStrings: &*list];
    Ok(Obj(r))
}

unsafe fn recognise(s: &mut Session) {
    s.leg += 1;
    s.leg_from = Instant::now();
    let (id, leg) = (s.id, s.leg);
    let guard = lock(&s.feed.request);
    let (Some(rec), Some(req)) = (&s.recogniser, guard.as_ref()) else { return };
    let _: () = msg_send![&*req.0, setRequiresOnDeviceRecognition: s.on_device];
    let block = RcBlock::new(move |result: *mut AnyObject, error: *mut AnyObject| {
        autoreleasepool(|_| {
            let said = (!result.is_null()).then(|| {
                let best: *mut AnyObject = msg_send![result, bestTranscription];
                let words = if best.is_null() { String::new() } else { text(msg_send![best, formattedString]) };
                let knows: bool = msg_send![result, respondsToSelector: sel!(speechRecognitionMetadata)];
                let meta: *mut AnyObject = if knows { msg_send![result, speechRecognitionMetadata] } else { std::ptr::null_mut() };
                let last: bool = msg_send![result, isFinal];
                (words, !meta.is_null(), last)
            });
            let failed = (!error.is_null()).then(|| (text(msg_send![error, domain]), { let c: isize = msg_send![error, code]; c as i64 }));
            if said.is_some() || failed.is_some() {
                heard(id, leg, said, failed);
            }
        })
    });
    let task: Option<Retained<AnyObject>> = msg_send![&*rec.0, recognitionTaskWithRequest: &*req.0, resultHandler: &*block];
    drop(guard);
    s.task = task.map(Obj);
}

// ---- the microphone -----------------------------------------------------------------------------------------------

/// Sends everything `node` hears to the request, and its loudness to the page.
unsafe fn tap(id: u64, input: &AnyObject, feed: &Arc<Feed>, emit: &Emit, clean: bool) -> Result<(), String> {
    let format: Option<Retained<AnyObject>> = msg_send![input, outputFormatForBus: 0usize];
    let format = format.ok_or(NO_MIC)?;
    let rate: f64 = msg_send![&*format, sampleRate];
    let channels: u32 = msg_send![&*format, channelCount];
    if channels == 0 || rate < 1000.0 {
        return Err(NO_MIC.into());
    }
    let alloc: Allocated<AnyObject> = msg_send![class(c"AVAudioFormat")?, alloc];
    let mono: Option<Retained<AnyObject>> = msg_send![alloc, initStandardFormatWithSampleRate: rate, channels: 1u32];
    let mono = Obj(mono.ok_or(NO_MIC)?);

    // The newer engine starts here, where the rate is known. Sound that comes before it is ready waits for it.
    let run = { lock(&LIVE).as_ref().filter(|s| s.id == id).and_then(|s| s.sharp.clone().map(|l| (l, s.vocab.clone(), s.leg))) };
    if let Some((lang, vocab, leg)) = run {
        let h = Hear::start(id * LEGS + leg as u64, &lang, &vocab, rate).ok_or("macOS could not turn that into text. Try again")?;
        let old = lock(&feed.hear).replace(h);
        drop(old);
    }
    if lock(&LIVE).as_ref().is_some_and(|s| s.id == id && s.ear) { retake(feed, rate); }

    // macOS hands out 100 ms at a time whatever size is asked for. Shortening the buffer inside the callback makes it
    // come back after `step` frames with a sliding window whose newest sound is at the end; the sample time says which
    // part is new, so this stays right even on a system that ignores the request.
    let step = (rate * 0.03) as u32;
    // With the sound of the computer taken out, the first channel is the result and the others are the raw microphones.
    let channels = if clean { 1 } else { channels };
    let (feed, emit) = (feed.clone(), emit.clone());
    let since = Instant::now();
    struct Tap {
        next: i64,
        meter: Meter,
        pending: Vec<f32>,
        told: bool,
    }
    let state = Mutex::new(Tap { next: i64::MIN, meter: Meter::default(), pending: vec![], told: false });
    let each = (rate * 0.045) as usize; // about 20 levels a second
    let block = RcBlock::new(move |buffer: *mut AnyObject, when: *mut AnyObject| {
        if ID.load(Ordering::Relaxed) != id || buffer.is_null() {
            return;
        }
        feed.alive.store(true, Ordering::Relaxed);
        autoreleasepool(|_| {
            let mut t = lock(&state);
            let len: u32 = msg_send![buffer, frameLength];
            let data: *const *mut f32 = msg_send![buffer, floatChannelData];
            if len == 0 || data.is_null() {
                return;
            }
            let timed: bool = if when.is_null() { false } else { msg_send![when, isSampleTimeValid] };
            let mut from = 0usize;
            if timed {
                let at: i64 = msg_send![when, sampleTime];
                let end = at + len as i64;
                from = (t.next.max(at) - at).min(len as i64) as usize;
                // A clock that jumped back (device change) starts over instead of going silent.
                if t.next > end + rate as i64 {
                    from = 0;
                }
                t.next = end;
                if step < len {
                    let _: () = msg_send![buffer, setFrameLength: step];
                }
            }
            let fresh = len as usize - from;
            if fresh == 0 {
                return;
            }
            let Some(out) = mono_buffer(&mono, fresh) else { return };
            let to: *const *mut f32 = msg_send![&*out, floatChannelData];
            if to.is_null() {
                return;
            }
            let to = std::slice::from_raw_parts_mut(*to, fresh);
            to.fill(0.0);
            for c in 0..channels as usize {
                let p = std::slice::from_raw_parts((*data.add(c)).add(from), fresh);
                to.iter_mut().zip(p).for_each(|(o, v)| *o += v / channels as f32);
            }
            if let Some(h) = lock(&feed.hear).as_ref() {
                isle_hear_feed(h.0, to.as_ptr(), fresh as isize);
            }
            if let Some(r) = lock(&feed.request).as_ref() {
                let _: () = msg_send![&*r.0, appendAudioPCMBuffer: &*out];
            }
            if let Some(k) = lock(&feed.take).as_mut() { k.push(to); }
            t.pending.extend_from_slice(to);
            if t.pending.len() >= each {
                let mut pending = std::mem::take(&mut t.pending);
                let level = t.meter.hear(&pending);
                pending.clear();
                t.pending = pending;
                if feed.open.load(Ordering::Relaxed) && ID.load(Ordering::Relaxed) == id {
                    emit(SpeechEvent::Level { level });
                }
            }
            if since.elapsed() > LONGEST && !t.told {
                t.told = true;
                stop();
            }
        })
    });
    let tap = &*block as *const _ as usize;
    guarded(input, sel!(installTapOnBus:bufferSize:format:block:), [0, step as usize, 0, tap]).map_err(|_| NO_MIC.to_string())
}

// ---- the better ear, beside the system's engine --------------------------------------------------------------------

/// A place for the sound. Another device can bring another rate: what the earlier one heard is turned into words first.
fn retake(feed: &Feed, rate: f64) {
    let _one = lock(&feed.ear);
    let old = lock(&feed.take).as_ref().map(|t| (t.rate, t.sound().to_vec()));
    let words = old.filter(|(r, x)| *r != rate && !x.is_empty()).map(|(r, x)| (x.len(), ear::hear(&x, r).unwrap_or_default()));
    let mut t = lock(&feed.take);
    match (t.as_mut(), words) {
        (None, _) => *t = Some(Take::new(rate)),
        (Some(t), Some((n, w))) => { t.settle(n, &w); t.renew(rate); }
        _ => {}
    }
}

#[derive(PartialEq, Clone, Copy)]
enum Why { Pause, Long, End }
/// Seconds after which it does not wait for a pause any more, and how much a pause has to end to be done with.
const LONG: f64 = 14.0;
const ENOUGH: f64 = 7.0;

/// Listens to everything up to now. Gives the words of the whole session, or None when the ear could not.
fn attend(feed: &Feed, why: Why) -> Option<String> {
    let _one = lock(&feed.ear);
    let (rate, sound) = {
        let mut t = lock(&feed.take);
        let t = t.as_mut()?;
        if why == Why::End && t.heard_all() { return Some(t.text(&t.now.1)); }
        // Nothing new since the last time.
        if !t.news() && (t.now.0 > 0 || t.long() < 0.2 || why != Why::End) {
            let now = t.now.1.clone();
            // A long silence need not be kept, only its end: a word may just begin there.
            if why == Why::Long { let n = t.sound().len() - (2.0 * t.rate) as usize; t.settle(n, &now); return Some(t.text("")); }
            return Some(t.text(&now));
        }
        let n = if why == Why::Long { t.seam() } else { t.sound().len() };
        t.seen();
        (t.rate, t.sound()[..n].to_vec())
    };
    let words = ear::hear(&sound, rate)?;
    let mut t = lock(&feed.take);
    let t = t.as_mut()?;
    if why == Why::Long || (why == Why::Pause && sound.len() as f64 / rate >= ENOUGH) { t.settle(sound.len(), &words); t.touch(); return Some(t.text("")); }
    t.now = (sound.len(), words.clone());
    Some(t.text(&words))
}

/// How often it glances at what is being said. Beside its own voice there is less hurry, and somebody else may be talking.
const GLANCE: (Duration, Duration) = (Duration::from_millis(210), Duration::from_millis(420));

/// A glance while they are still speaking: the words so far, those that will stay, and whether that was all of it.
fn glance(feed: &Feed) -> Option<(String, String, bool)> {
    let _one = lock(&feed.ear);
    let (rate, sound, calm) = { let mut t = lock(&feed.take); let t = t.as_mut()?; let calm = t.glance(); (t.rate, t.sound().to_vec(), calm) };
    let words = ear::hear(&sound, rate)?;
    let mut t = lock(&feed.take);
    let t = t.as_mut()?;
    t.now = (sound.len(), words.clone());
    let sure = t.agree(&words);
    // More may have come in meanwhile: then this was not all.
    let calm = calm && t.heard_all();
    Some((t.text(&words), t.text(if calm { &words } else { &sure }), calm))
}

/// While somebody speaks: what they have said so far, several times a second, and at every pause in its best wording.
fn follow(id: u64, feed: Arc<Feed>, emit: Emit, over: bool) {
    let (mut told, mut looked, mut every) = ((String::new(), String::new(), false), Instant::now(), if over { GLANCE.1 } else { GLANCE.0 });
    loop {
        std::thread::sleep(Duration::from_millis(30));
        if !lock(&LIVE).as_ref().is_some_and(|s| s.id == id && !s.stopping) { return; }
        let (long, pause, stirs) = match lock(&feed.take).as_ref() { Some(t) => (t.long() >= LONG, t.news() && t.quiet() >= ear::PAUSE, t.stirs()), None => continue };
        if !(long || pause || (stirs && looked.elapsed() >= every)) || !ear::awake() { continue; }
        looked = Instant::now();
        let new = if long || pause { attend(&feed, if long { Why::Long } else { Why::Pause }).map(|w| (w.clone(), w, true)) } else { glance(&feed) };
        // A slow Mac gets fewer glances, so listening never takes more than a third of its time.
        if !(long || pause) { every = (looked.elapsed() * 3).max(if over { GLANCE.1 } else { GLANCE.0 }); }
        let Some((text, firm, whole)) = new.filter(|n| !n.0.is_empty()) else { continue };
        { let mut live = lock(&LIVE); let Some(s) = live.as_mut().filter(|s| s.id == id && !s.stopping) else { return }; s.eared = Some(Instant::now()); s.shown = text.clone(); }
        if (&told.0, &told.1, told.2) != (&text, &firm, whole) { told = (text.clone(), firm.clone(), whole); emit(SpeechEvent::Partial { text, firm, whole }); }
    }
}

/// `AVAudioVoiceProcessingOtherAudioDuckingConfiguration`: how much quieter everything else gets meanwhile.
#[repr(C)]
struct Ducking { advanced: Bool, level: isize }
unsafe impl objc2::Encode for Ducking { const ENCODING: objc2::Encoding = objc2::Encoding::Struct("AVAudioVoiceProcessingOtherAudioDuckingConfiguration", &[Bool::ENCODING, isize::ENCODING]); }

/// Has the system take out of the microphone whatever this computer is playing, as in a call.
unsafe fn cancel_echo(input: &AnyObject) -> bool {
    let mut error: *mut AnyObject = std::ptr::null_mut();
    if guarded(input, sel!(setVoiceProcessingEnabled:error:), [1, &mut error as *mut _ as usize, 0, 0]).is_err() { return false; }
    let on: bool = msg_send![input, isVoiceProcessingEnabled];
    let can: bool = msg_send![input, respondsToSelector: sel!(setVoiceProcessingOtherAudioDuckingConfiguration:)];
    if on && can { let _: () = msg_send![input, setVoiceProcessingOtherAudioDuckingConfiguration: Ducking { advanced: Bool::NO, level: 10 }]; } // the least there is
    on
}

/// `over`: Isle is speaking. With headphones none of it gets into the microphone, and the plain one is ready much sooner.
/// When the system cannot take it out, the plain microphone has to do as well.
unsafe fn open_mic(id: u64, feed: &Arc<Feed>, emit: &Emit, over: bool) -> Result<Mic, String> {
    let ears = over && super::macos::beat::headphones();
    if over && !ears { if let Ok(m) = open_with(id, feed, emit, true) { return Ok(m); } }
    open_with(id, feed, emit, false).map(|mut m| { m.clean = ears; m })
}

unsafe fn open_with(id: u64, feed: &Arc<Feed>, emit: &Emit, clean: bool) -> Result<Mic, String> {
    let no_mic = |_| NO_MIC.to_string();
    let engine = new(c"AVAudioEngine")?;
    guarded(&engine, sel!(inputNode), [0; 4]).map_err(no_mic)?; // makes the node: raises when there is no input at all
    let input: Option<Retained<AnyObject>> = msg_send![&*engine, inputNode];
    let input = input.ok_or(NO_MIC)?;
    if clean && !cancel_echo(&input) { return Err(NO_MIC.into()); }
    tap(id, &input, feed, emit, clean)?;
    let mut mic = Mic { engine: Obj(engine), input: Obj(input), watcher: None, clean };
    let mut error: *mut AnyObject = std::ptr::null_mut();
    feed.alive.store(false, Ordering::Relaxed);
    let started = guarded(&mic.engine.0, sel!(startAndReturnError:), [&mut error as *mut _ as usize, 0, 0, 0]);
    let running: bool = msg_send![&*mic.engine.0, isRunning];
    if started.is_err() || !running {
        mic.close();
        return Err(NO_MIC.into());
    }
    // With some devices taking the echo out starts and then gives no sound at all.
    if clean {
        let until = Instant::now() + Duration::from_millis(900);
        while !feed.alive.load(Ordering::Relaxed) {
            if Instant::now() > until { mic.close(); return Err(NO_MIC.into()); }
            std::thread::sleep(Duration::from_millis(20));
        }
    }
    // Headphones connecting or switching to their microphone stop the engine: open it again.
    let center: Option<Retained<AnyObject>> = msg_send![class(c"NSNotificationCenter")?, defaultCenter];
    if let Some(center) = center {
        let nil: *const AnyObject = std::ptr::null();
        let block = RcBlock::new(move |_: *mut AnyObject| {
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(120)); // the new device settles
                autoreleasepool(|_| reopen(id))
            });
        });
        let w: Option<Retained<AnyObject>> = msg_send![&*center, addObserverForName: &*ns("AVAudioEngineConfigurationChangeNotification"), object: &*mic.engine.0, queue: nil, usingBlock: &*block];
        mic.watcher = w.map(Obj);
    }
    Ok(mic)
}

unsafe fn mono_buffer(format: &Obj, frames: usize) -> Option<Retained<AnyObject>> {
    let alloc: Allocated<AnyObject> = msg_send![class(c"AVAudioPCMBuffer").ok()?, alloc];
    let out: Option<Retained<AnyObject>> = msg_send![alloc, initWithPCMFormat: &*format.0, frameCapacity: frames as u32];
    let out = out?;
    let _: () = msg_send![&*out, setFrameLength: frames as u32];
    Some(out)
}

fn reopen(id: u64) {
    let (mic, feed, emit, over) = {
        let mut live = lock(&LIVE);
        let Some(s) = live.as_mut().filter(|s| s.id == id && !s.stopping) else { return };
        let running: bool = s.mic.as_ref().is_some_and(|m| unsafe { msg_send![&*m.engine.0, isRunning] });
        if running || s.mic.is_none() {
            return;
        }
        s.reopened += 1;
        if s.sharp.is_some() {
            s.words.keep();
            s.leg += 1;
        }
        (s.mic.take(), s.feed.clone(), s.emit.clone(), s.over)
    };
    if let Some(m) = mic {
        m.close();
    }
    match unsafe { open_mic(id, &feed, &emit, over) } {
        Ok(m) => {
            let extra = {
                let mut live = lock(&LIVE);
                match live.as_mut().filter(|s| s.id == id && !s.stopping && s.reopened < 6) {
                    Some(s) => {
                        // The sound may have another rate now, so it gets its own request.
                        if s.sharp.is_none() {
                            s.words.keep();
                            next_leg(s);
                        }
                        s.mic = Some(m);
                        None
                    }
                    None => Some(m),
                }
            };
            if let Some(m) = extra {
                m.close();
                finish(id, true, None);
            }
        }
        Err(e) => finish(id, true, Some(&e)),
    }
}

// ---- permission and language --------------------------------------------------------------------------------------

/// 0 not asked, 1 restricted, 2 denied, 3 allowed. Neither call prompts.
fn speech_status() -> isize {
    class(c"SFSpeechRecognizer").map_or(1, |c| unsafe { msg_send![c, authorizationStatus] })
}
fn mic_status() -> isize {
    class(c"AVCaptureDevice").map_or(1, |c| unsafe { msg_send![c, authorizationStatusForMediaType: &*ns("soun")] })
}

/// macOS ends an app that asks without saying why in its Info.plist, so look first.
fn may_ask(key: &str) -> bool {
    unsafe {
        let Ok(c) = class(c"NSBundle") else { return false };
        let b: Option<Retained<AnyObject>> = msg_send![c, mainBundle];
        let Some(b) = b else { return false };
        let v: Option<Retained<AnyObject>> = msg_send![&*b, objectForInfoDictionaryKey: &*ns(key)];
        v.is_some()
    }
}

/// Shows the system's own questions, one after the other. Blocks this thread until they are answered.
/// `speech`: the earlier engine is needed, which has a permission of its own beside the microphone's.
fn ask_permission(speech: bool) -> Result<(), String> {
    if speech && speech_status() == 0 {
        if !may_ask("NSSpeechRecognitionUsageDescription") {
            return Err("This build of Isle cannot ask for speech recognition".into());
        }
        let (tx, rx) = mpsc::channel();
        let block = RcBlock::new(move |status: isize| { let _ = tx.send(status); });
        let _: () = unsafe { msg_send![class(c"SFSpeechRecognizer")?, requestAuthorization: &*block] };
        let _ = rx.recv_timeout(Duration::from_secs(180));
    }
    if speech && speech_status() != 3 {
        return Err(SPEECH_DENIED.into());
    }
    if mic_status() == 0 {
        if !may_ask("NSMicrophoneUsageDescription") {
            return Err("This build of Isle cannot ask for the microphone".into());
        }
        let (tx, rx) = mpsc::channel();
        let block = RcBlock::new(move |ok: objc2::runtime::Bool| { let _ = tx.send(ok.as_bool()); });
        let _: () = unsafe { msg_send![class(c"AVCaptureDevice")?, requestAccessForMediaType: &*ns("soun"), completionHandler: &*block] };
        let _ = rx.recv_timeout(Duration::from_secs(180));
    }
    if mic_status() != 3 { Err(MIC_DENIED.into()) } else { Ok(()) }
}

fn system_locale() -> String {
    unsafe {
        let Ok(c) = class(c"NSLocale") else { return "en-US".into() };
        let l: Option<Retained<AnyObject>> = msg_send![c, currentLocale];
        l.map_or("en-US".into(), |l| text(msg_send![&*l, localeIdentifier])).split('@').next().unwrap_or("en-US").replace('_', "-")
    }
}

/// The locales to try, best first. "en" on a Mac set to English (India) means that English.
fn locales(lang: &str, system: &str) -> Vec<String> {
    let base = |l: &str| l.split(['-', '_']).next().unwrap_or("").to_lowercase();
    let lang = lang.trim().replace('_', "-");
    let mut out = vec![];
    if lang.is_empty() || (base(&lang) == lang.to_lowercase() && base(system) == base(&lang)) {
        out.push(system.to_string());
    }
    if lang.is_empty() {
        out.push(base(system));
        out.push("en-US".into());
    } else {
        out.push(lang.clone());
        out.push(base(&lang));
    }
    let mut seen = vec![];
    out.retain(|l| !l.is_empty() && !seen.contains(l) && { seen.push(l.clone()); true });
    out
}

/// The recogniser for a language, and whether it works without the network.
unsafe fn recogniser(lang: &str) -> Result<(Obj, bool), String> {
    let c = class(c"SFSpeechRecognizer")?;
    for l in locales(lang, &system_locale()) {
        let alloc: Allocated<AnyObject> = msg_send![class(c"NSLocale")?, alloc];
        let locale: Option<Retained<AnyObject>> = msg_send![alloc, initWithLocaleIdentifier: &*ns(&l)];
        let Some(locale) = locale else { continue };
        let alloc: Allocated<AnyObject> = msg_send![c, alloc];
        let r: Option<Retained<AnyObject>> = msg_send![alloc, initWithLocale: &*locale];
        if let Some(r) = r {
            let on_device: bool = msg_send![&*r, supportsOnDeviceRecognition];
            return Ok((Obj(r), on_device));
        }
    }
    Err("macOS cannot turn this language into text".into())
}

/// The page of System Settings with the switch that only the person can turn.
pub fn open_settings(which: &str) -> Result<(), String> {
    super::control::open_url(match which { "speech" => "x-apple.systempreferences:com.apple.preference.security?Privacy_SpeechRecognition", "sound" => "x-apple.systempreferences:com.apple.Sound-Settings.extension", _ => "x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone" })
}

pub fn support() -> SpeechSupport {
    autoreleasepool(|_| {
        let (speech, mic) = (speech_status(), mic_status());
        let denied = |s| s == 1 || s == 2;
        let (available, on_device) = unsafe { recogniser("") }.map_or((false, false), |(r, d)| (unsafe { msg_send![&*r.0, isAvailable] }, d));
        let sharp = sharp("").is_some();
        let best = sharp || (ear::can() && ear::speaks(&system_locale()) && crate::ear::whole());
        let (speech, available, on_device) = if sharp { (3, true, true) } else { (speech, available, on_device) };
        let permission = if denied(speech) || denied(mic) { "denied" } else if speech == 3 && mic == 3 { "granted" } else { "ask" };
        let hint = if denied(speech) { SPEECH_DENIED } else if denied(mic) { MIC_DENIED } else if !available { DICTATION_OFF } else { "" };
        SpeechSupport { available, on_device, here: available && on_device, sharp: best, permission, hint: hint.into() }
    })
}

// ---- start, stop, cancel ------------------------------------------------------------------------------------------

fn begin(emit: Emit, vocab: &[String], over: bool) -> u64 {
    finish(0, true, None); // whatever was still running says its last word before anything of the new session
    let id = NEXT.fetch_add(1, Ordering::SeqCst);
    let s = Session { id, emit, vocab: vocab.to_vec(), over, feed: Arc::default(), mic: None, settled: false, recogniser: None, on_device: true, task: None, leg: 0, leg_from: Instant::now(), short_legs: 0, reopened: 0, words: Words::default(), other: String::new(), firm: String::new(), shown: String::new(), stopping: false, sharp: None, ear: false, eared: None, best: None, last: false };
    let old = lock(&LIVE).replace(s);
    ID.store(id, Ordering::SeqCst);
    drop(old);
    id
}

/// Open the microphone and stream `isle://speech` events. Returns at once. `over`: listen while Isle speaks.
/// `here`: only when the sound stays on this Mac.
pub fn start(app: &AppHandle, lang: &str, vocab: &[String], over: bool, here: bool) -> Result<(), String> {
    if !over { say_stop(); } // or Isle would hear itself
    let denied = |s| s == 1 || s == 2;
    let better = sharp(lang);
    if better.is_none() && denied(speech_status()) {
        return Err(if class(c"SFSpeechRecognizer").is_err() { NO_PARTS } else { SPEECH_DENIED }.into());
    }
    if denied(mic_status()) {
        return Err(MIC_DENIED.into());
    }
    if here && better.is_none() && !unsafe { recogniser(lang) }?.1 { return Err("This Mac cannot hear that language without sending the sound to Apple".into()); }
    let ears = ear::can() && ear::speaks(&locales(lang, &system_locale())[0]) && crate::ear::whole();
    let app = app.clone();
    let id = begin(Arc::new(move |e| { let _ = app.emit("isle://speech", e); }), vocab, over);
    if let Some(s) = lock(&LIVE).as_mut().filter(|s| s.id == id) { s.sharp = better; s.ear = ears; }
    if ears { std::thread::spawn(ear::warm); }
    let lang = lang.to_string();
    std::thread::spawn(move || {
        autoreleasepool(|_| {
            if let Err(e) = unsafe { open(id, &lang) } {
                finish(id, true, Some(&e));
            }
        })
    });
    Ok(())
}

unsafe fn open(id: u64, lang: &str) -> Result<(), String> {
    let sharp = lock(&LIVE).as_ref().is_some_and(|s| s.id == id && s.sharp.is_some());
    ask_permission(!sharp)?;
    let (feed, emit, request, over) = {
        let live = lock(&LIVE);
        let Some(s) = live.as_ref().filter(|s| s.id == id && !s.stopping) else { return Ok(()) };
        (s.feed.clone(), s.emit.clone(), if sharp { None } else { Some(new_request(&s.vocab)?) }, s.over)
    };
    *lock(&feed.request) = request;
    let mic = open_mic(id, &feed, &emit, over)?;
    let clean = mic.clean;
    let extra = {
        let mut live = lock(&LIVE);
        match live.as_mut().filter(|s| s.id == id) {
            Some(s) => {
                s.mic = Some(mic);
                s.settled = true;
                CHANGED.notify_all();
                emit(SpeechEvent::Ready { clean });
                feed.open.store(true, Ordering::Relaxed);
                None
            }
            None => Some(mic),
        }
    };
    if let Some(m) = extra {
        m.close();
        return Ok(());
    }
    if lock(&LIVE).as_ref().is_some_and(|s| s.id == id && s.ear) { let (feed, emit) = (feed.clone(), emit.clone()); std::thread::spawn(move || follow(id, feed, emit, over)); }
    if sharp {
        reopen(id); // does nothing unless the device changed while it was opening
        return Ok(());
    }
    // The microphone is running; what it hears from here on waits in the request.
    let (r, on_device) = recogniser(lang)?;
    let queue = new(c"NSOperationQueue")?; // results must not wait for the main thread
    let _: () = msg_send![&*queue, setMaxConcurrentOperationCount: 1isize];
    let _: () = msg_send![&*r.0, setQueue: &*queue];
    let mut live = lock(&LIVE);
    if let Some(s) = live.as_mut().filter(|s| s.id == id) {
        s.recogniser = Some(r);
        s.on_device = on_device;
        recognise(s);
    }
    drop(live);
    reopen(id); // does nothing unless the device changed while it was opening
    Ok(())
}

/// The person finished: one last `final` event follows.
pub fn stop() {
    let (id, ears) = {
        let mut live = lock(&LIVE);
        let Some(s) = live.as_mut().filter(|s| !s.stopping) else { return };
        s.stopping = true;
        (s.id, s.ear)
    };
    std::thread::spawn(move || autoreleasepool(|_| {
        let until = Instant::now() + LAST_WAIT;
        // Waits until `ready` says so, the session is gone, or the time is up. False when there is nothing to wait for.
        let wait = |until: Instant, ready: fn(&Session) -> bool| {
            let mut live = lock(&LIVE);
            loop {
                match live.as_ref().filter(|s| s.id == id) {
                    None => return false,
                    Some(s) if ready(s) => return true,
                    _ => {}
                }
                let left = until.saturating_duration_since(Instant::now());
                if left.is_zero() {
                    return false;
                }
                live = CHANGED.wait_timeout(live, left).unwrap_or_else(|e| e.into_inner()).0;
            }
        };
        // Pressed and released before the microphone was open.
        if wait(until - Duration::from_millis(250), |s| s.settled) {
            // Everything has been heard already, in the quiet after the last word: there is nothing left to wait for.
            let known = ears.then(|| lock(&LIVE).as_ref().filter(|s| s.id == id).map(|s| s.feed.clone())).flatten().and_then(|f| lock(&f.take).as_ref().filter(|t| t.heard_all()).map(|t| t.text(&t.now.1))).filter(|w| !w.is_empty());
            if known.is_some() {
                if let Some(s) = lock(&LIVE).as_mut().filter(|s| s.id == id) { s.best = known; }
                return finish(id, true, None);
            }
            if ears {
                let (from, feed) = (Instant::now(), lock(&LIVE).as_ref().filter(|s| s.id == id).map(|s| s.feed.clone()));
                std::thread::sleep(RING.0);
                while from.elapsed() < RING.1 && feed.as_ref().is_some_and(|f| lock(&f.take).as_ref().is_some_and(|t| t.quiet() < 0.12)) { std::thread::sleep(Duration::from_millis(15)); }
            } else { std::thread::sleep(TAIL); }
            let until = if ears { Instant::now() + LAST_WAIT } else { until };
            let (feed, mic) = {
                let mut live = lock(&LIVE);
                match live.as_mut().filter(|s| s.id == id) {
                    Some(s) => (Some(s.feed.clone()), s.mic.take()),
                    None => (None, None),
                }
            };
            // The better ear needs no closed microphone, only the sound: its words go out first. A noise is no word.
            let said = feed.as_ref().filter(|_| ears && ear::awake()).and_then(|f| attend(f, Why::End)).filter(|w| !w.is_empty());
            if said.is_some() {
                let left = { let mut live = lock(&LIVE); match live.as_mut().filter(|s| s.id == id) {
                    Some(s) => { if !s.words.all().is_empty() || lock(&s.feed.take).as_ref().is_some_and(|t| t.voiced) { s.best = said; } s.mic = mic; None }
                    None => mic,
                } };
                if let Some(m) = left { m.close(); }
                return finish(id, true, None);
            }
            // `heard` ends the session as soon as the last words arrive; closing the microphone need not hold it up.
            if let Some(f) = &feed {
                f.end();
            }
            if let Some(m) = mic {
                m.close();
            }
            // On the first use after a while the ear may still be getting ready.
            while ears && !ear::awake() && Instant::now() < until { std::thread::sleep(Duration::from_millis(10)); }
            let best = feed.as_ref().filter(|_| ears && ear::awake()).and_then(|f| attend(f, Why::End)).filter(|w| !w.is_empty());
            let until = if best.is_some() { Instant::now() + Duration::from_millis(140) } else { until };
            if let Some(s) = lock(&LIVE).as_mut().filter(|s| s.id == id) { s.best = best; }
            wait(until, |s| s.last);
            // Neither a voice nor a word of the system's engine: that was only a noise.
            if let Some(s) = lock(&LIVE).as_mut().filter(|s| s.id == id && s.words.all().is_empty()) { if !lock(&s.feed.take).as_ref().is_some_and(|t| t.voiced) { s.best = None; } }
        }
        finish(id, true, None);
    }));
}

/// Forget everything: no event follows.
pub fn cancel() {
    finish(0, false, None);
}

// ---- the system voice ---------------------------------------------------------------------------------------------

/// The synthesiser that is talking. Dropped when it is done.
static VOICE: Mutex<Option<Obj>> = Mutex::new(None);

/// Every voice worth hearing in the person's language, whatever the country, best first. A real recording beats a small
/// one, and between equals a woman's voice comes first: that is how Isle sounds. The novelty and robot voices are left out.
unsafe fn all_voices() -> Vec<(i32, String, Retained<AnyObject>)> {
    let Ok(c) = class(c"AVSpeechSynthesisVoice") else { return vec![] };
    let str_of = |o: Option<Retained<AnyObject>>| o.map_or(String::new(), |o| text(Retained::as_ptr(&o) as *mut AnyObject));
    let here = str_of(msg_send![c, currentLanguageCode]);
    let tongue = here.split('-').next().unwrap_or("en").to_string();
    let all: Option<Retained<AnyObject>> = msg_send![c, speechVoices];
    let Some(all) = all else { return vec![] };
    let n: usize = msg_send![&*all, count];
    let mut out: Vec<_> = (0..n).filter_map(|i| {
        let v: Option<Retained<AnyObject>> = msg_send![&*all, objectAtIndex: i];
        let v = v?;
        let (id, lang) = (str_of(msg_send![&*v, identifier]), str_of(msg_send![&*v, language]));
        if lang.split('-').next() != Some(&tongue) || id.contains("eloquence") || id.contains("speech.synthesis.voice") { return None; }
        let (quality, gender): (isize, isize) = (msg_send![&*v, quality], msg_send![&*v, gender]);
        let rank = quality as i32 * 100 + if id.contains("super-compact") { 0 } else { 30 } + if gender == 2 { 20 } else { 0 } + if lang == here { 5 } else { 0 };
        Some((rank, id, v))
    }).collect();
    out.sort_by(|a, b| b.0.cmp(&a.0));
    out
}
unsafe fn best_voice(id: &str) -> Option<Retained<AnyObject>> {
    let mut all = all_voices();
    let at = all.iter().position(|v| v.1 == id).unwrap_or(0);
    if all.is_empty() { let c = class(c"AVSpeechSynthesisVoice").ok()?; let code: Option<Retained<AnyObject>> = msg_send![c, currentLanguageCode]; return msg_send![c, voiceWithLanguage: &*code?]; }
    Some(all.swap_remove(at).2)
}
pub fn saying() -> bool { lock(&VOICE).as_ref().is_some_and(|v| unsafe { msg_send![&*v.0, isSpeaking] }) }

/// Read `text` aloud with the system voice, replacing whatever is being said.
pub fn say(text: &str, voice: &str) {
    speak(text, voice, 1.0);
}

fn speak(text: &str, voice: &str, volume: f32) {
    say_stop();
    if text.trim().is_empty() {
        return;
    }
    let started = autoreleasepool(|_| unsafe {
        let synth = new(c"AVSpeechSynthesizer").ok()?;
        let line: Option<Retained<AnyObject>> = msg_send![class(c"AVSpeechUtterance").ok()?, speechUtteranceWithString: &*ns(text)];
        let line = line?;
        if let Some(v) = best_voice(voice) {
            let _: () = msg_send![&*line, setVoice: &*v];
        }
        let _: () = msg_send![&*line, setVolume: volume];
        let _: () = msg_send![&*synth, speakUtterance: &*line];
        let me = Retained::as_ptr(&synth) as usize;
        let old = lock(&VOICE).replace(Obj(synth));
        drop(old);
        Some(me)
    });
    let Some(me) = started else { return };
    // Lives only as long as the sentence, then lets the voice go.
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_millis(250));
        let done = {
            let mut v = lock(&VOICE);
            match v.as_ref() {
                Some(o) if Retained::as_ptr(&o.0) as usize == me => {
                    let talking: bool = unsafe { msg_send![&*o.0, isSpeaking] };
                    if talking { continue } else { v.take() }
                }
                _ => return,
            }
        };
        return drop(done);
    });
}

pub fn say_stop() {
    let v = lock(&VOICE).take();
    if let Some(v) = v {
        let _: bool = unsafe { msg_send![&*v.0, stopSpeakingAtBoundary: 0isize] };
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hear(parts: &[(&str, bool)]) -> String {
        let mut w = Words::default();
        parts.iter().for_each(|(t, sealed)| w.hear(t, *sealed));
        w.all()
    }

    #[test]
    fn earlier_words_survive_a_pause() {
        // plain growth and corrections
        assert_eq!(hear(&[("Open", false), ("Open chrome", false), ("Open Chrome.", false)]), "Open Chrome.");
        assert_eq!(hear(&[("write a male", false), ("Write a mail to", false)]), "Write a mail to");
        // the recogniser starts over after a pause
        assert_eq!(hear(&[("Open Chrome", true), ("and", false), ("and play music", false)]), "Open Chrome and play music");
        assert_eq!(hear(&[("Remind me to call Sam", false), ("tomorrow", false)]), "Remind me to call Sam tomorrow");
        assert_eq!(hear(&[("Open Chrome", true), ("Open", false), ("Open Spotify", false)]), "Open Chrome Open Spotify");
        // a finished stretch that simply goes on, or comes back whole, is not doubled
        assert_eq!(hear(&[("Open Chrome", true), ("Open Chrome and go", false)]), "Open Chrome and go");
        assert_eq!(hear(&[("Open Chrome", true), ("and go", true), ("Open Chrome and go home", false)]), "Open Chrome and go home");
        assert_eq!(hear(&[("Hello there", true), ("", false)]), "Hello there");
        assert_eq!(hear(&[("今日は。", true), ("元気です", false)]), "今日は。元気です");
    }

    /// Needs the model. Recordings (16 bit, one channel, 32000) as if they were being spoken, with the words as they come and how
    /// long after the end of the sound they were whole: `ISLE_EAR_WAV=a.wav,b.wav cargo test --lib speech::tests::listens -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn listens() {
        assert!(ear::warm());
        for f in std::env::var("ISLE_EAR_WAV").unwrap().split(',') {
            let b = std::fs::read(f).unwrap();
            let x: Vec<f32> = b[44..].chunks_exact(2).map(|c| i16::from_le_bytes([c[0], c[1]]) as f32 / 32768.0).collect();
            let voice = x.iter().rposition(|v| v.abs() > 0.02).unwrap_or(0) as f64 / 32000.0;
            let log: Arc<Mutex<Vec<(f64, String, String)>>> = Arc::default();
            let from = Instant::now();
            let id = { let l = log.clone(); begin(Arc::new(move |e| match e {
                SpeechEvent::Partial { text, firm, .. } => lock(&l).push((from.elapsed().as_secs_f64(), text, firm)),
                SpeechEvent::Final { text, .. } => lock(&l).push((from.elapsed().as_secs_f64(), format!("FINAL {text}"), String::new())),
                _ => {}
            }), &[], false) };
            let feed = { let mut l = lock(&LIVE); let s = l.as_mut().unwrap(); (s.ear, s.settled) = (true, true); s.feed.clone() };
            retake(&feed, 32000.0);
            { let l = lock(&log).len(); assert_eq!(l, 0); }
            let emit = lock(&LIVE).as_ref().unwrap().emit.clone();
            { let feed = feed.clone(); std::thread::spawn(move || follow(id, feed, emit, false)); }
            let start = from.elapsed().as_secs_f64();
            for (i, c) in x.chunks(960).chain(std::iter::repeat_n(&[0.0002f32; 960][..], 14)).enumerate() {
                if let Some(t) = lock(&feed.take).as_mut() { t.push(c); }
                std::thread::sleep((from + Duration::from_secs_f64(start + (i + 1) as f64 * 0.03)).saturating_duration_since(Instant::now()));
            }
            let up = from.elapsed().as_secs_f64();
            stop();
            while lock(&LIVE).is_some() { std::thread::sleep(Duration::from_millis(1)); }
            let l = lock(&log);
            println!("\n{}, voice ends at {voice:.2}", f.rsplit('/').next().unwrap());
            for (t, a, b) in l.iter() { println!("  {:5.2} {a}   [{b}]", t - start); }
            let last = l.last().unwrap(); let whole = l.iter().find(|e| last.1.trim_start_matches("FINAL ") == e.1).map(|e| e.0 - start - voice);
            println!("  whole after {whole:?} s, final {:.0} ms after the key", (last.0 - up) * 1000.0);
        }
    }

    #[test]
    fn level_is_lively() {
        let tone = |a: f32| (0..2048).map(|i| a * (i as f32 * 0.1).sin()).collect::<Vec<_>>();
        let settle = |a: f32| { let mut m = Meter::default(); (0..20).map(|_| m.hear(&tone(a))).last().unwrap() };
        assert!(settle(0.0) == 0.0 && settle(0.001) < 0.1 && settle(0.05) > 0.5 && settle(1.0) <= 1.0);
    }

    #[test]
    fn languages() {
        assert_eq!(locales("", "en-IN"), ["en-IN", "en", "en-US"]);
        assert_eq!(locales("en", "en-IN"), ["en-IN", "en"]);
        assert_eq!(locales("de", "en-IN"), ["de"]);
        assert_eq!(locales("en_GB", "en-IN"), ["en-GB", "en"]);
    }

    #[test]
    fn exceptions_become_errors() {
        unsafe {
            let list = new(c"NSMutableArray").unwrap();
            assert!(guarded(&list, sel!(objectAtIndex:), [7, 0, 0, 0]).unwrap_err().contains("beyond bounds"));
            let s = ns("isle");
            guarded(&list, sel!(addObject:), [Retained::as_ptr(&s) as usize, 0, 0, 0]).unwrap();
            let n: usize = msg_send![&*list, count];
            assert_eq!(n, 1);
        }
    }

    /// The whole life of sessions without a microphone or a recogniser. One test, since the session is global.
    #[test]
    fn exactly_one_final() {
        let log: Arc<Mutex<Vec<String>>> = Arc::default();
        let emit = || -> Emit { let l = log.clone(); Arc::new(move |e| lock(&l).push(serde_json::to_string(&e).unwrap())) };
        let take = || std::mem::take(&mut *lock(&log));
        let settle = || { let mut l = lock(&LIVE); l.as_mut().unwrap().settled = true; };
        let said = |t: &str, last| Some((t.to_string(), false, last));
        let idle = || while ID.load(Ordering::SeqCst) != 0 { std::thread::sleep(Duration::from_millis(5)) };

        // the recogniser answers after the key is released
        let id = begin(emit(), &[], false);
        settle();
        heard(id, 0, said("open", false), None);
        heard(id, 0, said("open", false), None);
        stop();
        stop();
        heard(id, 0, said("open chrome", true), None);
        heard(id, 0, said("late", true), None);
        std::thread::sleep(Duration::from_millis(150));
        assert_eq!(take(), [r#"{"t":"partial","text":"open"}"#, r#"{"t":"final","text":"open chrome"}"#]);

        // it never answers: the last partial is the final, in time
        let id = begin(emit(), &[], false);
        settle();
        heard(id, 0, said("play music", false), None);
        let t = Instant::now();
        stop();
        idle();
        let took = t.elapsed();
        assert!(took >= Duration::from_millis(600) && took < Duration::from_millis(760), "{took:?}");
        assert_eq!(take(), [r#"{"t":"partial","text":"play music"}"#, r#"{"t":"final","text":"play music"}"#]);

        // released before the microphone opened
        begin(emit(), &[], false);
        stop();
        idle();
        assert_eq!(take(), [r#"{"t":"final","text":""}"#]);

        // an error, a restart in the middle, a cancel, an old callback
        let id = begin(emit(), &[], false);
        heard(id, 0, None, Some(("kLSRErrorDomain".into(), 201)));
        assert_eq!(take().len(), 2);
        let old = begin(emit(), &[], false);
        heard(old, 0, said("first", false), None);
        let id = begin(emit(), &[], false);
        heard(old, 0, said("ghost", true), None);
        assert_eq!(take(), [r#"{"t":"partial","text":"first"}"#, r#"{"t":"final","text":"first"}"#]);
        heard(id, 0, None, Some(("kAFAssistantErrorDomain".into(), 1110)));
        cancel();
        heard(id, 0, said("ghost", true), None);
        assert!(take().is_empty());
    }

    /// Every message this file sends exists with the types used here. Nothing is opened.
    #[test]
    fn messages_match_the_system() {
        use block2::Block;
        use objc2::runtime::Bool;
        type O = *mut AnyObject;
        let c = |n: &CStr| class(n).unwrap();
        c(c"AVAudioNode").verify_sel::<(usize, u32, O, &Block<dyn Fn(O, O)>), ()>(sel!(installTapOnBus:bufferSize:format:block:)).unwrap();
        c(c"AVAudioNode").verify_sel::<(usize,), ()>(sel!(removeTapOnBus:)).unwrap();
        c(c"AVAudioNode").verify_sel::<(usize,), O>(sel!(outputFormatForBus:)).unwrap();
        c(c"AVAudioEngine").verify_sel::<(*mut O,), Bool>(sel!(startAndReturnError:)).unwrap();
        c(c"AVAudioEngine").verify_sel::<(), Bool>(sel!(isRunning)).unwrap();
        c(c"AVAudioPCMBuffer").verify_sel::<(), *const *mut f32>(sel!(floatChannelData)).unwrap();
        c(c"AVAudioPCMBuffer").verify_sel::<(u32,), ()>(sel!(setFrameLength:)).unwrap();
        c(c"AVAudioTime").verify_sel::<(), i64>(sel!(sampleTime)).unwrap();
        c(c"AVAudioTime").verify_sel::<(), Bool>(sel!(isSampleTimeValid)).unwrap();
        c(c"SFSpeechRecognizer").verify_sel::<(O, &Block<dyn Fn(O, O)>), O>(sel!(recognitionTaskWithRequest:resultHandler:)).unwrap();
        c(c"SFSpeechRecognizer").verify_sel::<(O,), ()>(sel!(setQueue:)).unwrap();
        c(c"SFSpeechRecognitionResult").verify_sel::<(), Bool>(sel!(isFinal)).unwrap();
        c(c"SFSpeechRecognitionResult").verify_sel::<(), O>(sel!(speechRecognitionMetadata)).unwrap();
        c(c"SFSpeechRecognitionTask").verify_sel::<(), ()>(sel!(cancel)).unwrap();
        c(c"SFSpeechRecognizer").metaclass().verify_sel::<(&Block<dyn Fn(isize)>,), ()>(sel!(requestAuthorization:)).unwrap();
        c(c"AVCaptureDevice").metaclass().verify_sel::<(O, &Block<dyn Fn(Bool)>), ()>(sel!(requestAccessForMediaType:completionHandler:)).unwrap();
        unsafe {
            // a real request takes real sound before any recogniser exists
            let r = new_request(&["Isle".into(), " ".into()]).unwrap();
            let alloc: Allocated<AnyObject> = msg_send![c(c"AVAudioFormat"), alloc];
            let f: Option<Retained<AnyObject>> = msg_send![alloc, initStandardFormatWithSampleRate: 48000f64, channels: 1u32];
            let b = mono_buffer(&Obj(f.unwrap()), 1440).unwrap();
            let _: () = msg_send![&*r.0, setRequiresOnDeviceRecognition: true];
            let _: () = msg_send![&*r.0, appendAudioPCMBuffer: &*b];
            let _: () = msg_send![&*r.0, endAudio];
        }
    }

    /// The tap on a player instead of the microphone, playing a ramp far too quiet to hear: every sample must reach a
    /// real request once and in order. Ignored only because it opens the speakers for half a second.
    /// Another program speaks while the microphone is open, with and without the echo taken out. Tells how loud it was and
    /// how many of its words came through; what else was heard is neither shown nor kept.
    #[test]
    #[ignore]
    fn its_own_sound_is_taken_out() {
        if mic_status() != 3 { println!("no microphone for this program: status {}", mic_status()); return; }
        let line = "The quick brown fox jumps over the lazy dog while seven silver ships sail slowly south";
        for over in [false, true] {
            let got = Arc::new(Mutex::new((Vec::<f32>::new(), String::new(), None::<(bool, u128)>)));
            let (g, t0) = (got.clone(), Instant::now());
            let id = begin(Arc::new(move |e| { let mut g = lock(&g); match e { SpeechEvent::Level { level } => g.0.push(level), SpeechEvent::Partial { text, .. } | SpeechEvent::Final { text, .. } => g.1 = text, SpeechEvent::Ready { clean } => g.2 = Some((clean, t0.elapsed().as_millis())), _ => {} } }), &[], over);
            let lang = sharp("en-US"); if let Some(s) = lock(&LIVE).as_mut() { s.sharp = lang; }
            autoreleasepool(|_| unsafe { open(id, "en-US") }).unwrap();
            std::thread::sleep(Duration::from_millis(900));
            let quiet = std::mem::take(&mut lock(&got).0);
            let _ = std::process::Command::new("say").arg(line).status();
            std::thread::sleep(Duration::from_millis(500));
            let (loud, text, ready) = { let mut g = lock(&got); (std::mem::take(&mut g.0), g.1.to_lowercase(), g.2) };
            cancel();
            let mean = |v: &[f32]| v.iter().sum::<f32>() / v.len().max(1) as f32;
            let mine = line.to_lowercase().split(' ').filter(|w| w.len() > 3 && text.contains(*w)).count();
            println!("over {over}: ready {ready:?}, quiet {:.2}, speaking {:.2}, {mine} of 13 of its words came through, sharp {}", mean(&quiet), mean(&loud), sharp("en-US").is_some());
            std::thread::sleep(Duration::from_millis(400));
        }
    }

    #[test]
    #[ignore]
    fn tap_keeps_every_sample() {
        autoreleasepool(|_| unsafe {
            let (engine, player) = (new(c"AVAudioEngine").unwrap(), new(c"AVAudioPlayerNode").unwrap());
            let alloc: Allocated<AnyObject> = msg_send![class(c"AVAudioFormat").unwrap(), alloc];
            let f: Option<Retained<AnyObject>> = msg_send![alloc, initStandardFormatWithSampleRate: 48000f64, channels: 1u32];
            let f = Obj(f.unwrap());
            let ramp = mono_buffer(&f, 96_000).unwrap();
            let d: *const *mut f32 = msg_send![&*ramp, floatChannelData];
            (0..96_000).for_each(|i| *(*d).add(i) = i as f32 / 1e9);
            let _: () = msg_send![&*engine, attachNode: &*player];
            let mixer: Option<Retained<AnyObject>> = msg_send![&*engine, mainMixerNode];
            let _: () = msg_send![&*engine, connect: &*player, to: &*mixer.unwrap(), format: &*f.0];
            let levels = Arc::new(AtomicU64::new(0));
            let l = levels.clone();
            let emit: Emit = Arc::new(move |_| { l.fetch_add(1, Ordering::Relaxed); });
            let feed = Arc::new(Feed { hear: Mutex::default(), request: Mutex::new(Some(new_request(&[]).unwrap())), open: AtomicBool::new(true), alive: AtomicBool::new(false), ..Feed::default() });
            ID.store(u64::MAX, Ordering::SeqCst);
            tap(u64::MAX, &player, &feed, &emit, false).unwrap();
            guarded(&engine, sel!(startAndReturnError:), [0; 4]).unwrap();
            let nil: *const AnyObject = std::ptr::null();
            let none: Option<&block2::Block<dyn Fn()>> = None;
            let _: () = msg_send![&*player, scheduleBuffer: &*ramp, atTime: nil, options: 0usize, completionHandler: none];
            let _: () = msg_send![&*player, play];
            std::thread::sleep(Duration::from_millis(600));
            ID.store(0, Ordering::SeqCst);
            let _: () = msg_send![&*engine, stop];
            let r = lock(&feed.request).take().unwrap();
            let queued: Option<Retained<AnyObject>> = msg_send![&*r.0, valueForKey: &*ns("queuedBuffers")];
            let queued = queued.unwrap();
            let n: usize = msg_send![&*queued, count];
            let mut all = vec![];
            for i in 0..n {
                let b: Option<Retained<AnyObject>> = msg_send![&*queued, objectAtIndex: i];
                let b = b.unwrap();
                let (len, d): (u32, *const *mut f32) = (msg_send![&*b, frameLength], msg_send![&*b, floatChannelData]);
                all.extend_from_slice(std::slice::from_raw_parts(*d, len as usize));
            }
            let got: Vec<i64> = all.iter().map(|v| (*v as f64 * 1e9).round() as i64).skip_while(|v| *v == 0).collect();
            println!("{n} buffers, {} samples, {} levels", got.len(), levels.load(Ordering::Relaxed));
            assert!(got.len() > 12_000 && got.iter().enumerate().all(|(i, v)| *v == i as i64 + got[0]));
        });
    }

    /// `cargo test --lib speech -- --ignored --nocapture`: what this Mac can do, and how fast. Prompts for nothing.
    #[test]
    #[ignore]
    fn on_this_mac() {
        for _ in 0..2 {
            let t = Instant::now();
            println!("{:?} in {:?}", support(), t.elapsed());
        }
        let t = Instant::now();
        let v = unsafe { best_voice("") }.map(|v| unsafe { text(msg_send![&*v, identifier]) });
        println!("voice {v:?} in {:?}", t.elapsed());
        let t = Instant::now();
        speak("One two three", "", 0.0); // silent
        println!("speak returned in {:?}", t.elapsed());
        std::thread::sleep(Duration::from_millis(300));
        say_stop();
        assert!(lock(&VOICE).is_none());
        let t = Instant::now();
        speak("One", "", 0.0);
        while lock(&VOICE).is_some() && t.elapsed() < Duration::from_secs(8) { std::thread::sleep(Duration::from_millis(20)) }
        println!("said and let go in {:?}", t.elapsed());
    }
}
