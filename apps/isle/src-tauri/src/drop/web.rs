//! Phone companion: a small HTTP server on the same port number as the QUIC endpoint. The phone's camera scans the QR,
//! the browser opens the page served from here (nothing to install), and from then on the phone holds a device token.
//! Uploads go up as parallel 8 MiB parts written at their offsets; downloads support byte ranges.
//! Plain HTTP on the local network (docs/isle/drop.md section 12 explains the trade-off against the native QUIC path).
use super::xfer::{sanitize, spawn_ticker, unique, Progress};
use super::{now_s, Drop};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use ring::{aead, hmac};
use tokio::io::{AsyncBufReadExt, AsyncRead, AsyncReadExt, AsyncSeekExt, AsyncWrite, AsyncWriteExt, BufReader};
use tokio::net::TcpListener;
use tokio::sync::mpsc;

/// Boxed halves of either a TLS or a plain stream, so every handler is written once.
type Rd = BufReader<Box<dyn AsyncRead + Unpin + Send>>;
type Wr = Box<dyn AsyncWrite + Unpin + Send>;

const PAGE: &str = include_str!("phone.html");
pub const PART: u64 = 8 << 20;
const WEB_PREFIX: &str = "web:";

pub fn is_web(fp: &str) -> bool { fp.starts_with(WEB_PREFIX) }

struct Up { file: std::fs::File, size: u64, n: usize, map: Mutex<Vec<bool>>, remaining: AtomicUsize, got: Arc<AtomicU64>, name: String, peer: String, key: String, part: PathBuf, dir: PathBuf, ticker: Mutex<Option<tokio::task::JoinHandle<()>>> }
struct Offer { path: PathBuf, name: String, size: u64, fp: String, sent: Arc<AtomicU64>, ticking: Mutex<bool>, peer: String }

#[derive(Default)]
pub struct Web {
    clients: Mutex<HashMap<String, Vec<(u64, mpsc::UnboundedSender<String>)>>>,
    pending: Mutex<HashMap<String, Vec<String>>>,
    offers: Mutex<HashMap<String, Arc<Offer>>>,
    ups: Mutex<HashMap<String, Arc<Up>>>,
    next: AtomicU64,
    /// Pairing challenges handed out by /api/hello: id -> (server nonce, when).
    hello: Mutex<HashMap<String, (String, std::time::Instant)>>,
}
impl Web {
    pub fn online(&self, fp: &str) -> bool { self.clients.lock().unwrap().get(fp).map(|v| !v.is_empty()).unwrap_or(false) }
}

struct Req { method: String, path: String, query: HashMap<String, String>, headers: HashMap<String, String> }

fn unpct(s: &str) -> String {
    let b = s.as_bytes();
    let (mut o, mut i) = (Vec::new(), 0);
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() { if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) { o.push(v); i += 3; continue; } }
        o.push(if b[i] == b'+' { b' ' } else { b[i] });
        i += 1;
    }
    String::from_utf8_lossy(&o).to_string()
}

async fn read_req(r: &mut Rd) -> Option<Req> {
    let mut line = String::new();
    if r.read_line(&mut line).await.ok()? == 0 { return None; }
    let mut it = line.split_whitespace();
    let (method, target) = (it.next()?.to_string(), it.next()?.to_string());
    let (path, q) = target.split_once('?').unwrap_or((&target, ""));
    let query = q.split('&').filter_map(|kv| kv.split_once('=')).map(|(k, v)| (k.to_string(), unpct(v))).collect();
    let mut headers = HashMap::new();
    let mut total = 0;
    loop {
        let mut h = String::new();
        let n = r.read_line(&mut h).await.ok()?;
        total += n;
        if n == 0 || total > 32 * 1024 { return None; }
        let h = h.trim_end();
        if h.is_empty() { break; }
        if let Some((k, v)) = h.split_once(':') { headers.insert(k.trim().to_ascii_lowercase(), v.trim().to_string()); }
    }
    Some(Req { method, path: path.to_string(), query, headers })
}

