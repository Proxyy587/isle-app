//! A phone's browser, over one of two roads. The good one is WebTransport: the page comes from Isle's website and connects
//! straight to this computer, which it knows by the certificate hash in the QR. Older browsers open the same page from this
//! computer instead, and use plain requests.
use super::batch::{In, Out, Reader, PIECE};
use super::link::{get, put};
use super::{h3, hex, keys, Carrier, Msg, Share};
use std::collections::HashMap;
use std::net::SocketAddr;
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt, BufReader};
use tokio::net::TcpListener;
use tokio::sync::{mpsc, Semaphore};
use tokio::time::timeout;

pub const PAGE: &str = include_str!("page.html");
/// Pieces on their way to a phone at the same time.
const AT_ONCE: usize = 4;
/// A list of a hundred thousand names still fits; nothing a phone says is longer.
const MAX_MSG: usize = 24 << 20;

/// Opens the door: browsers and computers on TCP, the direct road for phones on UDP.
pub fn listen(me: Arc<Share>, tcp: TcpListener, page: Arc<rustls::ServerConfig>, computer: Arc<rustls::ServerConfig>) {
    let quic = me.endpoint.clone();
    let (a, b) = (Arc::new(Semaphore::new(128)), Arc::new(Semaphore::new(32)));
    let m = me.clone();
    tokio::spawn(async move {
        while let Some(i) = quic.accept().await {
            let Ok(room) = b.clone().try_acquire_owned() else { i.refuse(); continue };
            let me = m.clone();
            tokio::spawn(async move { if let Ok(Ok(c)) = timeout(Duration::from_secs(10), i).await { web(me, c).await; } drop(room); });
        }
    });
    tokio::spawn(async move {
        loop {
            let Ok((s, from)) = tcp.accept().await else { tokio::time::sleep(Duration::from_millis(100)).await; continue };
            let Ok(room) = a.clone().try_acquire_owned() else { continue };
            let _ = s.set_nodelay(true);
            let (me, page, computer) = (me.clone(), page.clone(), computer.clone());
            tokio::spawn(async move { let _ = knock(me, s, from, page, computer).await; drop(room); });
        }
    });
}
async fn knock(me: Arc<Share>, s: tokio::net::TcpStream, from: SocketAddr, page: Arc<rustls::ServerConfig>, computer: Arc<rustls::ServerConfig>) -> Option<()> {
    let wait = Duration::from_secs(10);
    let mut first = [0u8; 1];
    if timeout(wait, s.peek(&mut first)).await.ok()?.ok()? == 0 { return None; }
    if first[0] != 0x16 {
        // Someone typed http://. The only thing said in the clear is where the encrypted page is.
        let (r, mut w) = s.into_split();
        let q = timeout(wait, request(&mut BufReader::new(Box::new(r)))).await.ok()??;
        let host: String = q.headers.get("host")?.chars().filter(|c| c.is_ascii_alphanumeric() || ".:-".contains(*c)).collect();
        return w.write_all(format!("HTTP/1.1 301 Moved Permanently\r\nLocation: https://{host}/\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").as_bytes()).await.ok();
    }
    let hello = timeout(wait, tokio_rustls::LazyConfigAcceptor::new(rustls::server::Acceptor::default(), s)).await.ok()?.ok()?;
    let isle = hello.client_hello().alpn().is_some_and(|mut a| a.any(|p| p == keys::ALPN));
    if isle {
        let t = timeout(wait, hello.into_stream(computer)).await.ok()?.ok()?;
        let fp = keys::fingerprint(t.get_ref().1.peer_certificates()?.first()?);
        super::link::accept(me, Box::new(t), fp, from).await;
    } else {
        let t = timeout(wait, hello.into_stream(page)).await.ok()?.ok()?;
        let (r, w) = tokio::io::split(t);
        let (mut r, mut w): (Rd, Wr) = (BufReader::with_capacity(128 << 10, Box::new(r)), Box::new(w));
        while let Ok(Some(q)) = timeout(Duration::from_secs(60), request(&mut r)).await { if !answer(&me, q, &mut r, &mut w).await? { break; } }
    }
    Some(())
}

// ---- the direct road ----

