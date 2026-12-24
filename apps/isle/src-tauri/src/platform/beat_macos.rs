//! Live band levels and beat pulses from the music player's own audio, for the music bars. A port of Belay's
//! `MusicBeat` + `BeatAnalyzer` (apps/mac, ADR 0017), same maths, no new crates.
//!
//! A Core Audio process tap (macOS 14.2+) on the player's processes only (matched by bundle id), read through a private
//! aggregate device. Samples go straight into the analyser in memory: nothing is recorded, written or sent anywhere,
//! and no other app is heard. It runs only while the page asks (music playing and something visible) and stops
//! otherwise. If capture is refused or delivers only silence, the page gets `state: "unavailable"` and animates the
//! bars from the play state instead.
use objc2::msg_send;
use objc2::rc::autoreleasepool;
use objc2::runtime::{AnyClass, AnyObject};
use serde::Serialize;
use std::ffi::{c_void, CStr, CString};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

type Id = u32;
type OsStatus = i32;

#[repr(C)]
#[derive(Clone, Copy)]
struct Address {
    selector: u32,
    scope: u32,
    element: u32,
}

#[repr(C)]
struct Asbd {
    sample_rate: f64,
    format_id: u32,
    format_flags: u32,
    bytes_per_packet: u32,
    frames_per_packet: u32,
    bytes_per_frame: u32,
    channels: u32,
    bits: u32,
    reserved: u32,
}

#[repr(C)]
struct AudioBuffer {
    channels: u32,
    bytes: u32,
    data: *mut c_void,
}

#[repr(C)]
struct AudioBufferList {
    count: u32,
    buffers: [AudioBuffer; 1],
}

type IoProc = extern "C" fn(Id, *const c_void, *const AudioBufferList, *const c_void, *mut AudioBufferList, *const c_void, *mut c_void) -> OsStatus;

#[link(name = "CoreAudio", kind = "framework")]
extern "C" {
    fn AudioObjectGetPropertyDataSize(obj: Id, addr: *const Address, qsize: u32, q: *const c_void, size: *mut u32) -> OsStatus;
    fn AudioObjectGetPropertyData(obj: Id, addr: *const Address, qsize: u32, q: *const c_void, size: *mut u32, data: *mut c_void) -> OsStatus;
    fn AudioHardwareCreateProcessTap(desc: *mut AnyObject, out: *mut Id) -> OsStatus;
    fn AudioHardwareDestroyProcessTap(tap: Id) -> OsStatus;
    fn AudioHardwareCreateAggregateDevice(dict: *mut AnyObject, out: *mut Id) -> OsStatus;
    fn AudioHardwareDestroyAggregateDevice(dev: Id) -> OsStatus;
    fn AudioDeviceCreateIOProcID(dev: Id, proc_: IoProc, client: *mut c_void, out: *mut *mut c_void) -> OsStatus;
    fn AudioDeviceDestroyIOProcID(dev: Id, proc_id: *mut c_void) -> OsStatus;
    fn AudioDeviceStart(dev: Id, proc_id: *mut c_void) -> OsStatus;
    fn AudioDeviceStop(dev: Id, proc_id: *mut c_void) -> OsStatus;
}

const fn fourcc(s: &[u8; 4]) -> u32 {
    (s[0] as u32) << 24 | (s[1] as u32) << 16 | (s[2] as u32) << 8 | s[3] as u32
}
const GLOBAL: u32 = fourcc(b"glob");
const SYSTEM: Id = 1;
fn addr(selector: u32) -> Address {
    Address { selector, scope: GLOBAL, element: 0 }
}

// ---- the analyser (BeatAnalyzer.swift) ----------------------------------------------------------------------------

const FFT: usize = 1024;
const HOP: usize = 512;
const EDGES: [f64; 5] = [40.0, 150.0, 600.0, 2500.0, 10_000.0];
const BANDS: usize = 4;

