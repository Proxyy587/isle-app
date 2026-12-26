//! What is playing on Linux. Every player (Spotify, browsers, VLC, Rhythmbox…) offers itself on the desktop's session bus
//! under one standard, MPRIS. Isle asks there itself, so nothing else has to be installed.
use super::{Media, MediaCommand};
use gio::{glib, prelude::*, BusType, Cancellable, DBusCallFlags, DBusConnection, DBusSignalFlags};
use glib::variant::ObjectPath;
use glib::{Variant, VariantDict};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

const PREFIX: &str = "org.mpris.MediaPlayer2.";
const PATH: &str = "/org/mpris/MediaPlayer2";
const PLAYER: &str = "org.mpris.MediaPlayer2.Player";
const PROPS: &str = "org.freedesktop.DBus.Properties";
/// A player that hangs must not hold up the rest.
const WAIT_MS: i32 = 500;

static APP: OnceLock<AppHandle> = OnceLock::new();
/// The player shown last: it stays the one when two are equal, and the buttons go to it.
static LAST: Mutex<String> = Mutex::new(String::new());

/// Tell the page to look again.
pub fn changed() { if let Some(a) = APP.get() { let _ = a.emit("isle://media", ()); } }

/// The session bus, or None where there is none (Isle started as root, for example). A miss is not tried again at once.
fn bus() -> Option<DBusConnection> {
    static MISSED: Mutex<Option<Instant>> = Mutex::new(None);
    let mut missed = MISSED.lock().ok()?;
    if missed.is_some_and(|t| t.elapsed() < Duration::from_secs(30)) { return None; }
    match gio::bus_get_sync(BusType::Session, None::<&Cancellable>) {
        Ok(c) => { c.set_exit_on_close(false); *missed = None; Some(c) }
        Err(_) => { *missed = Some(Instant::now()); None }
    }
}

pub fn can() -> bool { bus().is_some() }

fn call(c: &DBusConnection, to: &str, path: &str, iface: &str, method: &str, args: Option<&Variant>) -> Option<Variant> {
    c.call_sync(Some(to), path, iface, method, args, None, DBusCallFlags::NO_AUTO_START, WAIT_MS, None::<&Cancellable>).ok()
}

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug)]
enum State { Stopped, Paused, Playing }

#[derive(Clone, Debug)]
struct Player { bus: String, state: State, title: String, artist: String, album: String, position: f64, duration: f64, art: String, track: Option<String>, shuffle: Option<bool>, repeat: Option<String>, url: String }

/// Players do not agree on the kind of number they send.
fn number(v: &Variant) -> Option<f64> {
    v.get::<i64>().map(|n| n as f64).or_else(|| v.get::<u64>().map(|n| n as f64)).or_else(|| v.get::<f64>())
        .or_else(|| v.get::<i32>().map(|n| n as f64)).or_else(|| v.get::<u32>().map(|n| n as f64))
}
/// Words, or a list of them. Some players send one where the standard asks for the other.
fn words(v: &Variant) -> Option<String> {
    v.str().map(|s| s.to_string()).or_else(|| v.get::<Vec<String>>().map(|l| l.into_iter().filter(|s| !s.is_empty()).collect::<Vec<_>>().join(", ")))
}
fn seconds(v: Option<Variant>) -> f64 { v.as_ref().and_then(number).filter(|n| n.is_finite() && *n > 0.0).unwrap_or(0.0) / 1e6 }

