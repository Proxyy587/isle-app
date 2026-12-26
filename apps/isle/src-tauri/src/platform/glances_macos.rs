//! Volume, brightness, power and audio devices as they change, told to the page as `isle://system`.
//!
//! The system calls Isle; nothing is asked again and again. Every callback only drops a note in a queue, and one thread, asleep
//! until a note comes, reads the new state and compares it with the last one. The state at launch and right after the screen
//! comes back is only remembered, never told.
use objc2::rc::{autoreleasepool, Retained};
use objc2::runtime::{AnyClass, AnyObject, NSObject};
use objc2::{define_class, msg_send, sel, ClassType};
use std::collections::VecDeque;
use std::ffi::{c_char, c_int, c_void, CStr};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::sync::OnceLock;
use std::time::{Duration, Instant};
use tauri::AppHandle;

use super::super::SystemEvent;
use super::{ns_str, watch};

type Id = u32;
type OsStatus = i32;
type Cf = *const c_void;

#[repr(C)]
struct Address { selector: u32, scope: u32, element: u32 }
type Listener = extern "C" fn(Id, u32, *const Address, *mut c_void) -> OsStatus;

#[allow(clashing_extern_declarations)] // beat_macos.rs has its own `Address`, the same three numbers
#[link(name = "CoreAudio", kind = "framework")]
extern "C" {
    fn AudioObjectGetPropertyDataSize(obj: Id, addr: *const Address, qsize: u32, q: *const c_void, size: *mut u32) -> OsStatus;
    fn AudioObjectGetPropertyData(obj: Id, addr: *const Address, qsize: u32, q: *const c_void, size: *mut u32, data: *mut c_void) -> OsStatus;
    fn AudioObjectAddPropertyListener(obj: Id, addr: *const Address, f: Listener, client: *mut c_void) -> OsStatus;
    fn AudioObjectRemovePropertyListener(obj: Id, addr: *const Address, f: Listener, client: *mut c_void) -> OsStatus;
}
#[link(name = "CoreFoundation", kind = "framework")]
extern "C" {
    static kCFRunLoopCommonModes: Cf;
    fn CFRelease(o: Cf);
    fn CFRunLoopGetMain() -> *mut c_void;
    fn CFRunLoopAddSource(rl: *mut c_void, src: *mut c_void, mode: Cf);
}
#[link(name = "IOKit", kind = "framework")]
extern "C" {
    fn IOPSNotificationCreateRunLoopSource(f: extern "C" fn(*mut c_void), ctx: *mut c_void) -> *mut c_void;
    fn IOPSCopyPowerSourcesInfo() -> Cf;
    fn IOPSCopyPowerSourcesList(info: Cf) -> Cf;
    fn IOPSGetPowerSourceDescription(info: Cf, source: Cf) -> *mut AnyObject;
}
#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGGetOnlineDisplayList(max: u32, ids: *mut u32, count: *mut u32) -> i32;
    fn CGDisplayIsBuiltin(id: u32) -> u32;
    fn CGDisplayRegisterReconfigurationCallback(f: extern "C" fn(u32, u32, *mut c_void), ctx: *mut c_void) -> i32;
}
extern "C" {
    fn dlopen(path: *const c_char, mode: c_int) -> *mut c_void;
    fn dlsym(lib: *mut c_void, name: *const c_char) -> *mut c_void;
}

// ---- the queue ------------------------------------------------------------------------------------------------------

const VOLUME: u8 = 1;
const OUTPUT: u8 = 2;
const DEVICES: u8 = 4;
const BRIGHT: u8 = 8;
const POWER: u8 = 16;
const SAVER: u8 = 32;
const WAKE: u8 = 64;

static NOTES: OnceLock<Sender<u8>> = OnceLock::new();
fn note(what: u8) { if let Some(n) = NOTES.get() { let _ = n.send(what); } }

