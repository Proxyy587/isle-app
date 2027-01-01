//! Sharing files with the devices around you (docs/isle/share.md). A phone scans a QR and its browser talks straight to this
//! computer (phone.rs); another computer types a code and is remembered (link.rs). Both say the same few things to each other
//! (Msg), and both carry the same numbered pieces (batch.rs). No file ever goes
//! through a server. Only the nudge that wakes a phone does, and it is encrypted (push.rs).
mod batch;
pub(crate) mod code;
mod h3;
mod keys;
mod link;
mod net;
mod phone;
mod push;
#[cfg(test)]
mod tests;

use batch::{Have, In, Item, Out};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};
use tokio::sync::{mpsc, oneshot, Notify};

const PORT: u16 = 47821;
/// The page a phone opens. It is a file on Isle's website that holds no data and gets none: what it needs is after the `#`,
/// which browsers keep to themselves, and files go straight to this computer.
pub const PAGE: &str = "https://www.isleapp.site/s/";
/// In the page itself, so that an old or missing page on the website is noticed.
pub const PAGE_MARK: &str = "name=\"isle-share\" content=\"1\"";
/// How long an invitation outlives the panel that showed it: enough to finish a scan.
const GRACE: Duration = Duration::from_secs(90);
/// How long a transfer waits for a phone that was only here for a visit. A device that stays connected has all the time.
const AWAY: Duration = Duration::from_secs(600);
/// What a remembered device was sending is not given up before this. The half that arrived stays on the disk for a week.
const LONG_AWAY: Duration = Duration::from_secs(86_400);
/// What the two sides can say to each other: 2 adds text, pausing and staying connected.
const VERSION: u8 = 2;
const MAX_TEXT: usize = 400_000;
/// Things waiting for one device, and how many that are over are remembered.
const MAX_WAITING: usize = 500;
const PAST: usize = 30;
/// How long until a phone that could not come is woken for the same files again.
const KNOCKS: [Duration; 8] = [Duration::from_secs(300), Duration::from_secs(900), Duration::from_secs(3600), Duration::from_secs(3 * 3600), Duration::from_secs(6 * 3600), Duration::from_secs(12 * 3600), Duration::from_secs(24 * 3600), Duration::from_secs(48 * 3600)];

pub(crate) fn now() -> u64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) }
fn hex(b: &[u8]) -> String { b.iter().map(|x| format!("{x:02x}")).collect() }
fn unhex(s: &str) -> Option<Vec<u8>> { if s.len() % 2 != 0 || !s.is_ascii() { return None; } (0..s.len() / 2).map(|i| u8::from_str_radix(&s[i * 2..i * 2 + 2], 16).ok()).collect() }
fn base64(b: &[u8]) -> String {
    const A: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut o = String::new();
    for c in b.chunks(3) { let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32; for i in 0..=c.len() { o.push(A[(n >> (18 - 6 * i) & 63) as usize] as char); } }
    o
}
fn unbase64(s: &str) -> Option<Vec<u8>> {
    let (mut o, mut n, mut k) = (vec![], 0u32, 0);
    for c in s.bytes() { let v = match c { b'A'..=b'Z' => c - b'A', b'a'..=b'z' => c - b'a' + 26, b'0'..=b'9' => c - b'0' + 52, b'-' => 62, b'_' => 63, _ => return None }; n = n << 6 | v as u32; k += 6; if k >= 8 { k -= 8; o.push((n >> k) as u8); n &= (1 << k) - 1; } }
    Some(o)
}

