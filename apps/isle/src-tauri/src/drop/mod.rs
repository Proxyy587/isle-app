//! Isle Drop: pair once with a QR code, then send files between your devices at link speed (docs/isle/drop.md).
mod tls;
mod web;
mod xfer;

pub(crate) use crate::platform as platform_io;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::net::{IpAddr, Ipv4Addr, SocketAddr, UdpSocket};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tls::{client_crypto, fingerprint, server_crypto, transport, Identity, SNI};
pub use xfer::Emit;
use xfer::{read_msg, write_msg, Incoming, Msg};

const PORT: u16 = 47821;
const SECRET_TTL: Duration = Duration::from_secs(120);
const SERVICE: &str = "_isledrop._udp.local.";

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Device { pub fp: String, pub name: String, pub added: u64, pub addr: Option<String> }
/// What to do with a file a paired device wants to send: ask, auto-accept small ones, refuse huge ones.
#[derive(Serialize, Deserialize, Clone, Copy, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Policy { pub ask: bool, pub auto_mb: u64, pub max_mb: u64 }
impl Default for Policy { fn default() -> Self { Policy { ask: true, auto_mb: 25, max_mb: 0 } } }
#[derive(Serialize, Deserialize, Default)]
struct Store { devices: Vec<Device>, #[serde(default)] policy: Policy }

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DeviceView { pub fp: String, pub name: String, pub online: bool, pub addr: Option<String> }
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot { pub name: String, pub fp: String, pub port: u16, pub recv_dir: String, pub devices: Vec<DeviceView>, pub policy: Policy }

pub struct Drop {
    ident: Identity,
    endpoint: quinn::Endpoint,
    name: String,
    dir: PathBuf,
    recv_dir: PathBuf,
    store: Mutex<Store>,
    secrets: Mutex<Vec<(String, Instant)>>,
    incoming: Incoming,
    conns: tokio::sync::Mutex<HashMap<String, quinn::Connection>>,
    online: Mutex<HashMap<String, Vec<SocketAddr>>>,
    emit: Emit,
    web: web::Web,
    tcp_port: std::sync::atomic::AtomicU16,
    changed: Arc<dyn Fn() + Send + Sync>,
    asks: Mutex<HashMap<String, tokio::sync::oneshot::Sender<bool>>>,
}

fn now_s() -> u64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) }
fn day() -> u64 { now_s() / 86_400 }
/// What a device announces on the network instead of its fingerprint, so strangers cannot follow it around.
fn beacon(fp: &str, d: u64) -> String { blake3::hash(format!("{fp}|{d}").as_bytes()).to_hex()[..16].to_string() }

/// The address this machine uses for the local network (no packet is sent).
fn lan_ip() -> Option<Ipv4Addr> {
    let s = UdpSocket::bind("0.0.0.0:0").ok()?;
    s.connect("192.0.2.1:9").ok()?;
    match s.local_addr().ok()?.ip() { IpAddr::V4(v) if !v.is_loopback() && !v.is_unspecified() => Some(v), _ => None }
}

fn pct(s: &str) -> String { s.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect() }
fn unpct(s: &str) -> String {
    let b = s.as_bytes();
    let (mut o, mut i) = (Vec::new(), 0);
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() { if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) { o.push(v); i += 3; continue; } }
        o.push(b[i]); i += 1;
    }
    String::from_utf8_lossy(&o).to_string()
}

struct PairLink { fp: String, secret: String, addrs: Vec<SocketAddr>, name: String }
fn parse_link(url: &str) -> Result<PairLink, String> {
    if let Some(rest) = url.trim().strip_prefix("https://") {
        let (hostport, frag) = rest.split_once("/#").ok_or("not an Isle Drop link")?;
        let host = hostport.rsplit_once(':').map(|(h, _)| h).unwrap_or(hostport);
        let (mut fp, mut secret, mut udp, mut name) = (String::new(), String::new(), 0u16, String::new());
        for kv in frag.split('&') { if let Some((k, v)) = kv.split_once('=') { match k { "f" => fp = v.into(), "s" => secret = v.into(), "u" => udp = v.parse().unwrap_or(0), "n" => name = unpct(v), _ => {} } } }
        let ip: IpAddr = host.parse().map_err(|_| "the link is incomplete")?;
        if fp.len() != 64 || secret.len() != 64 || udp == 0 { return Err("the link is incomplete".into()); }
        return Ok(PairLink { fp, secret, addrs: vec![SocketAddr::new(ip, udp)], name });
    }
    let q = url.trim().strip_prefix("isledrop://pair?").ok_or("not an Isle Drop link")?;
    let (mut fp, mut secret, mut addrs, mut name) = (String::new(), String::new(), vec![], String::new());
    for kv in q.split('&') {
        let Some((k, v)) = kv.split_once('=') else { continue };
        match k { "f" => fp = v.into(), "s" => secret = v.into(), "n" => name = unpct(v), "a" => addrs = v.split(',').filter_map(|a| a.parse().ok()).collect(), _ => {} }
    }
    if fp.len() != 64 || secret.len() != 64 || addrs.is_empty() { return Err("the link is incomplete".into()); }
    Ok(PairLink { fp, secret, addrs, name })
}