extern "C" fn on_volume(_: Id, _: u32, _: *const Address, _: *mut c_void) -> OsStatus { note(VOLUME); 0 }
extern "C" fn on_output(_: Id, _: u32, _: *const Address, _: *mut c_void) -> OsStatus { note(OUTPUT); 0 }
extern "C" fn on_devices(_: Id, _: u32, _: *const Address, _: *mut c_void) -> OsStatus { note(DEVICES); 0 }
extern "C" fn on_power(_: *mut c_void) { note(POWER); }
extern "C" fn on_bright(_: *mut c_void, _: usize, _: Cf, _: Cf, _: Cf) { note(BRIGHT); }
extern "C" fn on_displays(_: u32, flags: u32, _: *mut c_void) { if flags & 1 == 0 { watch_display(); } } // 1: about to change

define_class!(
    // SAFETY: a plain NSObject subclass with no fields; the methods only drop a note.
    #[unsafe(super(NSObject))]
    #[name = "IsleGlanceWatcher"]
    struct Watcher;

    impl Watcher {
        #[unsafe(method(wake:))]
        fn wake(&self, _n: *mut AnyObject) { note(WAKE); }
        #[unsafe(method(saver:))]
        fn saver(&self, _n: *mut AnyObject) { note(SAVER); }
    }
);

/// Call once, on the main thread.
pub fn start(_app: &AppHandle) {
    let (tx, rx) = channel();
    if NOTES.set(tx).is_err() { return; }
    if std::thread::Builder::new().name("isle-glances".into()).spawn(move || run(rx)).is_err() { return; }
    unsafe {
        let src = IOPSNotificationCreateRunLoopSource(on_power, std::ptr::null_mut());
        if !src.is_null() { CFRunLoopAddSource(CFRunLoopGetMain(), src, kCFRunLoopCommonModes); }
        let w: Retained<Watcher> = msg_send![Watcher::class(), new];
        let w = Retained::into_raw(w); // lives as long as Isle does
        let nil: *mut AnyObject = std::ptr::null_mut();
        if let Some(c) = AnyClass::get(c"NSNotificationCenter") {
            let center: *mut AnyObject = msg_send![c, defaultCenter];
            let _: () = msg_send![center, addObserver: w, selector: sel!(saver:), name: ns_str("NSProcessInfoPowerStateDidChangeNotification"), object: nil];
        }
        if let Some(c) = AnyClass::get(c"NSWorkspace") {
            let space: *mut AnyObject = msg_send![c, sharedWorkspace];
            let center: *mut AnyObject = msg_send![space, notificationCenter];
            for name in ["NSWorkspaceDidWakeNotification", "NSWorkspaceScreensDidWakeNotification"] {
                let _: () = msg_send![center, addObserver: w, selector: sel!(wake:), name: ns_str(name), object: nil];
            }
        }
        watch_display();
        CGDisplayRegisterReconfigurationCallback(on_displays, std::ptr::null_mut());
    }
}

// ---- the thread -----------------------------------------------------------------------------------------------------

/// After the screen comes back everything settles: brightness, monitors, headphones.
const SETTLE: Duration = Duration::from_secs(3);

fn run(rx: Receiver<u8>) {
    let mut s = autoreleasepool(|_| State::new());
    loop {
        let wait = s.wait();
        let mut what = match wait {
            None => match rx.recv() { Ok(w) => w, Err(_) => return },
            Some(d) => match rx.recv_timeout(d) { Ok(w) => w, Err(RecvTimeoutError::Timeout) => 0, Err(_) => return },
        };
        for w in rx.try_iter() { what |= w; }
        // A held key or a dragged slider: what comes meanwhile waits in the queue and is told as one change.
        if autoreleasepool(|_| s.step(what)) { std::thread::sleep(Duration::from_millis(30)); }
    }
}