/// Everything two devices ever say to each other, besides the pieces themselves.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(tag = "t", rename_all = "lowercase")]
pub(crate) enum Msg {
    Hello { #[serde(default)] name: String, #[serde(default)] boot: String, #[serde(default)] addrs: Vec<String>, #[serde(default)] key: String, /** A phone that wants to stay connected. */ #[serde(default)] keep: bool, #[serde(default)] v: u8 },
    Welcome { name: String, token: String, #[serde(default)] v: u8, /** Who this computer is, and how to find it again: see `welcome`. */ #[serde(default)] id: String, #[serde(default)] hashes: Vec<String>, #[serde(default)] host: String, #[serde(default)] port: u16, #[serde(default)] addrs: Vec<String> },
    Offer { id: String, files: Vec<Item> },
    Take { id: String, have: String },
    No { id: String, why: String },
    Done { id: String },
    Stop { id: String, #[serde(default)] why: String },
    Lanes { id: String },
    Lane { id: String, up: bool },
    Ping,
    /// The connection ends. From a computer to a phone: for good.
    Bye,
    /// The phone ends it for good.
    Forget,
    /// The same phone connected again from another window; this one lets go.
    Moved,
    /// A few words or a link, and the word that they arrived.
    Text { id: String, text: String, #[serde(default)] at: u64 },
    Got { id: String },
    /// The phone takes nothing for now, or does again.
    Hold { on: bool },
    /// One transfer rests until it is taken, or offered, again.
    Pause { id: String },
    /// Everything that is on offer. What the phone still waited for besides was called off while it was away.
    Open { ids: Vec<String> },
    /// Where the phone can be woken while its page is closed, or nowhere anymore.
    Wake { #[serde(default)] at: Option<push::Wake> },
    Code { name: String },
    Lock { v: String },
    Key { v: String },
    Link { name: String, proof: String },
    Met { name: String, proof: String },
}

/// A computer that was connected with a code or a link, and stays known until it is removed.
#[derive(Serialize, Deserialize, Clone, Debug)]
struct Device { fp: String, name: String, added: u64, #[serde(default)] addr: Option<SocketAddr> }
/// A phone that stays connected until one of the two ends it. `key`: only the hash of what it shows us, never the thing itself.
#[derive(Serialize, Deserialize, Clone, Debug)]
struct Phone { id: String, key: String, name: String, /** What it calls itself, before we told two of the same name apart. */ said: String, added: u64, seen: u64, #[serde(default)] hold: bool, #[serde(default)] wake: Option<push::Wake> }
#[derive(Serialize, Deserialize, Default)]
struct Store { devices: Vec<Device>, #[serde(default)] ask: bool, #[serde(default)] phones: Vec<Phone>, #[serde(default)] port: u16 }
impl Store { fn lasting(&self, id: &str) -> bool { self.devices.iter().any(|d| d.fp == id) || self.phones.iter().any(|p| p.id == id) } }
/// Something on its way to a device, kept on the disk until it arrived. Only where the files are, not what is in them.
#[derive(Serialize, Deserialize, Clone, Debug)]
struct Waiting { peer: String, id: String, at: u64, #[serde(default)] paths: Vec<String>, #[serde(default)] text: Option<String> }
/// One that arrived, for the list in the notch.
#[derive(Serialize, Deserialize, Clone, Debug)]
struct Past { peer: String, batch: String, from: String, phone: bool, incoming: bool, title: String, files: usize, total: u64, paths: Vec<String>, at: u64, #[serde(default)] text: Option<String> }
#[derive(Serialize, Deserialize, Default)]
struct Queue { waiting: Vec<Waiting>, past: Vec<Past> }

#[derive(Clone)]
enum Carrier {
    /// `dialer`: we were the one who could reach it, so we open the lanes.
    Computer { dialer: bool, routes: Vec<SocketAddr>, boot: String },
    /// A browser with the direct connection.
    Web(Arc<h3::Session>),
    /// A browser on the page this computer serves itself.
    Page,
}
struct Peer { name: String, phone: bool, /** Hash of a phone's token. */ key: String, v: u8, turn: u64, line: Option<(mpsc::UnboundedSender<Msg>, Carrier)>, since: Instant }
struct Invite { secrets: Vec<([u8; 16], Instant)>, code: Option<u32>, until: Instant, open: bool, misses: u32 }

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct PeerView { pub id: String, pub name: String, pub phone: bool, pub online: bool, /** Stays until it is removed. */ pub kept: bool, /** The phone takes nothing at the moment. */ pub hold: bool, /** Takes things although its page is closed. */ pub wakes: bool, pub seen: u64 }
/// One drop, as the notch shows it. `state`: ask, wait, active, done, failed, stopped.
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Transfer { pub id: String, pub peer: String, pub from: String, pub phone: bool, pub incoming: bool, pub title: String, pub files: usize, pub done: u64, pub total: u64, pub bps: f64, pub state: &'static str, pub why: String, pub paths: Vec<String>, pub at: u64, /** Words instead of files. */ pub text: Option<String>, /** The phone put it on hold. */ pub paused: bool }
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct View { pub name: String, pub folder: String, pub ask: bool, pub peers: Vec<PeerView>, pub transfers: Vec<Transfer>, /** Changes when the QR or the code did. */ pub invite: u64 }
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Ticket { pub url: String, /** The QR as rows of 0 and 1, drawn by the notch in its own style. */ pub qr: Vec<String>, pub code: Option<String>, pub addr: String, /** The phone opens the page from this computer. */ pub own: bool }
/// What typing a code led to: connected, or several computers show one and the user says which.
#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Entered { pub peer: Option<String>, pub choose: Vec<(String, String)> }

struct Row { t: Transfer, peer: String, batch: String, moved: Instant, last: (u64, Instant), away: Option<Instant> }
#[derive(Default)]
struct State {
    store: Store,
    peers: HashMap<String, Peer>,
    outs: HashMap<(String, String), Arc<Out>>,
    ins: HashMap<(String, String), Arc<In>>,
    rows: Vec<Row>,
    asks: HashMap<String, oneshot::Sender<bool>>,
    waiting: Vec<Waiting>,
    invite: Option<Invite>,
    invites: u64,
    turns: u64,
    calling: HashSet<String>,
    tried: HashMap<String, Instant>,
    /// Per phone: when to knock again for files that still wait, and how often that was done.
    knocks: HashMap<String, (Instant, usize)>,
    /// Per transfer: how far it was when the phone was last woken for it.
    woken: HashMap<String, u64>,
}

pub type Emit = Arc<dyn Fn(&View) + Send + Sync>;
pub struct Share {
    pub(crate) ident: keys::Identity,
    boot: String,
    label: String,
    dir: PathBuf,
    folder: PathBuf,
    port: u16,
    endpoint: quinn::Endpoint,
    short: Mutex<keys::Short>,
    st: Mutex<State>,
    /// One writer at a time for the files beside the devices.
    disk: Mutex<()>,
    making: tokio::sync::Mutex<()>,
    net: net::Net,
    near: Notify,
    dirty: Notify,
    emit: Emit,
    /// Asks the system not to fall asleep while something is on its way.
    hold: Arc<dyn Fn(bool) + Send + Sync>,
}

fn row_id(incoming: bool, peer: &str, batch: &str) -> String { format!("{}-{}-{batch}", if incoming { "in" } else { "out" }, peer.chars().take(16).collect::<String>()) }
fn valid(id: &str) -> bool { id.len() == 16 && id.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)) }
fn tidy(name: &str) -> String { let n: String = name.chars().filter(|c| !c.is_control()).take(40).collect(); if n.trim().is_empty() { "Device".into() } else { n.trim().into() } }
fn valid_text(t: &str) -> bool { !t.trim().is_empty() && t.len() <= MAX_TEXT }
fn hashed(token: &str) -> String { blake3::hash(token.as_bytes()).to_hex().to_string() }
/// The first line, as the name of a message.
fn heading(t: &str) -> String { t.trim().lines().next().unwrap_or("").chars().take(120).collect() }
fn same(a: &[u8], b: &[u8]) -> bool { blake3::hash(a) == blake3::hash(b) }

/// Whether there is a reason to be reachable from the start: a device that was connected before.
pub fn wanted(dir: &std::path::Path) -> bool { let s = read_store(dir); !s.devices.is_empty() || !s.phones.is_empty() }
fn read_store(dir: &std::path::Path) -> Store { std::fs::read(dir.join("devices.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default() }

impl Share {
    pub async fn start(dir: PathBuf, folder: PathBuf, emit: Emit, hold: Arc<dyn Fn(bool) + Send + Sync>) -> Result<Arc<Share>, String> { Self::start_as(None, true, dir, folder, emit, hold).await }
    async fn start_as(label: Option<String>, find: bool, dir: PathBuf, folder: PathBuf, emit: Emit, hold: Arc<dyn Fn(bool) + Send + Sync>) -> Result<Arc<Share>, String> {
        let ident = keys::Identity::load_or_create(&dir)?;
        let short = keys::Short::load(&dir)?;
        let mut store = read_store(&dir);
        // Phones and computers knock on the same number, one with UDP and one with TCP, so a link needs to carry only one.
        let mut bound = Err("no free port".to_string());
        for p in [if find { PORT } else { store.port }, store.port].into_iter().chain([0; 8]) {
            let Ok(l) = tokio::net::TcpListener::bind(("0.0.0.0", p)).await else { continue };
            let port = l.local_addr().map_err(|e| e.to_string())?.port();
            if let Ok(e) = quinn::Endpoint::server(short.config.clone(), SocketAddr::from(([0, 0, 0, 0], port))) { bound = Ok((l, e, port)); break; }
        }
        let (listener, endpoint, port) = bound?;
        let label = tidy(&label.or_else(|| sysinfo::System::host_name().map(|n| n.trim_end_matches(".local").replace('-', " "))).unwrap_or_else(|| "This computer".into()));
        store.port = port;
        let peers = store.phones.iter().map(|p| (p.id.clone(), Peer { name: p.name.clone(), phone: true, key: p.key.clone(), v: VERSION, turn: 0, line: None, since: Instant::now() })).collect();
        let queue: Queue = std::fs::read(dir.join("queue.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        let rows = queue.past.into_iter().map(|p| Row { t: Transfer { id: row_id(p.incoming, &p.peer, &p.batch), peer: p.peer.clone(), from: p.from, phone: p.phone, incoming: p.incoming, title: p.title, files: p.files, done: p.total, total: p.total, bps: 0.0, state: "done", why: String::new(), paths: p.paths, at: p.at, text: p.text, paused: false }, peer: p.peer, batch: p.batch, moved: Instant::now(), last: (0, Instant::now()), away: None }).collect();
        let me = Arc::new(Share {
            ident, boot: hex(&code::random::<8>()), label, port, endpoint, short: Mutex::new(short), st: Mutex::new(State { store, peers, rows, ..Default::default() }),
            dir, folder, disk: Default::default(), making: Default::default(), net: Default::default(), near: Notify::new(), dirty: Notify::new(), emit, hold,
        });
        let sweep = me.folder.clone();
        tokio::task::spawn_blocking(move || batch::sweep(&sweep));
        me.save(); me.found();
        me.clone().restore(queue.waiting).await;
        phone::listen(me.clone(), listener, keys::page_server(&me.dir)?, me.ident.server()?);
        if find { let w = Arc::downgrade(&me); me.net.start(me.ident.fp.clone(), port, Arc::new(move || if let Some(m) = w.upgrade() { m.near.notify_one(); })); }
        tokio::spawn(me.clone().keep());
        tokio::spawn(me.clone().tell());
        Ok(me)
    }

    /// What was waiting for somebody when Isle was last closed.
    async fn restore(self: Arc<Self>, list: Vec<Waiting>) {
        let list: Vec<Waiting> = { let s = self.st(); list.into_iter().filter(|w| s.store.lasting(&w.peer)).collect() };
        {
            let mut s = self.st();
            s.waiting = list.clone();
            for w in &list { let t = w.text.as_deref(); self.row(&mut s, false, &w.peer, &w.id, &[], 0, "wait", t); if let Some(r) = s.rows.last_mut() { r.t.at = w.at; if t.is_none() { r.t.title = name_of(&w.paths); r.t.files = w.paths.len(); } } }
        }
        // Looking through large folders takes a moment, and nobody has to wait for that.
        tokio::spawn(async move { for w in list.into_iter().filter(|w| w.text.is_none()) { if let Err(why) = self.load(&w.peer, &w.id, w.paths).await { self.end(false, &w.peer, &w.id, "failed", &why, false); } } });
    }
    /// A remembered phone looks for this computer under a fixed name, which is only announced when there is such a phone.
    fn found(&self) { let any = !self.st().store.phones.is_empty(); *self.net.host.lock().unwrap() = any.then(|| self.host()); }
    fn host(&self) -> String { format!("isle-{}.local.", &blake3::hash(format!("isle host|{}", self.ident.fp).as_bytes()).to_hex()[..12]) }
    fn st(&self) -> MutexGuard<'_, State> { self.st.lock().unwrap_or_else(|e| e.into_inner()) }
    pub(crate) fn name(&self) -> String { self.label.clone() }
    fn changed(&self) { self.dirty.notify_one(); }

    // ---- what the notch sees and does ----

    pub fn view(&self) -> View {
        let s = self.st();
        let mut peers: Vec<PeerView> = s.store.devices.iter().map(|d| PeerView { id: d.fp.clone(), name: d.name.clone(), phone: false, online: s.peers.get(&d.fp).is_some_and(|p| p.line.is_some()), kept: true, hold: false, wakes: false, seen: d.added }).collect();
        let mut phones: Vec<(&String, &Peer)> = s.peers.iter().filter(|(_, p)| p.phone).collect();
        phones.sort_by(|a, b| a.1.name.cmp(&b.1.name));
        peers.extend(phones.into_iter().map(|(id, p)| { let k = s.store.phones.iter().find(|k| k.id == *id); PeerView { id: id.clone(), name: p.name.clone(), phone: true, online: p.line.is_some(), kept: k.is_some(), hold: k.is_some_and(|k| k.hold), wakes: k.is_some_and(|k| k.wake.is_some()), seen: k.map(|k| k.seen).unwrap_or(0) } }));
        peers.sort_by_key(|p| !p.online);
        View { name: self.label.clone(), folder: self.folder.to_string_lossy().into(), ask: s.store.ask, peers, transfers: s.rows.iter().rev().map(|r| r.t.clone()).collect(), invite: s.invites }
    }
    pub fn set_ask(&self, ask: bool) { self.st().store.ask = ask; self.save(); self.changed(); }
    fn save(&self) {
        let _one = self.disk.lock().unwrap_or_else(|e| e.into_inner());
        let b = serde_json::to_vec_pretty(&self.st().store).unwrap_or_default();
        self.put_file("devices", &b);
    }
    fn put_file(&self, name: &str, b: &[u8]) { let (new, p) = (self.dir.join(format!("{name}.new")), self.dir.join(format!("{name}.json"))); if keys::private(&new, b).is_ok() { let _ = std::fs::rename(new, p); } }
    fn save_queue(&self) {
        let _one = self.disk.lock().unwrap_or_else(|e| e.into_inner());
        let b = {
            let s = self.st();
            let waiting = s.waiting.iter().filter(|w| s.store.lasting(&w.peer)).cloned().collect();
            let past = s.rows.iter().filter(|r| r.t.state == "done").map(|r| { let t = r.t.clone(); Past { peer: r.peer.clone(), batch: r.batch.clone(), from: t.from, phone: t.phone, incoming: t.incoming, title: t.title, files: t.files, total: t.total, paths: t.paths, at: t.at, text: t.text } }).collect();
            serde_json::to_vec(&Queue { waiting, past }).unwrap_or_default()
        };
        self.put_file("queue", &b);
    }
    /// A new certificate for phones when the old one is about to end. They were told about it long ago.
    fn renew(&self) -> [u8; 32] {
        let mut s = self.short.lock().unwrap();
        if s.old() { if let Ok(n) = keys::Short::load(&self.dir) { self.endpoint.set_server_config(Some(n.config.clone())); *s = n; } }
        s.hash
    }

    /// The QR and the code, for as long as the panel keeps asking. `own`: the phone opens the page from this computer instead
    /// of the website, for when one of them has no internet.
    pub fn invite(self: &Arc<Self>, own: bool) -> Result<Ticket, String> {
        let addrs = net::addresses();
        if addrs.is_empty() { return Err("offline".into()); }
        let hash = self.renew();
        let (secret, code) = {
            let mut s = self.st();
            let now = Instant::now();
            if s.invite.as_ref().is_none_or(|i| i.until < now) { s.invite = Some(Invite { secrets: vec![], code: None, until: now, open: false, misses: 0 }); }
            let i = s.invite.as_mut().unwrap();
            i.until = now + GRACE; i.open = true;
            i.secrets.retain(|x| x.1.elapsed() < Duration::from_secs(900));
            if i.secrets.last().is_none_or(|x| x.1.elapsed() > Duration::from_secs(600)) { i.secrets.push((code::random(), now)); }
            if i.code.is_none() && i.misses < 5 { i.code = Some(code::fresh()); }
            (i.secrets.last().unwrap().0, i.code)
        };
        self.net.open(Some(self.label.clone()));
        let mut b = vec![1u8];
        b.extend(self.port.to_be_bytes()); b.extend(secret); b.extend(hash);
        for a in addrs.iter().take(3) { b.extend(a.octets()); }
        let url = if own { format!("https://{}:{}/#{}", addrs[0], self.port, base64(&b)) } else { format!("{PAGE}#{}", base64(&b)) };
        let qr = qrcode::QrCode::with_error_correction_level(url.as_bytes(), qrcode::EcLevel::M).map_err(|e| e.to_string())?;
        let w = qr.width();
        let qr = qr.to_colors().chunks(w).map(|r| r.iter().map(|c| if *c == qrcode::Color::Dark { '1' } else { '0' }).collect()).collect();
        Ok(Ticket { url, qr, code: code.map(code::show), addr: addrs[0].to_string(), own })
    }
    /// The panel closed. What was just scanned still works for a moment.
    pub fn close(&self) { if let Some(i) = &mut self.st().invite { i.open = false; i.until = Instant::now() + GRACE; } self.net.open(None); }

    /// A code from another computer's screen, or the link behind its QR.
    pub async fn enter(self: &Arc<Self>, text: &str, which: Option<String>) -> Result<Entered, String> {
        if let Some((_, frag)) = text.trim().split_once("/#") {
            let b = unbase64(frag).filter(|b| b.len() >= 55 && b[0] == 1 && (b.len() - 51) % 4 == 0).ok_or("That link is not complete.")?;
            let port = u16::from_be_bytes([b[1], b[2]]);
            let addrs = b[51..].chunks(4).map(|a| SocketAddr::from(([a[0], a[1], a[2], a[3]], port))).collect();
            return Ok(Entered { peer: Some(link::meet(self, addrs, link::How::Link(b[3..19].to_vec())).await?), choose: vec![] });
        }
        let c = code::parse(text).ok_or("A code has six digits.")?;
        // Asked one computer only, never several in a row: each one asked learns a little about the code.
        let mut found = vec![];
        for _ in 0..24 {
            found = self.net.near().into_iter().filter(|n| n.open.is_some() && which.as_ref().is_none_or(|w| *w == n.beacon)).collect();
            if !found.is_empty() { break; }
            tokio::time::sleep(Duration::from_millis(250)).await;
        }
        match found.len() {
            0 => Err("No computer showing a code was found. Open Share in Isle on the other one, and check that both are on the same network.".into()),
            1 => Ok(Entered { peer: Some(link::meet(self, found.remove(0).addrs, link::How::Code(c)).await?), choose: vec![] }),
            _ => Ok(Entered { peer: None, choose: found.into_iter().map(|n| (n.beacon, n.open.unwrap_or_default())).collect() }),
        }
    }

    /// Sends, or keeps it ready until the device comes by: an hour or a week later, also when Isle was closed in between.
    pub async fn send(self: &Arc<Self>, peer: &str, paths: Vec<String>) -> Result<(), String> {
        let id = self.wait(peer, paths.clone(), None)?;
        if let Err(why) = self.load(peer, &id, paths).await { self.st().waiting.retain(|w| w.id != id); self.save_queue(); return Err(why); }
        Ok(())
    }
    /// The same for a few words or a link.
    pub fn text(self: &Arc<Self>, peer: &str, text: &str) -> Result<(), String> {
        if !valid_text(text) { return Err(if text.trim().is_empty() { "There is nothing to send.".into() } else { "That is too long for a message. Send it as a file.".into() }); }
        if self.st().peers.get(peer).is_some_and(|p| p.line.is_some() && p.v < VERSION) { return Err("That device needs the newest Isle for messages. Files work.".into()); }
        let id = self.wait(peer, vec![], Some(text.to_string()))?;
        { let mut s = self.st(); self.row(&mut s, false, peer, &id, &[], 0, "wait", Some(text)); }
        self.say(peer, Msg::Text { id: id.clone(), text: text.into(), at: now() });
        self.nudge(peer, vec![id]);
        self.changed();
        Ok(())
    }
    fn wait(&self, peer: &str, paths: Vec<String>, text: Option<String>) -> Result<String, String> {
        let id = hex(&code::random::<8>());
        {
            let mut s = self.st();
            if !s.peers.contains_key(peer) && !s.store.lasting(peer) { return Err("That device is no longer connected.".into()); }
            if s.waiting.iter().filter(|w| w.peer == peer).count() >= MAX_WAITING { return Err("There is a lot waiting for that device already. Let it arrive first.".into()); }
            s.waiting.push(Waiting { peer: peer.into(), id: id.clone(), at: now(), paths, text });
        }
        self.save_queue();
        Ok(id)
    }
    async fn load(self: &Arc<Self>, peer: &str, id: &str, paths: Vec<String>) -> Result<(), String> {
        let (i2, p2) = (id.to_string(), peer.to_string());
        let out = Arc::new(tokio::task::spawn_blocking(move || Out::new(i2, p2, &paths)).await.map_err(|e| e.to_string())??);
        {
            let mut s = self.st();
            // Called off while the files were looked through.
            if !s.waiting.iter().any(|w| w.id == id) { return Ok(()); }
            s.outs.insert((peer.into(), id.into()), out.clone());
            self.row(&mut s, false, peer, id, &out.items, out.map.total, "wait", None);
        }
        if !self.say(peer, self.offer(&out)) { self.st().tried.remove(peer); self.near.notify_one(); }
        self.nudge(peer, vec![id.into()]);
        self.changed();
        Ok(())
    }
    fn offer(&self, o: &Out) -> Msg { Msg::Offer { id: o.id.clone(), files: o.items.clone() } }
    pub fn answer(&self, row: &str, yes: bool) { if let Some(tx) = self.st().asks.remove(row) { let _ = tx.send(yes); } }
    /// Stops one that is running, or clears one that is over.
    pub fn stop(self: &Arc<Self>, row: &str) {
        let Some((incoming, peer, batch, over)) = self.st().rows.iter().find(|r| r.t.id == row).map(|r| (r.t.incoming, r.peer.clone(), r.batch.clone(), over(r.t.state))) else { return };
        if over { self.st().rows.retain(|r| r.t.id != row); self.save_queue(); self.changed(); return; }
        self.answer(row, false);
        self.end(incoming, &peer, &batch, "stopped", "", true);
        self.say(&peer, Msg::Stop { id: batch, why: String::new() });
    }
    pub fn clear(&self) { self.st().rows.retain(|r| !over(r.t.state)); self.save_queue(); self.changed(); }
    /// Disconnects a phone, or forgets a computer.
    pub fn forget(self: &Arc<Self>, id: &str) {
        self.say(id, Msg::Bye);
        self.drop_peer(id, "disconnected");
    }
    fn drop_peer(&self, id: &str, why: &str) {
        let open: Vec<(bool, String)> = { let mut s = self.st(); s.store.devices.retain(|d| d.fp != id); s.store.phones.retain(|p| p.id != id); s.peers.remove(id); s.rows.iter().filter(|r| r.peer == id && !over(r.t.state)).map(|r| (r.t.incoming, r.batch.clone())).collect() };
        for (i, b) in open { self.end(i, id, &b, "failed", why, false); }
        self.save(); self.found(); self.changed();
    }

    // ---- invitations ----

    fn secrets(&self) -> Vec<[u8; 16]> { self.st().invite.as_ref().filter(|i| i.until > Instant::now()).map(|i| i.secrets.iter().map(|x| x.0).collect()).unwrap_or_default() }
    fn take_code(&self) -> Option<u32> { self.st().invite.as_mut().filter(|i| i.until > Instant::now())?.code.take() }
    fn fresh_code(&self) { let mut s = self.st(); if let Some(i) = &mut s.invite { i.misses = 0; } s.invites += 1; drop(s); self.changed(); }
    /// A wrong code. After a few of those no more are given out until the panel is opened again some time later.
    fn missed(&self) { let mut s = self.st(); if let Some(i) = &mut s.invite { i.misses += 1; } s.invites += 1; drop(s); self.changed(); }

    /// A phone says hello with the secret from the QR, or with the token it got the last time. Gives its id and its token.
    fn greet(&self, key: &str, name: &str, keep: bool, v: u8) -> Option<(String, String)> {
        let k = unhex(key).filter(|k| k.len() >= 16)?;
        let known = self.secrets().iter().any(|s| same(s, &k));
        let said = tidy(name);
        let old = self.by_token(key);
        let (id, token) = {
            let mut s = self.st();
            if old.is_none() && (!known || s.peers.len() > 64) { return None; }
            let (id, token) = match &old { Some(id) => (id.clone(), key.to_string()), None => (format!("phone-{}", hex(&code::random::<8>())), hex(&code::random::<24>())) };
            let name = |s: &State| (1..).map(|i| if i == 1 { said.clone() } else { format!("{said} {i}") }).find(|n| !s.peers.iter().any(|(k, p)| *k != id && p.phone && p.name == *n)).unwrap();
            if old.is_none() { let name = name(&s); s.peers.insert(id.clone(), Peer { name, phone: true, key: hashed(&token), v, turn: 0, line: None, since: Instant::now() }); }
            if let Some(p) = s.peers.get_mut(&id) { p.v = v; }
            match s.store.phones.iter().position(|p| p.id == id) {
                Some(i) => { s.store.phones[i].seen = now(); if s.store.phones[i].said != said { let n = name(&s); let p = &mut s.store.phones[i]; p.said = said.clone(); p.name = n.clone(); if let Some(x) = s.peers.get_mut(&id) { x.name = n; } } }
                None if keep => { let name = s.peers[&id].name.clone(); s.store.phones.push(Phone { id: id.clone(), key: hashed(&token), name, said: said.clone(), added: now(), seen: now(), hold: false, wake: None }); }
                None => {}
            }
            (id, token)
        };
        if self.st().store.lasting(&id) { self.save(); self.found(); }
        Some((id, token))
    }
    /// The answer. For one that stays: who we are, where we may be, and the certificates of the coming year.
    fn welcome(&self, id: &str, token: String) -> Msg {
        let kept = self.st().store.lasting(id);
        Msg::Welcome { name: self.name(), token, v: VERSION, id: self.ident.fp[..16].into(), port: self.port,
            hashes: if kept { self.short.lock().unwrap().hashes.clone() } else { vec![] }, host: if kept { self.host().trim_end_matches('.').into() } else { String::new() }, addrs: net::addresses().iter().map(|a| a.to_string()).collect() }
    }
    fn by_token(&self, token: &str) -> Option<String> { let h = hashed(token); self.st().peers.iter().find(|(_, p)| p.phone && !p.key.is_empty() && p.key == h).map(|(id, _)| id.clone()) }

    // ---- who is there ----

    fn knows(&self, fp: &str) -> bool { self.st().store.devices.iter().any(|d| d.fp == fp) }
    fn hello(&self) -> Msg { Msg::Hello { name: self.name(), boot: self.boot.clone(), addrs: net::addresses().into_iter().map(|a| format!("{a}:{}", self.port)).collect(), key: String::new(), keep: false, v: VERSION } }
    fn speaks(&self, id: &str, v: u8) { if let Some(p) = self.st().peers.get_mut(id) { p.v = v; } }
    fn remember(&self, fp: &str, name: &str, addr: Option<SocketAddr>) {
        let name = tidy(name);
        {
            let mut s = self.st();
            match s.store.devices.iter_mut().find(|d| d.fp == fp) {
                Some(d) if d.name == name && (addr.is_none() || d.addr == addr) => return,
                Some(d) => { d.name = name; if addr.is_some() { d.addr = addr; } }
                None => s.store.devices.push(Device { fp: fp.into(), name, added: now(), addr }),
            }
        }
        self.save(); self.changed();
    }
    fn forgotten(&self, fp: &str) { self.drop_peer(fp, "disconnected"); }
    /// A line is up. Of two lines to the same computer both ends keep the same one.
    fn arrive(self: &Arc<Self>, id: &str, tx: mpsc::UnboundedSender<Msg>, c: Carrier) -> Option<u64> {
        let turn = {
            let mut s = self.st();
            if let Carrier::Computer { dialer, boot, .. } = &c {
                if !s.store.devices.iter().any(|d| d.fp == id) { return None; }
                let right = |d: bool| d == (*self.ident.fp < *id);
                if let Some(Peer { line: Some((_, Carrier::Computer { dialer: d, boot: b, .. })), .. }) = s.peers.get(id) { if b == boot && right(*d) && !right(*dialer) { return None; } }
            }
            s.turns += 1;
            let turn = s.turns;
            let name = s.store.devices.iter().find(|d| d.fp == id).map(|d| d.name.clone());
            match (s.peers.get_mut(id), name) {
                (Some(p), n) => { if let Some((old, _)) = p.line.replace((tx, c)) { if p.phone { let _ = old.send(Msg::Moved); } } p.turn = turn; p.since = Instant::now(); if let Some(n) = n { p.name = n; } }
                (None, Some(name)) => { s.peers.insert(id.into(), Peer { name, phone: false, key: String::new(), v: 0, turn, line: Some((tx, c)), since: Instant::now() }); }
                (None, None) => return None,
            }
            turn
        };
        // Whatever was on its way to this device goes on.
        let (mut open, texts, ids, phone): (Vec<Arc<Out>>, Vec<Waiting>, Vec<String>, bool) = { let s = self.st(); let mine = || s.waiting.iter().filter(|w| w.peer == id);
            (s.outs.iter().filter(|((p, _), _)| p == id).map(|(_, o)| o.clone()).collect(), mine().filter(|w| w.text.is_some()).cloned().collect(), mine().map(|w| w.id.clone()).collect(), s.peers.get(id).is_some_and(|p| p.phone)) };
        // In the order they were sent.
        open.sort_by_key(|o| ids.iter().position(|i| *i == o.id));
        if phone { self.say(id, Msg::Open { ids }); self.say_texts(id, texts); }
        for o in open { self.say(id, self.offer(&o)); }
        self.changed();
        Some(turn)
    }
    fn say_texts(&self, id: &str, l: Vec<Waiting>) { for w in l { if let Some(text) = w.text { self.say(id, Msg::Text { id: w.id, text, at: w.at }); } } }
    /// A computer said hello and which Isle it has: words that waited for it can go.
    fn greeted(&self, id: &str, v: u8) { self.speaks(id, v); if v >= 2 { let l = self.st().waiting.iter().filter(|w| w.peer == id && w.text.is_some()).cloned().collect(); self.say_texts(id, l); } }
    fn here(&self, id: &str, turn: u64) -> bool { self.turn(id) == turn }
    fn turn(&self, id: &str) -> u64 { self.st().peers.get(id).filter(|p| p.line.is_some()).map(|p| p.turn).unwrap_or(0) }
    fn leave(self: &Arc<Self>, id: &str, turn: u64) {
        let ins: Vec<Arc<In>> = {
            let mut s = self.st();
            let Some(p) = s.peers.get_mut(id).filter(|p| p.turn == turn) else { return };
            p.line = None; p.since = Instant::now();
            if let Some(k) = s.store.phones.iter_mut().find(|k| k.id == id) { k.seen = now(); }
            // Try again right away; most breaks are short.
            s.tried.remove(id);
            for r in s.rows.iter_mut().filter(|r| r.peer == id && r.t.state == "active") { r.t.state = "wait"; r.t.bps = 0.0; r.away = Some(Instant::now()); }
            for (_, o) in s.outs.iter().filter(|((p, _), _)| p == id) { o.round.fetch_add(1, Ordering::AcqRel); o.wake.notify_waiters(); }
            s.ins.iter().filter(|((p, _), _)| p == id).map(|(_, i)| i.clone()).collect()
        };
        tokio::task::spawn_blocking(move || for i in ins { i.save(true); });
        self.near.notify_one();
        self.changed();
        // Closed in the middle, or the phone gives its background only so long: it is woken to go on.
        let more: Vec<String> = { let s = self.st(); s.waiting.iter().filter(|w| w.peer == id).map(|w| w.id.clone()).collect() };
        self.nudge(id, more);
    }
    fn say(&self, id: &str, m: Msg) -> bool { self.st().peers.get(id).and_then(|p| p.line.as_ref()).is_some_and(|l| l.0.send(m).is_ok()) }
    fn look(&self) { self.near.notify_one(); }

    // ---- a phone whose page is closed ----

    /// Something waits for a phone. If it does not take it by itself in a moment, it is woken. A page that only looks as if it
    /// were there, because the phone froze it, comes to the same.
    fn nudge(self: &Arc<Self>, peer: &str, batches: Vec<String>) {
        if !self.st().store.phones.iter().any(|p| p.id == peer && p.wake.is_some()) { return; }
        let (me, peer) = (self.clone(), peer.to_string());
        tokio::spawn(async move {
            tokio::time::sleep(Duration::from_millis(if me.turn(&peer) == 0 { 250 } else { 2500 })).await;
            for b in batches { if me.knock(&peer, &b, false) { break; } }
        });
    }
    fn knock(self: &Arc<Self>, peer: &str, batch: &str, quiet: bool) -> bool {
        let Some((wake, body)) = self.call(peer, batch, quiet) else { return false };
        let (me, peer, batch) = (self.clone(), peer.to_string(), batch.to_string());
        // The address no longer exists: notifications were turned off, or the page was removed from the phone.
        tokio::task::spawn_blocking(move || if let Ok(404 | 410) = wake.send(&batch, body.as_bytes()) {
            if let Some(p) = me.st().store.phones.iter_mut().find(|p| p.id == peer && p.wake.as_ref() == Some(&wake)) { p.wake = None; }
            me.save(); me.changed();
        });
        true
    }
    /// What to say to wake a phone for one of the things that wait, if there is a reason to.
    fn call(&self, peer: &str, batch: &str, quiet: bool) -> Option<(push::Wake, String)> {
        let mut s = self.st();
        let p = s.store.phones.iter().find(|p| p.id == peer)?;
        let (wake, hold) = (p.wake.clone()?, p.hold);
        let w = s.waiting.iter().find(|w| w.id == batch && w.peer == peer)?.clone();
        let rid = row_id(false, peer, batch);
        let r = s.rows.iter().find(|r| r.t.id == rid && r.t.state == "wait" && !r.t.paused)?;
        if let Some(text) = &w.text {
            let m = serde_json::json!({ "pc": &self.ident.fp[..16], "from": self.label, "id": w.id, "text": text, "at": w.at, "quiet": quiet }).to_string();
            let m = if m.len() <= push::MAX { m } else { serde_json::json!({ "pc": &self.ident.fp[..16], "from": self.label, "id": w.id, "title": heading(text), "at": w.at, "quiet": quiet }).to_string() };
            return Some((wake, m));
        }
        if hold { return None; }
        let (done, total, files, title) = (s.outs.get(&(peer.to_string(), batch.to_string())).map(|o| o.sent.load(Ordering::Relaxed)).unwrap_or(0), r.t.total, r.t.files, r.t.title.clone());
        // Once for where it stands. Woken again only when it got further, so that a phone that cannot come is left alone.
        if !quiet && s.woken.get(batch).is_some_and(|d| *d == done) { return None; }
        let on = s.woken.insert(batch.to_string(), done).is_some();
        if !quiet { s.knocks.insert(peer.to_string(), (Instant::now() + KNOCKS[0], 0)); }
        Some((wake, serde_json::json!({ "pc": &self.ident.fp[..16], "from": self.label, "id": batch, "title": title.chars().take(200).collect::<String>(), "files": files, "total": total, "quiet": quiet || on }).to_string()))
    }
    /// Files for a phone that was out of reach: tried again now and then, without a sound, in case it came home.
    fn knock_again(self: &Arc<Self>) {
        let due: Vec<(String, String)> = {
            let mut s = self.st();
            let now = Instant::now();
            let list: Vec<(String, String)> = s.store.phones.iter().filter(|p| !p.hold && p.wake.as_ref().is_some_and(|w| !w.loud()) && s.peers.get(&p.id).is_none_or(|x| x.line.is_none()))
                .filter_map(|p| s.waiting.iter().find(|w| w.peer == p.id && w.text.is_none()).map(|w| (p.id.clone(), w.id.clone()))).collect();
            list.into_iter().filter(|(p, _)| { let k = s.knocks.entry(p.clone()).or_insert((now + KNOCKS[0], 0)); if k.0 > now || k.1 >= KNOCKS.len() { return false; } k.1 += 1; k.0 = now + KNOCKS[k.1.min(KNOCKS.len() - 1)]; true }).collect()
        };
        for (p, b) in due { self.knock(&p, &b, true); }
    }

    /// Stays connected to the computers it knows, whenever they are around, and lets go of phones that are not coming back.
    async fn keep(self: Arc<Self>) {
        loop {
            let _ = tokio::time::timeout(Duration::from_secs(5), self.near.notified()).await;
            self.renew();
            self.knock_again();
            let near = self.net.near();
            let mut calls = vec![];
            {
                let mut s = self.st();
                let missing: Vec<Device> = s.store.devices.iter().filter(|d| !s.calling.contains(&d.fp) && s.peers.get(&d.fp).is_none_or(|p| p.line.is_none())).cloned().collect();
                for d in missing {
                    let seen = near.iter().find(|n| n.is(&d.fp));
                    let wait = match seen {
                        // One of the two calls; the other steps in when nothing comes of it, for example because of a firewall.
                        Some(n) if *self.ident.fp < *d.fp || n.since.elapsed() > Duration::from_secs(3) => Duration::from_secs(4),
                        Some(_) => continue,
                        None => Duration::from_secs(60),
                    };
                    if s.tried.get(&d.fp).is_some_and(|t| t.elapsed() < wait) { continue; }
                    let mut addrs = seen.map(|n| n.addrs.clone()).unwrap_or_default();
                    if let Some(a) = d.addr { if !addrs.contains(&a) { addrs.push(a); } }
                    if addrs.is_empty() { continue; }
                    s.tried.insert(d.fp.clone(), Instant::now());
                    s.calling.insert(d.fp.clone());
                    calls.push((d.fp, addrs));
                }
                if s.invite.as_ref().is_some_and(|i| i.until < Instant::now()) { s.invite = None; }
            }
            for (fp, addrs) in calls {
                let me = self.clone();
                tokio::spawn(async move { link::call(me.clone(), fp.clone(), addrs).await; me.st().calling.remove(&fp); me.near.notify_one(); });
            }
            let gone: Vec<String> = self.st().peers.iter().filter(|(_, p)| p.phone && p.line.is_none() && p.since.elapsed() > AWAY).map(|(id, _)| id.clone()).collect::<Vec<_>>();
            let gone: Vec<String> = { let s = self.st(); gone.into_iter().filter(|id| !s.store.lasting(id)).collect() };
            for id in gone { self.drop_peer(&id, "The phone did not come back."); }
        }
    }

    // ---- transfers ----

    fn incoming(&self, peer: &str, id: &str) -> Option<Arc<In>> { self.st().ins.get(&(peer.into(), id.into())).cloned() }
    fn outgoing(&self, peer: &str, id: &str) -> Option<Arc<Out>> { self.st().outs.get(&(peer.into(), id.into())).cloned() }
    #[allow(clippy::too_many_arguments)]
    fn row(&self, s: &mut State, incoming: bool, peer: &str, batch: &str, items: &[Item], total: u64, state: &'static str, text: Option<&str>) {
        let id = row_id(incoming, peer, batch);
        if let Some(r) = s.rows.iter_mut().find(|r| r.t.id == id) { r.t.state = state; r.t.paused = false; if !items.is_empty() { r.t.title = batch::title(items); r.t.files = items.len(); r.t.total = total; } r.moved = Instant::now(); r.away = (state == "wait").then(Instant::now); return; }
        let (from, phone) = s.peers.get(peer).map(|p| (p.name.clone(), p.phone)).or_else(|| s.store.devices.iter().find(|d| d.fp == peer).map(|d| (d.name.clone(), false))).unwrap_or_default();
        // Old ones make room. Only finished ones count.
        while s.rows.iter().filter(|r| over(r.t.state)).count() >= PAST { let i = s.rows.iter().position(|r| over(r.t.state)).unwrap(); s.rows.remove(i); }
        let t = Transfer { id, peer: peer.into(), from, phone, incoming, title: text.map(heading).unwrap_or_else(|| batch::title(items)), files: items.len(), done: 0, total, bps: 0.0, state, why: String::new(), paths: vec![], at: now(), text: text.map(String::from), paused: false };
        s.rows.push(Row { t, peer: peer.into(), batch: batch.into(), moved: Instant::now(), last: (0, Instant::now()), away: None });
    }
    /// A transfer is over, one way or another.
    fn end(&self, incoming: bool, peer: &str, batch: &str, state: &'static str, why: &str, discard: bool) {
        let key = (peer.to_string(), batch.to_string());
        let (i, o) = { let mut s = self.st(); if !incoming { s.waiting.retain(|w| w.id != batch); s.woken.remove(batch); } if incoming { (s.ins.remove(&key), None) } else { (None, s.outs.remove(&key)) } };
        if let Some(o) = &o { if state != "done" { o.stop.store(true, Ordering::Relaxed); } o.over.store(true, Ordering::Relaxed); o.wake.notify_waiters(); }
        let mut paths = vec![];
        if let Some(i) = i {
            if state == "done" { paths = i.placed.lock().unwrap().clone(); }
            else { i.stop.store(true, Ordering::Relaxed); std::thread::spawn(move || if discard { i.discard() } else { i.save(true) }); }
        }
        let id = row_id(incoming, peer, batch);
        if let Some(r) = self.st().rows.iter_mut().find(|r| r.t.id == id) {
            if over(r.t.state) { return; }
            r.t.paused = false; r.t.state = state; r.t.why = why.into(); r.t.bps = 0.0; r.t.paths = paths; r.t.at = now();
            if state == "done" { r.t.done = r.t.total; }
        }
        self.save_queue();
        self.changed();
    }
    fn fail_out(&self, o: &Out, why: &str) { if o.stop.swap(true, Ordering::Relaxed) { return; } self.end(false, &o.peer, &o.id, "failed", why, false); self.say(&o.peer, Msg::Stop { id: o.id.clone(), why: why.into() }); }
    fn fail_in(&self, i: &In, why: &str) { if i.stop.swap(true, Ordering::Relaxed) { return; } self.end(true, &i.peer, &i.id, "failed", why, false); self.say(&i.peer, Msg::Stop { id: i.id.clone(), why: why.into() }); }
    /// The last piece is written: put the files in place and say so.
    fn complete(&self, i: &In) {
        match i.finish() {
            Ok(true) => { self.end(true, &i.peer, &i.id, "done", "", false); self.say(&i.peer, Msg::Done { id: i.id.clone() }); }
            Ok(false) => {}
            Err(why) => self.fail_in(i, &why),
        }
    }

    fn hear(self: &Arc<Self>, from: &str, m: Msg) {
        match m {
            Msg::Offer { id, files } if valid(&id) => { let (me, from) = (self.clone(), from.to_string()); tokio::spawn(async move { if let Err(why) = me.offered(&from, &id, files).await { me.end(true, &from, &id, "failed", &why, false); me.say(&from, Msg::No { id, why }); } }); }
            Msg::Take { id, have } => { let Some(o) = self.outgoing(from, &id) else { self.say(from, Msg::Stop { id, why: String::new() }); return }; self.taken(from, o, &Have::parse(&have)); }
            Msg::Lanes { id } => { let r = match self.st().peers.get(from).and_then(|p| p.line.as_ref()) { Some((_, Carrier::Computer { routes, .. })) => routes.clone(), _ => return }; if self.incoming(from, &id).is_some() { link::lanes(self, from, &id, false, &r); } }
            Msg::No { id, why } => self.end(false, from, &id, "failed", &why, false),
            Msg::Done { id } => self.end(false, from, &id, "done", "", false),
            Msg::Stop { id, why } => { let (state, discard) = if why.is_empty() { ("stopped", true) } else { ("failed", false) }; self.end(true, from, &id, state, &why, discard); self.end(false, from, &id, state, &why, false); if let Some(tx) = self.st().asks.remove(&row_id(true, from, &id)) { let _ = tx.send(false); } }
            Msg::Text { id, text, .. } if valid(&id) && valid_text(&text) => {
                let rid = row_id(true, from, &id);
                let new = { let mut s = self.st(); let new = !s.rows.iter().any(|r| r.t.id == rid); if new { self.row(&mut s, true, from, &id, &[], 0, "wait", Some(&text)); } new };
                if new { self.end(true, from, &id, "done", "", false); }
                self.say(from, Msg::Got { id });
            }
            Msg::Got { id } => self.end(false, from, &id, "done", "", false),
            Msg::Hold { on } => { if let Some(p) = self.st().store.phones.iter_mut().find(|p| p.id == from) { p.hold = on; } self.save(); self.changed(); }
            Msg::Wake { at } => { let at = at.filter(|w| w.valid()); let new = { let mut s = self.st(); s.store.phones.iter_mut().find(|p| p.id == from && p.wake != at).map(|p| p.wake = at).is_some() }; if new { self.save(); self.changed(); } }
            Msg::Pause { id } => {
                let o = self.outgoing(from, &id);
                if let Some(o) = &o { o.round.fetch_add(1, Ordering::AcqRel); o.wake.notify_waiters(); }
                let (a, b) = (row_id(false, from, &id), row_id(true, from, &id));
                if let Some(r) = self.st().rows.iter_mut().find(|r| (r.t.id == a || r.t.id == b) && !over(r.t.state)) { r.t.state = "wait"; r.t.paused = true; r.t.bps = 0.0; r.away = None; }
                self.changed();
            }
            Msg::Forget => self.forgotten(from),
            _ => {}
        }
    }
    async fn offered(self: &Arc<Self>, from: &str, id: &str, files: Vec<Item>) -> Result<(), String> {
        let map = batch::Map::new(&files)?;
        let rid = row_id(true, from, id);
        // Offered again after a break: it goes on from here, or it had already arrived in full.
        let state = self.st().rows.iter().find(|r| r.t.id == rid).map(|r| r.t.state);
        match state { Some("done") => { self.say(from, Msg::Done { id: id.into() }); return Ok(()); } Some("ask") => return Ok(()), Some("stopped") => { self.say(from, Msg::Stop { id: id.into(), why: String::new() }); return Ok(()); } _ => {} }
        let _one = self.making.lock().await;
        let known = self.incoming(from, id);
        let i = match known {
            Some(i) => i,
            None => {
                let ask = {
                    let mut s = self.st();
                    if s.ins.keys().filter(|k| k.0 == from).count() >= 32 { return Err("Too many at once.".into()); }
                    let ask = s.store.ask;
                    self.row(&mut s, true, from, id, &files, map.total, if ask { "ask" } else { "active" }, None);
                    ask.then(|| { let (tx, rx) = oneshot::channel(); s.asks.insert(rid.clone(), tx); rx })
                };
                self.changed();
                let _one = if let Some(rx) = ask {
                    drop(_one);
                    let yes = tokio::time::timeout(Duration::from_secs(180), rx).await;
                    self.st().asks.remove(&rid);
                    match yes { Ok(Ok(true)) => {} Ok(_) => return Err("Declined.".into()), Err(_) => return Err("Nobody answered.".into()) }
                    self.making.lock().await
                } else { _one };
                let (me, from2, id2) = (self.clone(), from.to_string(), id.to_string());
                let i = tokio::task::spawn_blocking(move || {
                    let busy: Vec<PathBuf> = me.st().ins.values().map(|i| i.place().to_path_buf()).collect();
                    let i = In::new(id2, from2, files, &me.folder, &|p| busy.iter().any(|b| b == p))?;
                    let need = i.map.total - i.got.load(Ordering::Relaxed);
                    if let Some(room) = batch::room(&me.folder) { if need + (200 << 20) > room { let gb = |n: u64| format!("{:.1} GB", n as f64 / 1e9); i.discard(); return Err(format!("Not enough space on {}: this needs {}, {} is free.", me.label, gb(need), gb(room))); } }
                    Ok::<_, String>(i)
                }).await.map_err(|e| e.to_string())??;
                let i = Arc::new(i);
                self.st().ins.insert((from.into(), id.into()), i.clone());
                i
            }
        };
        // It may have gone away again while the files were being looked at.
        let there = self.turn(from) > 0;
        { let mut s = self.st(); self.row(&mut s, true, from, id, &i.items, i.map.total, if there { "active" } else { "wait" }, None); }
        self.say(from, Msg::Take { id: id.into(), have: i.have().hex() });
        if i.done() { let me = self.clone(); let _ = tokio::task::spawn_blocking(move || me.complete(&i)).await; }
        self.changed();
        Ok(())
    }
    fn taken(self: &Arc<Self>, to: &str, o: Arc<Out>, have: &Have) {
        let round = o.begin(have);
        let c = { let mut s = self.st(); self.row(&mut s, false, to, &o.id, &o.items, o.map.total, "active", None); s.peers.get(to).and_then(|p| p.line.as_ref()).map(|l| l.1.clone()) };
        match c {
            Some(Carrier::Computer { dialer: true, routes, .. }) => link::lanes(self, to, &o.id, true, &routes),
            Some(Carrier::Computer { .. }) => { self.say(to, Msg::Lanes { id: o.id.clone() }); }
            Some(Carrier::Web(s)) => phone::carry(self, s, o, round),
            _ => {}
        }
        self.changed();
    }

    /// Tells the notch what changed: right away, but never more than a few times a second.
    async fn tell(self: Arc<Self>) {
        let mut held = false;
        let mut beat = 0u32;
        loop {
            // What waits for a phone may do so for days, and costs nothing meanwhile.
            let (active, wait) = { let s = self.st(); (s.rows.iter().any(|r| r.t.state == "active"), s.rows.iter().any(|r| r.away.is_some())) };
            if active || wait { let _ = tokio::time::timeout(Duration::from_millis(if active { 200 } else { 20_000 }), self.dirty.notified()).await; } else { self.dirty.notified().await; }
            beat = beat.wrapping_add(1);
            let (mut stuck, mut late, mut saves, mut moving) = (vec![], vec![], vec![], false);
            {
                let mut s = self.st();
                let State { rows, outs, ins, store, .. } = &mut *s;
                for r in rows.iter_mut().filter(|r| !over(r.t.state)) {
                    let key = (r.peer.clone(), r.batch.clone());
                    let n = if r.t.incoming { ins.get(&key).map(|i| i.got.load(Ordering::Relaxed)) } else { outs.get(&key).map(|o| o.sent.load(Ordering::Relaxed)) }.unwrap_or(0).min(r.t.total);
                    let t = r.last.1.elapsed().as_secs_f64();
                    if t >= 0.15 {
                        let v = n.saturating_sub(r.last.0) as f64 / t;
                        // The first reading after a pause starts from what was there before, not from nothing.
                        r.t.bps = if r.last.0 == 0 || r.t.bps == 0.0 { v } else { r.t.bps * 0.75 + v * 0.25 };
                        if n != r.last.0 { r.moved = Instant::now(); }
                        r.last = (n, Instant::now());
                    }
                    r.t.done = n;
                    if r.t.state == "active" { moving = true; if r.moved.elapsed() > Duration::from_secs(25) && !r.t.phone { stuck.push(r.peer.clone()); r.moved = Instant::now(); } if r.t.incoming && beat % 12 == 0 { saves.extend(ins.get(&key).cloned()); } }
                    let long = store.lasting(&r.peer); if long && !r.t.incoming { r.away = None; }
                    if r.away.is_some_and(|a| a.elapsed() > if long { LONG_AWAY } else { AWAY }) { late.push((r.t.incoming, r.peer.clone(), r.batch.clone())); }
                }
            }
            if !saves.is_empty() { tokio::task::spawn_blocking(move || for i in saves { i.save(false); }); }
            // Nothing moves although the line looks fine: hang up and call again, which starts the rest over.
            for p in stuck { let t = self.turn(&p); if t > 0 { self.say(&p, Msg::Bye); self.leave(&p, t); } }
            for (i, p, b) in late { self.end(i, &p, &b, "failed", "The connection was lost. Send it again and it goes on where it stopped.", false); }
            if moving != held { held = moving; (self.hold)(held); }
            (self.emit)(&self.view());
            tokio::time::sleep(Duration::from_millis(90)).await;
        }
    }
}
fn name_of(paths: &[String]) -> String { let n = paths.first().and_then(|p| std::path::Path::new(p).file_name()).map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| "Files".into()); if paths.len() > 1 { format!("{n} and {} more", paths.len() - 1) } else { n } }
fn over(state: &str) -> bool { matches!(state, "done" | "failed" | "stopped") }