struct Analyzer {
    rate: f64,
    window: Vec<f32>,
    cos: Vec<f32>,
    sin: Vec<f32>,
    buf: Vec<f32>,
    filled: usize,
    re: Vec<f32>,
    im: Vec<f32>,
    bins: [(usize, usize); BANDS],
    peak_db: [f32; BANDS],
    levels: [f32; BANDS],
    pulse: f32,
    bass_hist: [f32; 48],
    hist_i: usize,
    since_beat: usize,
    frames: usize,
}

impl Analyzer {
    fn new(rate: f64) -> Self {
        let window = (0..FFT).map(|i| 0.5 - 0.5 * (2.0 * std::f32::consts::PI * i as f32 / FFT as f32).cos()).collect();
        let cos = (0..FFT / 2).map(|i| (2.0 * std::f32::consts::PI * i as f32 / FFT as f32).cos()).collect();
        let sin = (0..FFT / 2).map(|i| -(2.0 * std::f32::consts::PI * i as f32 / FFT as f32).sin()).collect();
        let hz = rate / FFT as f64;
        let mut bins = [(0, 0); BANDS];
        for b in 0..BANDS {
            let a = ((EDGES[b] / hz).round() as usize).max(1);
            let z = ((EDGES[b + 1] / hz).round() as usize).max(a + 1).min(FFT / 2);
            bins[b] = (a, z);
        }
        Self { rate, window, cos, sin, buf: vec![0.0; FFT], filled: 0, re: vec![0.0; FFT], im: vec![0.0; FFT], bins, peak_db: [-60.0; BANDS], levels: [0.0; BANDS], pulse: 0.0, bass_hist: [0.0; 48], hist_i: 0, since_beat: 1000, frames: 0 }
    }

    fn process(&mut self, samples: &[f32]) {
        let mut i = 0;
        while i < samples.len() {
            let n = (FFT - self.filled).min(samples.len() - i);
            self.buf[self.filled..self.filled + n].copy_from_slice(&samples[i..i + n]);
            self.filled += n;
            i += n;
            if self.filled == FFT {
                self.analyse();
                self.buf.copy_within(HOP.., 0);
                self.filled = FFT - HOP;
            }
        }
    }

    /// In-place iterative radix-2 FFT on (re, im).
    fn fft(&mut self) {
        let n = FFT;
        let mut j = 0;
        for i in 1..n {
            let mut bit = n >> 1;
            while j & bit != 0 {
                j ^= bit;
                bit >>= 1;
            }
            j ^= bit;
            if i < j {
                self.re.swap(i, j);
                self.im.swap(i, j);
            }
        }
        let mut len = 2;
        while len <= n {
            let step = n / len;
            for start in (0..n).step_by(len) {
                for k in 0..len / 2 {
                    let (wr, wi) = (self.cos[k * step], self.sin[k * step]);
                    let (a, b) = (start + k, start + k + len / 2);
                    let (tr, ti) = (self.re[b] * wr - self.im[b] * wi, self.re[b] * wi + self.im[b] * wr);
                    self.re[b] = self.re[a] - tr;
                    self.im[b] = self.im[a] - ti;
                    self.re[a] += tr;
                    self.im[a] += ti;
                }
            }
            len <<= 1;
        }
    }