struct State {
    /// Nothing is told before this.
    quiet: Instant,
    output: Id,
    volume: Option<(u8, bool)>,
    /// A device that just became the output brings its own volume.
    volume_quiet: Instant,
    outputs: Vec<Output>,
    output_uid: Option<String>,
    /// When to look at the devices: they come and go in bursts. With the first change of the burst, and whether to stay silent.
    look: Option<(Instant, Instant, bool)>,
    device_said: Option<Instant>,
    began: Instant,
    steps: Steps,
    bright_quiet: Instant,
    power: Option<Charge>,
    saver: bool,
}

impl State {
    fn new() -> Self {
        let now = Instant::now();
        let mut s = State { quiet: now + SETTLE, output: 0, volume: None, volume_quiet: now, outputs: outputs(), output_uid: None, look: None, device_said: None, began: now, steps: Steps::default(), bright_quiet: now, power: None, saver: low_power_mode() };
        unsafe {
            AudioObjectAddPropertyListener(SYSTEM, &addr(b"dOut", b"glob"), on_output, std::ptr::null_mut());
            AudioObjectAddPropertyListener(SYSTEM, &addr(b"dev#", b"glob"), on_devices, std::ptr::null_mut());
        }
        s.attach();
        s.output_uid = text(s.output, b"uid ");
        if let Some(b) = brightness() { s.steps.rest(0, b); }
        s.power = battery().map(|(ac, percent)| Charge::new(ac, percent));
        s
    }

    /// How long to sleep when no note comes. None: until one does.
    fn wait(&self) -> Option<Duration> {
        let look = self.look.map(|(at, ..)| at.saturating_duration_since(Instant::now()));
        let poll = POLL.load(Ordering::Relaxed).then(|| if watch::screen_off() { Duration::from_secs(5) } else { Duration::from_millis(500) });
        match (look, poll) { (Some(a), Some(b)) => Some(a.min(b)), (a, b) => a.or(b) }
    }

    /// Returns whether a bar moved, so the caller can let a flood pass.
    fn step(&mut self, what: u8) -> bool {
        let now = Instant::now();
        if what & WAKE != 0 { self.quiet = now + SETTLE; }
        let off = watch::screen_off();
        let hush = off || now < self.quiet;
        let mut bar = false;

        // Power first: plugging in or saving power changes the brightness too.
        if what & (POWER | WAKE) != 0 {
            if let Some((ac, percent)) = battery() {
                let was = self.power.as_ref().map(|p| p.ac);
                let said = match &mut self.power { Some(p) => p.step(ac, percent), None => { self.power = Some(Charge::new(ac, percent)); None } };
                if was != Some(ac) { self.bright_quiet = now + Duration::from_millis(2500); }
                if let (Some(what), false) = (said, hush) { tell(SystemEvent::Power { what, percent }); }
            }
        }
        if what & (SAVER | WAKE) != 0 {
            let on = low_power_mode();
            if on != self.saver {
                self.saver = on;
                self.bright_quiet = now + Duration::from_millis(2500);
                if !hush { tell(SystemEvent::Power { what: if on { "saver-on" } else { "saver-off" }, percent: self.power.as_ref().map_or(0, |p| p.percent) }); }
            }
        }
        if what & (OUTPUT | WAKE) != 0 && self.attach() { self.volume_quiet = now + Duration::from_millis(1500); }
        if what & (VOLUME | WAKE) != 0 {
            let v = volume(self.output);
            if v != self.volume {
                self.volume = v;
                if let (Some((level, muted)), false) = (v, hush || now < self.volume_quiet) {
                    tell(SystemEvent::Volume { level, muted, device: text(self.output, b"lnam") });
                    bar = true;
                }
            }
        }
        if what & (BRIGHT | WAKE) != 0 || (!off && POLL.load(Ordering::Relaxed)) {
            if let Some(b) = brightness() {
                let ms = now.duration_since(self.began).as_millis() as u64;
                if hush || now < self.bright_quiet { self.steps.rest(ms, b); }
                else if let Some(level) = self.steps.feed(ms, b) { tell(SystemEvent::Brightness { level }); bar = true; }
            }
        }
        if what & (DEVICES | OUTPUT) != 0 {
            let (first, silent) = self.look.map_or((now, false), |(_, f, s)| (f, s));
            self.look = Some(((now + Duration::from_millis(600)).min(first + Duration::from_secs(2)), first, silent || hush));
        }
        if let Some((at, _, silent)) = self.look {
            if Instant::now() >= at { self.look = None; self.devices(silent || off); }
        }
        bar
    }