/// One player's answer, or None when it has nothing on.
fn read(bus: &str, all: &Variant) -> Option<Player> {
    let p = VariantDict::new(Some(all));
    let m = VariantDict::new(p.lookup_value("Metadata", None).filter(|v| v.type_().as_str() == "a{sv}").as_ref());
    let text = |k: &str| m.lookup_value(k, None).as_ref().and_then(words).unwrap_or_default();
    let mut title = text("xesam:title");
    if title.trim().is_empty() { // a file without tags: its name
        title = text("xesam:url").strip_prefix("file://").and_then(|u| super::unescape(u.rsplit('/').next()?)).unwrap_or_default();
    }
    if title.trim().is_empty() { return None; }
    let state = match p.lookup_value("PlaybackStatus", None).as_ref().and_then(|v| v.str()) { Some("Playing") => State::Playing, Some("Paused") => State::Paused, _ => State::Stopped };
    let track = m.lookup_value("mpris:trackid", None).and_then(|v| v.str().map(|s| s.to_string()));
    Some(Player { bus: bus.into(), state, title, artist: text("xesam:artist"), album: text("xesam:album"), position: seconds(p.lookup_value("Position", None)), duration: seconds(m.lookup_value("mpris:length", None)), art: text("mpris:artUrl"), track,
        shuffle: p.lookup_value("Shuffle", None).and_then(|v| v.get()), repeat: p.lookup_value("LoopStatus", None).and_then(|v| v.str().map(|s| s.to_string())), url: text("xesam:url") })
}

/// What plays comes before what is paused; among equals the one shown last, then the first.
fn pick(all: Vec<Player>, last: &str) -> Option<Player> {
    let mut best: Option<Player> = None;
    for p in all {
        if best.as_ref().is_none_or(|b| (p.state, p.bus == last) > (b.state, b.bus == last)) { best = Some(p); }
    }
    best
}

fn now(c: &DBusConnection) -> Option<Player> {
    let names = call(c, "org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", "ListNames", None)?.child_value(0).get::<Vec<String>>()?;
    // "playerctld" only repeats what another player says.
    let all = names.iter().filter(|n| n.strip_prefix(PREFIX).is_some_and(|s| s != "playerctld"))
        .filter_map(|n| read(n, &call(c, n, PATH, PROPS, "GetAll", Some(&(PLAYER,).to_variant()))?.child_value(0))).collect();
    let mut last = LAST.lock().ok()?;
    let p = pick(all, &last)?;
    last.clone_from(&p.bus);
    Some(p)
}

/// "org.mpris.MediaPlayer2.firefox.instance_1_23" -> "firefox".
fn app_of(bus: &str) -> String { bus.strip_prefix(PREFIX).unwrap_or(bus).split('.').next().unwrap_or("").to_string() }

pub fn media() -> Option<Media> {
    let p = now(&bus()?)?;
    Some(Media { app: Some(app_of(&p.bus)), playing: p.state == State::Playing, art: super::art_for(&p.art), title: p.title, artist: p.artist, album: Some(p.album), position: p.position, duration: p.duration,
        shuffle: p.shuffle, repeat: match p.repeat.as_deref() { Some("None") => Some("off"), Some("Playlist") => Some("all"), Some("Track") => Some("one"), _ => None },
        loved: None, url: Some(p.url).filter(|u| u.starts_with("https://") || u.starts_with("http://")) })
}

pub fn command(what: MediaCommand) {
    let Some(c) = bus() else { return };
    let Some(p) = now(&c) else { return };
    let ask = |method: &str, args: Option<Variant>| call(&c, &p.bus, PATH, PLAYER, method, args.as_ref());
    let set = |what: &str, to: Variant| { call(&c, &p.bus, PATH, PROPS, "Set", Some(&(PLAYER, what, to).to_variant())); };
    match what {
        MediaCommand::Playpause => { ask("PlayPause", None); }
        MediaCommand::Next => { ask("Next", None); }
        MediaCommand::Prev => { ask("Previous", None); }
        // Only where the player has them at all.
        MediaCommand::Shuffle => if let Some(on) = p.shuffle { set("Shuffle", (!on).to_variant()); },
        MediaCommand::Repeat => if let Some(now) = &p.repeat { set("LoopStatus", match now.as_str() { "None" => "Playlist", "Playlist" => "Track", _ => "None" }.to_variant()); },
        MediaCommand::Love => {} // players on Linux have no such thing
        MediaCommand::Seek(to) => {
            let track = p.track.clone().filter(|t| !t.ends_with("/NoTrack")).and_then(|t| ObjectPath::try_from(t).ok());
            let moved = track.is_some_and(|t| ask("SetPosition", Some((t, (to * 1e6) as i64).to_variant())).is_some());
            if !moved { ask("Seek", Some((((to - p.position) * 1e6) as i64,).to_variant())); } // no track to name: so far from here
        }
    }
}

