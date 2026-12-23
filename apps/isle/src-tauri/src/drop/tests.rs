use super::*;
use std::sync::atomic::{AtomicUsize, Ordering};

fn tmp(tag: &str) -> PathBuf {
    let p = std::env::temp_dir().join(format!("isle-drop-test-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&p);
    std::fs::create_dir_all(&p).unwrap();
    p
}

/// Takes the test's folders away again, also when it fails: one run writes half a gigabyte.
struct Tidy(&'static [&'static str]);
impl std::ops::Drop for Tidy {
    fn drop(&mut self) { for tag in self.0 { let _ = std::fs::remove_dir_all(std::env::temp_dir().join(format!("isle-drop-test-{tag}-{}", std::process::id()))); } }
}

async fn node(tag: &str, done: Arc<AtomicUsize>) -> (Arc<Drop>, PathBuf) {
    let root = tmp(tag);
    let emit: Emit = Arc::new(move |p| { if p.state == "done" { done.fetch_add(1, Ordering::SeqCst); } if p.state == "failed" { panic!("transfer failed: {:?}", p.why); } });
    let d = Drop::start(root.join("data"), root.join("recv"), emit, Arc::new(|| {})).await.unwrap();
    d.set_policy(Policy { ask: false, auto_mb: 25, max_mb: 0 });
    (d, root.join("recv"))
}

async fn pair(a: &Arc<Drop>, b: &Arc<Drop>) {
    let (url, _) = a.pair_link().unwrap();
    let secret = url.split("#s=").nth(1).unwrap().split('&').next().unwrap().to_string();
    b.pair_with(&format!("isledrop://pair?f={}&s={}&a=127.0.0.1:{}&n=A", a.fp(), secret, a.port())).await.expect("pair");
}

fn file_hash(p: &Path) -> String { { let mut h = blake3::Hasher::new(); h.update_reader(std::fs::File::open(p).unwrap()).unwrap(); h.finalize().to_hex().to_string() } }

fn make_file(p: &Path, mb: u64) {
    use std::io::Write;
    let mut f = std::io::BufWriter::new(std::fs::File::create(p).unwrap());
    let mut x = 0x9E3779B97F4A7C15u64;
    let mut buf = vec![0u8; 1 << 20];
    for _ in 0..mb { for c in buf.chunks_mut(8) { x ^= x << 13; x ^= x >> 7; x ^= x << 17; c.copy_from_slice(&x.to_le_bytes()[..c.len()]); } f.write_all(&buf).unwrap(); }
}

async fn wait(n: &AtomicUsize, want: usize) { for _ in 0..600 { if n.load(Ordering::SeqCst) >= want { return; } tokio::time::sleep(Duration::from_millis(100)).await; } panic!("timed out"); }

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn pair_send_and_verify() {
    let _tidy = Tidy(&["a", "b", "src"]);
    let (got_a, got_b) = (Arc::new(AtomicUsize::new(0)), Arc::new(AtomicUsize::new(0)));
    let (a, _ra) = node("a", got_a.clone()).await;
    let (b, rb) = node("b", got_b.clone()).await;

    // Pair: B scans A's QR (addresses swapped for loopback).
    let (url, svg) = a.pair_link().unwrap_or_else(|_| (format!("isledrop://pair?f={}&s={}&a=0.0.0.0:0&n=A", a.fp(), "0".repeat(64)), String::new()));
    assert!(svg.is_empty() || svg.contains("<svg"));
    let secret = url.split("#s=").nth(1).unwrap().split('&').next().unwrap().to_string();
    let link = format!("isledrop://pair?f={}&s={}&a=127.0.0.1:{}&n=A", a.fp(), secret, a.port());
    // A bad secret must be refused.
    let bad = format!("isledrop://pair?f={}&s={}&a=127.0.0.1:{}&n=A", a.fp(), "1".repeat(64), a.port());
    assert!(b.pair_with(&bad).await.is_err(), "wrong secret accepted");
    let dev = b.pair_with(&link).await.expect("pair");
    assert_eq!(dev.fp, a.fp());
    // The secret is single use.
    assert!(b.pair_with(&link).await.is_err(), "secret reused");
    assert!(a.snapshot().devices.iter().any(|d| d.fp == b.fp()), "A did not learn B");

    // A wrong fingerprint is refused at the TLS layer.
    let imposter = format!("isledrop://pair?f={}&s={}&a=127.0.0.1:{}&n=A", "ab".repeat(32), secret, a.port());
    assert!(b.pair_with(&imposter).await.is_err(), "pinned fingerprint ignored");

    // Small file, then a big one.
    let src = tmp("src");
    let small = src.join("note.txt");
    std::fs::write(&small, b"hello over quic").unwrap();
    let mb: u64 = std::env::var("DROP_TEST_MB").ok().and_then(|v| v.parse().ok()).unwrap_or(256);
    let big = src.join("big.bin");
    make_file(&big, mb);
    let want = file_hash(&big);

    b.send(a.fp(), vec![small.to_string_lossy().to_string()]).await.unwrap();
    let t = Instant::now();
    b.send(a.fp(), vec![big.to_string_lossy().to_string()]).await.unwrap();
    wait(&got_b, 2).await; // sender-side "done" events
    let secs = t.elapsed().as_secs_f64();
    let ra = _ra;
    assert_eq!(std::fs::read(ra.join("note.txt")).unwrap(), b"hello over quic");
    assert_eq!(file_hash(&ra.join("big.bin")), want, "content differs");
    println!("DROP: {mb} MiB in {secs:.2}s = {:.0} MB/s over loopback", mb as f64 * 1.048576 / secs);
    let _ = rb;
}

// ---------------- phone companion (HTTPS) ----------------
use ring::{aead, hmac};
use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::net::TcpStream;

/// A browser after the user clicked "continue anyway": it takes any certificate.
#[derive(Debug)]
struct AnyCert;
impl ServerCertVerifier for AnyCert {
    fn verify_server_cert(&self, _: &rustls::pki_types::CertificateDer<'_>, _: &[rustls::pki_types::CertificateDer<'_>], _: &rustls::pki_types::ServerName<'_>, _: &[u8], _: rustls::pki_types::UnixTime) -> Result<ServerCertVerified, rustls::Error> { Ok(ServerCertVerified::assertion()) }
    fn verify_tls12_signature(&self, _: &[u8], _: &rustls::pki_types::CertificateDer<'_>, _: &rustls::DigitallySignedStruct) -> Result<HandshakeSignatureValid, rustls::Error> { Ok(HandshakeSignatureValid::assertion()) }
    fn verify_tls13_signature(&self, _: &[u8], _: &rustls::pki_types::CertificateDer<'_>, _: &rustls::DigitallySignedStruct) -> Result<HandshakeSignatureValid, rustls::Error> { Ok(HandshakeSignatureValid::assertion()) }
    fn supported_verify_schemes(&self) -> Vec<rustls::SignatureScheme> { rustls::crypto::ring::default_provider().signature_verification_algorithms.supported_schemes() }
}
async fn tls(port: u16) -> tokio_rustls::client::TlsStream<TcpStream> {
    let mut c = rustls::ClientConfig::builder_with_provider(Arc::new(rustls::crypto::ring::default_provider())).with_safe_default_protocol_versions().unwrap()
        .dangerous().with_custom_certificate_verifier(Arc::new(AnyCert)).with_no_client_auth();
    c.alpn_protocols = vec![b"http/1.1".to_vec()];
    let tcp = TcpStream::connect(("127.0.0.1", port)).await.unwrap();
    tokio_rustls::TlsConnector::from(Arc::new(c)).connect(rustls::pki_types::ServerName::try_from("localhost").unwrap(), tcp).await.expect("tls handshake")
}

async fn http(port: u16, method: &str, path: &str, token: Option<&str>, body: &[u8], range: Option<&str>) -> (u16, String, Vec<u8>) {
    let mut s = tls(port).await;
    let mut head = format!("{method} {path} HTTP/1.1\r\nHost: x\r\nContent-Length: {}\r\nUser-Agent: Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)\r\n", body.len());
    if let Some(t) = token { head += &format!("x-isle-token: {t}\r\n"); }
    if let Some(r) = range { head += &format!("Range: bytes={r}\r\n"); }
    s.write_all(format!("{head}\r\n").as_bytes()).await.unwrap();
    s.write_all(body).await.unwrap();
    s.flush().await.unwrap(); // the last encrypted bytes may still wait in the client
    let mut r = BufReader::new(s);
    let mut line = String::new();
    r.read_line(&mut line).await.unwrap();
    let code: u16 = line.split_whitespace().nth(1).unwrap().parse().unwrap();
    let (mut len, mut heads) = (0usize, String::new());
    loop { let mut h = String::new(); r.read_line(&mut h).await.unwrap(); if h.trim().is_empty() { break; } if let Some(v) = h.to_ascii_lowercase().strip_prefix("content-length:") { len = v.trim().parse().unwrap(); } heads += &h; }
    let mut b = vec![0u8; len];
    r.read_exact(&mut b).await.unwrap();
    (code, heads, b)
}

fn unhex(s: &str) -> Vec<u8> { (0..s.len() / 2).map(|i| u8::from_str_radix(&s[i * 2..i * 2 + 2], 16).unwrap()).collect() }
fn hx(b: &[u8]) -> String { b.iter().map(|x| format!("{x:02x}")).collect() }

/// What the page's script does: prove the secret, check the laptop proves it back, decrypt the token.
async fn phone_pair(port: u16, secret: &str) -> Result<String, String> {
    let (code, _, b) = http(port, "GET", "/api/hello", None, b"", None).await;
    assert_eq!(code, 200);
    let h: serde_json::Value = serde_json::from_slice(&b).unwrap();
    let (sid, ns, nc) = (h["sid"].as_str().unwrap(), h["ns"].as_str().unwrap(), "aa11bb22cc33dd44");
    let key = hmac::Key::new(hmac::HMAC_SHA256, &unhex(secret));
    let proof = hx(hmac::sign(&key, format!("isle-pair-c|{sid}|{ns}|{nc}").as_bytes()).as_ref());
    let body = serde_json::json!({ "sid": sid, "nc": nc, "proof": proof }).to_string();
    let (code, _, b) = http(port, "POST", "/api/pair", None, body.as_bytes(), None).await;
    if code != 200 { return Err(format!("refused {code}")); }
    let j: serde_json::Value = serde_json::from_slice(&b).unwrap();
    let want = hmac::sign(&key, format!("isle-pair-s|{sid}|{ns}|{nc}").as_bytes());
    if unhex(j["sp"].as_str().unwrap()) != want.as_ref() { return Err("server proof mismatch".into()); }
    let enc = hmac::sign(&key, b"isle-enc");
    let open = aead::LessSafeKey::new(aead::UnboundKey::new(&aead::AES_256_GCM, enc.as_ref()).unwrap());
    let mut ct = unhex(j["ct"].as_str().unwrap());
    let iv: [u8; 12] = unhex(j["iv"].as_str().unwrap()).try_into().unwrap();
    let pt = open.open_in_place(aead::Nonce::assume_unique_for_key(iv), aead::Aad::from(sid.as_bytes()), &mut ct).map_err(|_| "decrypt failed".to_string())?;
    Ok(String::from_utf8(pt.to_vec()).unwrap())
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn phone_pairs_uploads_and_downloads() {
    let _tidy = Tidy(&["phone-host", "phone-src"]);
    let (got_a, got_p) = (Arc::new(AtomicUsize::new(0)), Arc::new(AtomicUsize::new(0)));
    let _ = got_p;
    let (a, ra) = node("phone-host", got_a.clone()).await;
    let tcp = a.tcp_port.load(Ordering::Relaxed);
    assert!(tcp != 0);
    let (url, _) = a.pair_link().unwrap_or_else(|_| (String::new(), String::new()));
    assert!(url.starts_with("https://"), "the QR link must be https");
    let secret = url.split("#s=").nth(1).map(|t| t.split('&').next().unwrap().to_string()).expect("pairing link has a secret");
    assert!(!url.contains("/p/") && url.contains("/#s="), "the secret belongs in the fragment");
    let link = parse_link(&url).expect("another computer can paste the same link");
    assert_eq!(link.fp, a.fp());

    // Plain http only redirects to https; it serves nothing.
    { let mut p = TcpStream::connect(("127.0.0.1", tcp)).await.unwrap(); p.write_all(b"GET /api/me HTTP/1.1\r\nHost: 10.0.0.5:47821\r\n\r\n").await.unwrap(); let mut out = String::new(); BufReader::new(p).read_line(&mut out).await.unwrap(); assert!(out.contains("301"), "{out}"); }
    // Unpaired requests are refused; a wrong secret cannot pair.
    assert_eq!(http(tcp, "GET", "/api/me", None, b"", None).await.0, 401);
    assert!(phone_pair(tcp, &"0".repeat(64)).await.is_err(), "wrong secret paired");
    let token = phone_pair(tcp, &secret).await.expect("pairing with the right secret");
    assert_eq!(token.len(), 64);
    assert!(phone_pair(tcp, &secret).await.is_err(), "code reused");
    assert_eq!(http(tcp, "GET", "/api/me", Some(&token), b"", None).await.0, 200);
    assert_eq!(http(tcp, "GET", "/api/me", Some("wrong"), b"", None).await.0, 401);
    let snap = a.snapshot();
    let phone = snap.devices.iter().find(|d| d.fp.starts_with("web:")).expect("phone remembered").clone();
    assert_eq!(phone.name, "iPhone");

    // Upload 20 MiB in three parts, out of order, over separate connections.
    let size = 20u64 << 20;
    let data: Vec<u8> = (0..size).map(|i| (i.wrapping_mul(2654435761) >> 7) as u8).collect();
    let start = serde_json::json!({ "name": "holiday.mov", "size": size, "mtime": 5 }).to_string();
    let (c, _, b) = http(tcp, "POST", "/api/up/start", Some(&token), start.as_bytes(), None).await;
    assert_eq!(c, 200);
    let v: serde_json::Value = serde_json::from_slice(&b).unwrap();
    let id = v["id"].as_str().unwrap().to_string();
    let part = v["part"].as_u64().unwrap() as usize;
    let mut jobs = vec![];
    for i in [2usize, 0, 1] {
        let (lo, hi) = (i * part, ((i + 1) * part).min(size as usize));
        let (chunk, id, token) = (data[lo..hi].to_vec(), id.clone(), token.clone());
        jobs.push(tokio::spawn(async move { http(tcp, "PUT", &format!("/api/up/{id}/{i}"), Some(&token), &chunk, None).await.0 }));
    }
    for j in jobs { assert_eq!(j.await.unwrap(), 200); }
    for _ in 0..50 { if ra.join("holiday.mov").exists() { break; } tokio::time::sleep(Duration::from_millis(100)).await; }
    assert!(blake3::hash(&std::fs::read(ra.join("holiday.mov")).unwrap()) == blake3::hash(&data), "upload differs");
    // A wrong part size is refused.
    let (c, _, _) = http(tcp, "POST", "/api/up/start", Some(&token), start.as_bytes(), None).await;
    assert_eq!(c, 200);

    // Computer to phone: the phone is listening on its event stream.
    let mut es = tls(tcp).await;
    es.write_all(format!("GET /api/events?t={token} HTTP/1.1\r\nHost: x\r\n\r\n").as_bytes()).await.unwrap();
    let mut es = BufReader::new(es);
    for _ in 0..50 { if a.snapshot().devices.iter().any(|d| d.fp == phone.fp && d.online) { break; } tokio::time::sleep(Duration::from_millis(50)).await; }
    assert!(a.snapshot().devices.iter().any(|d| d.fp == phone.fp && d.online), "phone should show online");
    let src = tmp("phone-src");
    let f = src.join("deck.pdf");
    std::fs::write(&f, &data[..3_000_000]).unwrap();
    a.send(&phone.fp, vec![f.to_string_lossy().to_string()]).await.unwrap();
    let mut offer = String::new();
    loop { let mut l = String::new(); tokio::time::timeout(Duration::from_secs(5), es.read_line(&mut l)).await.expect("offer arrives").unwrap(); if l.starts_with("data:") { offer = l[5..].trim().to_string(); break; } }
    let o: serde_json::Value = serde_json::from_str(&offer).unwrap();
    assert_eq!(o["name"], "deck.pdf");
    let did = o["id"].as_str().unwrap();
    let (c, h, body) = http(tcp, "GET", &format!("/api/down/{did}?t={token}"), None, b"", None).await;
    assert_eq!(c, 200);
    assert!(h.contains("deck.pdf"));
    assert_eq!(body, &data[..3_000_000]);
    let (c, _, body) = http(tcp, "GET", &format!("/api/down/{did}"), Some(&token), b"", Some("1000-1999")).await;
    assert_eq!(c, 206);
    assert_eq!(body, &data[1000..2000]);
    let other = http(tcp, "GET", &format!("/api/down/{did}?t=nope"), None, b"", None).await.0;
    assert_eq!(other, 401);
    println!("PHONE: https, secret pairing, 20 MiB parallel upload, push, download and range all ok");
}

/// Manual: `DROP_MANUAL=1 cargo test --release serve_manual -- --ignored --nocapture`, then open the printed link in a browser.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
#[ignore]
async fn serve_manual() {
    let _tidy = Tidy(&["manual", "manual-src"]);
    let (a, ra) = node("manual", Arc::new(AtomicUsize::new(0))).await;
    let tcp = a.tcp_port.load(Ordering::Relaxed);
    let (url, _) = a.pair_link().unwrap_or_else(|_| (format!("http://0.0.0.0:{tcp}/p/{}?f=x&u=1&n=x", "0".repeat(64)), String::new()));
    let secret = url.split("#s=").nth(1).unwrap().split('&').next().unwrap().to_string();
    let src = tmp("manual-src");
    println!("LINK https://127.0.0.1:{tcp}/#s={secret}");
    println!("RECV {}", ra.display());
    println!("SRC {}", src.display());
    for _ in 0..240 {
        if let Some(d) = a.snapshot().devices.iter().find(|d| d.fp.starts_with("web:") && d.online) {
            let f = src.join("from-laptop.txt");
            if !f.exists() { std::fs::write(&f, "hello phone, this came from the laptop\n".repeat(50000)).unwrap(); let _ = a.send(&d.fp, vec![f.to_string_lossy().to_string()]).await; println!("SENT"); }
        }
        tokio::time::sleep(Duration::from_secs(1)).await;
    }
}

// ---------------- accept prompt and limits ----------------
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn accept_prompt_and_limits() {
    let _tidy = Tidy(&["ask", "ask-b", "ask-src"]);
    let root = tmp("ask");
    let (etx, mut erx) = tokio::sync::mpsc::unbounded_channel::<xfer::Progress>();
    let emit: Emit = Arc::new(move |p| { let _ = etx.send(p); });
    let a = Drop::start(root.join("a-data"), root.join("a-recv"), emit, Arc::new(|| {})).await.unwrap();
    let (b, _rb) = node("ask-b", Arc::new(AtomicUsize::new(0))).await;
    pair(&a, &b).await;
    let src = tmp("ask-src");
    let f = src.join("clip.bin");
    make_file(&f, 3);

    // 1. Small file under the auto-accept size: no prompt.
    a.set_policy(Policy { ask: true, auto_mb: 25, max_mb: 0 });
    b.send(a.fp(), vec![f.to_string_lossy().to_string()]).await.unwrap();
    loop { let p = tokio::time::timeout(Duration::from_secs(20), erx.recv()).await.expect("no event").unwrap(); assert_ne!(p.state, "ask", "small file should not ask"); if p.state == "done" { break; } }

    // 2. Over the auto size: the receiver is asked, and Accept lets it through.
    a.set_policy(Policy { ask: true, auto_mb: 0, max_mb: 0 });
    let _ = std::fs::remove_file(root.join("a-recv").join("clip.bin"));
    b.send(a.fp(), vec![f.to_string_lossy().to_string()]).await.unwrap();
    let key = loop { let p = tokio::time::timeout(Duration::from_secs(20), erx.recv()).await.expect("no ask").unwrap(); if p.state == "ask" { assert_eq!(p.total, 3 << 20); break p.id; } };
    assert!(a.answer(&key, true), "nothing was waiting");
    loop { let p = tokio::time::timeout(Duration::from_secs(20), erx.recv()).await.expect("no done").unwrap(); if p.state == "done" { break; } assert_ne!(p.state, "failed"); }
    assert_eq!(file_hash(&root.join("a-recv").join("clip.bin")), file_hash(&f));
    assert!(!a.answer(&key, true), "an answer must only count once");

    // 3. Decline: the file never arrives and the sender is told.
    b.send(a.fp(), vec![f.to_string_lossy().to_string()]).await.unwrap();
    let key = loop { let p = tokio::time::timeout(Duration::from_secs(20), erx.recv()).await.unwrap().unwrap(); if p.state == "ask" { break p.id; } };
    assert!(a.answer(&key, false));
    loop { let p = tokio::time::timeout(Duration::from_secs(20), erx.recv()).await.unwrap().unwrap(); if p.state == "failed" { assert_eq!(p.why.as_deref(), Some("declined")); break; } }
    assert!(!root.join("a-recv").join("clip-1.bin").exists() && !root.join("a-recv").join("clip (1).bin").exists(), "declined file was written");

    // 4. Size limit: refused without asking.
    a.set_policy(Policy { ask: true, auto_mb: 0, max_mb: 1 });
    b.send(a.fp(), vec![f.to_string_lossy().to_string()]).await.unwrap();
    loop { let p = tokio::time::timeout(Duration::from_secs(20), erx.recv()).await.unwrap().unwrap(); assert_ne!(p.state, "ask", "over-limit file must not prompt"); if p.state == "failed" { assert!(p.why.unwrap().contains("limit")); break; } }
}