async fn web(me: Arc<Share>, c: quinn::Connection) {
    let Some((s, request)) = h3::Session::accept(c.clone()).await else { return };
    let s = Arc::new(s);
    let hello = async {
        let (mut tx, mut rx) = loop { if let h3::Stream::Both(a, b) = s.next().await? { break (a, b); } };
        let Ok(Msg::Hello { name, key, keep, v, .. }) = get(&mut rx, 4096).await else { return None };
        match me.greet(&key, &name, keep, v) {
            Some((id, token)) => { put(&mut tx, &me.welcome(&id, token)).await.ok()?; Some((tx, rx, id)) }
            None => { let _ = put(&mut tx, &Msg::No { id: String::new(), why: "old".into() }).await; let _ = tx.finish(); let _ = timeout(Duration::from_secs(2), tx.stopped()).await; None }
        }
    };
    let Ok(Some((mut tx, mut rx, id))) = timeout(Duration::from_secs(12), hello).await else { c.close(0u32.into(), b""); return };
    let (say, mut said) = mpsc::unbounded_channel::<Msg>();
    let Some(turn) = me.arrive(&id, say, Carrier::Web(s.clone())) else { return };
    let write = async { while let Some(m) = said.recv().await { let bye = matches!(m, Msg::Bye | Msg::Moved); if put(&mut tx, &m).await.is_err() { break; } if bye { let _ = tx.finish(); let _ = timeout(Duration::from_secs(2), tx.stopped()).await; break; } } };
    let read = async { while let Ok(m) = get(&mut rx, MAX_MSG).await { match m { Msg::Bye => break, _ if !me.here(&id, turn) => break, Msg::Ping => { me.say(&id, Msg::Ping); } m => me.hear(&id, m) } } };
    let pieces = async { while let Some(x) = s.next().await { if let h3::Stream::One(r) = x { let (me, id) = (me.clone(), id.clone()); tokio::spawn(async move { piece(me, &id, r).await }); } } };
    tokio::select! { _ = write => {} _ = read => {} _ = pieces => {} _ = h3::Session::closed(request) => {} _ = c.closed() => {} }
    me.leave(&id, turn);
    c.close(0u32.into(), b"");
}
/// One piece from a phone: batch, number, length, bytes, on a stream of its own.
async fn piece(me: Arc<Share>, from: &str, mut r: quinn::RecvStream) -> Option<()> {
    let mut h = [0u8; 16];
    r.read_exact(&mut h).await.ok()?;
    let (p, n) = (u32::from_le_bytes(h[8..12].try_into().ok()?), u32::from_le_bytes(h[12..].try_into().ok()?));
    let b = me.incoming(from, &hex(&h[..8]))?;
    keep(&me, b, p, n as u64, &mut r).await
}
/// Reads a piece and writes it to its place, counting as it comes.
async fn keep<R: AsyncRead + Unpin>(me: &Arc<Share>, b: Arc<In>, p: u32, n: u64, r: &mut R) -> Option<()> {
    if n > PIECE { return None; }
    let (mut d, mut at) = (vec![0u8; n as usize], 0);
    while at < d.len() {
        match timeout(Duration::from_secs(30), r.read(&mut d[at..])).await { Ok(Ok(k)) if k > 0 => { at += k; b.got.fetch_add(k as u64, Ordering::Relaxed); } _ => { b.got.fetch_sub(at as u64, Ordering::Relaxed); return None; } }
    }
    let me = me.clone();
    tokio::task::spawn_blocking(move || {
        match b.write(p, &d) { Ok(true) => { if b.done() { me.complete(&b); } Some(()) } Ok(false) => { b.got.fetch_sub(n, Ordering::Relaxed); Some(()) } Err(why) => { b.got.fetch_sub(n, Ordering::Relaxed); me.fail_in(&b, &why); None } }
    }).await.ok()?
}
/// Sends a batch to a phone, a few pieces at a time, each on its own stream.
pub fn carry(me: &Arc<Share>, s: Arc<h3::Session>, o: Arc<Out>, round: u32) {
    for _ in 0..AT_ONCE {
        let (me, s, o) = (me.clone(), s.clone(), o.clone());
        tokio::spawn(async move {
            let mut kept = Some((Reader::default(), Vec::with_capacity(PIECE as usize + 16)));
            let id = super::unhex(&o.id).unwrap_or_default();
            while o.round.load(Ordering::Acquire) == round {
                let Some(p) = o.take(false) else {
                    if o.left.load(Ordering::Acquire) == 0 || o.stop.load(Ordering::Relaxed) || o.over.load(Ordering::Relaxed) { return; }
                    let _ = timeout(Duration::from_millis(200), o.wake.notified()).await; continue;
                };
                let (mut file, mut b) = kept.take().unwrap();
                let o2 = o.clone();
                let Ok((file, b, r)) = tokio::task::spawn_blocking(move || { let r = file.read(&o2, p, 16, &mut b); (file, b, r) }).await else { return };
                if let Err(why) = r { me.fail_out(&o, &why); return; }
                let mut b = b;
                let n = (b.len() - 16) as u32;
                b[..8].copy_from_slice(&id); b[8..12].copy_from_slice(&p.to_le_bytes()); b[12..16].copy_from_slice(&n.to_le_bytes());
                let sent = async {
                    let mut w = s.open().await?;
                    for c in b.chunks(128 << 10) { w.write_all(c).await.ok()?; o.sent.fetch_add(c.len() as u64, Ordering::Relaxed); }
                    w.finish().ok()?;
                    // Until the phone has it all.
                    w.stopped().await.ok()?.is_none().then_some(())
                }.await;
                if sent.is_none() || s.connection().close_reason().is_some() { if o.round.load(Ordering::Acquire) == round { o.give_back([p]); } return; }
                o.landed(p);
                kept = Some((file, b));
            }
        });
    }
}

