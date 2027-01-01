//! Computer to computer. One quiet connection says who is there and what is on offer; the bytes run over several more, on every
//! route the two have in common at once. Each of those takes the next piece when it is ready for one, so the fastest cable
//! carries the most without anybody measuring anything.
use super::batch::{In, Out, Reader, PIECE};
use super::code::{self, Side, ROUNDS};
use super::{keys, unhex, hex, Carrier, Msg, Share};
use std::collections::HashSet;
use std::net::SocketAddr;
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::net::TcpStream;
use tokio::sync::mpsc;
use tokio::time::timeout;

/// Connections per route. One already fills a fast network; more use more of the processor for encryption, for the fastest cables.
const LANES: usize = 3;
const ROUTES: usize = 4;
const MAX_MSG: usize = 48 << 20;
const PATIENCE: Duration = Duration::from_secs(16);

pub trait Wire: AsyncRead + AsyncWrite + Unpin + Send {}
impl<T: AsyncRead + AsyncWrite + Unpin + Send> Wire for T {}
type Tls = Box<dyn Wire>;

pub async fn put<W: AsyncWrite + Unpin>(w: &mut W, m: &Msg) -> Result<(), String> {
    let j = serde_json::to_vec(m).map_err(|e| e.to_string())?;
    let mut b = Vec::with_capacity(j.len() + 4);
    b.extend_from_slice(&(j.len() as u32).to_le_bytes()); b.extend(j);
    w.write_all(&b).await.map_err(|e| e.to_string())?;
    w.flush().await.map_err(|e| e.to_string())
}
pub async fn get<R: AsyncRead + Unpin>(r: &mut R, max: usize) -> Result<Msg, String> {
    let n = r.read_u32_le().await.map_err(|_| "the connection closed")? as usize;
    if n > max { return Err("a message was too long".into()); }
    // Grown as it arrives: a promised length alone costs nothing.
    let mut b = vec![];
    if r.take(n as u64).read_to_end(&mut b).await.map_err(|e| e.to_string())? != n { return Err("the connection closed".into()); }
    serde_json::from_slice(&b).map_err(|_| "a message made no sense".into())
}

/// Opens an encrypted connection to a computer; returns it with the certificate it showed.
async fn dial(me: &Share, a: SocketAddr, only: Option<String>) -> Result<(Tls, String), String> {
    let go = async {
        let s = TcpStream::connect(a).await.map_err(|e| e.to_string())?;
        let _ = s.set_nodelay(true);
        let t = tokio_rustls::TlsConnector::from(me.ident.client(only)?).connect(keys::name(), s).await.map_err(|e| e.to_string())?;
        let fp = t.get_ref().1.peer_certificates().and_then(|c| c.first()).map(|c| keys::fingerprint(c)).ok_or("no certificate")?;
        Ok((Box::new(t) as Tls, fp))
    };
    timeout(Duration::from_secs(4), go).await.map_err(|_| "no answer".to_string())?
}
/// Tries all addresses at once and keeps the first that answers.
async fn race(me: &Arc<Share>, addrs: Vec<SocketAddr>, only: Option<String>) -> Result<(Tls, String, SocketAddr), String> {
    let mut set = tokio::task::JoinSet::new();
    for a in addrs { let (me, only) = (me.clone(), only.clone()); set.spawn(async move { dial(&me, a, only).await.map(|(t, f)| (t, f, a)) }); }
    let mut last = "no address to try".to_string();
    while let Some(r) = set.join_next().await { match r { Ok(Ok(x)) => return Ok(x), Ok(Err(e)) => last = e, Err(e) => last = e.to_string() } }
    Err(last)
}

// ---- getting to know each other ----