impl Drop {
    pub async fn start(data_dir: PathBuf, recv_dir: PathBuf, emit: Emit, changed: Arc<dyn Fn() + Send + Sync>) -> Result<Arc<Drop>, String> {
        let ident = Identity::load_or_create(&data_dir).map_err(|e| e.to_string())?;
        let store: Store = std::fs::read(data_dir.join("devices.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        let mut sc = quinn::ServerConfig::with_crypto(Arc::new(server_crypto(&ident)?));
        sc.transport_config(transport());
        let endpoint = quinn::Endpoint::server(sc.clone(), SocketAddr::from(([0, 0, 0, 0], PORT)))
            .or_else(|_| quinn::Endpoint::server(sc, SocketAddr::from(([0, 0, 0, 0], 0))))
            .map_err(|e| e.to_string())?;
        let name = sysinfo::System::host_name().map(|n| n.trim_end_matches(".local").replace('-', " ")).filter(|n| !n.is_empty()).unwrap_or_else(|| "This device".into());
        let me = Arc::new(Drop { ident, endpoint, name, dir: data_dir, recv_dir, store: Mutex::new(store), secrets: Mutex::new(vec![]), incoming: Default::default(), conns: Default::default(), online: Default::default(), emit, web: Default::default(), tcp_port: Default::default(), changed, asks: Default::default() });
        let acc = me.clone();
        tokio::spawn(async move {
            while let Some(inc) = acc.endpoint.accept().await {
                let me = acc.clone();
                tokio::spawn(async move { if let Ok(conn) = inc.await { me.serve(conn).await; } });
            }
        });
        let tp = web::serve(me.clone(), me.port(), lan_ip().map(IpAddr::V4).into_iter().collect()).await;
        me.tcp_port.store(tp, std::sync::atomic::Ordering::Relaxed);
        me.start_discovery();
        Ok(me)
    }

    pub fn port(&self) -> u16 { self.endpoint.local_addr().map(|a| a.port()).unwrap_or(PORT) }
    #[allow(dead_code)]
    pub fn fp(&self) -> &str { &self.ident.fp }

    pub fn policy(&self) -> Policy { self.store.lock().unwrap().policy }
    pub fn set_policy(&self, p: Policy) { self.store.lock().unwrap().policy = p; self.save(); }
    /// The user's answer to an "ask" row. Returns false when nothing was waiting (already answered or timed out).
    pub fn answer(&self, key: &str, accept: bool) -> bool { self.asks.lock().unwrap().remove(key).map(|tx| tx.send(accept).is_ok()).unwrap_or(false) }
    /// Decide whether an incoming file may be received: refuse above the limit, accept small files when allowed, otherwise ask the user.
    pub(super) async fn authorize(&self, key: &str, peer: &str, name: &str, size: u64) -> Result<(), String> {
        let p = self.policy();
        if p.max_mb > 0 && size > p.max_mb * 1_048_576 { return Err(format!("larger than your {} MB limit", p.max_mb)); }
        if !p.ask || size <= p.auto_mb * 1_048_576 { return Ok(()); }
        let (tx, rx) = tokio::sync::oneshot::channel();
        self.asks.lock().unwrap().insert(key.to_string(), tx);
        let ev = |state: &'static str, why: Option<String>| xfer::Progress { id: key.into(), dir: "recv", peer: peer.into(), name: name.into(), done: 0, total: size, bps: 0.0, state, path: None, why };
        (self.emit)(ev("ask", None));
        let r = tokio::time::timeout(Duration::from_secs(90), rx).await;
        self.asks.lock().unwrap().remove(key);
        match r {
            Ok(Ok(true)) => Ok(()),
            Ok(Ok(false)) => Err("declined".into()),
            _ => Err("no answer in time".into()),
        }
    }

    fn save(&self) { if let Ok(b) = serde_json::to_vec_pretty(&*self.store.lock().unwrap()) { let _ = std::fs::write(self.dir.join("devices.json"), b); } }
    fn trusted(&self, fp: &str) -> bool { self.store.lock().unwrap().devices.iter().any(|d| d.fp == fp) }
    pub(super) fn add_device(&self, fp: &str, name: &str, addr: Option<String>) {
        {
            let mut s = self.store.lock().unwrap();
            if let Some(d) = s.devices.iter_mut().find(|d| d.fp == fp) { d.name = name.into(); if addr.is_some() { d.addr = addr; } }
            else { s.devices.push(Device { fp: fp.into(), name: name.into(), added: now_s(), addr }); }
        }
        self.save();
        (self.changed)();
    }
    pub fn forget(&self, fp: &str) {
        self.store.lock().unwrap().devices.retain(|d| d.fp != fp);
        self.save();
        // Open connections to a forgotten device close on their own at the next idle timeout; new ones are refused.
        self.online.lock().unwrap().remove(fp);
        (self.changed)();
    }

    pub fn snapshot(&self) -> Snapshot {
        let on = self.online.lock().unwrap();
        let devices = self.store.lock().unwrap().devices.iter().map(|d| DeviceView { fp: d.fp.clone(), name: d.name.clone(), online: on.contains_key(&d.fp) || self.web.online(&d.fp), addr: on.get(&d.fp).and_then(|a| a.first()).map(|a| a.to_string()).or(d.addr.clone()) }).collect();
        Snapshot { name: self.name.clone(), fp: self.ident.fp.clone(), port: self.port(), recv_dir: self.recv_dir.to_string_lossy().to_string(), devices, policy: self.policy() }
    }

    // ---- pairing ----
    /// A one-time link for the QR code: our fingerprint (so the scanner can pin us), a secret valid for two minutes, and our addresses.
    pub fn pair_link(&self) -> Result<(String, String), String> {
        let secret: String = tls::random32().iter().map(|b| format!("{b:02x}")).collect();
        {
            let mut s = self.secrets.lock().unwrap();
            s.retain(|(_, t)| t.elapsed() < SECRET_TTL);
            s.push((secret.clone(), Instant::now()));
            if s.len() > 4 { s.remove(0); }
        }
        let ip = lan_ip().ok_or("not connected to a network")?;
        let tcp = self.tcp_port.load(std::sync::atomic::Ordering::Relaxed);
        // One link for both kinds of device: a phone camera opens it in the browser, another computer pastes it into Isle.
        // The secret rides in the URL fragment, which a browser never sends over the network: only the page's script sees it.
        let url = format!("https://{ip}:{tcp}/#s={secret}&f={}&u={}&n={}", self.ident.fp, self.port(), pct(&self.name));
        let svg = qrcode::QrCode::new(url.as_bytes()).map_err(|e| e.to_string())?
            .render::<qrcode::render::svg::Color>().min_dimensions(184, 184).quiet_zone(false).dark_color(qrcode::render::svg::Color("#000")).light_color(qrcode::render::svg::Color("#fff")).build();
        Ok((url, svg))
    }
    /// The live one-time secrets, for checking a phone's proof against each (the secret itself never crosses the network).
    pub(super) fn live_secrets(&self) -> Vec<String> {
        let mut v = self.secrets.lock().unwrap();
        v.retain(|(_, t)| t.elapsed() < SECRET_TTL);
        v.iter().map(|(s, _)| s.clone()).collect()
    }
    pub(super) fn burn_secret(&self, s: &str) { self.secrets.lock().unwrap().retain(|(x, _)| x != s); }
    pub(super) fn take_secret(&self, s: &str) -> bool {
        let mut v = self.secrets.lock().unwrap();
        v.retain(|(_, t)| t.elapsed() < SECRET_TTL);
        match v.iter().position(|(x, _)| x == s) { Some(i) => { v.remove(i); true } None => false }
    }
    /// Scan side: pin the host by the fingerprint in the link, prove we hold its secret, and both ends remember each other.
    pub async fn pair_with(self: &Arc<Self>, url: &str) -> Result<DeviceView, String> {
        let l = parse_link(url)?;
        let conn = self.dial(&l.addrs, vec![l.fp.clone()]).await?;
        let (mut tx, mut rx) = conn.open_bi().await.map_err(|e| e.to_string())?;
        write_msg(&mut tx, &Msg::Pair { secret: l.secret, name: self.name.clone() }).await?;
        let name = match read_msg(&mut rx).await? { Msg::PairOk { name } => name, _ => return Err("pairing was refused or the code expired".into()) };
        let _ = tx.finish();
        let addr = l.addrs.first().map(|a| a.to_string());
        self.add_device(&l.fp, if name.is_empty() { &l.name } else { &name }, addr.clone());
        self.conns.lock().await.insert(l.fp.clone(), conn);
        Ok(DeviceView { fp: l.fp, name, online: true, addr })
    }

    // ---- connections ----
    async fn dial(&self, addrs: &[SocketAddr], allowed: Vec<String>) -> Result<quinn::Connection, String> {
        let mut cc = quinn::ClientConfig::new(Arc::new(client_crypto(&self.ident, allowed)?));
        cc.transport_config(transport());
        let mut last = "no address to try".to_string();
        for a in addrs {
            let c = self.endpoint.connect_with(cc.clone(), *a, SNI).map_err(|e| e.to_string())?;
            match tokio::time::timeout(Duration::from_millis(2500), c).await {
                Ok(Ok(conn)) => return Ok(conn),
                Ok(Err(e)) => last = e.to_string(),
                Err(_) => last = "timed out".into(),
            }
        }
        Err(last)
    }
    async fn connection(&self, fp: &str) -> Result<quinn::Connection, String> {
        let mut cache = self.conns.lock().await;
        if let Some(c) = cache.get(fp) { if c.close_reason().is_none() { return Ok(c.clone()); } }
        let mut addrs = self.online.lock().unwrap().get(fp).cloned().unwrap_or_default();
        if let Some(a) = self.store.lock().unwrap().devices.iter().find(|d| d.fp == fp).and_then(|d| d.addr.as_ref()).and_then(|a| a.parse().ok()) { if !addrs.contains(&a) { addrs.push(a); } }
        let c = self.dial(&addrs, vec![fp.to_string()]).await.map_err(|e| format!("device not reachable ({e})"))?;
        cache.insert(fp.to_string(), c.clone());
        Ok(c)
    }

    pub async fn send(self: &Arc<Self>, fp: &str, paths: Vec<String>) -> Result<usize, String> {
        let name = self.store.lock().unwrap().devices.iter().find(|d| d.fp == fp).map(|d| d.name.clone()).ok_or("unknown device")?;
        let mut files = vec![];
        for p in paths { collect(Path::new(&p), &mut files); }
        if files.is_empty() { return Err("nothing to send".into()); }
        if web::is_web(fp) { return self.offer_to_web(fp, files); }
        let conn = self.connection(fp).await?;
        let n = files.len();
        let gate = Arc::new(tokio::sync::Semaphore::new(3));
        for f in files {
            let (conn, emit, name, gate) = (conn.clone(), self.emit.clone(), name.clone(), gate.clone());
            let big = std::fs::metadata(&f).map(|m| m.len() >= 64 << 20).unwrap_or(false);
            // A large file already uses several streams; small ones overlap three at a time.
            let permits = if big { 3 } else { 1 };
            let permit = gate.acquire_many_owned(permits).await.map_err(|e| e.to_string())?;
            tokio::spawn(async move { let _ = xfer::send_file(&conn, &f, &name, emit).await; drop(permit); });
        }
        Ok(n)
    }

    // ---- serving ----
    async fn serve(self: Arc<Self>, conn: quinn::Connection) {
        let Some(fp) = conn.peer_identity().and_then(|a| a.downcast::<Vec<rustls::pki_types::CertificateDer<'static>>>().ok()).and_then(|v| v.first().map(|c| fingerprint(c))) else { return };
        let inc = self.incoming.clone();
        let c2 = conn.clone();
        tokio::spawn(async move { while let Ok(rx) = c2.accept_uni().await { tokio::spawn(xfer::receive_data(rx, inc.clone())); } });
        let remote = conn.remote_address();
        if self.trusted(&fp) {
            self.online.lock().unwrap().entry(fp.clone()).or_insert_with(|| vec![remote]);
            (self.changed)();
        }
        while let Ok((mut tx, mut rx)) = conn.accept_bi().await {
            let me = self.clone();
            let (fp, conn) = (fp.clone(), conn.clone());
            tokio::spawn(async move {
                match read_msg(&mut rx).await {
                    Ok(Msg::Pair { secret, name }) => {
                        if me.take_secret(&secret) {
                            me.add_device(&fp, &name, None);
                            let _ = write_msg(&mut tx, &Msg::PairOk { name: me.name.clone() }).await;
                            let _ = tx.finish();
                            let _ = tokio::time::timeout(Duration::from_secs(2), tx.stopped()).await;
                        } else { let _ = write_msg(&mut tx, &Msg::PairNo).await; let _ = tx.finish(); }
                    }
                    Ok(offer @ Msg::Offer { .. }) => {
                        if !me.trusted(&fp) { let _ = write_msg(&mut tx, &Msg::Reject { why: "not paired".into() }).await; return; }
                        let peer = me.store.lock().unwrap().devices.iter().find(|d| d.fp == fp).map(|d| d.name.clone()).unwrap_or_default();
                        if let Msg::Offer { key, name, size, .. } = &offer {
                            if let Err(why) = me.authorize(key, &peer, name, *size).await {
                                let _ = write_msg(&mut tx, &Msg::Reject { why: why.clone() }).await;
                                let _ = tx.finish();
                                (me.emit)(xfer::Progress { id: key.clone(), dir: "recv", peer, name: name.clone(), done: 0, total: *size, bps: 0.0, state: "failed", path: None, why: Some(why) });
                                return;
                            }
                        }
                        xfer::receive_file(tx, offer, me.recv_dir.clone(), me.incoming.clone(), peer, me.emit.clone(), conn).await;
                    }
                    _ => {}
                }
            });
        }
        self.conns.lock().await.retain(|_, c| c.stable_id() != conn.stable_id());
    }

    // ---- discovery (mDNS) ----
    fn start_discovery(self: &Arc<Self>) {
        let me = self.clone();
        std::thread::spawn(move || {
            let Ok(daemon) = mdns_sd::ServiceDaemon::new() else { return };
            let host = format!("isle-{}.local.", &me.ident.fp[..8]);
            let register = |d: u64| {
                let h = beacon(&me.ident.fp, d);
                let props = [("h", h.as_str())];
                if let Ok(info) = mdns_sd::ServiceInfo::new(SERVICE, &format!("isle-{}", &h[..8]), &host, "", me.port(), &props[..]) {
                    let info = info.enable_addr_auto();
                    let full = info.get_fullname().to_string();
                    let _ = daemon.register(info);
                    Some(full)
                } else { None }
            };
            let mut cur = (day(), register(day()));
            let Ok(rx) = daemon.browse(SERVICE) else { return };
            let mut seen: HashMap<String, String> = HashMap::new();
            loop {
                if let Ok(ev) = rx.recv_timeout(Duration::from_secs(60)) {
                    match ev {
                        mdns_sd::ServiceEvent::ServiceResolved(info) => {
                            let Some(h) = info.get_property_val_str("h").map(|s| s.to_string()) else { continue };
                            let d = day();
                            let fp = me.store.lock().unwrap().devices.iter().find(|x| [d, d.saturating_sub(1), d + 1].iter().any(|k| beacon(&x.fp, *k) == h)).map(|x| x.fp.clone());
                            let Some(fp) = fp else { continue };
                            let addrs: Vec<SocketAddr> = info.get_addresses_v4().into_iter().map(|a| SocketAddr::new(IpAddr::V4(*a), info.get_port())).collect();
                            if addrs.is_empty() { continue; }
                            seen.insert(info.get_fullname().to_string(), fp.clone());
                            me.online.lock().unwrap().insert(fp, addrs);
                            (me.changed)();
                        }
                        mdns_sd::ServiceEvent::ServiceRemoved(_, full) => {
                            if let Some(fp) = seen.remove(&full) { me.online.lock().unwrap().remove(&fp); (me.changed)(); }
                        }
                        _ => {}
                    }
                }
                if cur.0 != day() { if let Some(f) = &cur.1 { let _ = daemon.unregister(f); } cur = (day(), register(day())); }
            }
        });
    }
}

fn collect(p: &Path, out: &mut Vec<PathBuf>) {
    if let Ok(m) = std::fs::metadata(p) {
        if m.is_file() { out.push(p.to_path_buf()); }
        else if m.is_dir() { if let Ok(rd) = std::fs::read_dir(p) { let mut v: Vec<_> = rd.flatten().map(|e| e.path()).collect(); v.sort(); for c in v { if !c.file_name().map(|n| n.to_string_lossy().starts_with('.')).unwrap_or(false) { collect(&c, out); } } } }
    }
}

#[cfg(test)]
mod tests;