// ---- the page from this computer ----

type Rd = BufReader<Box<dyn AsyncRead + Unpin + Send>>;
type Wr = Box<dyn AsyncWrite + Unpin + Send>;
struct Request { method: String, path: String, query: HashMap<String, String>, headers: HashMap<String, String> }

async fn request<R: AsyncRead + Unpin>(r: &mut BufReader<R>) -> Option<Request> {
    let mut left = 16 * 1024u64;
    let mut line = async |r: &mut BufReader<R>| { let mut s = String::new(); let n = (&mut *r).take(left).read_line(&mut s).await.ok()? as u64; left -= n; (s.ends_with('\n')).then_some(s) };
    let first = line(r).await?;
    let mut it = first.split_whitespace();
    let (method, target) = (it.next()?.to_string(), it.next()?.to_string());
    let (path, q) = target.split_once('?').unwrap_or((&target, ""));
    let query = q.split('&').filter_map(|kv| kv.split_once('=')).map(|(k, v)| (k.into(), v.into())).collect();
    let mut headers = HashMap::new();
    loop { let h = line(r).await?; let h = h.trim_end(); if h.is_empty() { break; } if let Some((k, v)) = h.split_once(':') { headers.insert(k.trim().to_ascii_lowercase(), v.trim().to_string()); } }
    Some(Request { method, path: path.into(), query, headers })
}
async fn reply(w: &mut Wr, code: &str, kind: &str, extra: &str, body: &[u8]) -> Option<()> {
    w.write_all(format!("HTTP/1.1 {code}\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n{extra}\r\n", body.len()).as_bytes()).await.ok()?;
    w.write_all(body).await.ok()?; w.flush().await.ok()
}
async fn say(w: &mut Wr, code: &str, m: &Msg) -> Option<()> { reply(w, code, "application/json", "", &serde_json::to_vec(m).ok()?).await }

