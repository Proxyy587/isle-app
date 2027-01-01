//! Whole devices talking to each other over real sockets on this machine.
use super::*;
use std::path::Path;
use tokio::io::{AsyncReadExt, AsyncWriteExt};

struct Box_ { s: Arc<Share>, dir: PathBuf }
impl std::ops::Deref for Box_ { type Target = Arc<Share>; fn deref(&self) -> &Arc<Share> { &self.s } }
impl Drop for Box_ { fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.dir); } }
async fn pc(name: &str) -> Box_ {
    let dir = std::env::temp_dir().join(format!("isle-share-{name}-{}", hex(&code::random::<4>())));
    let s = Share::start_as(Some(name.into()), std::env::var("SHARE_FIND").is_ok(), dir.join("data"), dir.join("got"), Arc::new(|_| {}), Arc::new(|_| {})).await.unwrap();
    Box_ { s, dir }
}
async fn until(what: &str, secs: u64, f: impl Fn() -> bool) { let t = Instant::now(); while !f() { assert!(t.elapsed() < Duration::from_secs(secs), "never happened: {what}"); tokio::time::sleep(Duration::from_millis(10)).await; } }
fn near(p: &Share) -> Vec<SocketAddr> { vec![SocketAddr::from(([127, 0, 0, 1], p.port))] }
fn online(p: &Share) -> usize { p.view().peers.iter().filter(|p| p.online).count() }
async fn pair(a: &Box_, b: &Box_) {
    let t = a.invite(false).unwrap();
    link::meet(b, near(a), link::How::Code(code::parse(&t.code.unwrap()).unwrap())).await.unwrap();
    until("both online", 10, || online(a) == 1 && online(b) == 1).await;
}
fn noise(n: usize, seed: u64) -> Vec<u8> { let mut x = seed | 1; let mut v = Vec::with_capacity(n + 8); while v.len() < n { x ^= x << 13; x ^= x >> 7; x ^= x << 17; v.extend(x.to_le_bytes()); } v.truncate(n); v }
fn put(dir: &Path, name: &str, data: &[u8]) -> String { let p = dir.join(name); std::fs::create_dir_all(p.parent().unwrap()).unwrap(); std::fs::write(&p, data).unwrap(); p.to_string_lossy().into() }
fn state(p: &Share) -> Vec<&'static str> { p.view().transfers.iter().map(|t| t.state).collect() }
fn hidden(p: &Box_) -> usize { std::fs::read_dir(p.dir.join("got")).map(|d| d.flatten().filter(|e| e.file_name().to_string_lossy().starts_with('.')).count()).unwrap_or(0) }

#[tokio::test(flavor = "multi_thread")]
async fn a_code_connects_two_computers_and_files_go_both_ways() {
    let (a, b) = (pc("a").await, pc("b").await);
    pair(&a, &b).await;
    let big = noise(41_000_003, 1);
    let f = put(&a.dir.join("out"), "film.mov", &big);
    let mut small = vec![];
    for i in 0..400 { small.push(noise(i * 37, i as u64 + 2)); put(&a.dir.join("out"), &format!("trip/day {}/p{i}.jpg", i % 7), &small[i]); }
    let fp = |p: &Share| p.view().peers[0].id.clone();
    a.send(&fp(&a), vec![f, a.dir.join("out/trip").to_string_lossy().into()]).await.unwrap();
    let back = put(&b.dir.join("out"), "notes.txt", b"hello");
    b.send(&fp(&b), vec![back]).await.unwrap();
    until("all arrived", 30, || state(&a) == ["done", "done"] && state(&b) == ["done", "done"]).await;
    assert!(std::fs::read(b.dir.join("got/film.mov")).unwrap() == big);
    for (i, s) in small.iter().enumerate() { assert!(std::fs::read(b.dir.join(format!("got/trip/day {}/p{i}.jpg", i % 7))).unwrap() == *s); }
    assert_eq!(std::fs::read(a.dir.join("got/notes.txt")).unwrap(), b"hello");
    assert_eq!((hidden(&a), hidden(&b)), (0, 0));
    let v = b.view(); let t = v.transfers.iter().find(|t| t.incoming).unwrap();
    assert_eq!((t.title.as_str(), t.files, t.paths.len(), t.from.as_str(), t.done == t.total), ("film.mov and 1 more", 401, 2, "a", true));
}

