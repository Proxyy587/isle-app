//! Who a computer is, and the encryption of every connection. Each computer owns one self-signed certificate; its hash is its
//! identity. Nobody is trusted by name or address, only by that. Browsers get certificates of their own.
#![allow(deprecated)] // ring provider: Isle pins keys itself, so the default provider's notice does not apply
use ring::digest;
use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use rustls::crypto::{ring as provider, verify_tls12_signature, verify_tls13_signature, CryptoProvider, WebPkiSupportedAlgorithms};
use rustls::pki_types::{CertificateDer, PrivateKeyDer, PrivatePkcs8KeyDer, ServerName, UnixTime};
use rustls::server::danger::{ClientCertVerified, ClientCertVerifier};
use rustls::{DigitallySignedStruct, DistinguishedName, Error, SignatureScheme};
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

/// How two Isles recognise each other's connections on a port that also serves browsers.
pub const ALPN: &[u8] = b"isle-share/1";
const NAME: &str = "isle.share";

pub fn fingerprint(cert: &[u8]) -> String { blake3::hash(cert).to_hex().to_string() }
fn text<E: std::fmt::Display>(e: E) -> String { e.to_string() }

/// ring, with the lighter of the two AES ciphers first: just as safe here, and faster.
fn crypto() -> Arc<CryptoProvider> {
    let mut p = provider::default_provider();
    p.cipher_suites.sort_by_key(|s| s.suite() != rustls::CipherSuite::TLS13_AES_128_GCM_SHA256);
    Arc::new(p)
}
fn algs() -> WebPkiSupportedAlgorithms { provider::default_provider().signature_verification_algorithms }

/// A certificate and its key, as files hold them.
struct Pair { cert: Vec<u8>, key: Vec<u8> }
impl Pair {
    fn der(&self) -> (Vec<CertificateDer<'static>>, PrivateKeyDer<'static>) { (vec![CertificateDer::from(self.cert.clone())], PrivateKeyDer::Pkcs8(PrivatePkcs8KeyDer::from(self.key.clone()))) }
    fn load_or(dir: &Path, name: &str, make: impl FnOnce() -> Result<Pair, String>) -> Result<Pair, String> {
        std::fs::create_dir_all(dir).map_err(text)?;
        let (cp, kp) = (dir.join(format!("{name}.cert")), dir.join(format!("{name}.key")));
        if let (Ok(cert), Ok(key)) = (std::fs::read(&cp), std::fs::read(&kp)) { if !cert.is_empty() && !key.is_empty() { return Ok(Pair { cert, key }); } }
        let p = make()?;
        private(&kp, &p.key).map_err(text)?;
        std::fs::write(&cp, &p.cert).map_err(text)?;
        Ok(p)
    }
}
/// Writes a file only this user can read, from its first byte on.
fn private(p: &Path, data: &[u8]) -> std::io::Result<()> {
    use std::io::Write;
    let _ = std::fs::remove_file(p);
    let mut o = std::fs::OpenOptions::new();
    o.write(true).create_new(true);
    #[cfg(unix)]
    { use std::os::unix::fs::OpenOptionsExt; o.mode(0o600); }
    o.open(p)?.write_all(data)
}
/// Self-signed, valid from yesterday for `days`.
fn sign(alg: &'static rcgen::SignatureAlgorithm, names: Vec<String>, days: u64) -> Result<Pair, String> {
    let pair = rcgen::KeyPair::generate_for(alg).map_err(text)?;
    let mut p = rcgen::CertificateParams::new(names).map_err(text)?;
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default();
    p.not_before = rcgen::date_time_ymd(1970, 1, 1) + now.saturating_sub(Duration::from_secs(86_400));
    p.not_after = rcgen::date_time_ymd(1970, 1, 1) + now + Duration::from_secs((days - 1) * 86_400);
    p.distinguished_name.push(rcgen::DnType::CommonName, "Isle");
    let cert = p.self_signed(&pair).map_err(text)?;
    Ok(Pair { cert: cert.der().to_vec(), key: pair.serialize_der() })
}

pub struct Identity { pair: Pair, pub fp: String }
impl Identity {
    pub fn load_or_create(dir: &Path) -> Result<Identity, String> { let pair = Pair::load_or(dir, "identity", || sign(&rcgen::PKCS_ED25519, vec![NAME.into()], 36_500))?; Ok(Identity { fp: fingerprint(&pair.cert), pair }) }

    /// For computers that connect to this one. Any certificate may knock: which one it was decides what it may do.
    pub fn server(&self) -> Result<Arc<rustls::ServerConfig>, String> {
        let (c, k) = self.pair.der();
        let mut s = rustls::ServerConfig::builder_with_provider(crypto()).with_protocol_versions(&[&rustls::version::TLS13]).map_err(text)?
            .with_client_cert_verifier(Arc::new(Anyone(algs()))).with_single_cert(c, k).map_err(text)?;
        s.alpn_protocols = vec![ALPN.to_vec()];
        Ok(Arc::new(s))
    }
    /// For connecting to another computer: only the one with this fingerprint, or anyone when a code is about to prove who it is.
    pub fn client(&self, only: Option<String>) -> Result<Arc<rustls::ClientConfig>, String> {
        let (c, k) = self.pair.der();
        let mut s = rustls::ClientConfig::builder_with_provider(crypto()).with_protocol_versions(&[&rustls::version::TLS13]).map_err(text)?
            .dangerous().with_custom_certificate_verifier(Arc::new(Only(only, algs()))).with_client_auth_cert(c, k).map_err(text)?;
        s.alpn_protocols = vec![ALPN.to_vec()];
        Ok(Arc::new(s))
    }
}
pub fn name() -> ServerName<'static> { ServerName::try_from(NAME).unwrap() }