async fn respond(w: &mut Wr, code: u16, ctype: &str, body: &[u8], extra: &str) -> std::io::Result<()> {
    let reason = match code { 200 => "OK", 206 => "Partial Content", 400 => "Bad Request", 401 => "Unauthorized", 429 => "Too Many Requests", 404 => "Not Found", 416 => "Range Not Satisfiable", _ => "Error" };
    let head = format!("HTTP/1.1 {code} {reason}\r\nContent-Type: {ctype}\r\nContent-Length: {}\r\nCache-Control: no-store\r\n{extra}\r\n", body.len());
    w.write_all(head.as_bytes()).await?;
    w.write_all(body).await
}
async fn json(w: &mut Wr, code: u16, v: serde_json::Value) -> std::io::Result<()> { respond(w, code, "application/json", v.to_string().as_bytes(), "").await }

fn device_name(ua: &str) -> String {
    if ua.contains("iPhone") { "iPhone".into() } else if ua.contains("iPad") { "iPad".into() } else if ua.contains("Android") { "Android phone".into() } else { "Phone".into() }
}
fn token_fp(token: &str) -> String { format!("{WEB_PREFIX}{}", &blake3::hash(token.as_bytes()).to_hex()[..32]) }
fn rand_hex(n: usize) -> String { super::tls::random32().iter().take(n).map(|b| format!("{b:02x}")).collect() }

pub async fn serve(me: Arc<Drop>, port: u16, ips: Vec<std::net::IpAddr>) -> u16 {
    let Ok(cfg) = super::tls::web_server_config(&me.dir, &ips) else { return 0 };
    let acceptor = tokio_rustls::TlsAcceptor::from(cfg);
    let l = match TcpListener::bind(("0.0.0.0", port)).await { Ok(l) => l, Err(_) => match TcpListener::bind(("0.0.0.0", 0)).await { Ok(l) => l, Err(_) => return 0 } };
    let bound = l.local_addr().map(|a| a.port()).unwrap_or(0);
    tokio::spawn(async move {
        while let Ok((s, _)) = l.accept().await {
            let _ = s.set_nodelay(true);
            let (me, acceptor) = (me.clone(), acceptor.clone());
            tokio::spawn(async move { conn(me, s, acceptor).await });
        }
    });
    bound
}

async fn conn(me: Arc<Drop>, s: tokio::net::TcpStream, acceptor: tokio_rustls::TlsAcceptor) {
    let mut first = [0u8; 1];
    if !matches!(tokio::time::timeout(Duration::from_secs(10), s.peek(&mut first)).await, Ok(Ok(1))) { return; }
    if first[0] == 0x16 {
        // A TLS handshake. Everything real happens inside it.
        let Ok(Ok(t)) = tokio::time::timeout(Duration::from_secs(10), acceptor.accept(s)).await else { return };
        let (r, w) = tokio::io::split(t);
        let mut r: Rd = BufReader::with_capacity(256 * 1024, Box::new(r));
        let mut w: Wr = Box::new(w);
        while let Some(req) = read_req(&mut r).await {
            match tokio::time::timeout(Duration::from_secs(120), route(&me, req, &mut r, &mut w)).await { Ok(Ok(true)) => {}, _ => break }
        }
    } else {
        // Someone typed http://. Send them to the encrypted address (a URL fragment survives the redirect). Nothing else is served in the clear.
        let (r, mut w) = s.into_split();
        let mut r: Rd = BufReader::new(Box::new(r));
        let Some(req) = read_req(&mut r).await else { return };
        let host = req.headers.get("host").cloned().unwrap_or_default();
        let _ = w.write_all(format!("HTTP/1.1 301 Moved Permanently\r\nLocation: https://{host}{}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n", req.path).as_bytes()).await;
    }
}

fn auth(me: &Drop, req: &Req) -> Option<(String, String)> {
    let t = req.headers.get("x-isle-token").or_else(|| req.query.get("t"))?;
    let fp = token_fp(t);
    me.store.lock().unwrap().devices.iter().find(|d| d.fp == fp).map(|d| (d.fp.clone(), d.name.clone()))
}