    fn analyse(&mut self) {
        self.frames += 1;
        self.since_beat += 1;
        self.pulse *= 0.82;
        let rms = (self.buf.iter().map(|v| v * v).sum::<f32>() / FFT as f32).sqrt();
        if rms < 1e-4 {
            for l in self.levels.iter_mut() {
                *l *= 0.88;
            }
            return;
        }
        for i in 0..FFT {
            self.re[i] = self.buf[i] * self.window[i];
            self.im[i] = 0.0;
        }
        self.fft();
        let mut energy = [0f32; BANDS];
        let mut db = [0f32; BANDS];
        for b in 0..BANDS {
            let (a, z) = self.bins[b];
            let sum: f32 = (a..z).map(|k| self.re[k] * self.re[k] + self.im[k] * self.im[k]).sum();
            energy[b] = sum / (z - a) as f32;
            db[b] = 10.0 * (energy[b] + 1e-12).log10();
            self.peak_db[b] = db[b].max(self.peak_db[b] - 0.05);
        }
        let loudest_peak = self.peak_db.iter().cloned().fold(f32::MIN, f32::max);
        let loudest_now = db.iter().cloned().fold(f32::MIN, f32::max);
        for b in 0..BANDS {
            let reference = self.peak_db[b].max(loudest_peak - 18.0);
            let target = ((db[b] - (reference - 30.0)) / 30.0).clamp(0.0, 1.0);
            let k = if target > self.levels[b] { 0.6 } else { 0.12 };
            self.levels[b] += (target - self.levels[b]) * k;
        }
        let bass_counts = db[0] > loudest_now - 24.0;
        let avg = self.bass_hist.iter().sum::<f32>() / self.bass_hist.len() as f32;
        let min_gap = (0.25 * self.rate / HOP as f64).round() as usize;
        if self.frames > self.bass_hist.len() && bass_counts && energy[0] > avg * 1.5 && self.since_beat >= min_gap {
            self.since_beat = 0;
            self.pulse = 1.0;
        }
        self.bass_hist[self.hist_i] = energy[0];
        self.hist_i = (self.hist_i + 1) % self.bass_hist.len();
    }
}

// ---- the tap ------------------------------------------------------------------------------------------------------

/// Written by the audio thread, read by the publisher thread. f32 bits in atomics, no lock on the audio thread.
struct Shared {
    levels: [AtomicU32; BANDS],
    pulse: AtomicU32,
    buffers: AtomicU64,
    silent_samples: AtomicU64,
    running: AtomicBool,
}

struct Client {
    analyzer: Analyzer,
    shared: Arc<Shared>,
    mono: Vec<f32>,
    channels: usize,
    interleaved: bool,
}

extern "C" fn io_proc(_dev: Id, _now: *const c_void, input: *const AudioBufferList, _t: *const c_void, _out: *mut AudioBufferList, _ot: *const c_void, client: *mut c_void) -> OsStatus {
    if input.is_null() || client.is_null() {
        return 0;
    }
    let c = unsafe { &mut *(client as *mut Client) };
    let list = unsafe { &*input };
    c.shared.buffers.fetch_add(1, Ordering::Relaxed);
    let first = unsafe { &*list.buffers.as_ptr() };
    if first.data.is_null() {
        return 0;
    }
    let frames;
    if c.interleaved || list.count == 1 {
        let ch = if c.interleaved { c.channels.max(1) } else { 1 };
        frames = (first.bytes as usize / (4 * ch)).min(c.mono.len());
        let p = unsafe { std::slice::from_raw_parts(first.data as *const f32, frames * ch) };
        for f in 0..frames {
            let mut s = 0.0;
            for k in 0..ch {
                s += p[f * ch + k];
            }
            c.mono[f] = s / ch as f32;
        }
    } else {
        frames = (first.bytes as usize / 4).min(c.mono.len());
        c.mono[..frames].iter_mut().for_each(|v| *v = 0.0);
        let n = list.count as usize;
        for bi in 0..n {
            let b = unsafe { &*list.buffers.as_ptr().add(bi) };
            if b.data.is_null() {
                continue;
            }
            let p = unsafe { std::slice::from_raw_parts(b.data as *const f32, frames) };
            for f in 0..frames {
                c.mono[f] += p[f] / n as f32;
            }
        }
    }
    let all_zero = c.mono[..frames].iter().all(|v| *v == 0.0);
    if all_zero {
        c.shared.silent_samples.fetch_add(frames as u64, Ordering::Relaxed);
    } else {
        c.shared.silent_samples.store(0, Ordering::Relaxed);
    }
    let mono = std::mem::take(&mut c.mono);
    c.analyzer.process(&mono[..frames]);
    c.mono = mono;
    for b in 0..BANDS {
        c.shared.levels[b].store(c.analyzer.levels[b].to_bits(), Ordering::Relaxed);
    }
    c.shared.pulse.store(c.analyzer.pulse.to_bits(), Ordering::Relaxed);
    0
}

