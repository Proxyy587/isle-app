//! Just enough HTTP/3 to accept a WebTransport session from a phone's browser, on top of quinn. One session per
//! connection. Written against RFC 9114, RFC 9204 and draft-ietf-webtrans-http3; the settings below are what both
//! Chrome and Safari agree to talk to. The dynamic header table is never offered, so nothing of QPACK has to be decoded.
use quinn::{Connection, RecvStream, SendStream};
use std::time::Duration;
use tokio::sync::mpsc;

pub const ALPN: &[u8] = b"h3";
const HEADERS: u64 = 0x01;
const SETTINGS: u64 = 0x04;
const UNI_WT: u64 = 0x54;
const BI_WT: u64 = 0x41;

fn put(out: &mut Vec<u8>, v: u64) {
    match v {
        0..=0x3f => out.push(v as u8),
        0x40..=0x3fff => out.extend_from_slice(&(v as u16 | 0x4000).to_be_bytes()),
        0x4000..=0x3fff_ffff => out.extend_from_slice(&(v as u32 | 0x8000_0000).to_be_bytes()),
        _ => out.extend_from_slice(&(v | 0xc000_0000_0000_0000).to_be_bytes()),
    }
}
async fn get(r: &mut RecvStream) -> Option<u64> {
    let mut b = [0u8; 8];
    r.read_exact(&mut b[..1]).await.ok()?;
    let n = 1usize << (b[0] >> 6);
    r.read_exact(&mut b[1..n]).await.ok()?;
    b[0] &= 0x3f;
    Some(b[..n].iter().fold(0u64, |a, x| a << 8 | *x as u64))
}
/// Reads over `n` bytes nobody needs. Refuses to be fed forever.
async fn skip(r: &mut RecvStream, mut n: u64) -> Option<()> {
    if n > 1 << 16 { return None; }
    let mut b = [0u8; 512];
    while n > 0 { let k = n.min(512) as usize; r.read_exact(&mut b[..k]).await.ok()?; n -= k as u64; }
    Some(())
}

/// The browser's own housekeeping streams: read and dropped, since closing one ends the connection.
fn drain(mut r: RecvStream) { tokio::spawn(async move { let mut b = [0u8; 256]; while let Ok(Some(_)) = r.read(&mut b).await {} }); }

pub struct Session { conn: Connection, id: u64, streams: tokio::sync::Mutex<mpsc::Receiver<Stream>>, _keep: Vec<SendStream> }
/// A stream the phone opened.
pub enum Stream { Both(SendStream, RecvStream), One(RecvStream) }

impl Session {
    /// Greets the browser and waits for its request. The stream it came on stays open as long as the session.
    pub async fn accept(conn: Connection) -> Option<(Session, RecvStream)> {
        let mut control = conn.open_uni().await.ok()?;
        let mut set = vec![];
        for (k, v) in [
            (0x08, 1),        // extended CONNECT
            (0x33, 1),        // datagrams, which the protocol asks for
            (0x2b60_3742, 1), // drafts 2 to 6: Chrome
            (0x2b60_3743, 16),
            (0xc671_706a, 1), // drafts 7 to 13: Safari. One session, and no word about session limits: naming those makes Safari hang up.
        ] { put(&mut set, k); put(&mut set, v); }
        let mut hello = vec![0u8]; // a control stream
        put(&mut hello, SETTINGS); put(&mut hello, set.len() as u64); hello.extend(set);
        control.write_all(&hello).await.ok()?;
        tokio::time::timeout(Duration::from_secs(8), async {
            loop {
                tokio::select! {
                    one = conn.accept_uni() => drain(one.ok()?), // settings and header tables
                    both = conn.accept_bi() => {
                        let (mut tx, mut rx) = both.ok()?;
                        loop { let (t, n) = (get(&mut rx).await?, get(&mut rx).await?); skip(&mut rx, n).await?; if t == HEADERS { break; } }
                        // ":status 200", the 25th entry of the fixed table.
                        tx.write_all(&[HEADERS as u8, 3, 0, 0, 0xd9]).await.ok()?;
                        let id = u64::from(tx.id());
                        return Some((Session { conn: conn.clone(), id, streams: tokio::sync::Mutex::new(sort(conn.clone(), id)), _keep: vec![control, tx] }, rx));
                    }
                }
            }
        }).await.ok()?
    }
    /// The next stream of the session, or nothing once the phone is gone.
    pub async fn next(&self) -> Option<Stream> { self.streams.lock().await.recv().await }
    /// A stream to the phone.
    pub async fn open(&self) -> Option<SendStream> {
        let mut s = self.conn.open_uni().await.ok()?;
        let mut h = vec![]; put(&mut h, UNI_WT); put(&mut h, self.id);
        s.write_all(&h).await.ok()?; Some(s)
    }
    pub fn connection(&self) -> &Connection { &self.conn }
    /// Returns when the page let go of the session. A browser keeps the connection below it for a while, in case another page
    /// wants it, so that one says nothing about whether anybody is there.
    pub async fn closed(mut request: RecvStream) {
        let mut b = [0u8; 256];
        while let Ok(Some(_)) = request.read(&mut b).await {}
        tokio::time::sleep(Duration::from_millis(150)).await; // the last words, on a stream of their own, are still heard
    }
}

/// Finds the session's streams among everything the browser opens. Each one is looked at on its own: a browser also opens
/// streams it says nothing on, and those must not hold up a file.
fn sort(conn: Connection, id: u64) -> mpsc::Receiver<Stream> {
    let (out, streams) = mpsc::channel(64);
    async fn belongs(r: &mut RecvStream, kind: u64, id: u64) -> bool { get(r).await == Some(kind) && get(r).await == Some(id) }
    tokio::spawn(async move {
        loop {
            let out = out.clone();
            tokio::select! {
                one = conn.accept_uni() => { let Ok(mut r) = one else { return }; tokio::spawn(async move { if belongs(&mut r, UNI_WT, id).await { let _ = out.send(Stream::One(r)).await; } else { drain(r); } }); }
                both = conn.accept_bi() => { let Ok((s, mut r)) = both else { return }; tokio::spawn(async move { if belongs(&mut r, BI_WT, id).await { let _ = out.send(Stream::Both(s, r)).await; } }); }
            }
        }
    });
    streams
}

#[cfg(test)]
mod tests {
    #[test]
    fn numbers_take_as_much_room_as_they_need() {
        for (v, bytes) in [(0u64, vec![0u8]), (37, vec![0x25]), (15293, vec![0x7b, 0xbd]), (494_878_333, vec![0x9d, 0x7f, 0x3e, 0x7d]), (151_288_809_941_952_652, vec![0xc2, 0x19, 0x7c, 0x5e, 0xff, 0x14, 0xe8, 0x8c])] {
            let mut o = vec![]; super::put(&mut o, v); assert_eq!(o, bytes);
        }
    }
}