/// Returns Ok(true) to keep the connection for another request.
async fn route(me: &Arc<Drop>, req: Req, r: &mut Rd, w: &mut Wr) -> std::io::Result<bool> {
    let clen: u64 = req.headers.get("content-length").and_then(|v| v.parse().ok()).unwrap_or(0);
    let path = req.path.clone();
    let seg: Vec<&str> = path.trim_matches('/').split('/').collect();
    match (req.method.as_str(), seg.as_slice()) {
        ("GET", [""]) => { respond(w, 200, "text/html; charset=utf-8", PAGE.as_bytes(), "Content-Security-Policy: default-src 'self' 'unsafe-inline'; img-src 'self' data:\r\nReferrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff\r\n").await?; Ok(true) }
        ("GET", ["api", "hello"]) => {
            let (sid, ns) = (rand_hex(8), rand_hex(16));
            let busy = {
                let mut h = me.web.hello.lock().unwrap();
                h.retain(|_, (_, t)| t.elapsed() < Duration::from_secs(30));
                if h.len() > 16 { true } else { h.insert(sid.clone(), (ns.clone(), std::time::Instant::now())); false }
            };
            if busy { json(w, 429, serde_json::json!({"error":"busy"})).await?; return Ok(false); }
            json(w, 200, serde_json::json!({ "sid": sid, "ns": ns })).await?;
            Ok(true)
        }
        ("POST", ["api", "pair"]) => {
            if clen > 2048 { return Ok(false); }
            let mut b = vec![0u8; clen as usize];
            r.read_exact(&mut b).await?;
            let v: serde_json::Value = serde_json::from_slice(&b).unwrap_or_default();
            let ua = req.headers.get("user-agent").cloned().unwrap_or_default();
            match pair_phone(me, v["sid"].as_str().unwrap_or(""), v["nc"].as_str().unwrap_or(""), v["proof"].as_str().unwrap_or(""), &ua) {
                Some(reply) => json(w, 200, reply).await?,
                None => json(w, 401, serde_json::json!({ "error": "wrong or expired code" })).await?,
            }
            Ok(true)
        }
        _ => {
            let Some((fp, peer)) = auth(me, &req) else { json(w, 401, serde_json::json!({"error":"not paired"})).await?; return Ok(false) };
            match (req.method.as_str(), seg.as_slice()) {
                ("GET", ["api", "me"]) => { json(w, 200, serde_json::json!({ "name": me.name, "phone": peer, "recvDir": me.recv_dir.to_string_lossy() })).await?; Ok(true) }
                ("GET", ["api", "events"]) => { events(me, w, &fp).await; Ok(false) }
                ("POST", ["api", "up", "start"]) => {
                    if clen > 4096 { return Ok(false); }
                    let mut b = vec![0u8; clen as usize];
                    r.read_exact(&mut b).await?;
                    let v: serde_json::Value = serde_json::from_slice(&b).unwrap_or_default();
                    let (name, size, mtime) = (v["name"].as_str().unwrap_or("file").to_string(), v["size"].as_u64().unwrap_or(0), v["mtime"].as_u64().unwrap_or(0));
                    let key = up_key(&fp, &name, size, mtime);
                    let known = { me.web.ups.lock().unwrap().contains_key(&key) };
                    if !known {
                        if let Err(why) = me.authorize(&key, &peer, &name, size).await {
                            (me.emit)(Progress { id: key, dir: "recv", peer: peer.clone(), name: name.clone(), done: 0, total: size, bps: 0.0, state: "failed", path: None, why: Some(why.clone()) });
                            json(w, 403, serde_json::json!({ "error": why })).await?;
                            return Ok(true);
                        }
                    }
                    match up_start(me, &fp, &peer, &name, size, mtime) {
                        Ok(v) => json(w, 200, v).await?,
                        Err(e) => json(w, 400, serde_json::json!({ "error": e })).await?,
                    }
                    Ok(true)
                }
                ("PUT", ["api", "up", id, i]) => {
                    let Some(up) = me.web.ups.lock().unwrap().get(*id).cloned() else { json(w, 404, serde_json::json!({"error":"unknown upload"})).await?; return Ok(false) };
                    let Ok(i) = i.parse::<usize>() else { return Ok(false) };
                    let ok = up_part(&up, i, clen, r).await;
                    match ok {
                        Ok(done) => { if done { complete_if_done(me, id); } json(w, 200, serde_json::json!({ "ok": true, "done": done })).await?; Ok(true) }
                        Err(e) => { json(w, 400, serde_json::json!({ "error": e })).await?; Ok(false) }
                    }
                }
                ("GET", ["api", "down", id]) => { down(me, &req, id, &fp, w).await?; Ok(true) }
                _ => { json(w, 404, serde_json::json!({"error":"not found"})).await?; Ok(true) }
            }
        }
    }
}

