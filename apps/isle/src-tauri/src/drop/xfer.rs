//! The data path: one control stream per file (offer, accept with the chunks already held, done) and several parallel
//! unidirectional data streams carrying 1 MiB chunks, each with its BLAKE3 hash. The receiver writes at offsets, so
//! chunks may arrive in any order and a broken transfer resumes from the persisted bitmap.
use super::platform_io::{read_exact_at, write_all_at};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use tokio::sync::{mpsc, Notify};

pub const CHUNK: u32 = 1 << 20;
const MAX_HEADER: usize = 1 << 20;

#[derive(Serialize, Deserialize, Debug)]
#[serde(tag = "t")]
pub enum Msg {
    Pair { secret: String, name: String },
    PairOk { name: String },
    PairNo,
    Offer { key: String, name: String, size: u64, chunk: u32, workers: u8 },
    Accept { have: Vec<u8> },
    Reject { why: String },
    Done { ok: bool, why: String },
}

pub async fn write_msg(tx: &mut quinn::SendStream, m: &Msg) -> Result<(), String> {
    let b = serde_json::to_vec(m).map_err(|e| e.to_string())?;
    tx.write_all(&(b.len() as u32).to_le_bytes()).await.map_err(|e| e.to_string())?;
    tx.write_all(&b).await.map_err(|e| e.to_string())
}
pub async fn read_msg(rx: &mut quinn::RecvStream) -> Result<Msg, String> {
    let mut l = [0u8; 4];
    rx.read_exact(&mut l).await.map_err(|e| e.to_string())?;
    let n = u32::from_le_bytes(l) as usize;
    if n > MAX_HEADER { return Err("header too large".into()); }
    let mut b = vec![0u8; n];
    rx.read_exact(&mut b).await.map_err(|e| e.to_string())?;
    serde_json::from_slice(&b).map_err(|e| e.to_string())
}

#[derive(Clone, Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Progress { pub id: String, pub dir: &'static str, pub peer: String, pub name: String, pub done: u64, pub total: u64, pub bps: f64, pub state: &'static str, pub path: Option<String>, pub why: Option<String> }
pub type Emit = Arc<dyn Fn(Progress) + Send + Sync>;

fn key_bytes(key: &str) -> [u8; 16] {
    let mut o = [0u8; 16];
    for (i, b) in o.iter_mut().enumerate() { *b = u8::from_str_radix(key.get(i * 2..i * 2 + 2).unwrap_or("00"), 16).unwrap_or(0); }
    o
}
pub fn sanitize(name: &str) -> String {
    let n: String = name.chars().map(|c| if c.is_control() || "/\\:*?\"<>|".contains(c) { '_' } else { c }).collect();
    let n = n.trim().trim_start_matches('.').to_string();
    if n.is_empty() { "file".into() } else { n.chars().take(200).collect() }
}
pub(super) fn unique(dir: &Path, name: &str) -> PathBuf {
    let p = dir.join(name);
    if !p.exists() { return p; }
    let (stem, ext) = match name.rsplit_once('.') { Some((s, e)) if !s.is_empty() => (s.to_string(), format!(".{e}")), _ => (name.to_string(), String::new()) };
    (1..).map(|i| dir.join(format!("{stem} ({i}){ext}"))).find(|p| !p.exists()).unwrap()
}

// ---------------- send ----------------

