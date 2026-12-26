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
    assert!(a.greet(&hex(&[7; 16]), "x").is_none() && a.greet("", "x").is_none());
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

/// A computer to point real browsers at. SHARE_SECS, SHARE_SEND (a file for every phone that comes), SHARE_OUT (where its links go).
#[tokio::test(flavor = "multi_thread")]
#[ignore]
async fn serve() {
    let env = |k: &str| std::env::var(k).ok();
    let a = pc(&env("SHARE_NAME").unwrap_or("Test Mac".into())).await;
    let t = (a.invite(false).unwrap(), a.invite(true).unwrap());
    std::fs::write(env("SHARE_OUT").unwrap(), format!("{}\n{}\n{}\n{}\n{}\n", t.0.url, t.1.url, a.port, a.dir.display(), t.0.code.unwrap_or_default())).unwrap();
    let end = Instant::now() + Duration::from_secs(env("SHARE_SECS").and_then(|s| s.parse().ok()).unwrap_or(30));
    let (mut sent, mut last) = (HashSet::new(), String::new());
    while Instant::now() < end {
        for p in a.view().peers.iter().filter(|p| p.online) { if sent.insert(p.id.clone()) { println!("here: {}", p.name); if let Some(f) = env("SHARE_SEND") { a.send(&p.id, f.split(',').map(String::from).collect()).await.unwrap(); } } }
        let now = a.view().transfers.iter().map(|t| format!("{} {} {} {}/{} {:.0} MB/s {} {:?}", if t.incoming { "in" } else { "out" }, t.title, t.state, t.done, t.total, t.bps / 1e6, t.why, t.paths)).collect::<Vec<_>>().join(" | ");
        if now != last { println!("{now}"); last = now; }
        tokio::time::sleep(Duration::from_millis(150)).await;
    }
    for t in a.view().transfers { for p in t.paths { let d = std::fs::read(&p).unwrap(); println!("got {} {} bytes, right: {}", p.rsplit('/').next().unwrap(), d.len(), d.iter().enumerate().all(|(i, b)| *b == ((i % 1_000_000) * 7) as u8)); } }
    if env("SHARE_KEEP").is_some() { std::mem::forget(a); }
}