/// The side that types the code, or was given the link.
pub async fn meet(me: &Arc<Share>, addrs: Vec<SocketAddr>, how: How) -> Result<String, String> {
    let unreachable = "That computer did not answer. Check that both are on the same network and that no firewall is blocking Isle.";
    let (mut t, fp, addr) = race(me, addrs, None).await.map_err(|_| unreachable)?;
    if fp == me.ident.fp { return Err("That code is from this computer. Type it on the other one.".into()); }
    let talk = async {
        match &how {
            How::Code(c) => {
                let side = Side::new(*c, b'b', &fp, &me.ident.fp);
                put(&mut t, &Msg::Code { name: me.name() }).await?;
                for i in 0..ROUNDS {
                    put(&mut t, &Msg::Lock { v: hex(&side.lock(i)) }).await?;
                    let Msg::Lock { v: lock } = get(&mut t, 4096).await? else { return Err(WRONG.into()) };
                    put(&mut t, &Msg::Key { v: hex(&side.key(i)) }).await?;
                    let Msg::Key { v: key } = get(&mut t, 4096).await? else { return Err(WRONG.into()) };
                    if !side.agrees(i, &unhex(&lock).unwrap_or_default(), &unhex(&key).unwrap_or_default()) { return Err(WRONG.into()); }
                }
            }
            How::Link(s) => put(&mut t, &Msg::Link { name: me.name(), proof: hex(&code::prove(s, "b", &fp, &me.ident.fp)) }).await?,
        }
        match get(&mut t, 4096).await? {
            Msg::Met { name, proof } => {
                if let How::Link(s) = &how { if !code::proved(s, "a", &fp, &me.ident.fp, &unhex(&proof).unwrap_or_default()) { return Err("That was not the computer from the link.".into()); } }
                Ok(name)
            }
            Msg::No { why, .. } => Err(why),
            _ => Err(WRONG.to_string()),
        }
    };
    let name = timeout(Duration::from_secs(15), talk).await.map_err(|_| unreachable)??;
    me.remember(&fp, &name, Some(addr));
    me.look();
    Ok(fp)
}
pub enum How { Code(u32), Link(Vec<u8>) }
const WRONG: &str = "That code did not match. The other computer now shows a new one.";

/// The side that shows it.
async fn met(me: &Arc<Share>, t: &mut Tls, fp: &str, first: Msg) -> Result<(), String> {
    let done = |name: &str| { me.remember(fp, name, None); me.fresh_code(); };
    match first {
        Msg::Code { name } => {
            // Taken before the first word: whatever happens next, this code is used up.
            let Some(c) = me.take_code() else { return put(t, &Msg::No { id: String::new(), why: "The other computer is not showing a code any more.".into() }).await };
            let side = Side::new(c, b'a', &me.ident.fp, fp);
            for i in 0..ROUNDS {
                let Msg::Lock { v: lock } = get(t, 4096).await? else { return Err("lost".into()) };
                put(t, &Msg::Lock { v: hex(&side.lock(i)) }).await?;
                let Msg::Key { v: key } = get(t, 4096).await? else { return Err("lost".into()) };
                if !side.agrees(i, &unhex(&lock).unwrap_or_default(), &unhex(&key).unwrap_or_default()) { me.missed(); return put(t, &Msg::No { id: String::new(), why: WRONG.into() }).await; }
                put(t, &Msg::Key { v: hex(&side.key(i)) }).await?;
            }
            done(&name);
            put(t, &Msg::Met { name: me.name(), proof: String::new() }).await
        }
        Msg::Link { name, proof } => {
            let p = unhex(&proof).unwrap_or_default();
            let Some(s) = me.secrets().into_iter().find(|s| code::proved(s, "b", &me.ident.fp, fp, &p)) else { return put(t, &Msg::No { id: String::new(), why: "That link is too old. Copy a new one.".into() }).await };
            done(&name);
            put(t, &Msg::Met { name: me.name(), proof: hex(&code::prove(&s, "a", &me.ident.fp, fp)) }).await
        }
        _ => Err("lost".into()),
    }
}

// ---- the quiet connection ----

