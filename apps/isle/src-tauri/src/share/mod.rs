//! Sharing files with the devices around you (docs/isle/share.md). A phone scans a QR and its browser talks straight to this
//! computer (phone.rs); another computer types a code and is remembered (link.rs). Both say the same few things to each other
//! (Msg), and both carry the same numbered pieces (batch.rs). Nothing ever goes through a server.
mod batch;
pub(crate) mod code;
mod h3;
mod keys;
mod link;
mod net;
mod phone;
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
/// How long a transfer waits for a device that went away.
const AWAY: Duration = Duration::from_secs(600);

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
    Hello { #[serde(default)] name: String, #[serde(default)] boot: String, #[serde(default)] addrs: Vec<String>, #[serde(default)] key: String },
    Welcome { name: String, token: String },
    Offer { id: String, files: Vec<Item> },
    Take { id: String, have: String },
    No { id: String, why: String },
    Done { id: String },
    Stop { id: String, #[serde(default)] why: String },
    Lanes { id: String },
    Lane { id: String, up: bool },
    Ping,
    Bye,
    Code { name: String },
    Lock { v: String },
    Key { v: String },
    Link { name: String, proof: String },
    Met { name: String, proof: String },
}

/// A computer that was connected with a code or a link, and stays known until it is removed.
#[derive(Serialize, Deserialize, Clone, Debug)]
struct Device { fp: String, name: String, added: u64, #[serde(default)] addr: Option<SocketAddr> }
#[derive(Serialize, Deserialize, Default)]
struct Store { devices: Vec<Device>, #[serde(default)] ask: bool }

#[derive(Clone)]
enum Carrier {
    /// `dialer`: we were the one who could reach it, so we open the lanes.
    Computer { dialer: bool, routes: Vec<SocketAddr>, boot: String },
    /// A browser with the direct connection.
    Web(Arc<h3::Session>),
    /// A browser on the page this computer serves itself.
    Page,
}
struct Peer { name: String, phone: bool, token: String, turn: u64, line: Option<(mpsc::UnboundedSender<Msg>, Carrier)>, since: Instant }
struct Invite { secrets: Vec<([u8; 16], Instant)>, code: Option<u32>, until: Instant, open: bool, misses: u32 }

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct PeerView { pub id: String, pub name: String, pub phone: bool, pub online: bool }
/// One drop, as the notch shows it. `state`: ask, wait, active, done, failed, stopped.
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Transfer { pub id: String, pub peer: String, pub from: String, pub phone: bool, pub incoming: bool, pub title: String, pub files: usize, pub done: u64, pub total: u64, pub bps: f64, pub state: &'static str, pub why: String, pub paths: Vec<String>, pub at: u64 }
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
    invite: Option<Invite>,
    invites: u64,
    turns: u64,
    calling: HashSet<String>,
    tried: HashMap<String, Instant>,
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
fn same(a: &[u8], b: &[u8]) -> bool { blake3::hash(a) == blake3::hash(b) }

/// Whether there is a reason to be reachable from the start: a computer that was connected before.
pub fn wanted(dir: &std::path::Path) -> bool { read_store(dir).devices.first().is_some() }
fn read_store(dir: &std::path::Path) -> Store { std::fs::read(dir.join("devices.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default() }

impl Share {
    pub async fn start(dir: PathBuf, folder: PathBuf, emit: Emit, hold: Arc<dyn Fn(bool) + Send + Sync>) -> Result<Arc<Share>, String> { Self::start_as(None, true, dir, folder, emit, hold).await }
    async fn start_as(label: Option<String>, find: bool, dir: PathBuf, folder: PathBuf, emit: Emit, hold: Arc<dyn Fn(bool) + Send + Sync>) -> Result<Arc<Share>, String> {
        let ident = keys::Identity::load_or_create(&dir)?;
        let short = keys::Short::new()?;
        // Phones and computers knock on the same number, one with UDP and one with TCP, so a link needs to carry only one.
        let mut bound = Err("no free port".to_string());
        for p in [if find { PORT } else { 0 }].into_iter().chain([0; 8]) {
            let Ok(l) = tokio::net::TcpListener::bind(("0.0.0.0", p)).await else { continue };
            let port = l.local_addr().map_err(|e| e.to_string())?.port();
            if let Ok(e) = quinn::Endpoint::server(short.config.clone(), SocketAddr::from(([0, 0, 0, 0], port))) { bound = Ok((l, e, port)); break; }
        }
        let (listener, endpoint, port) = bound?;
        let label = tidy(&label.or_else(|| sysinfo::System::host_name().map(|n| n.trim_end_matches(".local").replace('-', " "))).unwrap_or_else(|| "This computer".into()));
        let me = Arc::new(Share {
            ident, boot: hex(&code::random::<8>()), label, port, endpoint, short: Mutex::new(short), st: Mutex::new(State { store: read_store(&dir), ..Default::default() }),
            dir, folder, making: Default::default(), net: Default::default(), near: Notify::new(), dirty: Notify::new(), emit, hold,
        });
        let sweep = me.folder.clone();
        tokio::task::spawn_blocking(move || batch::sweep(&sweep));
        phone::listen(me.clone(), listener, keys::page_server(&me.dir)?, me.ident.server()?);
        if find { let w = Arc::downgrade(&me); me.net.start(me.ident.fp.clone(), port, Arc::new(move || if let Some(m) = w.upgrade() { m.near.notify_one(); })); }
        tokio::spawn(me.clone().keep());
        tokio::spawn(me.clone().tell());
        Ok(me)
    }

    fn st(&self) -> MutexGuard<'_, State> { self.st.lock().unwrap_or_else(|e| e.into_inner()) }
    pub(crate) fn name(&self) -> String { self.label.clone() }
    fn changed(&self) { self.dirty.notify_one(); }

    // ---- what the notch sees and does ----

    pub fn view(&self) -> View {
        let s = self.st();
        let mut peers: Vec<PeerView> = s.store.devices.iter().map(|d| PeerView { id: d.fp.clone(), name: d.name.clone(), phone: false, online: s.peers.get(&d.fp).is_some_and(|p| p.line.is_some()) }).collect();
        let mut phones: Vec<(&String, &Peer)> = s.peers.iter().filter(|(_, p)| p.phone).collect();
        phones.sort_by(|a, b| a.1.name.cmp(&b.1.name));
        peers.extend(phones.into_iter().map(|(id, p)| PeerView { id: id.clone(), name: p.name.clone(), phone: true, online: p.line.is_some() }));
        peers.sort_by_key(|p| !p.online);
        View { name: self.label.clone(), folder: self.folder.to_string_lossy().into(), ask: s.store.ask, peers, transfers: s.rows.iter().rev().map(|r| r.t.clone()).collect(), invite: s.invites }
    }
    pub fn set_ask(&self, ask: bool) { self.st().store.ask = ask; self.save(); self.changed(); }
    fn save(&self) {
        let b = serde_json::to_vec_pretty(&self.st().store).unwrap_or_default();
        let (new, p) = (self.dir.join("devices.new"), self.dir.join("devices.json"));
        if std::fs::write(&new, b).is_ok() { let _ = std::fs::rename(new, p); }
    }

    /// The QR and the code, for as long as the panel keeps asking. `own`: the phone opens the page from this computer instead
    /// of the website, for when one of them has no internet.
    pub fn invite(self: &Arc<Self>, own: bool) -> Result<Ticket, String> {
        let addrs = net::addresses();
        if addrs.is_empty() { return Err("offline".into()); }
        let hash = { let mut s = self.short.lock().unwrap(); if s.old() { *s = keys::Short::new()?; self.endpoint.set_server_config(Some(s.config.clone())); } s.hash };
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

    pub async fn send(self: &Arc<Self>, peer: &str, paths: Vec<String>) -> Result<(), String> {
        let (peer, id) = (peer.to_string(), hex(&code::random::<8>()));
        { let s = self.st(); if !s.peers.contains_key(&peer) && !s.store.devices.iter().any(|d| d.fp == peer) { return Err("That device is no longer connected.".into()); } }
        let (i2, p2) = (id.clone(), peer.clone());
        let out = Arc::new(tokio::task::spawn_blocking(move || Out::new(i2, p2, &paths)).await.map_err(|e| e.to_string())??);
        {
            let mut s = self.st();
            s.outs.insert((peer.clone(), id.clone()), out.clone());
            self.row(&mut s, false, &peer, &id, &out.items, out.map.total, "wait");
        }
        if !self.say(&peer, self.offer(&out)) { self.st().tried.remove(&peer); self.near.notify_one(); }
        self.changed();
        Ok(())
    }
    fn offer(&self, o: &Out) -> Msg { Msg::Offer { id: o.id.clone(), files: o.items.clone() } }
    pub fn answer(&self, row: &str, yes: bool) { if let Some(tx) = self.st().asks.remove(row) { let _ = tx.send(yes); } }
    /// Stops one that is running, or clears one that is over.
    pub fn stop(self: &Arc<Self>, row: &str) {
        let Some((incoming, peer, batch, over)) = self.st().rows.iter().find(|r| r.t.id == row).map(|r| (r.t.incoming, r.peer.clone(), r.batch.clone(), over(r.t.state))) else { return };
        if over { self.st().rows.retain(|r| r.t.id != row); self.changed(); return; }
        self.answer(row, false);
        self.end(incoming, &peer, &batch, "stopped", "", true);
        self.say(&peer, Msg::Stop { id: batch, why: String::new() });
    }
    pub fn clear(&self) { self.st().rows.retain(|r| !over(r.t.state)); self.changed(); }
    /// Disconnects a phone, or forgets a computer.
    pub fn forget(self: &Arc<Self>, id: &str) {
        self.say(id, Msg::Bye);
        self.drop_peer(id, "disconnected");
    }
    fn drop_peer(&self, id: &str, why: &str) {
        let open: Vec<(bool, String)> = { let mut s = self.st(); s.store.devices.retain(|d| d.fp != id); s.peers.remove(id); s.rows.iter().filter(|r| r.peer == id && !over(r.t.state)).map(|r| (r.t.incoming, r.batch.clone())).collect() };
        for (i, b) in open { self.end(i, id, &b, "failed", why, false); }
        self.save(); self.changed();
    }

    // ---- invitations ----

    fn secrets(&self) -> Vec<[u8; 16]> { self.st().invite.as_ref().filter(|i| i.until > Instant::now()).map(|i| i.secrets.iter().map(|x| x.0).collect()).unwrap_or_default() }
    fn take_code(&self) -> Option<u32> { self.st().invite.as_mut().filter(|i| i.until > Instant::now())?.code.take() }
    fn fresh_code(&self) { let mut s = self.st(); if let Some(i) = &mut s.invite { i.misses = 0; } s.invites += 1; drop(s); self.changed(); }
    /// A wrong code. After a few of those no more are given out until the panel is opened again some time later.
    fn missed(&self) { let mut s = self.st(); if let Some(i) = &mut s.invite { i.misses += 1; } s.invites += 1; drop(s); self.changed(); }

    /// A phone says hello with the secret from the QR, or with the token it got the last time.
    fn greet(&self, key: &str, name: &str) -> Option<(String, String)> {
        let k = unhex(key).filter(|k| k.len() >= 16)?;
        let known = self.secrets().iter().any(|s| same(s, &k));
        let mut s = self.st();
        if let Some((id, p)) = s.peers.iter().find(|(_, p)| p.phone && same(p.token.as_bytes(), key.as_bytes())) { return Some((id.clone(), p.token.clone())); }
        if !known || s.peers.len() > 64 { return None; }
        let base = tidy(name);
        let name = (1..).map(|i| if i == 1 { base.clone() } else { format!("{base} {i}") }).find(|n| !s.peers.values().any(|p| p.phone && p.name == *n)).unwrap();
        let (id, token) = (format!("phone-{}", hex(&code::random::<8>())), hex(&code::random::<24>()));
        s.peers.insert(id.clone(), Peer { name, phone: true, token: token.clone(), turn: 0, line: None, since: Instant::now() });
        Some((id, token))
    }
    fn by_token(&self, token: &str) -> Option<String> { self.st().peers.iter().find(|(_, p)| p.phone && !p.token.is_empty() && same(p.token.as_bytes(), token.as_bytes())).map(|(id, _)| id.clone()) }

    // ---- who is there ----

    fn knows(&self, fp: &str) -> bool { self.st().store.devices.iter().any(|d| d.fp == fp) }
    fn hello(&self) -> Msg { Msg::Hello { name: self.name(), boot: self.boot.clone(), addrs: net::addresses().into_iter().map(|a| format!("{a}:{}", self.port)).collect(), key: String::new() } }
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
                (Some(p), n) => { p.line = Some((tx, c)); p.turn = turn; p.since = Instant::now(); if let Some(n) = n { p.name = n; } }
                (None, Some(name)) => { s.peers.insert(id.into(), Peer { name, phone: false, token: String::new(), turn, line: Some((tx, c)), since: Instant::now() }); }
                (None, None) => return None,
            }
            turn
        };
        // Whatever was on its way to this device goes on.
        let open: Vec<Arc<Out>> = self.st().outs.iter().filter(|((p, _), _)| p == id).map(|(_, o)| o.clone()).collect();
        for o in open { self.say(id, self.offer(&o)); }
        self.changed();
        Some(turn)
    }
    fn here(&self, id: &str, turn: u64) -> bool { self.turn(id) == turn }
    fn turn(&self, id: &str) -> u64 { self.st().peers.get(id).filter(|p| p.line.is_some()).map(|p| p.turn).unwrap_or(0) }
    fn leave(&self, id: &str, turn: u64) {
        let ins: Vec<Arc<In>> = {
            let mut s = self.st();
            let Some(p) = s.peers.get_mut(id).filter(|p| p.turn == turn) else { return };
            p.line = None; p.since = Instant::now();
            // Try again right away; most breaks are short.
            s.tried.remove(id);
            for r in s.rows.iter_mut().filter(|r| r.peer == id && r.t.state == "active") { r.t.state = "wait"; r.t.bps = 0.0; r.away = Some(Instant::now()); }
            for (_, o) in s.outs.iter().filter(|((p, _), _)| p == id) { o.round.fetch_add(1, Ordering::AcqRel); o.wake.notify_waiters(); }
            s.ins.iter().filter(|((p, _), _)| p == id).map(|(_, i)| i.clone()).collect()
        };
        tokio::task::spawn_blocking(move || for i in ins { i.save(true); });
        self.near.notify_one();
        self.changed();
    }
    fn say(&self, id: &str, m: Msg) -> bool { self.st().peers.get(id).and_then(|p| p.line.as_ref()).is_some_and(|l| l.0.send(m).is_ok()) }
    fn look(&self) { self.near.notify_one(); }

    /// Stays connected to the computers it knows, whenever they are around, and lets go of phones that are not coming back.
    async fn keep(self: Arc<Self>) {
        loop {
            let _ = tokio::time::timeout(Duration::from_secs(5), self.near.notified()).await;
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
            let gone: Vec<String> = self.st().peers.iter().filter(|(_, p)| p.phone && p.line.is_none() && p.since.elapsed() > AWAY).map(|(id, _)| id.clone()).collect();
            for id in gone { self.drop_peer(&id, "The phone did not come back."); }
        }
    }

    // ---- transfers ----

    fn incoming(&self, peer: &str, id: &str) -> Option<Arc<In>> { self.st().ins.get(&(peer.into(), id.into())).cloned() }
    fn outgoing(&self, peer: &str, id: &str) -> Option<Arc<Out>> { self.st().outs.get(&(peer.into(), id.into())).cloned() }
    #[allow(clippy::too_many_arguments)]
    fn row(&self, s: &mut State, incoming: bool, peer: &str, batch: &str, items: &[Item], total: u64, state: &'static str) {
        let id = row_id(incoming, peer, batch);
        if let Some(r) = s.rows.iter_mut().find(|r| r.t.id == id) { r.t.state = state; r.moved = Instant::now(); r.away = (state == "wait").then(Instant::now); return; }
        let (from, phone) = s.peers.get(peer).map(|p| (p.name.clone(), p.phone)).or_else(|| s.store.devices.iter().find(|d| d.fp == peer).map(|d| (d.name.clone(), false))).unwrap_or_default();
        // Old ones make room. Only finished ones count.
        while s.rows.iter().filter(|r| over(r.t.state)).count() >= 12 { let i = s.rows.iter().position(|r| over(r.t.state)).unwrap(); s.rows.remove(i); }
        let t = Transfer { id, peer: peer.into(), from, phone, incoming, title: batch::title(items), files: items.len(), done: 0, total, bps: 0.0, state, why: String::new(), paths: vec![], at: now() };
        s.rows.push(Row { t, peer: peer.into(), batch: batch.into(), moved: Instant::now(), last: (0, Instant::now()), away: None });
    }
    /// A transfer is over, one way or another.
    fn end(&self, incoming: bool, peer: &str, batch: &str, state: &'static str, why: &str, discard: bool) {
        let key = (peer.to_string(), batch.to_string());
        let (i, o) = { let mut s = self.st(); if incoming { (s.ins.remove(&key), None) } else { (None, s.outs.remove(&key)) } };
        if let Some(o) = &o { if state != "done" { o.stop.store(true, Ordering::Relaxed); } o.over.store(true, Ordering::Relaxed); o.wake.notify_waiters(); }
        let mut paths = vec![];
        if let Some(i) = i {
            if state == "done" { paths = i.placed.lock().unwrap().clone(); }
            else { i.stop.store(true, Ordering::Relaxed); std::thread::spawn(move || if discard { i.discard() } else { i.save(true) }); }
        }
        let id = row_id(incoming, peer, batch);
        if let Some(r) = self.st().rows.iter_mut().find(|r| r.t.id == id) {
            if over(r.t.state) { return; }
            r.t.state = state; r.t.why = why.into(); r.t.bps = 0.0; r.t.paths = paths; r.t.at = now();
            if state == "done" { r.t.done = r.t.total; }
        }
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
                    self.row(&mut s, true, from, id, &files, map.total, if ask { "ask" } else { "active" });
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
        { let mut s = self.st(); self.row(&mut s, true, from, id, &i.items, i.map.total, if there { "active" } else { "wait" }); }
        self.say(from, Msg::Take { id: id.into(), have: i.have().hex() });
        if i.done() { let me = self.clone(); let _ = tokio::task::spawn_blocking(move || me.complete(&i)).await; }
        self.changed();
        Ok(())
    }
    fn taken(self: &Arc<Self>, to: &str, o: Arc<Out>, have: &Have) {
        let round = o.begin(have);
        let c = { let mut s = self.st(); self.row(&mut s, false, to, &o.id, &o.items, o.map.total, "active"); s.peers.get(to).and_then(|p| p.line.as_ref()).map(|l| l.1.clone()) };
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
            let running = self.st().rows.iter().any(|r| matches!(r.t.state, "active" | "wait"));
            if running { let _ = tokio::time::timeout(Duration::from_millis(200), self.dirty.notified()).await; } else { self.dirty.notified().await; }
            beat = beat.wrapping_add(1);
            let (mut stuck, mut late, mut saves, mut moving) = (vec![], vec![], vec![], false);
            {
                let mut s = self.st();
                let State { rows, outs, ins, .. } = &mut *s;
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
                    if r.away.is_some_and(|a| a.elapsed() > AWAY) { late.push((r.t.incoming, r.peer.clone(), r.batch.clone())); }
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
fn over(state: &str) -> bool { matches!(state, "done" | "failed" | "stopped") }
