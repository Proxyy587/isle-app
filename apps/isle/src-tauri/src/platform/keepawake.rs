//! Keep the computer awake on request. The app owns the helper: macOS `caffeinate`, Linux `systemd-inhibit`, Windows a
//! thread that holds SetThreadExecutionState. Stopping (or quitting Isle) always releases it. Nothing is written anywhere.
use serde::Serialize;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub on: bool,
    /// Unix milliseconds when a timed hold ends; None while off or "until off".
    pub until_ms: Option<u64>,
    /// False when this system has no way to do it (for example Linux without systemd-inhibit).
    pub supported: bool,
}

/// `caffeinate -d -i [-t secs] -w <our pid>`: no display or idle sleep; `-w` makes it exit if Isle dies without cleaning up.
pub fn caffeinate_args(secs: Option<u64>, pid: u32) -> Vec<String> {
    let mut a: Vec<String> = vec!["-d".into(), "-i".into()];
    if let Some(s) = secs {
        a.push("-t".into());
        a.push(s.to_string());
    }
    a.push("-w".into());
    a.push(pid.to_string());
    a
}

/// `systemd-inhibit ... sh -c <watch>`: holds the lock while the inner command runs. Timed: `sleep secs`. Until off: wait
/// for Isle's pid to disappear (so a crash cannot leave the lock behind).
pub fn inhibit_args(secs: Option<u64>, pid: u32) -> Vec<String> {
    let mut a: Vec<String> = ["--what=idle:sleep", "--who=Isle", "--why=Keep awake", "--mode=block"].iter().map(|s| s.to_string()).collect();
    match secs {
        Some(s) => a.extend(["sleep".into(), s.to_string()]),
        None => a.extend(["sh".into(), "-c".into(), "while kill -0 \"$0\" 2>/dev/null; do sleep 5; done".into(), pid.to_string()]),
    }
    a
}

pub fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

#[cfg(not(windows))]
type Guard = std::process::Child;
#[cfg(windows)]
struct Guard {
    stop: std::sync::mpsc::Sender<()>,
    done: std::sync::Arc<std::sync::atomic::AtomicBool>,
}

struct Hold {
    guard: Guard,
    until_ms: Option<u64>,
}

#[derive(Default)]
pub struct Awake(Mutex<Option<Hold>>);

#[cfg(target_os = "macos")]
fn spawn(secs: Option<u64>) -> Option<Guard> {
    std::process::Command::new("caffeinate").args(caffeinate_args(secs, std::process::id())).stdin(std::process::Stdio::null()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).spawn().ok()
}
#[cfg(all(unix, not(target_os = "macos")))]
fn spawn(secs: Option<u64>) -> Option<Guard> {
    std::process::Command::new("systemd-inhibit").args(inhibit_args(secs, std::process::id())).stdin(std::process::Stdio::null()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).spawn().ok()
}
#[cfg(windows)]
fn spawn(secs: Option<u64>) -> Option<Guard> {
    use std::sync::{atomic::{AtomicBool, Ordering}, mpsc, Arc};
    use std::time::Duration;
    #[link(name = "kernel32")]
    extern "system" {
        fn SetThreadExecutionState(flags: u32) -> u32;
    }
    const ES_CONTINUOUS: u32 = 0x8000_0000;
    const ES_SYSTEM_REQUIRED: u32 = 0x0000_0001;
    const ES_DISPLAY_REQUIRED: u32 = 0x0000_0002;
    let (tx, rx) = mpsc::channel::<()>();
    let done = Arc::new(AtomicBool::new(false));
    let flag = done.clone();
    // The state belongs to the thread that set it, so this thread lives for the whole hold and clears it itself.
    std::thread::spawn(move || {
        unsafe { SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED) };
        match secs {
            Some(s) => { let _ = rx.recv_timeout(Duration::from_secs(s)); }
            None => { let _ = rx.recv(); }
        }
        unsafe { SetThreadExecutionState(ES_CONTINUOUS) };
        flag.store(true, Ordering::SeqCst);
    });
    Some(Guard { stop: tx, done })
}

#[cfg(not(windows))]
fn release(g: &mut Guard) {
    let _ = g.kill();
    let _ = g.wait();
}
#[cfg(windows)]
fn release(g: &mut Guard) {
    let _ = g.stop.send(());
}
#[cfg(not(windows))]
fn finished(g: &mut Guard) -> bool {
    !matches!(g.try_wait(), Ok(None))
}
#[cfg(windows)]
fn finished(g: &mut Guard) -> bool {
    g.done.load(std::sync::atomic::Ordering::SeqCst)
}

/// Whether this system can hold the computer awake. Linux needs systemd-inhibit on the PATH.
fn supported() -> bool {
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        return super::run("systemd-inhibit", &["--version"]).is_some();
    }
    #[allow(unreachable_code)]
    true
}

impl Awake {
    fn status_of(slot: &mut Option<Hold>) -> Status {
        if slot.as_mut().is_some_and(|h| finished(&mut h.guard)) {
            *slot = None;
        }
        Status { on: slot.is_some(), until_ms: slot.as_ref().and_then(|h| h.until_ms), supported: true }
    }
    pub fn status(&self) -> Status {
        Self::status_of(&mut self.0.lock().unwrap())
    }
    /// Start (replacing any hold already running). `secs: None` holds until `stop`.
    pub fn start(&self, secs: Option<u64>) -> Status {
        let mut slot = self.0.lock().unwrap();
        if let Some(mut h) = slot.take() {
            release(&mut h.guard);
        }
        if !supported() {
            return Status { on: false, until_ms: None, supported: false };
        }
        let secs = secs.filter(|s| *s > 0);
        if let Some(guard) = spawn(secs) {
            *slot = Some(Hold { guard, until_ms: secs.map(|s| now_ms() + s * 1000) });
        }
        Self::status_of(&mut slot)
    }
    pub fn stop(&self) -> Status {
        let mut slot = self.0.lock().unwrap();
        if let Some(mut h) = slot.take() {
            release(&mut h.guard);
        }
        Status { on: false, until_ms: None, supported: true }
    }
}

impl Drop for Awake {
    fn drop(&mut self) {
        self.stop();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn caffeinate_untimed_and_timed() {
        assert_eq!(caffeinate_args(None, 42), ["-d", "-i", "-w", "42"]);
        assert_eq!(caffeinate_args(Some(900), 42), ["-d", "-i", "-t", "900", "-w", "42"]);
    }
    #[test]
    fn inhibit_timed_sleeps_and_untimed_watches_our_pid() {
        let t = inhibit_args(Some(3600), 7);
        assert_eq!(&t[t.len() - 2..], ["sleep", "3600"]);
        let u = inhibit_args(None, 7);
        assert_eq!(u.last().unwrap(), "7");
        assert!(u.iter().any(|a| a.contains("kill -0")));
        assert!(u.contains(&"--what=idle:sleep".to_string()));
    }
    #[cfg(target_os = "macos")]
    #[test]
    fn a_hold_starts_reports_and_stops() {
        let a = Awake::default();
        let s = a.start(Some(60));
        assert!(s.on && s.until_ms.is_some());
        assert!(a.status().on);
        assert!(!a.stop().on);
        assert!(!a.status().on);
    }
}