pub async fn send_file(conn: &quinn::Connection, path: &Path, peer: &str, emit: Emit) -> Result<(), String> {
    let meta = std::fs::metadata(path).map_err(|e| e.to_string())?;
    if !meta.is_file() { return Err("not a file".into()); }
    let size = meta.len();
    let name = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| "file".into());
    let mtime = meta.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_secs()).unwrap_or(0);
    let key = blake3::hash(format!("{name}|{size}|{mtime}").as_bytes()).to_hex()[..32].to_string();
    let n_chunks = size.div_ceil(CHUNK as u64) as usize;
    let workers: u8 = if size < 4 << 20 { 1 } else { 4 };

    let (mut tx, mut rx) = conn.open_bi().await.map_err(|e| e.to_string())?;
    write_msg(&mut tx, &Msg::Offer { key: key.clone(), name: name.clone(), size, chunk: CHUNK, workers }).await?;
    let have = match read_msg(&mut rx).await? {
        Msg::Accept { have } => have,
        Msg::Reject { why } => return Err(why),
        _ => return Err("unexpected reply".into()),
    };
    let held = |i: usize| have.get(i / 8).map(|b| b >> (i % 8) & 1 == 1).unwrap_or(false);
    let already: u64 = (0..n_chunks).filter(|&i| held(i)).map(|i| chunk_len(size, i)).sum();

    let sent = Arc::new(AtomicU64::new(already));
    let id = key.clone();
    let ticker = spawn_ticker(emit.clone(), id.clone(), "send", peer.to_string(), name.clone(), sent.clone(), size, None);
    let file = Arc::new(std::fs::File::open(path).map_err(|e| e.to_string())?);
    let mut tasks = Vec::new();
    for w in 0..workers as usize {
        let (conn, file, sent, kb) = (conn.clone(), file.clone(), sent.clone(), key_bytes(&key));
        let todo: Vec<usize> = (w..n_chunks).step_by(workers as usize).filter(|&i| !held(i)).collect();
        if todo.is_empty() { continue; }
        tasks.push(tokio::spawn(async move {
            let mut s = conn.open_uni().await.map_err(|e| e.to_string())?;
            s.write_all(&kb).await.map_err(|e| e.to_string())?;
            // Disk reads and hashing run ahead of the network on a blocking thread.
            let (ctx, mut crx) = mpsc::channel::<Result<(u32, [u8; 32], Vec<u8>), String>>(6);
            tokio::task::spawn_blocking(move || {
                for i in todo {
                    let len = chunk_len(size, i) as usize;
                    let mut buf = vec![0u8; len];
                    let r = read_exact_at(&file, &mut buf, i as u64 * CHUNK as u64).map_err(|e| e.to_string()).map(|_| (i as u32, *blake3::hash(&buf).as_bytes(), buf));
                    let stop = r.is_err();
                    if ctx.blocking_send(r).is_err() || stop { break; }
                }
            });
            while let Some(item) = crx.recv().await {
                let (i, h, buf) = item?;
                let mut head = [0u8; 40];
                head[..4].copy_from_slice(&i.to_le_bytes());
                head[4..8].copy_from_slice(&(buf.len() as u32).to_le_bytes());
                head[8..].copy_from_slice(&h);
                s.write_all(&head).await.map_err(|e| e.to_string())?;
                s.write_all(&buf).await.map_err(|e| e.to_string())?;
                sent.fetch_add(buf.len() as u64, Ordering::Relaxed);
            }
            s.finish().map_err(|e| e.to_string())?;
            Ok::<(), String>(())
        }));
    }
    let mut err = None;
    for t in tasks { match t.await { Ok(Ok(())) => {}, Ok(Err(e)) => err = Some(e), Err(e) => err = Some(e.to_string()) } }
    let result = match err {
        Some(e) => Err(e),
        None => match read_msg(&mut rx).await { Ok(Msg::Done { ok: true, .. }) => Ok(()), Ok(Msg::Done { why, .. }) => Err(why), Ok(_) => Err("unexpected reply".into()), Err(e) => Err(e) },
    };
    ticker.abort();
    let done = sent.load(Ordering::Relaxed);
    emit(Progress { id, dir: "send", peer: peer.into(), name, done: if result.is_ok() { size } else { done }, total: size, bps: 0.0, state: if result.is_ok() { "done" } else { "failed" }, path: None, why: result.as_ref().err().cloned() });
    result
}

fn chunk_len(size: u64, i: usize) -> u64 { (size - i as u64 * CHUNK as u64).min(CHUNK as u64) }