#[tokio::test(flavor = "multi_thread")]
async fn a_wrong_code_is_used_up_and_so_is_a_right_one() {
    let (a, b) = (pc("a").await, pc("b").await);
    let right = |a: &Box_| code::parse(&a.invite(false).unwrap().code.unwrap()).unwrap();
    let c = right(&a);
    let e = link::meet(&b, near(&a), link::How::Code((c + 1) % 1_000_000)).await.unwrap_err();
    assert!(e.contains("did not match"), "{e}");
    assert!(link::meet(&b, near(&a), link::How::Code(c)).await.is_err(), "the code was still good after a wrong try");
    let c = right(&a);
    link::meet(&b, near(&a), link::How::Code(c)).await.unwrap();
    let d = pc("d").await;
    assert!(link::meet(&d, near(&a), link::How::Code(c)).await.is_err(), "a code worked twice");
    // Guessing does not go on forever.
    for _ in 0..5 { let Some(c) = a.invite(false).unwrap().code else { break }; let _ = link::meet(&d, near(&a), link::How::Code((code::parse(&c).unwrap() + 1) % 1_000_000)).await; }
    assert!(a.invite(false).unwrap().code.is_none());
    assert_eq!(d.view().peers.len(), 0);
}

#[tokio::test(flavor = "multi_thread")]
async fn strangers_get_nothing() {
    let (a, b) = (pc("a").await, pc("b").await);
    b.remember(&a.ident.fp, "a", Some(near(&a)[0]));
    b.look();
    until("told to go away", 10, || b.view().peers.is_empty()).await;
    assert!(link::meet(&b, near(&a), link::How::Link(vec![7; 16])).await.is_err() && link::meet(&b, near(&a), link::How::Code(1)).await.is_err());
    assert!(a.greet(&hex(&[7; 16]), "x", true, 2).is_none() && a.greet("", "x", true, 2).is_none());
    assert!(a.view().peers.is_empty());
}

#[tokio::test(flavor = "multi_thread")]
async fn a_link_connects_too() {
    let (a, b) = (pc("a").await, pc("b").await);
    let Ok(t) = a.invite(false) else { return };
    assert!(t.url.starts_with(PAGE) && t.qr.len() == t.qr[0].len());
    b.enter(&t.url, None).await.unwrap();
    until("both online", 10, || online(&a) == 1 && online(&b) == 1).await;
    assert!(a.enter(&t.url, None).await.unwrap_err().contains("this computer"));
    assert!(b.enter("https://www.isleapp.site/s/#abcd", None).await.is_err() && b.enter("12345", None).await.is_err());
}

#[tokio::test(flavor = "multi_thread")]
async fn it_goes_on_after_the_line_breaks() {
    let (a, b) = (pc("a").await, pc("b").await);
    pair(&a, &b).await;
    let big = noise(300_000_000, 9);
    let f = put(&a.dir.join("out"), "big.bin", &big);
    a.send(&b.ident.fp.clone(), vec![f]).await.unwrap();
    for cut in [0.1, 0.4, 0.7] {
        until("under way", 20, || b.view().transfers.iter().any(|t| t.done as f64 > t.total as f64 * cut || t.state == "done")).await;
        // The cable is pulled: both ends notice, and nothing more comes over the old connections.
        let (x, y) = (a.turn(&b.ident.fp), b.turn(&a.ident.fp));
        a.leave(&b.ident.fp, x); b.leave(&a.ident.fp, y);
    }
    until("arrived", 40, || state(&a) == ["done"] && state(&b) == ["done"]).await;
    assert!(std::fs::read(b.dir.join("got/big.bin")).unwrap() == big);
    assert_eq!(hidden(&b), 0);
}

