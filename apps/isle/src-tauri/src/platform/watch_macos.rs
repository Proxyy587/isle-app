//! What macOS tells Isle by itself, so nothing has to ask again and again: a player started, paused or changed track, a
//! player quit, the screen went off or was locked, the microphone came into use. The page hears `isle://media` ("ask what is
//! playing now") and `isle://mic` (true or false).
use objc2::rc::Retained;
use objc2::runtime::{AnyClass, AnyObject, NSObject};
use objc2::{define_class, msg_send, sel, ClassType};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Once, OnceLock};
use tauri::{AppHandle, Emitter};

use super::{beat, ns_str, PLAYERS};

static APP: OnceLock<AppHandle> = OnceLock::new();
static ASLEEP: AtomicBool = AtomicBool::new(false);
static LOCKED: AtomicBool = AtomicBool::new(false);

pub fn emit<T: serde::Serialize + Clone>(event: &str, payload: T) {
    if let Some(a) = APP.get() {
        let _ = a.emit(event, payload);
    }
}

/// The display sleeps or the screen is locked: nobody can point at the island.
pub fn screen_off() -> bool {
    ASLEEP.load(Ordering::Relaxed) || LOCKED.load(Ordering::Relaxed)
}

define_class!(
    // SAFETY: a plain NSObject subclass with no fields; every method only reads its argument.
    #[unsafe(super(NSObject))]
    #[name = "IsleSystemWatcher"]
    struct Watcher;

    impl Watcher {
        #[unsafe(method(player:))]
        fn player(&self, _n: *mut AnyObject) { emit("isle://media", ()); }
        #[unsafe(method(quit:))]
        fn quit(&self, n: *mut AnyObject) { if unsafe { is_player(n) } { emit("isle://media", ()); } }
        #[unsafe(method(sleep:))]
        fn sleep(&self, _n: *mut AnyObject) { ASLEEP.store(true, Ordering::Relaxed); }
        #[unsafe(method(wake:))]
        fn wake(&self, _n: *mut AnyObject) { ASLEEP.store(false, Ordering::Relaxed); }
        #[unsafe(method(lock:))]
        fn lock(&self, _n: *mut AnyObject) { LOCKED.store(true, Ordering::Relaxed); }
        #[unsafe(method(unlock:))]
        fn unlock(&self, _n: *mut AnyObject) { LOCKED.store(false, Ordering::Relaxed); }
    }
);

/// Is the app this workspace notification is about one of the players?
unsafe fn is_player(n: *mut AnyObject) -> bool {
    let info: *mut AnyObject = msg_send![n, userInfo];
    if info.is_null() { return false; }
    let app: *mut AnyObject = msg_send![info, objectForKey: ns_str("NSWorkspaceApplicationKey")];
    if app.is_null() { return false; }
    let id: *mut AnyObject = msg_send![app, bundleIdentifier];
    !id.is_null() && PLAYERS.iter().any(|(_, b)| { let same: bool = msg_send![id, isEqualToString: ns_str(b)]; same })
}

/// Call once, on the main thread.
pub fn start(app: &AppHandle) {
    if APP.set(app.clone()).is_ok() { observe(); }
}

fn observe() {
    unsafe {
        let w: Retained<Watcher> = msg_send![Watcher::class(), new];
        let w = Retained::into_raw(w); // lives as long as Isle does
        let Some(dist) = AnyClass::get(c"NSDistributedNotificationCenter") else { return };
        let dist: *mut AnyObject = msg_send![dist, defaultCenter];
        for (name, action) in [
            ("com.spotify.client.PlaybackStateChanged", sel!(player:)),
            ("com.apple.Music.playerInfo", sel!(player:)),
            ("com.apple.screenIsLocked", sel!(lock:)),
            ("com.apple.screenIsUnlocked", sel!(unlock:)),
        ] {
            let nil: *mut AnyObject = std::ptr::null_mut();
            // 4 = deliver immediately: Isle is never the active app, and the default holds notices back until it is.
            let _: () = msg_send![dist, addObserver: w, selector: action, name: ns_str(name), object: nil, suspensionBehavior: 4usize];
        }
        let Some(space) = AnyClass::get(c"NSWorkspace") else { return };
        let space: *mut AnyObject = msg_send![space, sharedWorkspace];
        let center: *mut AnyObject = msg_send![space, notificationCenter];
        for (name, action) in [
            ("NSWorkspaceDidTerminateApplicationNotification", sel!(quit:)),
            ("NSWorkspaceScreensDidSleepNotification", sel!(sleep:)),
            ("NSWorkspaceScreensDidWakeNotification", sel!(wake:)),
        ] {
            let nil: *mut AnyObject = std::ptr::null_mut();
            let _: () = msg_send![center, addObserver: w, selector: action, name: ns_str(name), object: nil];
        }
    }
}

/// Is any app recording from the microphone? The first question also starts the watch, so `isle://mic` follows by itself.
pub fn mic_active() -> bool {
    static WATCH: Once = Once::new();
    static LAST: AtomicBool = AtomicBool::new(false);
    fn changed() {
        let now = beat::mic_running();
        if LAST.swap(now, Ordering::Relaxed) != now { emit("isle://mic", now); }
    }
    WATCH.call_once(|| beat::watch_mic(changed));
    let now = beat::mic_running();
    LAST.store(now, Ordering::Relaxed);
    now
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Posts only to this process's own workspace centre: no other app hears it.
    #[test]
    fn hears_the_screen_go_off_and_on() {
        objc2::rc::autoreleasepool(|_| unsafe {
            observe();
            let space: *mut AnyObject = msg_send![AnyClass::get(c"NSWorkspace").unwrap(), sharedWorkspace];
            let center: *mut AnyObject = msg_send![space, notificationCenter];
            let post = |name: &str| { let nil: *mut AnyObject = std::ptr::null_mut(); let _: () = msg_send![center, postNotificationName: ns_str(name), object: nil]; };
            post("NSWorkspaceScreensDidSleepNotification");
            assert!(screen_off());
            post("NSWorkspaceScreensDidWakeNotification");
            assert!(!screen_off());
            post("NSWorkspaceDidTerminateApplicationNotification"); // no app named: ignored, never a crash
        });
    }
}