pub async fn accept(me: Arc<Share>, mut t: Tls, fp: String, from: SocketAddr) {
    let Ok(Ok(first)) = timeout(Duration::from_secs(8), get(&mut t, 8192)).await else { return };
    match first {
        Msg::Hello { name, boot, addrs, v, .. } if me.knows(&fp) => {
            if put(&mut t, &me.hello()).await.is_ok() { let r = routes(addrs, None);
                // Where it said it listens, at the address it really came from.
                me.remember(&fp, &name, r.iter().find(|a| a.ip() == from.ip()).copied());
                line(me, t, fp, boot, r, false, v).await; }
        }
        Msg::Hello { .. } => { let _ = put(&mut t, &Msg::No { id: String::new(), why: "not connected".into() }).await; }
        Msg::Lane { id, up } => {
            if !me.knows(&fp) { return; }
            if up { if let Some(b) = me.incoming(&fp, &id) { inward(me, t, b).await; } } else if let Some(b) = me.outgoing(&fp, &id) { let round = b.round.load(Ordering::Acquire); let _ = outward(&me, t, b, round).await; }
        }
        m => { let _ = timeout(Duration::from_secs(15), met(&me, &mut t, &fp, m)).await; }
    }
}
fn routes(addrs: Vec<String>, first: Option<SocketAddr>) -> Vec<SocketAddr> {
    let mut seen = HashSet::new();
    first.into_iter().chain(addrs.iter().filter_map(|a| a.parse().ok())).filter(|a: &SocketAddr| !a.ip().is_unspecified() && !a.ip().is_multicast() && seen.insert(*a)).take(ROUTES).collect()
}
/// Calls a remembered computer and stays on the line. Returns when it ends.
pub async fn call(me: Arc<Share>, fp: String, addrs: Vec<SocketAddr>) {
    let Ok((mut t, _, a)) = race(&me, addrs, Some(fp.clone())).await else { return };
    if put(&mut t, &me.hello()).await.is_err() { return; }
    match timeout(Duration::from_secs(6), get(&mut t, 8192)).await {
        Ok(Ok(Msg::Hello { name, boot, addrs, v, .. })) => { me.remember(&fp, &name, Some(a)); line(me, t, fp, boot, routes(addrs, Some(a)), true, v).await; }
        // It forgot us; so do we, rather than knock forever.
        Ok(Ok(Msg::No { .. })) => me.forgotten(&fp),
        _ => {}
    }
}
async fn line(me: Arc<Share>, t: Tls, fp: String, boot: String, routes: Vec<SocketAddr>, dialer: bool, v: u8) {
    let (mut r, mut w) = tokio::io::split(t);
    let (tx, mut rx) = mpsc::unbounded_channel::<Msg>();
    let Some(turn) = me.arrive(&fp, tx, Carrier::Computer { dialer, routes, boot }) else { let _ = w.shutdown().await; return };
    me.greeted(&fp, v);
    let write = tokio::spawn(async move {
        loop {
            let m = match timeout(Duration::from_secs(5), rx.recv()).await { Ok(Some(m)) => m, Ok(None) => break, Err(_) => Msg::Ping };
            let bye = matches!(m, Msg::Bye);
            // Whoever does not take a message for this long is gone.
            if !matches!(timeout(PATIENCE, put(&mut w, &m)).await, Ok(Ok(()))) || bye { break; }
        }
        let _ = timeout(Duration::from_secs(1), w.shutdown()).await;
    });
    while let Ok(Ok(m)) = timeout(PATIENCE, get(&mut r, MAX_MSG)).await { if matches!(m, Msg::Bye) || !me.here(&fp, turn) { break; } me.hear(&fp, m); }
    me.leave(&fp, turn);
    write.abort();
}

// ---- the lanes ----

/// Opens lanes for a batch over every route. `up`: we send. Only the side that could reach the other does this, so it works
/// even when a firewall lets connections through one way.
pub fn lanes(me: &Arc<Share>, fp: &str, id: &str, up: bool, routes: &[SocketAddr]) {
    for a in routes { for _ in 0..LANES { tokio::spawn(lane(me.clone(), fp.to_string(), id.to_string(), up, *a)); } }
}
async fn lane(me: Arc<Share>, fp: String, id: String, up: bool, a: SocketAddr) {
    let (out, inn) = (me.outgoing(&fp, &id).filter(|_| up), me.incoming(&fp, &id).filter(|_| !up));
    let round = out.as_ref().map(|o| o.round.load(Ordering::Acquire)).unwrap_or(0);
    let turn = me.turn(&fp);
    let mut tries = 0;
    loop {
        let on = turn == me.turn(&fp) && match (&out, &inn) { (Some(o), _) => busy(o, round), (_, Some(i)) => !i.done() && !i.stop.load(Ordering::Relaxed), _ => false };
        if !on || tries > 4 { return; }
        if let Ok((mut t, _)) = dial(&me, a, Some(fp.clone())).await {
            if put(&mut t, &Msg::Lane { id: id.clone(), up }).await.is_ok() {
                let ok = match (&out, &inn) { (Some(o), _) => outward(&me, t, o.clone(), round).await, (_, Some(i)) => inward(me.clone(), t, i.clone()).await, _ => false };
                if ok { tries = 0; }
            }
        }
        tries += 1;
        tokio::time::sleep(Duration::from_millis(200 << tries)).await;
    }
}
fn busy(o: &Out, round: u32) -> bool { !o.stop.load(Ordering::Relaxed) && !o.over.load(Ordering::Relaxed) && o.round.load(Ordering::Acquire) == round }