#[tokio::test(flavor = "multi_thread")]
async fn stopping_and_declining() {
    let (a, b) = (pc("a").await, pc("b").await);
    pair(&a, &b).await;
    b.set_ask(true);
    let f = put(&a.dir.join("out"), "x.bin", &noise(3_000_000, 4));
    a.send(&b.ident.fp.clone(), vec![f.clone()]).await.unwrap();
    until("asked", 10, || state(&b) == ["ask"]).await;
    b.answer(&b.view().transfers[0].id, false);
    until("declined", 10, || state(&a) == ["failed"] && state(&b) == ["failed"]).await;
    assert_eq!(a.view().transfers[0].why, "Declined.");
    a.clear(); b.clear();
    a.send(&b.ident.fp.clone(), vec![f.clone()]).await.unwrap();
    until("asked", 10, || state(&b) == ["ask"]).await;
    b.answer(&b.view().transfers[0].id, true);
    until("arrived", 10, || state(&a) == ["done"] && state(&b) == ["done"]).await;
    a.clear(); b.clear();
    a.send(&b.ident.fp.clone(), vec![f]).await.unwrap();
    until("asked", 10, || state(&b) == ["ask"]).await;
    a.stop(&a.view().transfers[0].id);
    until("stopped", 10, || state(&a) == ["stopped"] && state(&b) == ["stopped"]).await;
    assert_eq!(hidden(&b), 0);
    a.forget(&b.ident.fp.clone());
    until("gone on both sides", 10, || a.view().peers.is_empty() && online(&b) == 0).await;
}