async fn events(me: &Arc<Drop>, w: &mut Wr, fp: &str) {
    let id = me.web.next.fetch_add(1, Ordering::Relaxed);
    let (tx, mut rx) = mpsc::unbounded_channel::<String>();
    if w.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: no-store\r\nConnection: keep-alive\r\n\r\n: hi\n\n").await.is_err() { return; }
    for o in me.web.pending.lock().unwrap().remove(fp).unwrap_or_default() { let _ = tx.send(o); }
    me.web.clients.lock().unwrap().entry(fp.to_string()).or_default().push((id, tx));
    (me.changed)();
    let mut beat = tokio::time::interval(Duration::from_secs(12));
    loop {
        let msg = tokio::select! { m = rx.recv() => match m { Some(m) => format!("event: offer\ndata: {m}\n\n"), None => break }, _ = beat.tick() => ": ka\n\n".to_string() };
        if w.write_all(msg.as_bytes()).await.is_err() { break; }
    }
    if let Some(v) = me.web.clients.lock().unwrap().get_mut(fp) { v.retain(|(i, _)| *i != id); }
    (me.changed)();
}

fn up_key(fp: &str, name: &str, size: u64, mtime: u64) -> String { blake3::hash(format!("{fp}|{name}|{size}|{mtime}").as_bytes()).to_hex()[..24].to_string() }
fn up_start(me: &Arc<Drop>, fp: &str, peer: &str, name: &str, size: u64, mtime: u64) -> Result<serde_json::Value, String> {
    if size > 1 << 42 { return Err("file too large".into()); }
    std::fs::create_dir_all(&me.recv_dir).map_err(|e| e.to_string())?;
    let key = up_key(fp, name, size, mtime);
    let n = size.div_ceil(PART) as usize;
    let part = me.recv_dir.join(format!(".{key}.isle-part"));
    let side = me.recv_dir.join(format!(".{key}.isle-map"));
    let map: Vec<bool> = std::fs::read(&side).ok().filter(|m| m.len() == n && part.exists()).map(|m| m.iter().map(|b| *b == 1).collect()).unwrap_or_else(|| vec![false; n]);
    let file = std::fs::OpenOptions::new().read(true).write(true).create(true).truncate(false).open(&part).and_then(|f| { if f.metadata()?.len() != size { f.set_len(size)?; } Ok(f) }).map_err(|e| e.to_string())?;
    let have: Vec<usize> = (0..n).filter(|&i| map[i]).collect();
    let already: u64 = have.iter().map(|&i| part_len(size, i)).sum();
    let up = Arc::new(Up { file, size, n, remaining: AtomicUsize::new(n - have.len()), map: Mutex::new(map), got: Arc::new(AtomicU64::new(already)), name: name.to_string(), peer: peer.to_string(), key: key.clone(), part, dir: me.recv_dir.clone(), ticker: Mutex::new(None) });
    if up.remaining.load(Ordering::Acquire) == 0 {
        finish(me, &up);
    } else {
        *up.ticker.lock().unwrap() = Some(spawn_ticker(me.emit.clone(), key.clone(), "recv", peer.to_string(), name.to_string(), up.got.clone(), size, None));
        me.web.ups.lock().unwrap().insert(key.clone(), up);
    }
    Ok(serde_json::json!({ "id": key, "part": PART, "have": have, "done": n == have.len() }))
}
fn part_len(size: u64, i: usize) -> u64 { (size - i as u64 * PART).min(PART) }

fn finish(me: &Arc<Drop>, up: &Arc<Up>) {
    if let Some(t) = up.ticker.lock().unwrap().take() { t.abort(); }
    let _ = up.file.sync_data();
    let dest = unique(&up.dir, &sanitize(&up.name));
    let side = up.dir.join(format!(".{}.isle-map", up.key));
    let ev = match std::fs::rename(&up.part, &dest) {
        Ok(()) => { let _ = std::fs::remove_file(&side); Progress { id: up.key.clone(), dir: "recv", peer: up.peer.clone(), name: up.name.clone(), done: up.size, total: up.size, bps: 0.0, state: "done", path: Some(dest.to_string_lossy().to_string()), why: None } }
        Err(e) => Progress { id: up.key.clone(), dir: "recv", peer: up.peer.clone(), name: up.name.clone(), done: 0, total: up.size, bps: 0.0, state: "failed", path: None, why: Some(e.to_string()) },
    };
    me.web.ups.lock().unwrap().remove(&up.key);
    (me.emit)(ev);
}