/// Carries pieces to the other side until there are none. Frame: piece number, length, bytes. The number comes back once it is
/// written there. Returns whether anything went through.
async fn outward(me: &Arc<Share>, t: Tls, o: Arc<Out>, round: u32) -> bool {
    let (mut r, mut w) = tokio::io::split(t);
    let mine: Arc<Mutex<HashSet<u32>>> = Default::default();
    // Read from the disk one piece ahead of the network, on a thread of its own, going round with three buffers.
    let (full, mut ready) = mpsc::channel::<Result<(u32, Vec<u8>), String>>(1);
    let (empty, spent) = std::sync::mpsc::channel::<Vec<u8>>();
    let (o2, mine2) = (o.clone(), mine.clone());
    let rt = tokio::runtime::Handle::current();
    let read = tokio::task::spawn_blocking(move || {
        let (mut file, mut made, mut idle) = (Reader::default(), 0, 0);
        while busy(&o2, round) && !full.is_closed() {
            // Repeating a piece another lane is still carrying only makes sense once that lane has had a fair chance.
            let Some(p) = o2.take(idle > 5) else {
                if o2.left.load(Ordering::Acquire) == 0 { break; }
                rt.block_on(async { let _ = timeout(Duration::from_millis(100), o2.wake.notified()).await; });
                idle += 1;
                continue;
            };
            idle = 0;
            mine2.lock().unwrap().insert(p);
            let mut b = if made < 3 { made += 1; Vec::with_capacity(PIECE as usize + 8) } else { match spent.recv() { Ok(b) => b, Err(_) => break } };
            let got = file.read(&o2, p, 8, &mut b).map(|_| { let n = (b.len() - 8) as u32; b[..4].copy_from_slice(&p.to_le_bytes()); b[4..8].copy_from_slice(&n.to_le_bytes()); (p, b) });
            let bad = got.is_err();
            if full.blocking_send(got).is_err() || bad { break; }
        }
    });
    let (o3, mine3) = (o.clone(), mine.clone());
    let acks = async move {
        let mut any = false;
        while let Ok(p) = r.read_u32_le().await { mine3.lock().unwrap().remove(&p); if o3.landed(p) { any = true; if let Some(x) = o3.map.at(p) { o3.sent.fetch_add(x.2 as u64, Ordering::Relaxed); } } }
        any
    };
    let ack = tokio::spawn(acks);
    while let Some(b) = ready.recv().await {
        match b {
            Ok((_, b)) => { if !busy(&o, round) || w.write_all(&b).await.is_err() || w.flush().await.is_err() { break; } let _ = empty.send(b); }
            Err(why) => { me.fail_out(&o, &why); break; }
        }
    }
    drop((ready, empty));
    let _ = read.await;
    // The end marker makes the other side close once everything before it is written, which ends the acknowledgements.
    let _ = w.write_all(&[0xff; 8]).await; let _ = w.flush().await;
    let stop = ack.abort_handle();
    let any = match timeout(Duration::from_secs(20), ack).await { Ok(Ok(a)) => a, _ => { stop.abort(); true } };
    if o.round.load(Ordering::Acquire) == round { o.give_back(mine.lock().unwrap().drain()); }
    any
}

/// The receiving end of a lane: a thread writes to the disk while the next piece is on its way.
async fn inward(me: Arc<Share>, t: Tls, b: Arc<In>) -> bool {
    let (mut r, mut w) = tokio::io::split(t);
    let (full, mut ready) = mpsc::channel::<(u32, Vec<u8>)>(1);
    let (empty, spent) = std::sync::mpsc::channel::<Vec<u8>>();
    let (ack, mut acks) = mpsc::unbounded_channel::<u32>();
    let (me2, b2) = (me.clone(), b.clone());
    let write = tokio::task::spawn_blocking(move || {
        let mut any = false;
        while let Some((p, d)) = ready.blocking_recv() {
            match b2.write(p, &d) { Ok(new) => { any |= new; if !new { b2.got.fetch_sub(d.len() as u64, Ordering::Relaxed); } } Err(why) => { b2.got.fetch_sub(d.len() as u64, Ordering::Relaxed); me2.fail_in(&b2, &why); break; } }
            let _ = ack.send(p); let _ = empty.send(d);
            if b2.done() { me2.complete(&b2); }
        }
        any
    });
    let acker = tokio::spawn(async move { while let Some(p) = acks.recv().await { if w.write_all(&p.to_le_bytes()).await.is_err() || w.flush().await.is_err() { break; } } let _ = w.shutdown().await; });
    loop {
        let (Ok(p), Ok(n)) = (r.read_u32_le().await, r.read_u32_le().await) else { break };
        if p == u32::MAX || n as u64 > PIECE || b.stop.load(Ordering::Relaxed) { break; }
        let mut d = spent.try_recv().unwrap_or_default();
        d.resize(n as usize, 0);
        // Counted as it comes in, so the bar moves on slow networks too; taken back if the piece never ends.
        let (mut at, mut ok) = (0, true);
        while at < d.len() { match r.read(&mut d[at..]).await { Ok(k) if k > 0 => { at += k; b.got.fetch_add(k as u64, Ordering::Relaxed); } _ => { ok = false; break; } } }
        if !ok { b.got.fetch_sub(at as u64, Ordering::Relaxed); break; }
        if full.send((p, d)).await.is_err() { b.got.fetch_sub(n as u64, Ordering::Relaxed); break; }
    }
    drop(full);
    let any = write.await.unwrap_or(false);
    let _ = timeout(Duration::from_secs(5), acker).await;
    any
}