struct Engine {
    tap: Id,
    device: Id,
    proc_id: *mut c_void,
    client: *mut Client,
    shared: Arc<Shared>,
    bundle: String,
}
unsafe impl Send for Engine {}

impl Engine {
    fn stop(self) {
        self.shared.running.store(false, Ordering::Relaxed);
        unsafe {
            AudioDeviceStop(self.device, self.proc_id);
            AudioDeviceDestroyIOProcID(self.device, self.proc_id);
            AudioHardwareDestroyAggregateDevice(self.device);
            AudioHardwareDestroyProcessTap(self.tap);
            drop(Box::from_raw(self.client));
        }
    }
}

static ENGINE: Mutex<Option<Engine>> = Mutex::new(None);

#[derive(Serialize, Clone)]
struct Beat {
    /// Four band levels, 0 to 1: kick, bass, mids, highs.
    l: [f32; BANDS],
    /// 1 on a beat, decaying.
    p: f32,
    /// "on" or "unavailable".
    state: &'static str,
}

fn cls(name: &CStr) -> &'static AnyClass {
    AnyClass::get(name).expect("class")
}

unsafe fn ns_string(s: &str) -> *mut AnyObject {
    let c = CString::new(s).unwrap_or_default();
    msg_send![cls(c"NSString"), stringWithUTF8String: c.as_ptr()]
}

unsafe fn ns_number_u32(v: u32) -> *mut AnyObject {
    msg_send![cls(c"NSNumber"), numberWithUnsignedInt: v]
}

unsafe fn ns_dict(pairs: &[(&str, *mut AnyObject)]) -> *mut AnyObject {
    let d: *mut AnyObject = msg_send![cls(c"NSMutableDictionary"), dictionary];
    for (k, v) in pairs {
        let key = ns_string(k);
        let _: () = msg_send![d, setObject: *v, forKey: key];
    }
    d
}

unsafe fn ns_array(items: &[*mut AnyObject]) -> *mut AnyObject {
    msg_send![cls(c"NSArray"), arrayWithObjects: items.as_ptr(), count: items.len()]
}

unsafe fn cfstring_prop(obj: Id, selector: u32) -> Option<String> {
    let a = addr(selector);
    let mut v: *mut AnyObject = std::ptr::null_mut();
    let mut size = std::mem::size_of::<*mut AnyObject>() as u32;
    if AudioObjectGetPropertyData(obj, &a, 0, std::ptr::null(), &mut size, &mut v as *mut _ as *mut c_void) != 0 || v.is_null() {
        return None;
    }
    let utf8: *const std::ffi::c_char = msg_send![v, UTF8String];
    let out = if utf8.is_null() { None } else { Some(CStr::from_ptr(utf8).to_string_lossy().to_string()) };
    let _: () = msg_send![v, release]; // property getters return +1 CFStrings
    out
}

/// The audio process objects whose bundle id starts with the player's (Spotify plays through helper processes).
unsafe fn process_objects(prefix: &str) -> Vec<Id> {
    let a = addr(fourcc(b"prs#"));
    let mut size = 0u32;
    if AudioObjectGetPropertyDataSize(SYSTEM, &a, 0, std::ptr::null(), &mut size) != 0 || size == 0 {
        return vec![];
    }
    let mut ids = vec![0 as Id; size as usize / 4];
    if AudioObjectGetPropertyData(SYSTEM, &a, 0, std::ptr::null(), &mut size, ids.as_mut_ptr() as *mut c_void) != 0 {
        return vec![];
    }
    ids.into_iter().filter(|id| cfstring_prop(*id, fourcc(b"pbid")).map_or(false, |b| b.starts_with(prefix))).collect()
}

unsafe fn default_output_uid() -> Option<String> {
    let a = addr(fourcc(b"sOut"));
    let mut dev: Id = 0;
    let mut size = 4u32;
    if AudioObjectGetPropertyData(SYSTEM, &a, 0, std::ptr::null(), &mut size, &mut dev as *mut _ as *mut c_void) != 0 {
        return None;
    }
    cfstring_prop(dev, fourcc(b"uid "))
}

