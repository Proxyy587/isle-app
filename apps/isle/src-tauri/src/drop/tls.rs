//! Identity and pinned-key TLS for Isle Drop. Each device owns one self-signed Ed25519 certificate; the certificate's
#![allow(deprecated)] // ring provider: Isle Drop pins device keys itself, so the default provider's PQ notice does not apply
//! BLAKE3 hash is the device's identity ("fingerprint"). Nobody is trusted by name or address, only by fingerprint.
use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use rustls::crypto::{ring, verify_tls12_signature, verify_tls13_signature, WebPkiSupportedAlgorithms};
use rustls::pki_types::{CertificateDer, PrivateKeyDer, PrivatePkcs8KeyDer, ServerName, UnixTime};
use rustls::server::danger::{ClientCertVerified, ClientCertVerifier};
use rustls::{DigitallySignedStruct, DistinguishedName, Error, SignatureScheme};
use std::path::Path;
use std::sync::Arc;

pub const ALPN: &[u8] = b"isledrop/1";
pub const SNI: &str = "isle.drop";

pub fn fingerprint(cert: &[u8]) -> String { blake3::hash(cert).to_hex().to_string() }

#[derive(Clone)]
pub struct Identity { pub cert: CertificateDer<'static>, pub key: Vec<u8>, pub fp: String }

impl Identity {
    pub fn load_or_create(dir: &Path) -> std::io::Result<Identity> {
        std::fs::create_dir_all(dir)?;
        let (cp, kp) = (dir.join("identity.cert"), dir.join("identity.key"));
        if let (Ok(c), Ok(k)) = (std::fs::read(&cp), std::fs::read(&kp)) {
            return Ok(Identity { fp: fingerprint(&c), cert: CertificateDer::from(c), key: k });
        }
        let pair = rcgen::KeyPair::generate_for(&rcgen::PKCS_ED25519).map_err(io)?;
        let cert = rcgen::CertificateParams::new(vec![SNI.to_string()]).map_err(io)?.self_signed(&pair).map_err(io)?;
        let (c, k) = (cert.der().to_vec(), pair.serialize_der());
        std::fs::write(&cp, &c)?;
        std::fs::write(&kp, &k)?;
        #[cfg(unix)]
        { use std::os::unix::fs::PermissionsExt; let _ = std::fs::set_permissions(&kp, std::fs::Permissions::from_mode(0o600)); }
        Ok(Identity { fp: fingerprint(&c), cert: CertificateDer::from(c), key: k })
    }
    fn key_der(&self) -> PrivateKeyDer<'static> { PrivateKeyDer::Pkcs8(PrivatePkcs8KeyDer::from(self.key.clone())) }
}
fn io<E: std::fmt::Display>(e: E) -> std::io::Error { std::io::Error::other(e.to_string()) }

/// Random bytes from the OS-seeded RNG that `ring` provides (via a throwaway key), hashed down to 32 bytes.
pub fn random32() -> [u8; 32] {
    let k = rcgen::KeyPair::generate_for(&rcgen::PKCS_ED25519).map(|k| k.serialize_der()).unwrap_or_default();
    *blake3::hash(&k).as_bytes()
}

fn algs() -> WebPkiSupportedAlgorithms { ring::default_provider().signature_verification_algorithms }

/// Accepts a server only if its fingerprint is one we expect.
#[derive(Debug)]
struct Pin { allowed: Vec<String>, algs: WebPkiSupportedAlgorithms }
impl ServerCertVerifier for Pin {
    fn verify_server_cert(&self, e: &CertificateDer<'_>, _i: &[CertificateDer<'_>], _n: &ServerName<'_>, _o: &[u8], _t: UnixTime) -> Result<ServerCertVerified, Error> {
        if self.allowed.iter().any(|f| *f == fingerprint(e)) { Ok(ServerCertVerified::assertion()) } else { Err(Error::General("untrusted device".into())) }
    }
    fn verify_tls12_signature(&self, m: &[u8], c: &CertificateDer<'_>, d: &DigitallySignedStruct) -> Result<HandshakeSignatureValid, Error> { verify_tls12_signature(m, c, d, &self.algs) }
    fn verify_tls13_signature(&self, m: &[u8], c: &CertificateDer<'_>, d: &DigitallySignedStruct) -> Result<HandshakeSignatureValid, Error> { verify_tls13_signature(m, c, d, &self.algs) }
    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> { self.algs.supported_schemes() }
}

/// Takes any client certificate at the TLS layer (the handshake proves it holds the key); the app layer then decides
/// whether that fingerprint is paired, or is presenting a valid one-time pairing secret.
#[derive(Debug)]
struct AnyClient { algs: WebPkiSupportedAlgorithms }
impl ClientCertVerifier for AnyClient {
    fn root_hint_subjects(&self) -> &[DistinguishedName] { &[] }
    fn verify_client_cert(&self, _e: &CertificateDer<'_>, _i: &[CertificateDer<'_>], _t: UnixTime) -> Result<ClientCertVerified, Error> { Ok(ClientCertVerified::assertion()) }
    fn verify_tls12_signature(&self, m: &[u8], c: &CertificateDer<'_>, d: &DigitallySignedStruct) -> Result<HandshakeSignatureValid, Error> { verify_tls12_signature(m, c, d, &self.algs) }
    fn verify_tls13_signature(&self, m: &[u8], c: &CertificateDer<'_>, d: &DigitallySignedStruct) -> Result<HandshakeSignatureValid, Error> { verify_tls13_signature(m, c, d, &self.algs) }
    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> { self.algs.supported_schemes() }
}

pub fn server_crypto(id: &Identity) -> Result<quinn::crypto::rustls::QuicServerConfig, String> {
    let mut c = rustls::ServerConfig::builder_with_provider(Arc::new(ring::default_provider()))
        .with_protocol_versions(&[&rustls::version::TLS13]).map_err(|e| e.to_string())?
        .with_client_cert_verifier(Arc::new(AnyClient { algs: algs() }))
        .with_single_cert(vec![id.cert.clone()], id.key_der()).map_err(|e| e.to_string())?;
    c.alpn_protocols = vec![ALPN.to_vec()];
    quinn::crypto::rustls::QuicServerConfig::try_from(c).map_err(|e| e.to_string())
}

pub fn client_crypto(id: &Identity, allowed: Vec<String>) -> Result<quinn::crypto::rustls::QuicClientConfig, String> {
    let mut c = rustls::ClientConfig::builder_with_provider(Arc::new(ring::default_provider()))
        .with_protocol_versions(&[&rustls::version::TLS13]).map_err(|e| e.to_string())?
        .dangerous().with_custom_certificate_verifier(Arc::new(Pin { allowed, algs: algs() }))
        .with_client_auth_cert(vec![id.cert.clone()], id.key_der()).map_err(|e| e.to_string())?;
    c.alpn_protocols = vec![ALPN.to_vec()];
    quinn::crypto::rustls::QuicClientConfig::try_from(c).map_err(|e| e.to_string())
}

/// Throughput-oriented transport settings: big windows, BBR, many parallel streams, quick failure detection.
pub fn transport() -> Arc<quinn::TransportConfig> {
    use quinn::VarInt;
    let mut t = quinn::TransportConfig::default();
    t.stream_receive_window(VarInt::from_u32(16 << 20))
        .receive_window(VarInt::from_u32(96 << 20))
        .send_window(96 << 20)
        .max_concurrent_uni_streams(VarInt::from_u32(64))
        .max_concurrent_bidi_streams(VarInt::from_u32(64))
        .congestion_controller_factory(Arc::new(quinn::congestion::BbrConfig::default()))
        .keep_alive_interval(Some(std::time::Duration::from_secs(4)))
        .max_idle_timeout(Some(std::time::Duration::from_secs(20).try_into().unwrap()));
    Arc::new(t)
}

/// The certificate the phone's browser sees. Self-signed (there is no public name to certify), ECDSA P-256 for the widest
/// browser support, kept on disk so its fingerprint, and so the browser's "continue anyway" choice, survives restarts.
pub fn web_server_config(dir: &Path, ips: &[std::net::IpAddr]) -> Result<Arc<rustls::ServerConfig>, String> {
    let (cp, kp) = (dir.join("web.cert"), dir.join("web.key"));
    let (cert, key) = match (std::fs::read(&cp), std::fs::read(&kp)) {
        (Ok(c), Ok(k)) => (c, k),
        _ => {
            let pair = rcgen::KeyPair::generate().map_err(|e| e.to_string())?;
            let mut names = vec!["isle.local".to_string(), "localhost".to_string()];
            names.extend(ips.iter().map(|i| i.to_string()));
            let mut params = rcgen::CertificateParams::new(names).map_err(|e| e.to_string())?;
            params.distinguished_name.push(rcgen::DnType::CommonName, "Isle Drop");
            let cert = params.self_signed(&pair).map_err(|e| e.to_string())?;
            let (c, k) = (cert.der().to_vec(), pair.serialize_der());
            let _ = std::fs::write(&cp, &c);
            let _ = std::fs::write(&kp, &k);
            #[cfg(unix)]
            { use std::os::unix::fs::PermissionsExt; let _ = std::fs::set_permissions(&kp, std::fs::Permissions::from_mode(0o600)); }
            (c, k)
        }
    };
    let mut c = rustls::ServerConfig::builder_with_provider(Arc::new(ring::default_provider()))
        .with_safe_default_protocol_versions().map_err(|e| e.to_string())?
        .with_no_client_auth()
        .with_single_cert(vec![CertificateDer::from(cert)], PrivateKeyDer::Pkcs8(PrivatePkcs8KeyDer::from(key))).map_err(|e| e.to_string())?;
    c.alpn_protocols = vec![b"http/1.1".to_vec()];
    Ok(Arc::new(c))
}
