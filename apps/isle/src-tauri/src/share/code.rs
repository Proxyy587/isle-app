//! Six digits that make two computers trust each other. A code this short could be guessed by trying them all if either side
//! ever sent something made from the whole of it. So it is proved one bit at a time: both sides first lock in what they think
//! the bit is, then open the locks. Someone in the middle has to guess each bit before seeing it, and one wrong guess ends it
//! and uses the code up: one chance in a million. Both certificates are part of every lock, so what is proved is also who.
use ring::{digest, hmac, rand::{SecureRandom, SystemRandom}};

pub const ROUNDS: u32 = 20;

pub fn random<const N: usize>() -> [u8; N] { let mut b = [0u8; N]; SystemRandom::new().fill(&mut b).expect("the system has no randomness"); b }
/// 0 to 999,999, each as likely as any other.
pub fn fresh() -> u32 { loop { let n = u32::from_le_bytes(random()) >> 12; if n < 1_000_000 { return n; } } }
/// "482 913", "482-913" or "482913".
pub fn parse(s: &str) -> Option<u32> {
    let d: String = s.chars().filter(|c| !c.is_whitespace() && *c != '-').collect();
    (d.len() == 6 && d.bytes().all(|b| b.is_ascii_digit())).then(|| d.parse().ok()).flatten()
}
pub fn show(n: u32) -> String { format!("{:06}", n) }

/// One side of the exchange. `who` is 'a' for the computer showing the code and 'b' for the one typing it; `bind` is both certificates.
pub struct Side { code: u32, who: u8, bind: [u8; 32], keys: Vec<[u8; 16]> }
impl Side {
    pub fn new(code: u32, who: u8, shower: &str, typer: &str) -> Side {
        let d = digest::digest(&digest::SHA256, format!("isle code|{shower}|{typer}").as_bytes());
        Side { code, who, bind: d.as_ref().try_into().unwrap(), keys: (0..ROUNDS).map(|_| random()).collect() }
    }
    fn text(&self, who: u8, i: u32, bit: u32) -> [u8; 35] { let mut t = [0; 35]; t[0] = who; t[1] = i as u8; t[2] = bit as u8; t[3..].copy_from_slice(&self.bind); t }
    fn bit(&self, i: u32) -> u32 { self.code >> i & 1 }
    /// The lock for round `i`: shows nothing about the bit until the key follows.
    pub fn lock(&self, i: u32) -> Vec<u8> { hmac::sign(&hmac::Key::new(hmac::HMAC_SHA256, &self.keys[i as usize]), &self.text(self.who, i, self.bit(i))).as_ref().to_vec() }
    pub fn key(&self, i: u32) -> Vec<u8> { self.keys[i as usize].to_vec() }
    /// Whether the other side had locked in the same bit.
    pub fn agrees(&self, i: u32, lock: &[u8], key: &[u8]) -> bool {
        let other = if self.who == b'a' { b'b' } else { b'a' };
        key.len() == 16 && hmac::verify(&hmac::Key::new(hmac::HMAC_SHA256, key), &self.text(other, i, self.bit(i)), lock).is_ok()
    }
}

/// Proof of holding the long secret from the QR link. Too long to guess, so one message each way is enough.
pub fn prove(secret: &[u8], who: &str, shower: &str, typer: &str) -> Vec<u8> { hmac::sign(&hmac::Key::new(hmac::HMAC_SHA256, secret), format!("isle link|{who}|{shower}|{typer}").as_bytes()).as_ref().to_vec() }
pub fn proved(secret: &[u8], who: &str, shower: &str, typer: &str, proof: &[u8]) -> bool { hmac::verify(&hmac::Key::new(hmac::HMAC_SHA256, secret), format!("isle link|{who}|{shower}|{typer}").as_bytes(), proof).is_ok() }

#[cfg(test)]
mod tests {
    use super::*;
    fn rounds(a: &Side, b: &Side) -> u32 { (0..ROUNDS).take_while(|&i| a.agrees(i, &b.lock(i), &b.key(i)) && b.agrees(i, &a.lock(i), &a.key(i))).count() as u32 }
    #[test]
    fn the_same_code_agrees_and_any_other_does_not() {
        assert_eq!(rounds(&Side::new(482_913, b'a', "A", "B"), &Side::new(482_913, b'b', "A", "B")), ROUNDS);
        for wrong in [482_912, 0, 999_999, 482_913 ^ 1 << 19] { assert!(rounds(&Side::new(482_913, b'a', "A", "B"), &Side::new(wrong, b'b', "A", "B")) < ROUNDS); }
    }
    #[test]
    fn someone_in_between_shows_a_different_certificate() { assert_eq!(rounds(&Side::new(7, b'a', "A", "M"), &Side::new(7, b'b', "M", "B")), 0); }
    #[test]
    fn a_lock_cannot_be_played_back() { let a = Side::new(7, b'a', "A", "B"); assert!(!a.agrees(0, &a.lock(0), &a.key(0))); assert!(!a.agrees(1, &a.lock(0), &a.key(0))); }
    #[test]
    fn codes_are_read_the_way_people_type_them() {
        for s in ["482 913", "482-913", " 482913 "] { assert_eq!(parse(s), Some(482_913)); }
        for s in ["48291", "4829134", "48291a", ""] { assert_eq!(parse(s), None); }
        assert_eq!((show(42), parse("000 042")), ("000042".into(), Some(42)));
        assert!((0..1000).all(|_| fresh() < 1_000_000));
    }
    #[test]
    fn links_prove_both_ways() { let p = prove(b"s", "b", "A", "B"); assert!(proved(b"s", "b", "A", "B", &p) && !proved(b"s", "a", "A", "B", &p) && !proved(b"t", "b", "A", "B", &p) && !proved(b"s", "b", "M", "B", &p)); }
}