#[allow(clippy::too_many_arguments)]
pub(super) fn spawn_ticker(emit: Emit, id: String, dir: &'static str, peer: String, name: String, counter: Arc<AtomicU64>, total: u64, path: Option<String>) -> tokio::task::JoinHandle<()> {
    tokio::spawn(async move {
        let mut last = (counter.load(Ordering::Relaxed), std::time::Instant::now());
        let mut bps = 0.0f64;
        loop {
            tokio::time::sleep(std::time::Duration::from_millis(120)).await;
            let (now, t) = (counter.load(Ordering::Relaxed), std::time::Instant::now());
            let inst = (now.saturating_sub(last.0)) as f64 / t.duration_since(last.1).as_secs_f64().max(0.001);
            bps = if bps == 0.0 { inst } else { bps * 0.7 + inst * 0.3 };
            last = (now, t);
            emit(Progress { id: id.clone(), dir, peer: peer.clone(), name: name.clone(), done: now.min(total), total, bps, state: "active", path: path.clone(), why: None });
        }
    })
}

// ---------------- receive ----------------

pub struct Rx {
    file: std::fs::File,
    size: u64,
    bitmap: Mutex<Vec<u8>>,
    remaining: AtomicUsize,
    pub got: Arc<AtomicU64>,
    done: Notify,
    bad: AtomicUsize,
    side: PathBuf,
}
pub type Incoming = Arc<Mutex<HashMap<[u8; 16], Arc<Rx>>>>;

impl Rx {
    fn has(&self, i: usize) -> bool { self.bitmap.lock().unwrap().get(i / 8).map(|b| b >> (i % 8) & 1 == 1).unwrap_or(false) }
    fn mark(&self, i: usize) -> bool {
        let mut b = self.bitmap.lock().unwrap();
        if b[i / 8] >> (i % 8) & 1 == 1 { return false; }
        b[i / 8] |= 1 << (i % 8);
        true
    }
    fn save(&self) { let _ = std::fs::write(&self.side, &*self.bitmap.lock().unwrap()); }
}

/// Handle one offer on a control stream. `dir` is where finished files go; `.isle-part` files live next to them.
pub async fn receive_file(mut tx: quinn::SendStream, offer: Msg, dir: PathBuf, incoming: Incoming, peer: String, emit: Emit, conn: quinn::Connection) {
    let Msg::Offer { key, name, size, chunk, .. } = offer else { return };
    let fail = |why: String| Progress { id: key.clone(), dir: "recv", peer: peer.clone(), name: name.clone(), done: 0, total: size, bps: 0.0, state: "failed", path: None, why: Some(why) };
    if chunk != CHUNK || size > 1 << 50 { let _ = write_msg(&mut tx, &Msg::Reject { why: "unsupported".into() }).await; return; }
    if std::fs::create_dir_all(&dir).is_err() { let _ = write_msg(&mut tx, &Msg::Reject { why: "cannot create folder".into() }).await; return; }
    let safe = sanitize(&name);
    let part = dir.join(format!(".{key}.isle-part"));
    let side = dir.join(format!(".{key}.isle-map"));
    let n_chunks = size.div_ceil(CHUNK as u64) as usize;
    let mut map = std::fs::read(&side).ok().filter(|m| m.len() == n_chunks.div_ceil(8) && part.exists()).unwrap_or_else(|| vec![0u8; n_chunks.div_ceil(8)]);
    if !part.exists() { map.iter_mut().for_each(|b| *b = 0); }
    let file = match std::fs::OpenOptions::new().read(true).write(true).create(true).truncate(false).open(&part).and_then(|f| { if f.metadata()?.len() != size { f.set_len(size)?; } Ok(f) }) {
        Ok(f) => f,
        Err(e) => { let _ = write_msg(&mut tx, &Msg::Reject { why: e.to_string() }).await; return; }
    };
    let have_n = (0..n_chunks).filter(|&i| map[i / 8] >> (i % 8) & 1 == 1).count();
    let already: u64 = (0..n_chunks).filter(|&i| map[i / 8] >> (i % 8) & 1 == 1).map(|i| chunk_len(size, i)).sum();
    let st = Arc::new(Rx { file, size, bitmap: Mutex::new(map.clone()), remaining: AtomicUsize::new(n_chunks - have_n), got: Arc::new(AtomicU64::new(already)), done: Notify::new(), bad: AtomicUsize::new(0), side });
    incoming.lock().unwrap().insert(key_bytes(&key), st.clone());
    if write_msg(&mut tx, &Msg::Accept { have: map }).await.is_err() { incoming.lock().unwrap().remove(&key_bytes(&key)); return; }

    let ticker = spawn_ticker(emit.clone(), key.clone(), "recv", peer.clone(), name.clone(), st.got.clone(), size, None);
    let finished = if st.remaining.load(Ordering::Acquire) == 0 { true } else {
        let waited = st.done.notified();
        tokio::pin!(waited);
        // Re-check after arming the notification so a completion that raced us is not missed.
        if st.remaining.load(Ordering::Acquire) == 0 { true } else {
            tokio::select! { _ = &mut waited => true, _ = conn.closed() => false }
        }
    };
    ticker.abort();
    incoming.lock().unwrap().remove(&key_bytes(&key));
    if !finished {
        st.save();
        emit(fail("connection lost".into()));
        return;
    }
    if st.bad.load(Ordering::Relaxed) > 0 && st.remaining.load(Ordering::Acquire) > 0 {
        st.save();
        let _ = write_msg(&mut tx, &Msg::Done { ok: false, why: "integrity check failed".into() }).await;
        emit(fail("integrity check failed".into()));
        return;
    }
    let _ = st.file.sync_data();
    let dest = unique(&dir, &safe);
    match std::fs::rename(&part, &dest) {
        Ok(()) => {
            let _ = std::fs::remove_file(&st.side);
            let _ = write_msg(&mut tx, &Msg::Done { ok: true, why: String::new() }).await;
            let _ = tx.finish();
            // Keep the stream open until the peer has read the verdict.
            let _ = tokio::time::timeout(std::time::Duration::from_secs(2), tx.stopped()).await;
            emit(Progress { id: key, dir: "recv", peer, name, done: size, total: size, bps: 0.0, state: "done", path: Some(dest.to_string_lossy().to_string()), why: None });
        }
        Err(e) => { let _ = write_msg(&mut tx, &Msg::Done { ok: false, why: e.to_string() }).await; emit(fail(e.to_string())); }
    }
}