/// Tell `changed` (on an audio system thread) whenever `mic_running` may have a new answer: the default microphone started or
/// stopped being used, or another one became the default.
pub fn watch_mic(changed: fn()) {
    #[link(name = "CoreAudio", kind = "framework")]
    extern "C" {
        fn AudioObjectAddPropertyListener(obj: Id, addr: *const Address, f: extern "C" fn(Id, u32, *const Address, *mut c_void) -> OsStatus, client: *mut c_void) -> OsStatus;
        fn AudioObjectRemovePropertyListener(obj: Id, addr: *const Address, f: extern "C" fn(Id, u32, *const Address, *mut c_void) -> OsStatus, client: *mut c_void) -> OsStatus;
    }
    static CHANGED: std::sync::OnceLock<fn()> = std::sync::OnceLock::new();
    static MIC: Mutex<Id> = Mutex::new(0);
    extern "C" fn on_use(_: Id, _: u32, _: *const Address, _: *mut c_void) -> OsStatus {
        if let Some(f) = CHANGED.get() { f(); }
        0
    }
    extern "C" fn on_default(_: Id, _: u32, _: *const Address, _: *mut c_void) -> OsStatus {
        let (now, used) = (unsafe { default_input() }.unwrap_or(0), addr(fourcc(b"gone")));
        let mut mic = MIC.lock().unwrap();
        if *mic != now {
            unsafe {
                if *mic != 0 { AudioObjectRemovePropertyListener(*mic, &used, on_use, std::ptr::null_mut()); }
                if now != 0 { AudioObjectAddPropertyListener(now, &used, on_use, std::ptr::null_mut()); }
            }
            *mic = now;
        }
        drop(mic);
        on_use(0, 0, std::ptr::null(), std::ptr::null_mut())
    }
    if CHANGED.set(changed).is_err() { return; }
    unsafe { AudioObjectAddPropertyListener(SYSTEM, &addr(fourcc(b"dIn ")), on_default, std::ptr::null_mut()); }
    on_default(0, 0, std::ptr::null(), std::ptr::null_mut());
}

unsafe fn default_input() -> Option<Id> {
    let a = addr(fourcc(b"dIn "));
    let mut dev: Id = 0;
    let mut size = 4u32;
    (AudioObjectGetPropertyData(SYSTEM, &a, 0, std::ptr::null(), &mut size, &mut dev as *mut _ as *mut c_void) == 0 && dev != 0).then_some(dev)
}

fn number(dev: Id, what: &[u8; 4], scope: &[u8; 4]) -> Option<u32> {
    let (a, mut v, mut size) = (Address { selector: fourcc(what), scope: fourcc(scope), element: 0 }, 0u32, 4u32);
    (unsafe { AudioObjectGetPropertyData(dev, &a, 0, std::ptr::null(), &mut size, &mut v as *mut _ as *mut c_void) } == 0).then_some(v)
}
/// Sound goes into somebody's ears and not into the room: headphones on the jack, or Bluetooth ones with a microphone.
pub fn headphones() -> bool {
    let Some(dev) = number(SYSTEM, b"dOut", b"glob") else { return false };
    match number(dev, b"tran", b"glob") {
        Some(t) if t == fourcc(b"blue") || t == fourcc(b"blea") => true,
        Some(t) if t == fourcc(b"bltn") => number(dev, b"ssrc", b"outp") == Some(fourcc(b"hdpn")),
        _ => false,
    }
}
/// True while any app is capturing from the default microphone. Reads one Core Audio flag (kAudioDevicePropertyDeviceIsRunningSomewhere);
/// it never opens the microphone and needs no permission.
pub fn mic_running() -> bool {
    unsafe {
        let Some(dev) = default_input() else { return false };
        let r = addr(fourcc(b"gone"));
        let mut running = 0u32;
        let mut size = 4u32;
        AudioObjectGetPropertyData(dev, &r, 0, std::ptr::null(), &mut size, &mut running as *mut _ as *mut c_void) == 0 && running != 0
    }
}