/// The oldest phone there is: plain requests over TLS, as a browser would send them.
#[allow(deprecated)]
async fn ask(port: u16, method: &str, path: &str, key: &str, body: &[u8], extra: &str) -> (u16, Vec<u8>) {
    let mut roots = rustls::ClientConfig::builder_with_provider(Arc::new(rustls::crypto::ring::default_provider())).with_safe_default_protocol_versions().unwrap().dangerous().with_custom_certificate_verifier(Arc::new(Any)).with_no_client_auth();
    roots.alpn_protocols = vec![b"http/1.1".to_vec()];
    let s = tokio::net::TcpStream::connect(("127.0.0.1", port)).await.unwrap();
    let mut t = tokio_rustls::TlsConnector::from(Arc::new(roots)).connect("isle.local".try_into().unwrap(), s).await.unwrap();
    t.write_all(format!("{method} {path} HTTP/1.1\r\nHost: x\r\nX-Isle: {key}\r\n{extra}Content-Length: {}\r\n\r\n", body.len()).as_bytes()).await.unwrap();
    t.write_all(body).await.unwrap(); t.flush().await.unwrap();
    let mut got = vec![]; let mut b = [0u8; 65536];
    loop {
        let head = got.windows(4).position(|w| w == b"\r\n\r\n");
        if let Some(h) = head {
            let text = String::from_utf8_lossy(&got[..h]).to_ascii_lowercase();
            let code = text.split(' ').nth(1).unwrap().parse().unwrap();
            let len = text.split("content-length: ").nth(1).map(|x| x.split("\r\n").next().unwrap().parse::<usize>().unwrap());
            if let Some(len) = len { if got.len() >= h + 4 + len || method == "HEAD" { return (code, got[h + 4..].to_vec()); } }
        }
        let n = tokio::time::timeout(Duration::from_secs(10), t.read(&mut b)).await.expect("an answer").unwrap_or(0);
        if n == 0 { return (0, got); }
        got.extend(&b[..n]);
    }
}
#[derive(Debug)] struct Any;
impl rustls::client::danger::ServerCertVerifier for Any {
    fn verify_server_cert(&self, _: &rustls::pki_types::CertificateDer<'_>, _: &[rustls::pki_types::CertificateDer<'_>], _: &rustls::pki_types::ServerName<'_>, _: &[u8], _: rustls::pki_types::UnixTime) -> Result<rustls::client::danger::ServerCertVerified, rustls::Error> { Ok(rustls::client::danger::ServerCertVerified::assertion()) }
    fn verify_tls12_signature(&self, _: &[u8], _: &rustls::pki_types::CertificateDer<'_>, _: &rustls::DigitallySignedStruct) -> Result<rustls::client::danger::HandshakeSignatureValid, rustls::Error> { Ok(rustls::client::danger::HandshakeSignatureValid::assertion()) }
    fn verify_tls13_signature(&self, _: &[u8], _: &rustls::pki_types::CertificateDer<'_>, _: &rustls::DigitallySignedStruct) -> Result<rustls::client::danger::HandshakeSignatureValid, rustls::Error> { Ok(rustls::client::danger::HandshakeSignatureValid::assertion()) }
    #[allow(deprecated)]
    fn supported_verify_schemes(&self) -> Vec<rustls::SignatureScheme> { rustls::crypto::ring::default_provider().signature_verification_algorithms.supported_schemes() }
}

#[tokio::test(flavor = "multi_thread")]
async fn a_phone_on_the_plain_page_sends_and_gets() {
    let a = pc("a").await;
    let Ok(t) = a.invite(true) else { return };
    let secret = hex(&unbase64(t.url.split_once('#').unwrap().1).unwrap()[3..19]);
    assert!(ask(a.port, "GET", "/", "", b"", "").await.1.starts_with(b"<!doctype html>"));
    assert_eq!(ask(a.port, "POST", "/api/hello", "", br#"{"t":"hello","name":"iPhone","key":"00112233445566778899aabbccddeeff"}"#, "").await.0, 401);
    let (_, w) = ask(a.port, "POST", "/api/hello", "", format!(r#"{{"t":"hello","name":"iPhone","key":"{secret}"}}"#).as_bytes(), "").await;
    let k = serde_json::from_slice::<serde_json::Value>(&w).unwrap()["token"].as_str().unwrap().to_string();
    assert_eq!(ask(a.port, "GET", "/api/events", "nope", b"", "").await.0, 401);
    let port = a.port; let k2 = k.clone();
    let page = tokio::spawn(async move { ask(port, "GET", "/api/events", &k2, b"", "").await });
    until("the phone is there", 10, || online(&a) == 1).await;
    // Up: two files, one of them in two pieces, sent out of order.
    let film = noise(batch::PIECE as usize + 9, 3);
    let id = "00000000000000aa";
    let offer = serde_json::to_vec(&Msg::Offer { id: id.into(), files: vec![Item { n: "film.mov".into(), s: film.len() as u64, m: 0 }, Item { n: "../../evil".into(), s: 3, m: 0 }] }).unwrap();
    ask(a.port, "POST", "/api/say", &k, &offer, "").await;
    until("taken", 10, || a.incoming(&a.view().peers[0].id, id).is_some()).await;
    let (p, q) = film.split_at(batch::PIECE as usize);
    assert_eq!(ask(a.port, "PUT", &format!("/api/piece/{id}/9"), &k, b"zzz", "").await.0, 400);
    a.clear();
    let id = "00000000000000ab";
    ask(a.port, "POST", "/api/say", &k, &String::from_utf8(offer).unwrap().replace("00aa", "00ab").into_bytes(), "").await;
    until("taken again", 10, || a.incoming(&a.view().peers[0].id, id).is_some()).await;
    for (n, d) in [(2, &b"abc"[..]), (1, q), (0, p)] { assert_eq!(ask(a.port, "PUT", &format!("/api/piece/{id}/{n}"), &k, d, "").await.0, 200); }
    until("arrived", 10, || state(&a) == ["done"]).await;
    assert!(std::fs::read(a.dir.join("got/film.mov")).unwrap() == film && std::fs::read(a.dir.join("got/evil")).unwrap() == b"abc");
    // Down: whole, then a part of it, as a browser does when it picks up again.
    a.clear();
    let f = put(&a.dir.join("out"), "Ünï.bin", &film);
    let phone = a.view().peers[0].id.clone();
    a.send(&phone, vec![f]).await.unwrap();
    let id = a.view().transfers[0].id.rsplit('-').next().unwrap().to_string();
    ask(a.port, "POST", "/api/say", &k, &serde_json::to_vec(&Msg::Take { id: id.clone(), have: String::new() }).unwrap(), "").await;
    let (c, part) = ask(a.port, "GET", &format!("/api/file/{id}/0?k={k}"), "", b"", "Range: bytes=5-104\r\n").await;
    assert_eq!((c, part.len()), (206, 100), "{}", String::from_utf8_lossy(&part)); assert!(part == film[5..105]);
    let (c, all) = ask(a.port, "GET", &format!("/api/file/{id}/0?k={k}"), "", b"", "").await;
    assert!(c == 200 && all == film);
    until("delivered", 10, || state(&a) == ["done"]).await;
    a.forget(&phone);
    assert_eq!(ask(a.port, "GET", "/api/events", &k, b"", "").await.0, 401);
    let _ = page.await;
}

/// How fast two of them are on one machine. `cargo test --release share::tests::speed -- --ignored --nocapture`
#[tokio::test(flavor = "multi_thread")]
#[ignore]
async fn speed() {
    let (a, b) = (pc("a").await, pc("b").await);
    pair(&a, &b).await;
    let mb = std::env::var("SHARE_MB").ok().and_then(|s| s.parse().ok()).unwrap_or(1000usize); let one = noise(100 << 20, 5);
    let p = a.dir.join("out"); std::fs::create_dir_all(&p).unwrap();
    { use std::io::Write; let mut f = std::fs::File::create(p.join("big")).unwrap(); for _ in 0..mb / 100 { f.write_all(&one).unwrap(); } }
    for i in 0..5000 { put(&p, &format!("many/{}/{i}", i % 50), &one[i..i + 4000]); }
    for (what, path, n) in [("one big file", "big", mb as f64 * 1.048576), ("5000 small files", "many", 20.0)] {
        let t = Instant::now(); a.clear(); b.clear();
        a.send(&b.ident.fp.clone(), vec![p.join(path).to_string_lossy().into()]).await.unwrap();
        until("done", 60, || state(&a) == ["done"]).await;
        println!("{what}: {:.2} s, {:.0} MB/s", t.elapsed().as_secs_f64(), n / t.elapsed().as_secs_f64());
    }
}

/// A computer to point real browsers at, told what to do line by line: `send <file>`, `text <words>`, `forget`, `invite`, `quit`.
/// LIVE_DIR is its memory, so closing and starting it again is what closing and starting Isle is.
#[tokio::test(flavor = "multi_thread")]
#[ignore]
async fn live() {
    let Ok(dir) = std::env::var("LIVE_DIR").map(PathBuf::from) else { return };
    let a = Share::start_as(Some(std::env::var("LIVE_NAME").unwrap_or("Studio Mac".into())), std::env::var("SHARE_FIND").is_ok(), dir.join("data"), dir.join("got"), Arc::new(|_| {}), Arc::new(|_| {})).await.unwrap();
    println!("port {}", a.port);
    let (tx, mut lines) = mpsc::unbounded_channel::<String>(); let mut last = String::new();
    std::thread::spawn(move || for l in std::io::stdin().lines() { let Ok(l) = l else { return }; if tx.send(l).is_err() { return; } });
    loop {
        if let Ok(l) = tokio::time::timeout(Duration::from_millis(60), lines.recv()).await {
            let Some(l) = l else { return };
            let (what, x) = l.split_once(' ').unwrap_or((&l, ""));
            let who = a.view().peers.first().map(|p| p.id.clone()).unwrap_or_default();
            match what {
                "invite" => println!("url {}", a.invite(x == "own").unwrap().url), "close" => a.close(),
                "send" => println!("sent {:?}", a.send(&who, x.split(',').map(String::from).collect()).await), "text" => println!("said {:?}", a.text(&who, x)),
                "forget" => a.forget(&who), "stop" => { let id = a.view().transfers[0].id.clone(); a.stop(&id) } "clear" => a.clear(), _ => return,
            }
        }
        let v = a.view();
        let now = serde_json::to_string(&serde_json::json!({ "peers": v.peers.iter().map(|p| (p.name.clone(), p.online, p.kept, p.hold, p.wakes)).collect::<Vec<_>>(), "moves": v.transfers.iter().map(|t| format!("{} {} {}{} {}/{} {:.0} MB/s {}", if t.incoming { "in" } else { "out" }, t.text.as_deref().unwrap_or(&t.title), t.state, if t.paused { "(paused)" } else { "" }, t.done, t.total, t.bps / 1e6, t.why)).collect::<Vec<_>>() })).unwrap();
        if now != last { println!("{now}"); last = now; }
    }
}

// ---- a phone that stays ----

/// Isle closed and opened again: the same folder, a new start.
async fn again(p: &Box_) -> Arc<Share> { Share::start_as(Some("a".into()), false, p.dir.join("data"), p.dir.join("got"), Arc::new(|_| {}), Arc::new(|_| {})).await.unwrap() }
fn scanned(p: &Arc<Share>) -> String { hex(&unbase64(p.invite(false).unwrap().url.split_once('#').unwrap().1).unwrap()[3..19]) }
/// A phone that is there; what the computer says to it comes out at the other end.
fn there(p: &Arc<Share>, id: &str) -> (u64, mpsc::UnboundedReceiver<Msg>) { let (tx, rx) = mpsc::unbounded_channel(); (p.arrive(id, tx, Carrier::Page).unwrap(), rx) }
async fn next(rx: &mut mpsc::UnboundedReceiver<Msg>) -> Msg { tokio::time::timeout(Duration::from_secs(5), rx.recv()).await.expect("a word").expect("still there") }

#[tokio::test(flavor = "multi_thread")]
async fn a_phone_stays_connected_and_gets_what_was_sent_while_it_was_away() {
    let a = pc("a").await;
    if a.invite(false).is_err() { return }
    let (id, token) = a.greet(&scanned(&a), "iPhone", true, 2).unwrap();
    let Msg::Welcome { hashes, host, id: who, .. } = a.welcome(&id, token.clone()) else { panic!() };
    assert!(hashes.len() > 30 && host.starts_with("isle-") && host.ends_with(".local") && who.len() == 16);
    // It is five hundred metres away.
    let f = put(&a.dir.join("out"), "x.txt", b"hello"); let gone = put(&a.dir.join("out"), "gone.txt", b"?");
    a.text(&id, "https://example.com\nlook").unwrap(); a.send(&id, vec![f]).await.unwrap(); a.send(&id, vec![gone.clone()]).await.unwrap();
    assert_eq!(state(&a), ["wait", "wait", "wait"]);
    // Isle is closed and opened, and one of the files has gone.
    std::fs::remove_file(gone).unwrap();
    let b = again(&a).await;
    until("looked through again", 10, || { let mut s = state(&b); s.sort(); s == ["failed", "wait", "wait"] }).await;
    let v = b.view(); assert!(v.peers.len() == 1 && v.peers[0].kept && !v.peers[0].online && v.peers[0].name == "iPhone");
    let t = v.transfers.iter().find(|t| t.text.is_some()).unwrap(); assert_eq!(t.title, "https://example.com");
    // Days later it comes back with nothing but its token.
    assert_eq!(b.greet(&token, "iPhone", true, 2).unwrap().0, id);
    let (turn, mut rx) = there(&b, &id);
    let Msg::Open { ids } = next(&mut rx).await else { panic!() }; assert_eq!(ids.len(), 2);
    let Msg::Text { id: m, text, .. } = next(&mut rx).await else { panic!() }; assert_eq!(text, "https://example.com\nlook");
    let Msg::Offer { id: o, files } = next(&mut rx).await else { panic!() }; assert_eq!((files[0].n.as_str(), files[0].s), ("x.txt", 5));
    // It went away before it could say that they arrived: both come again, and only then are they over.
    b.leave(&id, turn);
    let (_, mut rx) = there(&b, &id);
    assert!(matches!(next(&mut rx).await, Msg::Open { ids } if ids.len() == 2) && matches!(next(&mut rx).await, Msg::Text { .. }) && matches!(next(&mut rx).await, Msg::Offer { .. }));
    b.hear(&id, Msg::Got { id: m }); b.hear(&id, Msg::Done { id: o });
    let c = again(&a).await;
    assert_eq!(state(&c), ["done", "done"], "what arrived is remembered, and not sent twice");
    let (_, mut rx) = there(&c, &id); assert!(matches!(next(&mut rx).await, Msg::Open { ids } if ids.is_empty()));
    // Nothing that opens the door is on the disk.
    for f in ["devices.json", "queue.json"] { assert!(!std::fs::read_to_string(a.dir.join("data").join(f)).unwrap().contains(&token), "{f}"); }
}

#[tokio::test(flavor = "multi_thread")]
async fn either_side_can_end_it_for_good() {
    let a = pc("a").await;
    if a.invite(false).is_err() { return }
    let s = scanned(&a);
    let (one, k1) = a.greet(&s, "Pixel", true, 2).unwrap(); let (two, k2) = a.greet(&s, "Pixel", true, 2).unwrap(); let (visit, k3) = a.greet(&s, "Pixel", false, 0).unwrap();
    assert_eq!(a.view().peers.iter().map(|p| p.name.clone()).collect::<HashSet<_>>().len(), 3, "two of the same name can be told apart");
    a.close();
    // The computer, while the phone is not there to hear it.
    a.text(&one, "hi").unwrap(); a.forget(&one);
    assert!(a.greet(&k1, "Pixel", true, 2).is_none() || !a.secrets().is_empty());
    assert!(a.by_token(&k1).is_none() && a.by_token(&k2).is_some());
    // The phone.
    let (_, mut rx) = there(&a, &two); let _ = next(&mut rx).await;
    a.hear(&two, Msg::Forget);
    assert!(a.by_token(&k2).is_none());
    // One that only came to visit is not kept.
    assert!(a.by_token(&k3).as_deref() == Some(visit.as_str()));
    let b = again(&a).await; assert!(b.view().peers.is_empty() && b.by_token(&k3).is_none() && b.st().waiting.is_empty());
    assert!(wanted(&a.dir.join("data")) == false);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_phone_can_pause_and_another_window_takes_over() {
    let a = pc("a").await;
    if a.invite(false).is_err() { return }
    let (id, _) = a.greet(&scanned(&a), "iPhone", true, 2).unwrap();
    let (_, mut rx) = there(&a, &id); let _ = next(&mut rx).await;
    a.send(&id, vec![put(&a.dir.join("out"), "big", &noise(9_000_000, 3))]).await.unwrap();
    let Msg::Offer { id: o, .. } = next(&mut rx).await else { panic!() };
    a.hear(&id, Msg::Take { id: o.clone(), have: String::new() }); assert_eq!(state(&a), ["active"]);
    let out = a.outgoing(&id, &o).unwrap(); let round = out.round.load(Ordering::Relaxed);
    a.hear(&id, Msg::Pause { id: o.clone() });
    assert!(state(&a) == ["wait"] && a.view().transfers[0].paused && out.round.load(Ordering::Relaxed) != round, "whoever carried it stops");
    a.hear(&id, Msg::Take { id: o, have: "01".into() }); assert!(state(&a) == ["active"] && !a.view().transfers[0].paused);
    a.hear(&id, Msg::Hold { on: true }); assert!(a.view().peers[0].hold);
    // Opened a second time: the first window is told, and what it does afterwards no longer counts.
    let (turn, mut rx2) = there(&a, &id);
    assert!(matches!(next(&mut rx).await, Msg::Moved)); assert!(a.here(&id, turn));
    // Words from the phone arrive once, however often they are said.
    for _ in 0..2 { a.hear(&id, Msg::Text { id: "00000000000000cc".into(), text: "milk".into(), at: 0 }); }
    assert_eq!(a.view().transfers.iter().filter(|t| t.incoming && t.text.as_deref() == Some("milk") && t.state == "done").count(), 1);
    let mut got = 0; while let Ok(m) = rx2.try_recv() { if matches!(m, Msg::Got { .. }) { got += 1; } } assert_eq!(got, 2);
}

#[tokio::test(flavor = "multi_thread")]
async fn computers_send_words_and_wait_for_each_other_too() {
    let (a, b) = (pc("a").await, pc("b").await);
    pair(&a, &b).await;
    a.text(&b.ident.fp, "over there").unwrap();
    until("arrived", 10, || state(&a) == ["done"] && state(&b) == ["done"]).await;
    assert_eq!(b.view().transfers[0].text.as_deref(), Some("over there"));
    assert!(a.text(&b.ident.fp, "  ").is_err() && a.text("nobody", "x").is_err() && a.text(&b.ident.fp, &"x".repeat(MAX_TEXT + 1)).is_err());
}

// ---- waking a phone whose page is closed ----

fn a_phones_keys() -> (ring::agreement::EphemeralPrivateKey, push::Wake) {
    use ring::signature::KeyPair;
    let rng = ring::rand::SystemRandom::new();
    let mine = ring::agreement::EphemeralPrivateKey::generate(&ring::agreement::ECDH_P256, &rng).unwrap();
    let doc = ring::signature::EcdsaKeyPair::generate_pkcs8(&ring::signature::ECDSA_P256_SHA256_FIXED_SIGNING, &rng).unwrap();
    let pair = ring::signature::EcdsaKeyPair::from_pkcs8(&ring::signature::ECDSA_P256_SHA256_FIXED_SIGNING, doc.as_ref(), &rng).unwrap();
    let w = push::Wake { to: "https://fcm.googleapis.com/fcm/send/abc:def".into(), key: base64(mine.compute_public_key().unwrap().as_ref()), auth: base64(&[7; 16]), sign: base64(&doc.as_ref()[36..68]), public: base64(pair.public_key().as_ref()) };
    (mine, w)
}
#[test]
fn what_wakes_a_phone_can_only_be_read_there() {
    let (mine, w) = a_phones_keys();
    assert!(w.valid());
    let sealed = push::seal(&unbase64(&w.key).unwrap(), &[7; 16], b"Dinner at 8?").unwrap();
    assert!(!sealed.windows(6).any(|x| x == b"Dinner"));
    let (salt, ours, body) = (&sealed[..16], &sealed[21..86], &sealed[86..]);
    let (key, nonce) = ring::agreement::agree_ephemeral(mine, &ring::agreement::UnparsedPublicKey::new(&ring::agreement::ECDH_P256, ours), |s| push::keys(s, &[7; 16], &unbase64(&w.key).unwrap(), ours, salt)).unwrap();
    let mut d = body.to_vec();
    let open = ring::aead::LessSafeKey::new(ring::aead::UnboundKey::new(&ring::aead::AES_128_GCM, &key).unwrap());
    assert_eq!(open.open_in_place(ring::aead::Nonce::assume_unique_for_key(nonce), ring::aead::Aad::empty(), &mut d).unwrap(), b"Dinner at 8?\x02");
}
#[test]
fn only_a_notification_service_is_called() {
    let (_, w) = a_phones_keys();
    for to in ["http://fcm.googleapis.com/x", "https://fcm.googleapis.com.evil.example/x", "https://192.168.1.1/x", "https://evil.example/.push.apple.com/", "https://me@fcm.googleapis.com/x", "https://evil.example#.google.com/x", "https://googleapis.com/x", "https://fcm.googleapis.com:8443/x", "https://fcm.googleapis.com/a b", ""] { assert!(!push::Wake { to: to.into(), ..w.clone() }.valid(), "{to}"); }
    for to in ["https://web.push.apple.com/QH", "https://updates.push.services.mozilla.com/wpush/v2/g"] { assert!(push::Wake { to: to.into(), ..w.clone() }.valid(), "{to}"); }
    assert!(!push::Wake { public: base64(&[4; 65]), ..w.clone() }.valid());
}
#[tokio::test(flavor = "multi_thread")]
async fn a_phone_is_woken_for_what_waits_and_then_left_alone() {
    let a = pc("a").await;
    if a.invite(false).is_err() { return }
    let (id, token) = a.greet(&scanned(&a), "Pixel", true, 2).unwrap();
    let w = a_phones_keys().1;
    a.hear(&id, Msg::Wake { at: Some(push::Wake { to: "https://evil.example/x".into(), ..w.clone() }) }); assert!(!a.view().peers[0].wakes);
    a.hear(&id, Msg::Wake { at: Some(w.clone()) }); assert!(a.view().peers[0].wakes);
    assert!(again(&a).await.view().peers[0].wakes);
    let batch = a.wait(&id, vec![], Some("hi".into())).unwrap();
    { let mut s = a.st(); a.row(&mut s, false, &id, &batch, &[], 0, "wait", Some("hi")); }
    let said = |b: &str, q: bool| a.call(&id, b, q).map(|x| serde_json::from_str::<serde_json::Value>(&x.1).unwrap());
    let m = said(&batch, false).unwrap(); assert_eq!((m["text"].as_str(), m["pc"].as_str()), (Some("hi"), Some(&a.ident.fp[..16])));
    // Too long to go along: only its first line, and the phone fetches the rest.
    let long = format!("First line\n{}", "x".repeat(9000)); let l = a.wait(&id, vec![], Some(long.clone())).unwrap();
    { let mut s = a.st(); a.row(&mut s, false, &id, &l, &[], 0, "wait", Some(&long)); }
    let m = said(&l, false).unwrap(); assert!(m["text"].is_null() && m["title"] == "First line" && m.to_string().len() < push::MAX);
    // Files: once, and again only when more of them arrived, or now and then without a sound.
    let f = a.wait(&id, vec!["x".into()], None).unwrap();
    { let mut s = a.st(); a.row(&mut s, false, &id, &f, &[Item { n: "film.mov".into(), s: 9, m: 0 }], 9, "wait", None); }
    let m = said(&f, false).unwrap(); assert_eq!((m["title"].as_str(), m["total"].as_u64(), m["quiet"].as_bool()), (Some("film.mov"), Some(9), Some(false)));
    assert!(said(&f, false).is_none()); assert_eq!(said(&f, true).unwrap()["quiet"], true);
    // Receiving is paused: words still go, files do not.
    a.hear(&id, Msg::Hold { on: true }); assert!(said(&f, true).is_none() && said(&batch, false).is_some());
    // It is here, and has it.
    a.hear(&id, Msg::Got { id: batch.clone() }); assert!(said(&batch, false).is_none());
    a.hear(&id, Msg::Wake { at: None }); assert!(!a.view().peers[0].wakes); let _ = token;
}