/// One incoming data stream: read frames, hand them to a blocking writer that verifies and writes at the right offset.
pub async fn receive_data(mut rx: quinn::RecvStream, incoming: Incoming) {
    let mut kb = [0u8; 16];
    if rx.read_exact(&mut kb).await.is_err() { return; }
    let Some(st) = incoming.lock().unwrap().get(&kb).cloned() else { return };
    let (ctx, mut crx) = mpsc::channel::<(u32, [u8; 32], Vec<u8>)>(8);
    let wst = st.clone();
    let writer = tokio::task::spawn_blocking(move || {
        let mut n = 0u32;
        while let Some((i, h, buf)) = crx.blocking_recv() {
            let i = i as usize;
            if i as u64 * CHUNK as u64 >= wst.size || wst.has(i) { continue; }
            if *blake3::hash(&buf).as_bytes() != h || buf.len() as u64 != chunk_len(wst.size, i) { wst.bad.fetch_add(1, Ordering::Relaxed); continue; }
            if write_all_at(&wst.file, &buf, i as u64 * CHUNK as u64).is_err() { wst.bad.fetch_add(1, Ordering::Relaxed); continue; }
            if wst.mark(i) {
                wst.got.fetch_add(buf.len() as u64, Ordering::Relaxed);
                n += 1;
                if n % 64 == 0 { wst.save(); }
                if wst.remaining.fetch_sub(1, Ordering::AcqRel) == 1 { wst.done.notify_one(); }
            }
        }
    });
    loop {
        let mut head = [0u8; 40];
        if rx.read_exact(&mut head).await.is_err() { break; }
        let idx = u32::from_le_bytes(head[..4].try_into().unwrap());
        let len = u32::from_le_bytes(head[4..8].try_into().unwrap()) as usize;
        if len > CHUNK as usize { break; }
        let mut h = [0u8; 32];
        h.copy_from_slice(&head[8..]);
        let mut buf = vec![0u8; len];
        if rx.read_exact(&mut buf).await.is_err() { break; }
        if ctx.send((idx, h, buf)).await.is_err() { break; }
    }
    drop(ctx);
    let _ = writer.await;
}