/// Somebody else is using a microphone, so there is a call or a recording going on. The system's own listeners do not count,
/// apart from the few that carry calls.
pub fn others_listen() -> bool {
    const CALLS: [&str; 7] = ["com.apple.FaceTime", "com.apple.facetime", "com.apple.avconferenced", "com.apple.WebKit", "com.apple.Safari", "com.apple.VoiceMemos", "com.apple.QuickTimePlayerX"];
    let me = std::process::id();
    unsafe { process_objects("") }.into_iter().any(|p| {
        if number(p, b"piri", b"glob") != Some(1) || number(p, b"ppid", b"glob") == Some(me) { return false; }
        let id = unsafe { cfstring_prop(p, fourcc(b"pbid")) }.unwrap_or_default();
        !id.is_empty() && !id.starts_with("app.isle.") && (!id.starts_with("com.apple.") || CALLS.iter().any(|c| id.starts_with(c)))
    })
}

fn start_engine(bundle: &str) -> Result<Engine, String> {
    autoreleasepool(|_| unsafe {
        let procs = process_objects(bundle);
        if procs.is_empty() {
            return Err(format!("no audio process for {bundle}"));
        }
        let nums: Vec<*mut AnyObject> = procs.iter().map(|p| ns_number_u32(*p)).collect();
        let list = ns_array(&nums);
        let alloc: *mut AnyObject = msg_send![cls(c"CATapDescription"), alloc];
        let desc: *mut AnyObject = msg_send![alloc, initStereoMixdownOfProcesses: list];
        if desc.is_null() {
            return Err("tap description".into());
        }
        let uuid: *mut AnyObject = msg_send![cls(c"NSUUID"), UUID];
        let _: () = msg_send![desc, setUUID: uuid];
        let _: () = msg_send![desc, setPrivate: true];
        let _: () = msg_send![desc, setMuteBehavior: 0i64]; // unmuted: the user still hears the music
        let mut tap: Id = 0;
        let err = AudioHardwareCreateProcessTap(desc, &mut tap);
        if err != 0 {
            let _: () = msg_send![desc, release];
            return Err(format!("create tap: {err}"));
        }
        let fail = |tap: Id, device: Id, why: String| {
            if device != 0 {
                AudioHardwareDestroyAggregateDevice(device);
            }
            AudioHardwareDestroyProcessTap(tap);
            Err(why)
        };
        let mut fmt: Asbd = std::mem::zeroed();
        let mut size = std::mem::size_of::<Asbd>() as u32;
        let a = addr(fourcc(b"tfmt"));
        let err = AudioObjectGetPropertyData(tap, &a, 0, std::ptr::null(), &mut size, &mut fmt as *mut _ as *mut c_void);
        // kAudioFormatLinearPCM 'lpcm', float flag 1, non-interleaved flag 32
        if err != 0 || fmt.format_id != fourcc(b"lpcm") || fmt.format_flags & 1 == 0 || fmt.bits != 32 {
            let _: () = msg_send![desc, release];
            return fail(tap, 0, format!("tap format: {err}"));
        }
        let Some(out_uid) = default_output_uid() else {
            let _: () = msg_send![desc, release];
            return fail(tap, 0, "no output device".into());
        };
        let tap_uuid: *mut AnyObject = msg_send![uuid, UUIDString];
        let sub_dev = ns_dict(&[("uid", ns_string(&out_uid))]);
        let t: *mut AnyObject = msg_send![cls(c"NSNumber"), numberWithBool: true];
        let sub_tap = ns_dict(&[("uid", tap_uuid), ("drift", t)]);
        let agg_id: *mut AnyObject = msg_send![cls(c"NSUUID"), UUID];
        let agg_uid: *mut AnyObject = msg_send![agg_id, UUIDString];
        let f: *mut AnyObject = msg_send![cls(c"NSNumber"), numberWithBool: false];
        let dict = ns_dict(&[
            ("name", ns_string("Isle beat")),
            ("uid", agg_uid),
            ("master", ns_string(&out_uid)),
            ("private", t),
            ("stacked", f),
            ("tapautostart", t),
            ("subdevices", ns_array(&[sub_dev])),
            ("taps", ns_array(&[sub_tap])),
        ]);
        let mut device: Id = 0;
        let err = AudioHardwareCreateAggregateDevice(dict, &mut device);
        let _: () = msg_send![desc, release];
        if err != 0 {
            return fail(tap, 0, format!("create aggregate: {err}"));
        }
        let shared = Arc::new(Shared { levels: Default::default(), pulse: AtomicU32::new(0), buffers: AtomicU64::new(0), silent_samples: AtomicU64::new(0), running: AtomicBool::new(true) });
        let channels = fmt.channels.max(1) as usize;
        let client = Box::into_raw(Box::new(Client { analyzer: Analyzer::new(fmt.sample_rate), shared: shared.clone(), mono: vec![0.0; 16384], channels, interleaved: fmt.format_flags & 32 == 0 }));
        let mut proc_id: *mut c_void = std::ptr::null_mut();
        let err = AudioDeviceCreateIOProcID(device, io_proc, client as *mut c_void, &mut proc_id);
        if err != 0 || proc_id.is_null() {
            drop(Box::from_raw(client));
            return fail(tap, device, format!("io proc: {err}"));
        }
        let err = AudioDeviceStart(device, proc_id);
        if err != 0 {
            AudioDeviceDestroyIOProcID(device, proc_id);
            drop(Box::from_raw(client));
            return fail(tap, device, format!("start: {err}"));
        }
        Ok(Engine { tap, device, proc_id, client, shared, bundle: bundle.to_string() })
    })
}