/// Read one part's body straight into the file at its offset, one MiB at a time (memory stays flat).
async fn up_part(up: &Arc<Up>, i: usize, clen: u64, r: &mut Rd) -> Result<bool, String> {
    if i >= up.n || clen != part_len(up.size, i) { return Err("bad part".into()); }
    let mut off = i as u64 * PART;
    let mut left = clen;
    let mut buf = vec![0u8; 1 << 20];
    while left > 0 {
        let n = left.min(buf.len() as u64) as usize;
        r.read_exact(&mut buf[..n]).await.map_err(|e| e.to_string())?;
        let (f, chunk) = (up.file.try_clone().map_err(|e| e.to_string())?, buf[..n].to_vec());
        let o = off;
        tokio::task::spawn_blocking(move || crate::platform::write_all_at(&f, &chunk, o)).await.map_err(|e| e.to_string())?.map_err(|e| e.to_string())?;
        off += n as u64; left -= n as u64;
        up.got.fetch_add(n as u64, Ordering::Relaxed);
    }
    let first = { let mut m = up.map.lock().unwrap(); let was = m[i]; m[i] = true; !was };
    if !first { up.got.fetch_sub(clen, Ordering::Relaxed); return Ok(false); }
    let _ = std::fs::write(up.dir.join(format!(".{}.isle-map", up.key)), up.map.lock().unwrap().iter().map(|b| *b as u8).collect::<Vec<u8>>());
    Ok(up.remaining.fetch_sub(1, Ordering::AcqRel) == 1)
}

/// Called by the server after the last part: the route handler cannot reach `me`, so completion is checked here.
pub fn complete_if_done(me: &Arc<Drop>, id: &str) {
    let up = me.web.ups.lock().unwrap().get(id).cloned();
    if let Some(up) = up { if up.remaining.load(Ordering::Acquire) == 0 { finish(me, &up); } }
}

async fn down(me: &Arc<Drop>, req: &Req, id: &str, fp: &str, w: &mut Wr) -> std::io::Result<()> {
    let Some(o) = me.web.offers.lock().unwrap().get(id).cloned().filter(|o| o.fp == fp) else { return json(w, 404, serde_json::json!({"error":"gone"})).await };
    let (mut a, mut b) = (0u64, o.size.saturating_sub(1));
    let mut partial = false;
    if let Some(rg) = req.headers.get("range").and_then(|v| v.strip_prefix("bytes=")) {
        if let Some((s, e)) = rg.split_once('-') {
            if s.is_empty() { let n: u64 = e.parse().unwrap_or(0); a = o.size.saturating_sub(n); }
            else { a = s.parse().unwrap_or(0); if let Ok(v) = e.parse::<u64>() { b = v.min(o.size.saturating_sub(1)); } }
            partial = true;
        }
        if a >= o.size && o.size > 0 { return respond(w, 416, "text/plain", b"", &format!("Content-Range: bytes */{}\r\n", o.size)).await; }
    }
    let len = if o.size == 0 { 0 } else { b - a + 1 };
    let quoted = o.name.bytes().map(|c| if c.is_ascii_alphanumeric() || b"-_.".contains(&c) { (c as char).to_string() } else { format!("%{c:02X}") }).collect::<String>();
    let extra = format!("Accept-Ranges: bytes\r\nContent-Disposition: attachment; filename*=UTF-8''{quoted}\r\n{}", if partial { format!("Content-Range: bytes {a}-{b}/{}\r\n", o.size) } else { String::new() });
    let head = format!("HTTP/1.1 {} {}\r\nContent-Type: application/octet-stream\r\nContent-Length: {len}\r\n{extra}\r\n", if partial { 206 } else { 200 }, if partial { "Partial Content" } else { "OK" });
    w.write_all(head.as_bytes()).await?;
    let mut tick = None;
    {
        let mut t = o.ticking.lock().unwrap();
        if !*t { *t = true; tick = Some(spawn_ticker(me.emit.clone(), id.to_string(), "send", o.peer.clone(), o.name.clone(), o.sent.clone(), o.size, None)); }
    }
    let mut f = tokio::fs::File::open(&o.path).await?;
    f.seek(std::io::SeekFrom::Start(a)).await?;
    let mut buf = vec![0u8; 512 * 1024];
    let mut left = len;
    let res: std::io::Result<()> = async {
        while left > 0 {
            let cap = left.min(buf.len() as u64) as usize;
            let n = f.read(&mut buf[..cap]).await?;
            if n == 0 { break; }
            w.write_all(&buf[..n]).await?;
            o.sent.fetch_add(n as u64, Ordering::Relaxed);
            left -= n as u64;
        }
        Ok(())
    }.await;
    if let Some(t) = tick { t.abort(); *o.ticking.lock().unwrap() = false; }
    let sent = o.sent.load(Ordering::Relaxed);
    let ok = res.is_ok() && sent >= o.size;
    (me.emit)(Progress { id: id.to_string(), dir: "send", peer: o.peer.clone(), name: o.name.clone(), done: sent.min(o.size), total: o.size, bps: 0.0, state: if ok { "done" } else if res.is_err() { "failed" } else { "active" }, path: None, why: res.as_ref().err().map(|e| e.to_string()) });
    res
}