/// Listen for a song starting, stopping or changing, and for players opening and closing.
pub fn watch(app: &AppHandle) {
    if APP.set(app.clone()).is_ok() { std::thread::spawn(|| listen(changed)); }
}
fn listen(tell: fn()) {
    let Some(c) = bus() else { return };
    let ctx = glib::MainContext::new();
    let _ = ctx.with_thread_default(|| {
        let _props = c.subscribe_to_signal(None, Some(PROPS), Some("PropertiesChanged"), Some(PATH), Some(PLAYER), DBusSignalFlags::NONE, move |_| tell());
        let _seeked = c.subscribe_to_signal(None, Some(PLAYER), Some("Seeked"), Some(PATH), None, DBusSignalFlags::NONE, move |_| tell());
        let _names = c.subscribe_to_signal(Some("org.freedesktop.DBus"), Some("org.freedesktop.DBus"), Some("NameOwnerChanged"), None, Some("org.mpris.MediaPlayer2"), DBusSignalFlags::MATCH_ARG0_NAMESPACE, move |_| tell());
        glib::MainLoop::new(Some(&ctx), false).run();
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU32, Ordering};
    use std::sync::{mpsc, Arc};

    fn player(bus: &str, state: State) -> Player { Player { bus: bus.into(), state, title: "t".into(), artist: String::new(), album: String::new(), position: 0.0, duration: 0.0, art: String::new(), track: None, shuffle: None, repeat: None, url: String::new() } }

    #[test]
    fn what_plays_wins_then_the_last_one() {
        let who = |l: Vec<Player>, last: &str| pick(l, last).map(|p| p.bus);
        assert_eq!(who(vec![player("web", State::Paused), player("spotify", State::Playing)], "web").as_deref(), Some("spotify"));
        assert_eq!(who(vec![player("web", State::Paused), player("spotify", State::Paused)], "spotify").as_deref(), Some("spotify"));
        assert_eq!(who(vec![player("web", State::Paused), player("spotify", State::Paused)], "gone").as_deref(), Some("web"));
        assert_eq!(who(vec![], ""), None);
        assert_eq!(app_of("org.mpris.MediaPlayer2.firefox.instance_1_23"), "firefox");
    }

    #[test]
    fn reads_what_players_really_send() {
        let all = |title: &str, url: &str, length: Variant, artist: Variant| {
            let m = VariantDict::new(None);
            m.insert_value("xesam:title", &title.to_variant()); m.insert_value("xesam:url", &url.to_variant());
            m.insert_value("mpris:length", &length); m.insert_value("xesam:artist", &artist);
            let p = VariantDict::new(None);
            p.insert_value("Metadata", &m.end()); p.insert_value("PlaybackStatus", &"Playing".to_variant()); p.insert_value("Position", &2_500_000i64.to_variant());
            p.end()
        };
        let p = read("x", &all("Song", "", 200_000_000u64.to_variant(), vec!["A".to_string(), "B".to_string()].to_variant())).unwrap();
        assert_eq!((p.title.as_str(), p.artist.as_str(), p.duration, p.position, p.state), ("Song", "A, B", 200.0, 2.5, State::Playing));
        let p = read("x", &all("", "file:///home/me/My%20Song.mp3", 1.5e6f64.to_variant(), "One".to_variant())).unwrap();
        assert_eq!((p.title.as_str(), p.artist.as_str(), p.duration), ("My Song.mp3", "One", 1.5));
        assert!(p.shuffle.is_none() && p.repeat.is_none(), "a player without them");
        assert!(read("x", &all("", "https://a.b/c", 0i64.to_variant(), "".to_variant())).is_none());
        assert!(read("x", &VariantDict::new(None).end()).is_none());
    }

    const XML: &str = r#"<node><interface name="org.mpris.MediaPlayer2.Player"><method name="PlayPause"/><method name="Next"/><method name="Previous"/>
        <method name="SetPosition"><arg type="o" direction="in"/><arg type="x" direction="in"/></method><method name="Seek"><arg type="x" direction="in"/></method>
        <property name="PlaybackStatus" type="s" access="read"/><property name="Position" type="x" access="read"/><property name="Metadata" type="a{sv}" access="read"/>
        <property name="Shuffle" type="b" access="readwrite"/><property name="LoopStatus" type="s" access="readwrite"/></interface></node>"#;

    /// A player that only pretends, on a connection of its own. What it is asked to do comes out of `heard`.
    fn pretend(name: &'static str, title: &'static str, plays: bool) -> mpsc::Receiver<String> {
        let ((ready, wait), (say, heard)) = (mpsc::channel(), mpsc::channel());
        std::thread::spawn(move || {
            let ctx = glib::MainContext::new();
            ctx.with_thread_default(|| {
                let at = std::env::var("DBUS_SESSION_BUS_ADDRESS").unwrap();
                let c = DBusConnection::for_address_sync(&at, gio::DBusConnectionFlags::AUTHENTICATION_CLIENT | gio::DBusConnectionFlags::MESSAGE_BUS_CONNECTION, None, None::<&Cancellable>).unwrap();
                let node = gio::DBusNodeInfo::for_xml(XML).unwrap();
                let on = std::rc::Rc::new(std::cell::Cell::new(plays)); let on2 = on.clone();
                let modes = std::rc::Rc::new(std::cell::RefCell::new((false, "None".to_string()))); let modes2 = modes.clone();
                let state = |on: bool| if on { "Playing" } else { "Paused" };
                let _it = c.register_object(PATH, &node.lookup_interface(PLAYER).unwrap())
                    .method_call(move |c, _, _, _, method, args, answer| {
                        let _ = say.send(format!("{method}{}", if args.n_children() > 0 { args.print(false).to_string() } else { String::new() }));
                        answer.return_value(None);
                        if method == "PlayPause" {
                            on.set(!on.get());
                            let new = VariantDict::new(None); new.insert_value("PlaybackStatus", &state(on.get()).to_variant());
                            c.emit_signal(None, PATH, PROPS, "PropertiesChanged", Some(&Variant::tuple_from_iter([PLAYER.to_variant(), new.end(), Vec::<String>::new().to_variant()]))).unwrap();
                        }
                    })
                    .property(move |_, _, _, _, prop| match prop {
                        "PlaybackStatus" => state(on2.get()).to_variant(),
                        "Position" => 30_000_000i64.to_variant(),
                        "Shuffle" => modes.borrow().0.to_variant(),
                        "LoopStatus" => modes.borrow().1.to_variant(),
                        _ => { let m = VariantDict::new(None); m.insert_value("xesam:title", &title.to_variant()); m.insert_value("xesam:artist", &vec!["Someone".to_string()].to_variant()); m.insert_value("mpris:length", &180_000_000i64.to_variant()); m.insert_value("mpris:trackid", &ObjectPath::try_from("/song/1".to_string()).unwrap().to_variant()); m.end() }
                    })
                    .set_property(move |_, _, _, _, prop, to| { match prop { "Shuffle" => modes2.borrow_mut().0 = to.get().unwrap(), _ => modes2.borrow_mut().1 = to.get().unwrap() } true })
                    .build().unwrap();
                call(&c, "org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", "RequestName", Some(&(format!("{PREFIX}{name}"), 4u32).to_variant())).unwrap();
                ready.send(()).unwrap();
                glib::MainLoop::new(Some(&ctx), false).run();
            }).unwrap();
        });
        wait.recv_timeout(Duration::from_secs(5)).unwrap();
        heard
    }

    static TOLD: AtomicU32 = AtomicU32::new(0);

    /// The whole way over a real bus: `dbus-run-session -- cargo test --lib media_linux -- --include-ignored`
    #[test]
    #[ignore = "needs a session bus of its own"]
    fn talks_to_a_player() {
        let soon = |what: &str, ok: &dyn Fn() -> bool| { for _ in 0..50 { if ok() { return; } std::thread::sleep(Duration::from_millis(40)); } panic!("{what}"); };
        assert!(can());
        assert!(media().is_none(), "nothing is open yet");
        std::thread::spawn(|| listen(|| { TOLD.fetch_add(1, Ordering::SeqCst); }));
        std::thread::sleep(Duration::from_millis(300));
        let tab = pretend("firefox.instance_1", "A paused tab", false);
        soon("a player opening is noticed", &|| TOLD.load(Ordering::SeqCst) > 0);
        assert_eq!(media().unwrap().title, "A paused tab");
        let song = Arc::new(pretend("spotify", "The song", true));
        let m = media().unwrap();
        assert_eq!((m.title.as_str(), m.artist.as_str(), m.playing, m.position, m.duration, m.app.as_deref()), ("The song", "Someone", true, 30.0, 180.0, Some("spotify")));
        let before = TOLD.load(Ordering::SeqCst);
        command(MediaCommand::Playpause);
        assert_eq!(song.recv_timeout(Duration::from_secs(2)).unwrap(), "PlayPause");
        soon("pausing is noticed", &|| TOLD.load(Ordering::SeqCst) > before);
        let m = media().unwrap();
        assert_eq!((m.title.as_str(), m.playing), ("The song", false), "the player just paused stays, and the tab does not take over");
        command(MediaCommand::Next); command(MediaCommand::Prev); command(MediaCommand::Seek(60.0));
        let got: Vec<String> = (0..3).map(|_| song.recv_timeout(Duration::from_secs(2)).unwrap()).collect();
        assert_eq!(got, ["Next", "Previous", "SetPosition('/song/1', 60000000)"].map(String::from));
        let modes = || { let m = media().unwrap(); (m.shuffle, m.repeat, m.loved) };
        assert_eq!(modes(), (Some(false), Some("off"), None));
        command(MediaCommand::Shuffle); command(MediaCommand::Repeat);
        assert_eq!(modes(), (Some(true), Some("all"), None));
        command(MediaCommand::Shuffle); command(MediaCommand::Repeat);
        assert_eq!(modes(), (Some(false), Some("one"), None));
        command(MediaCommand::Repeat); command(MediaCommand::Love);
        assert_eq!(modes(), (Some(false), Some("off"), None));
        assert!(tab.try_recv().is_err(), "the other player is left alone");
    }

    /// The same with a real one: VLC plays the file this names (see .github/workflows/isle.yml).
    #[test]
    #[ignore = "needs a real player on the session bus"]
    fn talks_to_a_real_player() {
        let Ok(file) = std::env::var("ISLE_REAL_PLAYER") else { return };
        let until = |what: &str, ok: &dyn Fn(&Media) -> bool| { for _ in 0..100 { if let Some(m) = media().filter(|m| ok(m)) { println!("{what}: {} in {:?}, playing {}, at {:.1} of {:.1} s", m.title, m.app, m.playing, m.position, m.duration); return; } std::thread::sleep(Duration::from_millis(100)); } panic!("{what}: {:?}", media()); };
        until("the song shows", &|m| m.title.contains(&file) && m.playing && m.duration > 50.0 && m.app.as_deref() == Some("vlc"));
        command(MediaCommand::Seek(30.0));
        until("it jumps", &|m| (29.0..40.0).contains(&m.position));
        command(MediaCommand::Playpause);
        until("it pauses", &|m| !m.playing);
        command(MediaCommand::Playpause);
        until("it plays again", &|m| m.playing);
    }
}
