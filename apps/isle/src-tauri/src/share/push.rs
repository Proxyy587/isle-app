//! Waking a phone whose page is closed. The phone asks its maker's notification service (Google, Apple, Mozilla) for an address
//! and gives it to this computer over the direct connection. A few encrypted words sent there wake Isle's page in the background,
//! which then comes here and fetches what waits. Files never take that way; a short message does, and nobody but the phone can
//! read it (RFC 8291, aes128gcm). The phone made the signing key too (RFC 8292), so several computers can use one address.
use super::{base64, now, unbase64};
use crate::brain::http;
use ring::{aead, agreement, hmac, rand::SystemRandom, signature};
use serde::{Deserialize, Serialize};

/// Where a phone can be woken. All of it comes from the phone.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Wake { pub to: String, /** The phone's public key and secret for reading. */ pub key: String, pub auth: String, /** The key that signs what is sent there. */ pub sign: String, pub public: String }

/// The services behind the browsers there are. Anything else a phone may name is not called.
const SERVICES: [&str; 4] = [".googleapis.com", ".google.com", ".push.apple.com", ".push.services.mozilla.com"];
/// What a service takes at most is 4096 with everything around it.
pub const MAX: usize = 3000;
const WEEK: u32 = 604_800;

impl Wake {
    fn origin(&self) -> Option<&str> {
        #[cfg(test)]
        if self.to.starts_with("http://127.0.0.1:") && std::env::var("LIVE_DIR").is_ok() { return self.to.match_indices('/').nth(2).map(|(i, _)| &self.to[..i]); }
        let host = self.to.strip_prefix("https://")?.split('/').next()?;
        let fine = SERVICES.iter().any(|s| host.ends_with(s)) && host.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-');
        fine.then(|| &self.to[..8 + host.len()])
    }
    pub fn valid(&self) -> bool {
        self.to.len() < 1500 && self.to.bytes().all(|b| b.is_ascii_graphic()) && self.origin().is_some()
            && unbase64(&self.key).is_some_and(|k| k.len() == 65 && k[0] == 4) && unbase64(&self.auth).is_some_and(|k| k.len() == 16) && self.signer().is_some()
    }
    /// Apple shows every one of them, so only what matters is sent there.
    pub fn loud(&self) -> bool { self.to.contains(".push.apple.com/") }
    fn signer(&self) -> Option<signature::EcdsaKeyPair> {
        signature::EcdsaKeyPair::from_private_key_and_public_key(&signature::ECDSA_P256_SHA256_FIXED_SIGNING, &unbase64(&self.sign)?, &unbase64(&self.public)?, &SystemRandom::new()).ok()
    }
    fn pass(&self, origin: &str) -> Option<String> {
        let claims = serde_json::json!({ "aud": origin, "exp": now() + 12 * 3600, "sub": "https://www.isleapp.site" }).to_string();
        let body = format!("{}.{}", base64(br#"{"typ":"JWT","alg":"ES256"}"#), base64(claims.as_bytes()));
        let sig = self.signer()?.sign(&SystemRandom::new(), body.as_bytes()).ok()?;
        Some(format!("vapid t={body}.{}, k={}", base64(sig.as_ref()), self.public))
    }
    /// Sends it, and gives the status. `topic`: a later one about the same thing takes the place of one not delivered yet.
    pub fn send(&self, topic: &str, body: &[u8]) -> Result<u16, String> {
        let origin = self.origin().ok_or("Not a notification service")?;
        let sealed = seal(&unbase64(&self.key).unwrap_or_default(), &unbase64(&self.auth).unwrap_or_default(), body).ok_or("The phone's key is not right")?;
        let pass = self.pass(origin).ok_or("The phone's key is not right")?;
        http::post_bytes(&self.to, &[&format!("Authorization: {pass}"), "Content-Encoding: aes128gcm", "Content-Type: application/octet-stream", &format!("TTL: {WEEK}"), "Urgency: high", &format!("Topic: {topic}")], &sealed, 20)
    }
}

fn mac(key: &[u8], parts: &[&[u8]]) -> [u8; 32] { let mut c = hmac::Context::with_key(&hmac::Key::new(hmac::HMAC_SHA256, key)); for p in parts { c.update(p); } c.sign().as_ref().try_into().unwrap() }
/// The two keys of RFC 8291 from what both sides worked out together.
pub(super) fn keys(shared: &[u8], auth: &[u8], phone: &[u8], ours: &[u8], salt: &[u8]) -> ([u8; 16], [u8; 12]) {
    let ikm = mac(&mac(auth, &[shared]), &[b"WebPush: info\0", phone, ours, &[1]]);
    let prk = mac(salt, &[&ikm]);
    (mac(&prk, &[b"Content-Encoding: aes128gcm\0\x01"])[..16].try_into().unwrap(), mac(&prk, &[b"Content-Encoding: nonce\0\x01"])[..12].try_into().unwrap())
}
pub(super) fn seal(phone: &[u8], auth: &[u8], body: &[u8]) -> Option<Vec<u8>> {
    let rng = SystemRandom::new();
    let mine = agreement::EphemeralPrivateKey::generate(&agreement::ECDH_P256, &rng).ok()?;
    let ours = mine.compute_public_key().ok()?;
    let salt: [u8; 16] = super::code::random();
    let (key, nonce) = agreement::agree_ephemeral(mine, &agreement::UnparsedPublicKey::new(&agreement::ECDH_P256, phone), |s| keys(s, auth, phone, ours.as_ref(), &salt)).ok()?;
    let mut d = body.to_vec(); d.push(2);
    aead::LessSafeKey::new(aead::UnboundKey::new(&aead::AES_128_GCM, &key).ok()?).seal_in_place_append_tag(aead::Nonce::assume_unique_for_key(nonce), aead::Aad::empty(), &mut d).ok()?;
    let mut out = salt.to_vec(); out.extend(4096u32.to_be_bytes()); out.push(65); out.extend(ours.as_ref()); out.extend(d);
    Some(out)
}