impl Drop {
    /// Offer files to a paired phone. They show up on its page at once if it is open, or the next time it is.
    pub(super) fn offer_to_web(self: &Arc<Self>, fp: &str, files: Vec<PathBuf>) -> Result<usize, String> {
        let peer = self.store.lock().unwrap().devices.iter().find(|d| d.fp == fp).map(|d| d.name.clone()).ok_or("unknown device")?;
        let n = files.len();
        for p in files {
            let Ok(m) = std::fs::metadata(&p) else { continue };
            let name = p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| "file".into());
            let id = rand_hex(12);
            self.web.offers.lock().unwrap().insert(id.clone(), Arc::new(Offer { path: p, name: name.clone(), size: m.len(), fp: fp.to_string(), sent: Arc::new(AtomicU64::new(0)), ticking: Mutex::new(false), peer: peer.clone() }));
            let msg = serde_json::json!({ "id": id, "name": name, "size": m.len(), "at": now_s() }).to_string();
            let live = self.web.clients.lock().unwrap().get(fp).cloned().unwrap_or_default();
            if live.is_empty() { self.web.pending.lock().unwrap().entry(fp.to_string()).or_default().push(msg); }
            else { for (_, tx) in live { let _ = tx.send(msg.clone()); } }
            (self.emit)(Progress { id, dir: "send", peer: peer.clone(), name, done: 0, total: m.len(), bps: 0.0, state: "active", path: None, why: None });
        }
        Ok(n)
    }
}

fn unhex(s: &str) -> Option<Vec<u8>> { if s.len() % 2 != 0 { return None; } (0..s.len() / 2).map(|i| u8::from_str_radix(s.get(i * 2..i * 2 + 2)?, 16).ok()).collect() }
fn hex(b: &[u8]) -> String { b.iter().map(|x| format!("{x:02x}")).collect() }

/// The phone proves it holds the secret from the QR (which never crossed the network) and the laptop proves the same back,
/// so an impostor sitting between them, even after the user clicked through the certificate warning, cannot pair or be
/// paired with. The new device token travels encrypted under a key only the two of them can derive.
fn pair_phone(me: &Arc<Drop>, sid: &str, nc: &str, proof: &str, ua: &str) -> Option<serde_json::Value> {
    let ns = me.web.hello.lock().unwrap().remove(sid).filter(|(_, t)| t.elapsed() < Duration::from_secs(30))?.0;
    let proof = unhex(proof)?;
    if nc.len() > 64 { return None; }
    let msg = |tag: &str| format!("isle-pair-{tag}|{sid}|{ns}|{nc}");
    let secret = me.live_secrets().into_iter().find(|s| unhex(s).map(|k| hmac::verify(&hmac::Key::new(hmac::HMAC_SHA256, &k), msg("c").as_bytes(), &proof).is_ok()).unwrap_or(false))?;
    me.burn_secret(&secret);
    let key = hmac::Key::new(hmac::HMAC_SHA256, &unhex(&secret)?);
    let token = rand_hex(32);
    me.add_device(&token_fp(&token), &device_name(ua), None);
    let enc = hmac::sign(&key, b"isle-enc");
    let sealing = aead::LessSafeKey::new(aead::UnboundKey::new(&aead::AES_256_GCM, enc.as_ref()).ok()?);
    let iv: [u8; 12] = super::tls::random32()[..12].try_into().ok()?;
    let mut buf = token.clone().into_bytes();
    sealing.seal_in_place_append_tag(aead::Nonce::assume_unique_for_key(iv), aead::Aad::from(sid.as_bytes()), &mut buf).ok()?;
    Some(serde_json::json!({ "iv": hex(&iv), "ct": hex(&buf), "sp": hex(hmac::sign(&key, msg("s").as_bytes()).as_ref()), "name": me.name, "phone": device_name(ua) }))
}