fn bundle_for(player: &str) -> Option<&'static str> {
    match player {
        "Spotify" => Some("com.spotify.client"),
        "Music" => Some("com.apple.Music"),
        _ => None,
    }
}

/// Start (Some player) or stop (None) listening. Returns whether a tap is running afterwards.
pub fn listen(app: &AppHandle, player: Option<&str>) -> bool {
    let want = player.and_then(bundle_for);
    let mut slot = ENGINE.lock().unwrap();
    if let (Some(e), Some(b)) = (slot.as_ref(), want) {
        if e.bundle == b && e.shared.running.load(Ordering::Relaxed) {
            return true;
        }
    }
    if let Some(e) = slot.take() {
        e.stop();
    }
    let Some(b) = want else { return false };
    match start_engine(b) {
        Ok(e) => {
            let shared = e.shared.clone();
            *slot = Some(e);
            let app = app.clone();
            std::thread::spawn(move || publish(app, shared));
            true
        }
        Err(_) => {
            let _ = app.emit("isle://beat", Beat { l: [0.0; BANDS], p: 0.0, state: "unavailable" });
            false
        }
    }
}

/// 30 Hz while a tap runs. Gives up (and tells the page) when there are no buffers or only silence for 3 s.
fn publish(app: AppHandle, s: Arc<Shared>) {
    let t0 = Instant::now();
    let mut last = [0f32; BANDS];
    let mut last_p = 0f32;
    while s.running.load(Ordering::Relaxed) {
        std::thread::sleep(Duration::from_millis(33));
        let waited = t0.elapsed();
        let rate_guess = 44_100u64;
        if (waited > Duration::from_secs(3) && s.buffers.load(Ordering::Relaxed) == 0) || s.silent_samples.load(Ordering::Relaxed) > 3 * rate_guess {
            let _ = app.emit("isle://beat", Beat { l: [0.0; BANDS], p: 0.0, state: "unavailable" });
            s.running.store(false, Ordering::Relaxed);
            break;
        }
        let mut l = [0f32; BANDS];
        for b in 0..BANDS {
            l[b] = f32::from_bits(s.levels[b].load(Ordering::Relaxed));
        }
        let p = f32::from_bits(s.pulse.load(Ordering::Relaxed));
        let moved = l.iter().zip(last.iter()).any(|(a, b)| (a - b).abs() > 0.004) || (p - last_p).abs() > 0.004;
        if moved {
            last = l;
            last_p = p;
            let _ = app.emit("isle://beat", Beat { l, p, state: "on" });
        }
    }
}