/// What a phone's browser connects to: known by its hash, which the QR carries. Browsers only accept that for certificates
/// that live less than two weeks, so a new one is made while Isle runs.
pub struct Short { pub hash: [u8; 32], pub config: quinn::ServerConfig, made: std::time::Instant }
impl Short {
    pub fn new() -> Result<Short, String> {
        let p = sign(&rcgen::PKCS_ECDSA_P256_SHA256, vec!["isle.local".into()], 12)?;
        let (c, k) = p.der();
        let mut s = rustls::ServerConfig::builder_with_provider(crypto()).with_protocol_versions(&[&rustls::version::TLS13]).map_err(text)?.with_no_client_auth().with_single_cert(c, k).map_err(text)?;
        s.alpn_protocols = vec![super::h3::ALPN.to_vec()];
        let mut config = quinn::ServerConfig::with_crypto(Arc::new(quinn::crypto::rustls::QuicServerConfig::try_from(s).map_err(text)?));
        config.transport_config(transport());
        Ok(Short { hash: digest::digest(&digest::SHA256, &p.cert).as_ref().try_into().unwrap(), config, made: std::time::Instant::now() })
    }
    pub fn old(&self) -> bool { self.made.elapsed() > Duration::from_secs(5 * 86_400) }
}
/// Wide windows, many streams, and a quick answer to "is the phone still there". A stream's own window is so wide that no
/// piece ever uses an eighth of it, which is when quinn would send word that there is room for more: Safari hangs up when
/// that word arrives for a stream it has just finished. What may be on its way in total is the connection's window.
fn transport() -> Arc<quinn::TransportConfig> {
    let mut t = quinn::TransportConfig::default();
    t.stream_receive_window(((super::batch::PIECE as u32) * 32).into()).receive_window((48u32 << 20).into()).send_window(48 << 20)
        .max_concurrent_uni_streams(64u32.into()).max_concurrent_bidi_streams(16u32.into())
        .keep_alive_interval(Some(Duration::from_secs(4))).max_idle_timeout(Some(Duration::from_secs(15).try_into().unwrap()));
    Arc::new(t)
}
/// For a browser that opens the page straight from this computer. It has nobody's word for who this is and says so once; the
/// certificate is kept so that it stays once.
pub fn page_server(dir: &Path) -> Result<Arc<rustls::ServerConfig>, String> {
    let (c, k) = Pair::load_or(dir, "page", || sign(&rcgen::PKCS_ECDSA_P256_SHA256, vec!["isle.local".into()], 3_650))?.der();
    let mut s = rustls::ServerConfig::builder_with_provider(crypto()).with_safe_default_protocol_versions().map_err(text)?.with_no_client_auth().with_single_cert(c, k).map_err(text)?;
    s.alpn_protocols = vec![b"http/1.1".to_vec()];
    Ok(Arc::new(s))
}

#[derive(Debug)]
struct Only(Option<String>, WebPkiSupportedAlgorithms);
impl ServerCertVerifier for Only {
    fn verify_server_cert(&self, e: &CertificateDer<'_>, _i: &[CertificateDer<'_>], _n: &ServerName<'_>, _o: &[u8], _t: UnixTime) -> Result<ServerCertVerified, Error> {
        if self.0.as_ref().is_none_or(|f| *f == fingerprint(e)) { Ok(ServerCertVerified::assertion()) } else { Err(Error::General("a different computer answered".into())) }
    }
    fn verify_tls12_signature(&self, m: &[u8], c: &CertificateDer<'_>, d: &DigitallySignedStruct) -> Result<HandshakeSignatureValid, Error> { verify_tls12_signature(m, c, d, &self.1) }
    fn verify_tls13_signature(&self, m: &[u8], c: &CertificateDer<'_>, d: &DigitallySignedStruct) -> Result<HandshakeSignatureValid, Error> { verify_tls13_signature(m, c, d, &self.1) }
    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> { self.1.supported_schemes() }
}
#[derive(Debug)]
struct Anyone(WebPkiSupportedAlgorithms);
impl ClientCertVerifier for Anyone {
    fn root_hint_subjects(&self) -> &[DistinguishedName] { &[] }
    fn verify_client_cert(&self, _e: &CertificateDer<'_>, _i: &[CertificateDer<'_>], _t: UnixTime) -> Result<ClientCertVerified, Error> { Ok(ClientCertVerified::assertion()) }
    fn verify_tls12_signature(&self, m: &[u8], c: &CertificateDer<'_>, d: &DigitallySignedStruct) -> Result<HandshakeSignatureValid, Error> { verify_tls12_signature(m, c, d, &self.0) }
    fn verify_tls13_signature(&self, m: &[u8], c: &CertificateDer<'_>, d: &DigitallySignedStruct) -> Result<HandshakeSignatureValid, Error> { verify_tls13_signature(m, c, d, &self.0) }
    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> { self.0.supported_schemes() }
}