/// True to keep the connection for the next request, nothing when it broke.
async fn answer(me: &Arc<Share>, q: Request, r: &mut Rd, w: &mut Wr) -> Option<bool> {
    let len: u64 = q.headers.get("content-length").and_then(|v| v.parse().ok()).unwrap_or(0);
    let path = q.path.clone();
    let seg: Vec<&str> = path.trim_matches('/').split('/').collect();
    let no = |why: &str| Msg::No { id: String::new(), why: why.into() };
    async fn body(r: &mut Rd, len: u64, max: usize) -> Option<Msg> { if len > max as u64 { return None; } let mut b = vec![]; r.take(len).read_to_end(&mut b).await.ok()?; serde_json::from_slice(&b).ok() }
    match (q.method.as_str(), seg.as_slice()) {
        ("GET", [""]) => { reply(w, "200 OK", "text/html; charset=utf-8", "Referrer-Policy: no-referrer\r\nX-Frame-Options: DENY\r\n", PAGE.as_bytes()).await?; return Some(true); }
        ("POST", ["api", "hello"]) => {
            let Some(Msg::Hello { name, key, keep, v, .. }) = body(r, len, 4096).await else { return Some(false) };
            match me.greet(&key, &name, keep, v) { Some((id, token)) => say(w, "200 OK", &me.welcome(&id, token)).await?, None => say(w, "401 Unauthorized", &no("old")).await? }
            return Some(true);
        }
        _ => {}
    }
    let Some(id) = q.headers.get("x-isle").filter(|k| !k.is_empty()).or_else(|| q.query.get("k")).and_then(|t| me.by_token(t)) else { say(w, "401 Unauthorized", &no("old")).await?; return Some(false) };
    match (q.method.as_str(), seg.as_slice()) {
        ("GET", ["api", "events"]) => { events(me, &id, w).await; Some(false) }
        ("POST", ["api", "say"]) => { let Some(m) = body(r, len, MAX_MSG).await else { return Some(false) }; match m { Msg::Bye => me.forget(&id), Msg::Ping => { me.say(&id, Msg::Ping); } m => me.hear(&id, m) } reply(w, "200 OK", "application/json", "", b"{}").await?; Some(true) }
        ("PUT", ["api", "piece", batch, n]) => {
            let (Some(b), Ok(n)) = (me.incoming(&id, batch), n.parse()) else { say(w, "404 Not Found", &no("gone")).await?; return Some(false) };
            if keep(me, b, n, len, r).await.is_none() { say(w, "400 Bad Request", &no("lost")).await?; return Some(false); }
            reply(w, "200 OK", "application/json", "", b"{}").await?; Some(true)
        }
        ("GET" | "HEAD", ["api", "file", batch, n]) => { let (Some(o), Ok(n)) = (me.outgoing(&id, batch), n.parse()) else { say(w, "404 Not Found", &no("gone")).await?; return Some(true) }; file(me, &q, o, n, w).await }
        _ => { say(w, "404 Not Found", &no("nothing here")).await?; Some(true) }
    }
}
/// What this computer has to say to the page, for as long as it is open.
async fn events(me: &Arc<Share>, id: &str, w: &mut Wr) {
    let (say, mut said) = mpsc::unbounded_channel::<Msg>();
    if w.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: no-store\r\n\r\n: \n\n").await.is_err() || w.flush().await.is_err() { return; }
    let Some(turn) = me.arrive(id, say, Carrier::Page) else { return };
    loop {
        let (text, bye) = match timeout(Duration::from_secs(6), said.recv()).await { Ok(Some(m)) => (format!("data: {}\n\n", serde_json::to_string(&m).unwrap_or_default()), matches!(m, Msg::Bye | Msg::Moved)), Ok(None) => break, Err(_) => (": \n\n".into(), false) };
        if !matches!(timeout(Duration::from_secs(12), async { w.write_all(text.as_bytes()).await?; w.flush().await }).await, Ok(Ok(()))) || bye { break; }
    }
    me.leave(id, turn);
}
/// A whole file, or the part a browser asks for when it picks a download up again.
async fn file(me: &Arc<Share>, q: &Request, o: Arc<Out>, n: usize, w: &mut Wr) -> Option<bool> {
    let (item, path) = o.file(n)?;
    let size = item.s;
    let (mut a, mut end, mut part) = (0u64, size, false);
    if let Some((x, y)) = q.headers.get("range").and_then(|v| v.strip_prefix("bytes=")).filter(|v| !v.contains(',')).and_then(|v| v.split_once('-')) {
        match (x.parse::<u64>(), y.parse::<u64>()) { (Ok(x), y) => { a = x; end = y.map(|y| y.saturating_add(1)).unwrap_or(size).min(size); part = true; } (Err(_), Ok(y)) => { a = size.saturating_sub(y); part = true; } _ => {} }
        if part && a >= end { reply(w, "416 Range Not Satisfiable", "text/plain", &format!("Content-Range: bytes */{size}\r\n"), b"").await?; return Some(true); }
    }
    let name: String = item.n.rsplit('/').next().unwrap_or("file").bytes().map(|c| if c.is_ascii_alphanumeric() || b"-_.".contains(&c) { (c as char).to_string() } else { format!("%{c:02X}") }).collect();
    let mut f = match tokio::fs::File::open(path).await { Ok(f) if f.metadata().await.map(|m| m.len()).unwrap_or(0) == size => f, _ => { me.fail_out(&o, "A file changed while it was being sent."); say(w, "404 Not Found", &Msg::No { id: String::new(), why: "gone".into() }).await?; return Some(true) } };
    let range = if part { format!("Content-Range: bytes {a}-{}/{size}\r\n", end - 1) } else { String::new() };
    w.write_all(format!("HTTP/1.1 {}\r\nContent-Type: application/octet-stream\r\nContent-Length: {}\r\nAccept-Ranges: bytes\r\nCache-Control: no-store\r\nContent-Disposition: attachment; filename*=UTF-8''{name}\r\n{range}\r\n", if part { "206 Partial Content" } else { "200 OK" }, end - a).as_bytes()).await.ok()?;
    if q.method == "HEAD" { w.flush().await.ok()?; return Some(true); }
    use tokio::io::AsyncSeekExt;
    f.seek(std::io::SeekFrom::Start(a)).await.ok()?;
    let mut b = vec![0u8; 512 << 10];
    let mut all = o.read_to(n, a);
    while a < end {
        if o.stop.load(Ordering::Relaxed) { return None; }
        let k = f.read(&mut b[..(end - a).min(512 << 10) as usize]).await.ok()?;
        if k == 0 { return None; }
        timeout(Duration::from_secs(120), w.write_all(&b[..k])).await.ok()?.ok()?;
        a += k as u64;
        all = o.read_to(n, a);
    }
    w.flush().await.ok()?;
    if all { me.end(false, &o.peer, &o.id, "done", "", false); }
    Some(true)
}