    /// Listen to the current output instead of the last one. True when it is another one.
    fn attach(&mut self) -> bool {
        let now = number(SYSTEM, b"dOut", b"glob").unwrap_or(0);
        if now == self.output { return false; }
        // Volume, mute, and what the built-in jack plays into (older Macs swap that instead of the device).
        for (what, f) in [(b"vmvc", on_volume as Listener), (b"mute", on_volume), (b"ssrc", on_devices)] {
            let a = addr(what, b"outp");
            unsafe {
                if self.output != 0 { AudioObjectRemovePropertyListener(self.output, &a, f, std::ptr::null_mut()); }
                if now != 0 { AudioObjectAddPropertyListener(now, &a, f, std::ptr::null_mut()); }
            }
        }
        self.output = now;
        self.volume = volume(now);
        true
    }

    fn devices(&mut self, silent: bool) {
        let list = outputs();
        let uid = text(self.output, b"uid ");
        let said = change(&self.outputs, &list, self.output_uid.as_deref(), uid.as_deref());
        self.outputs = list;
        self.output_uid = uid;
        let Some((d, on, switched)) = said else { return };
        // Headphones that connect become the output a moment later, and a monitor does when they leave: one notice is enough.
        let recent = self.device_said.is_some_and(|t| t.elapsed() < Duration::from_secs(5));
        if silent || (switched && recent) { return; }
        self.device_said = Some(Instant::now());
        tell(SystemEvent::Device { name: d.name, r#type: d.kind, on, percent: None }); // macOS has no public way to ask for their battery
    }
}

fn tell(e: SystemEvent) { watch::emit("isle://system", e); }

// ---- sound ----------------------------------------------------------------------------------------------------------

const SYSTEM: Id = 1;
const fn fourcc(s: &[u8; 4]) -> u32 { (s[0] as u32) << 24 | (s[1] as u32) << 16 | (s[2] as u32) << 8 | s[3] as u32 }
fn addr(what: &[u8; 4], scope: &[u8; 4]) -> Address { Address { selector: fourcc(what), scope: fourcc(scope), element: 0 } }

fn number(dev: Id, what: &[u8; 4], scope: &[u8; 4]) -> Option<u32> {
    let (mut v, mut size) = (0u32, 4u32);
    (unsafe { AudioObjectGetPropertyData(dev, &addr(what, scope), 0, std::ptr::null(), &mut size, &mut v as *mut _ as *mut c_void) } == 0).then_some(v)
}

fn list(dev: Id, what: &[u8; 4], scope: &[u8; 4]) -> Vec<Id> {
    let (a, mut size) = (addr(what, scope), 0u32);
    unsafe {
        if AudioObjectGetPropertyDataSize(dev, &a, 0, std::ptr::null(), &mut size) != 0 { return vec![]; }
        let mut ids = vec![0 as Id; size as usize / 4];
        if ids.is_empty() || AudioObjectGetPropertyData(dev, &a, 0, std::ptr::null(), &mut size, ids.as_mut_ptr() as *mut c_void) != 0 { return vec![]; }
        ids.truncate(size as usize / 4);
        ids
    }
}

fn text(dev: Id, what: &[u8; 4]) -> Option<String> {
    let (mut s, mut size): (*mut AnyObject, u32) = (std::ptr::null_mut(), 8);
    unsafe {
        if AudioObjectGetPropertyData(dev, &addr(what, b"glob"), 0, std::ptr::null(), &mut size, &mut s as *mut _ as *mut c_void) != 0 || s.is_null() { return None; }
        let out = string(s);
        CFRelease(s as Cf);
        out
    }
}

unsafe fn string(s: *mut AnyObject) -> Option<String> {
    if s.is_null() { return None; }
    let p: *const c_char = msg_send![s, UTF8String];
    (!p.is_null()).then(|| CStr::from_ptr(p).to_string_lossy().into_owned())
}

/// The volume the keys and the slider change (0..100), and mute. None: this output has no volume of its own.
fn volume(dev: Id) -> Option<(u8, bool)> {
    let v = f32::from_bits(number(dev, b"vmvc", b"outp")?);
    Some(((v.clamp(0.0, 1.0) * 100.0).round() as u8, number(dev, b"mute", b"outp") == Some(1)))
}

/// Something outside the Mac that sound can go to.
#[derive(Clone, Debug, PartialEq)]
struct Output { uid: String, name: String, kind: &'static str }

fn outputs() -> Vec<Output> {
    list(SYSTEM, b"dev#", b"glob").into_iter().filter_map(|d| {
        let streams = list(d, b"stm#", b"outp");
        if streams.is_empty() || number(d, b"hidn", b"glob") == Some(1) { return None; }
        let (uid, name) = (text(d, b"uid ")?, text(d, b"lnam")?);
        let jack = number(d, b"ssrc", b"outp") == Some(fourcc(b"hdpn")) || uid.contains("Headphone");
        let kind = kind_of(number(d, b"tran", b"glob")?, jack, &name, number(streams[0], b"term", b"glob").unwrap_or(0))?;
        let built_in = number(d, b"tran", b"glob") == Some(fourcc(b"bltn"));
        Some(Output { uid, name: if built_in { "Headphones".into() } else { name }, kind })
    }).collect()
}

/// What an output is, from how it is connected, its name and what its stream says it ends in. None: part of the Mac, or made by
/// an app (like the one the music bars listen through).
fn kind_of(transport: u32, jack: bool, name: &str, terminal: u32) -> Option<&'static str> {
    const EARS: [&str; 7] = ["headphone", "headset", "airpods", "earpods", "earbud", "buds", "beats"];
    const ROOM: [&str; 5] = ["speaker", "homepod", "soundbar", "soundlink", "boom"];
    let n = name.to_lowercase();
    let is = |t: &[u8; 4]| transport == fourcc(t);
    if is(b"bltn") { return jack.then_some("headphones"); }
    if is(b"hdmi") || is(b"dprt") { return Some("display"); }
    if is(b"airp") { return Some("speaker"); }
    if !["blue", "blea", "usb ", "thun", "1394", "pci ", "eavb"].iter().any(|t| t.as_bytes() == transport.to_be_bytes()) { return None; }
    if ROOM.iter().any(|w| n.contains(w)) { return Some("speaker"); }
    if EARS.iter().any(|w| n.contains(w)) { return Some("headphones"); }
    // USB numbers these ends 0x0301 (speaker) and 0x0302 (headphones); Core Audio has its own names for them.
    if terminal == 0x0302 || terminal == fourcc(b"hdph") { return Some("headphones"); }
    if is(b"blue") || is(b"blea") { return Some("headphones"); }
    if n.contains("display") || n.contains("monitor") { return Some("display"); }
    Some(if terminal == 0x0301 || terminal == fourcc(b"spkr") { "speaker" } else { "other" })
}

/// The one thing to say about the outputs: what came (the one now playing first), else what went, else an outside one that was
/// picked among those already there (the last field is true for that).
fn change(old: &[Output], new: &[Output], was: Option<&str>, now: Option<&str>) -> Option<(Output, bool, bool)> {
    let without = |a: &[Output], b: &[Output]| a.iter().filter(|x| !b.iter().any(|y| y.uid == x.uid)).cloned().collect::<Vec<_>>();
    let pick = |l: Vec<Output>, uid: Option<&str>| l.iter().find(|d| Some(d.uid.as_str()) == uid).or_else(|| l.iter().find(|d| d.kind == "headphones")).or(l.first()).cloned();
    if let Some(d) = pick(without(new, old), now) { return Some((d, true, false)); }
    if let Some(d) = pick(without(old, new), was) { return Some((d, false, false)); }
    if was == now { return None; }
    new.iter().find(|d| Some(d.uid.as_str()) == now).map(|d| (d.clone(), true, true))
}

// ---- brightness -----------------------------------------------------------------------------------------------------

/// The built-in screen, 0 when there is none (or its lid is closed).
static SCREEN: AtomicU32 = AtomicU32::new(0);
/// The system would not say when brightness changes, so ask twice a second.
static POLL: AtomicBool = AtomicBool::new(false);

type Changed = extern "C" fn(*mut c_void, usize, Cf, Cf, Cf);
/// Apple has no public call for the brightness of the built-in screen. If this framework ever loses these, Isle says nothing about it.
struct Screen {
    get: unsafe extern "C" fn(u32, *mut f32) -> c_int,
    watch: Option<unsafe extern "C" fn(u32, usize, Changed) -> c_int>,
    unwatch: Option<unsafe extern "C" fn(u32, usize) -> c_int>,
}
fn screen() -> Option<&'static Screen> {
    static S: OnceLock<Option<Screen>> = OnceLock::new();
    S.get_or_init(|| unsafe {
        let lib = dlopen(c"/System/Library/PrivateFrameworks/DisplayServices.framework/DisplayServices".as_ptr(), 1);
        if lib.is_null() { return None; }
        let find = |n: &CStr| { let p = dlsym(lib, n.as_ptr()); (!p.is_null()).then_some(p) };
        Some(Screen {
            get: std::mem::transmute::<*mut c_void, unsafe extern "C" fn(u32, *mut f32) -> c_int>(find(c"DisplayServicesGetBrightness")?),
            watch: find(c"DisplayServicesRegisterForBrightnessChangeNotifications").map(|p| std::mem::transmute::<*mut c_void, unsafe extern "C" fn(u32, usize, Changed) -> c_int>(p)),
            unwatch: find(c"DisplayServicesUnregisterForBrightnessChangeNotifications").map(|p| std::mem::transmute::<*mut c_void, unsafe extern "C" fn(u32, usize) -> c_int>(p)),
        })
    }).as_ref()
}

/// The built-in screen, 0 when there is none (or its lid is shut).
pub fn built_in() -> u32 { SCREEN.load(Ordering::Relaxed) }
fn brightness() -> Option<f32> {
    let id = SCREEN.load(Ordering::Relaxed);
    if id == 0 { return None; }
    let mut v = -1f32;
    (unsafe { (screen()?.get)(id, &mut v) } == 0 && (0.0..=1.0).contains(&v)).then_some(v)
}

/// Main thread: at launch, and when a screen comes or goes.
fn watch_display() {
    let Some(s) = screen() else { return };
    let (mut ids, mut n) = ([0u32; 16], 0u32);
    let id = unsafe {
        if CGGetOnlineDisplayList(16, ids.as_mut_ptr(), &mut n) != 0 { return; }
        ids[..(n as usize).min(16)].iter().copied().find(|i| CGDisplayIsBuiltin(*i) != 0).unwrap_or(0)
    };
    let was = SCREEN.swap(id, Ordering::Relaxed);
    if id == was { return; }
    unsafe {
        if let (Some(f), true) = (s.unwatch, was != 0) { f(was, was as usize); }
        let heard = id == 0 || s.watch.is_some_and(|f| f(id, id as usize, on_bright) == 0);
        POLL.store(!heard, Ordering::Relaxed);
    }
    note(WAKE); // a new screen: remember its brightness, and wake the thread in case it has to ask from now on
}

/// Tells a key press or a dragged slider from the light sensor, which moves the brightness all day in small amounts.
#[derive(Default)]
struct Steps {
    /// (when, brightness): the first is what it was half a second ago.
    seen: VecDeque<(u64, f32)>,
    /// Until then every change is part of the same press.
    hot: u64,
    said: Option<u8>,
}
impl Steps {
    fn rest(&mut self, ms: u64, v: f32) { self.seen.clear(); self.seen.push_back((ms, v)); self.hot = 0; }
    fn feed(&mut self, ms: u64, v: f32) -> Option<u8> {
        self.seen.push_back((ms, v));
        while self.seen.get(1).is_some_and(|s| s.0 + 500 <= ms) { self.seen.pop_front(); }
        // One key press is 1/16; the sensor needs seconds for as much.
        if (v - self.seen[0].1).abs() >= 0.035 {
            if ms >= self.hot { self.said = None; }
            self.hot = ms + 1000;
        }
        let level = (v * 100.0).round() as u8;
        (ms < self.hot && self.said != Some(level)).then(|| { self.said = Some(level); level })
    }
}

// ---- power ----------------------------------------------------------------------------------------------------------

fn low_power_mode() -> bool {
    let Some(c) = AnyClass::get(c"NSProcessInfo") else { return false };
    unsafe { let p: *mut AnyObject = msg_send![c, processInfo]; msg_send![p, isLowPowerModeEnabled] }
}

/// The Mac's own battery: whether it is on the charger, and percent. None on a desktop Mac.
fn battery() -> Option<(bool, u8)> {
    unsafe {
        let info = IOPSCopyPowerSourcesInfo();
        if info.is_null() { return None; }
        let sources = IOPSCopyPowerSourcesList(info);
        let mut out = None;
        if !sources.is_null() {
            let arr = sources as *mut AnyObject;
            let n: usize = msg_send![arr, count];
            for i in 0..n {
                let s: *mut AnyObject = msg_send![arr, objectAtIndex: i];
                let d = IOPSGetPowerSourceDescription(info, s as Cf);
                if d.is_null() { continue; }
                let get = |k: &str| -> *mut AnyObject { msg_send![d, objectForKey: ns_str(k)] };
                if string(get("Type")).as_deref() != Some("InternalBattery") { continue; }
                let (now, max) = (get("Current Capacity"), get("Max Capacity"));
                if now.is_null() || max.is_null() { continue; }
                let (now, max): (f64, f64) = (msg_send![now, doubleValue], msg_send![max, doubleValue]);
                if max <= 0.0 { continue; }
                out = Some((string(get("Power Source State")).as_deref() == Some("AC Power"), (now / max * 100.0).round().clamp(0.0, 100.0) as u8));
                break;
            }
            CFRelease(sources);
        }
        CFRelease(info);
        out
    }
}

struct Charge {
    ac: bool,
    percent: u8,
    /// The lowest mark already passed since it was last on the charger (20 or 10; 100: none).
    low: u8,
    full: bool,
}
impl Charge {
    fn mark(percent: u8) -> u8 { if percent <= 10 { 10 } else if percent <= 20 { 20 } else { 100 } }
    fn new(ac: bool, percent: u8) -> Self { Charge { ac, percent, low: if ac { 100 } else { Self::mark(percent) }, full: percent >= 100 } }
    fn step(&mut self, ac: bool, percent: u8) -> Option<&'static str> {
        if ac != self.ac {
            *self = Self::new(ac, percent);
            return Some(if ac { "plugged" } else { "unplugged" });
        }
        self.percent = percent;
        if ac {
            let full = percent >= 100 && !self.full;
            self.full |= full;
            return full.then_some("full");
        }
        let mark = Self::mark(percent);
        let low = mark < self.low;
        self.low = self.low.min(mark);
        low.then_some("low")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn out(uid: &str, kind: &'static str) -> Output { Output { uid: uid.into(), name: uid.into(), kind } }

    #[test]
    fn power_is_told_once_per_change() {
        let mut c = Charge::new(false, 22);
        assert_eq!(c.step(false, 21), None);
        assert_eq!(c.step(false, 20), Some("low"));
        assert_eq!(c.step(false, 21), None);
        assert_eq!(c.step(false, 20), None);
        assert_eq!(c.step(false, 10), Some("low"));
        assert_eq!(c.step(false, 9), None);
        assert_eq!(c.step(true, 9), Some("plugged"));
        assert_eq!(c.step(true, 99), None);
        assert_eq!(c.step(true, 100), Some("full"));
        assert_eq!(c.step(true, 99), None);
        assert_eq!(c.step(true, 100), None);
        assert_eq!(c.step(false, 15), Some("unplugged"));
        assert_eq!(c.step(false, 14), None);
        assert_eq!(c.step(false, 8), Some("low"));
    }

    #[test]
    fn drift_is_silent_and_a_press_is_not() {
        let mut s = Steps::default();
        s.rest(0, 0.5);
        for i in 1..60u64 { assert_eq!(s.feed(i * 100, 0.5 + i as f32 * 0.004), None); } // the sensor: 4 percent a second
        s.rest(10_000, 0.5);
        let told: Vec<u8> = (1..=10).filter_map(|i| s.feed(20_000 + i * 20, 0.5 + i as f32 * 0.00625)).collect(); // one press, animated
        assert_eq!(told.last(), Some(&56));
        assert_eq!(s.feed(30_000, 0.57), None);
        assert_eq!(s.feed(40_000, 0.6325), Some(63)); // a press that jumps
    }

    #[test]
    fn outputs_are_named_for_what_they_are() {
        let k = |t: &[u8; 4], name, term| kind_of(fourcc(t), false, name, term);
        assert_eq!(k(b"blue", "Sam's AirPods Pro", 0), Some("headphones"));
        assert_eq!(k(b"blue", "JBL Speaker", 0), Some("speaker"));
        assert_eq!(k(b"hdmi", "LG", 0), Some("display"));
        assert_eq!(k(b"usb ", "Studio Display Speakers", 0x301), Some("speaker"));
        assert_eq!(k(b"usb ", "Scarlett", 0), Some("other"));
        assert_eq!(k(b"grup", "Isle beat", 0), None);
        assert_eq!(k(b"virt", "Microsoft Teams Audio", fourcc(b"spkr")), None);
        assert_eq!(k(b"bltn", "MacBook Air Speakers", 0x301), None);
        assert_eq!(kind_of(fourcc(b"bltn"), true, "External Headphones", 0), Some("headphones"));
    }

    #[test]
    fn one_notice_per_device_change() {
        let (pods, tv) = (out("pods", "headphones"), out("tv", "display"));
        let both = [tv.clone(), pods.clone()];
        assert_eq!(change(&[], &both, Some("mac"), Some("mac")), Some((pods.clone(), true, false)));
        assert_eq!(change(&both, &[tv.clone()], Some("pods"), Some("tv")), Some((pods.clone(), false, false)));
        assert_eq!(change(&both, &both, Some("mac"), Some("tv")), Some((tv.clone(), true, true)));
        assert_eq!(change(&both, &both, Some("tv"), Some("mac")), None);
        assert_eq!(change(&both, &both, Some("tv"), Some("tv")), None);
    }

    /// Only reads: what this computer says now has to make sense, whatever it is.
    #[test]
    fn reads_this_mac() {
        autoreleasepool(|_| {
            let dev = number(SYSTEM, b"dOut", b"glob").unwrap_or(0);
            println!("volume {:?} outputs {:?} battery {:?} saver {}", volume(dev), outputs(), battery(), low_power_mode());
            assert!(volume(dev).is_none_or(|v| v.0 <= 100));
            assert!(battery().is_none_or(|b| b.1 <= 100));
            watch_display();
            println!("screen {} brightness {:?} poll {}", SCREEN.load(Ordering::Relaxed), brightness(), POLL.load(Ordering::Relaxed));
        });
    }
}
