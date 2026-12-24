//! From text to the model's tokens: tidied the way it learned to read, and cut into parts short enough for it.
use serde_json::Value;
use std::collections::HashMap;

/// More tokens than this at once and it starts to skip words.
const MOST: usize = 50;
/// What starts a word, instead of a space.
const SPACE: char = '\u{2581}';

pub struct Words { ids: HashMap<String, (u32, f32)>, longest: usize, unknown: f32 }
/// `after`: how many more latents to make once it feels finished, so the last sound is not cut.
pub struct Part { pub tokens: Vec<u32>, pub after: usize }

impl Words {
    pub fn new(json: &str) -> Result<Words, String> {
        let v: Value = serde_json::from_str(json).map_err(|_| "The voice's word list cannot be read")?;
        let mut ids = HashMap::new();
        for (i, e) in v["model"]["vocab"].as_array().into_iter().flatten().enumerate() { if let (Some(w), Some(s)) = (e[0].as_str(), e[1].as_f64()) { ids.insert(w.to_string(), (i as u32, s as f32)); } }
        if ids.len() != 4000 { return Err("The voice's word list cannot be read".into()); }
        let longest = ids.keys().map(|k| k.chars().count()).max().unwrap_or(1);
        let unknown = ids.values().map(|v| v.1).fold(0.0, f32::min) - 10.0;
        Ok(Words { ids, longest, unknown })
    }

    /// The likeliest way to cut the text into known pieces, word by word.
    pub fn tokens(&self, text: &str) -> Vec<u32> {
        let mut out = vec![];
        for word in text.split(' ').enumerate().filter(|(i, w)| *i == 0 || !w.is_empty()).map(|x| x.1) {
            let c: Vec<char> = std::iter::once(SPACE).chain(word.chars()).collect();
            let mut best: Vec<(f32, usize, Option<u32>)> = vec![(f32::NEG_INFINITY, 0, None); c.len() + 1];
            best[0].0 = 0.0;
            for a in 0..c.len() {
                let mut piece = String::new();
                for b in a + 1..=c.len().min(a + self.longest) {
                    piece.push(c[b - 1]);
                    let found = self.ids.get(&piece).map(|x| (x.1, Some(x.0))).or((b == a + 1).then_some((self.unknown, None)));
                    if let Some((s, id)) = found { let s = best[a].0 + s; if s > best[b].0 { best[b] = (s, a, id); } }
                }
            }
            let (mut at, mut back) = (c.len(), vec![]);
            while at > 0 {
                let (_, from, id) = best[at];
                match id {
                    Some(id) => back.push(id),
                    None => { let mut buf = [0u8; 4]; for b in c[from].encode_utf8(&mut buf).bytes().rev() { back.push(self.ids.get(&format!("<0x{b:02X}>")).map_or(0, |x| x.0)); } }
                }
                at = from;
            }
            out.extend(back.into_iter().rev());
        }
        out
    }

    pub fn parts(&self, text: &str) -> Vec<Part> {
        let mut out: Vec<String> = vec![];
        let size = |s: &str| self.tokens(s).len();
        for s in cut(&tidy(text), ".!?\u{2026}") {
            let small = if size(&s) <= MOST { vec![s] } else { cut(&s, ",;:").into_iter().flat_map(|s| if size(&s) <= MOST { vec![s] } else { s.split_whitespace().collect::<Vec<_>>().chunks(25).map(|w| w.join(" ")).collect() }).collect() };
            for s in small { match out.last_mut() { Some(l) if size(l) + size(&s) <= MOST => { l.push(' '); l.push_str(&s); } _ => out.push(s) } }
        }
        out.iter().map(|s| finish(s)).filter(|s| s.chars().any(char::is_alphanumeric)).map(|s| Part { tokens: self.tokens(&s), after: if s.split_whitespace().count() <= 4 { 5 } else { 3 } }).collect()
    }
}

/// Only what can be read aloud. Signs the model never saw become ones it knows.
fn tidy(text: &str) -> String {
    let mut s = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '\u{2013}' | '\u{2014}' => s.push_str(", "),
            '\u{2018}' | '\u{2019}' => s.push('\''),
            '\u{201C}' | '\u{201D}' | '"' | '*' | '`' | '#' | '_' | '~' | '|' | '<' | '>' | '\\' => {}
            '&' => s.push_str(" and "),
            '\n' => s.push_str(if s.trim_end().ends_with(|c: char| c.is_alphanumeric()) { ". " } else { " " }),
            c if c.is_alphanumeric() || c.is_ascii_punctuation() || c == '\u{2026}' || "\u{20AC}\u{A3}\u{B0}".contains(c) => s.push(c),
            _ => s.push(' '),
        }
    }
    let s = s.split_whitespace().collect::<Vec<_>>().join(" ");
    s.replace(" ,", ",").replace(" .", ".").replace(",,", ",").replace(".,", ",")
}
/// After each of these marks when a space follows, unless it belongs to a name or a number.
fn cut(text: &str, marks: &str) -> Vec<String> {
    let mut out: Vec<String> = vec![String::new()];
    for w in text.split(' ') {
        let last = out.last_mut().unwrap();
        if !last.is_empty() { last.push(' '); }
        last.push_str(w);
        let bare = w.trim_end_matches(['\'', ')', ']']);
        let title = ["Mr.", "Mrs.", "Ms.", "Dr.", "Prof.", "Rev.", "vs.", "e.g.", "i.e."].contains(&bare);
        if bare.ends_with(|c| marks.contains(c)) && !title { out.push(String::new()); }
    }
    out.retain(|s| !s.is_empty());
    out
}
/// A capital at the start and a full stop at the end: it learned from whole sentences.
fn finish(s: &str) -> String {
    let s = s.trim().trim_end_matches([',', ';', ':', '-', ' ']);
    let mut out = String::with_capacity(s.len() + 1);
    let mut first = true;
    for c in s.chars() { if first && c.is_alphabetic() { out.extend(c.to_uppercase()); first = false; } else { if c.is_alphanumeric() { first = false; } out.push(c); } }
    if !out.trim_end_matches(['\'', ')', ']']).ends_with(['.', '!', '?', '\u{2026}']) { out.push('.'); }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn text_is_made_readable() {
        assert_eq!(tidy("**Done** \u{2014} it\u{2019}s \u{201C}saved\u{201D} \u{1F44D}\nNext one"), "Done, it's saved. Next one");
        assert_eq!(finish("sent it to priya,"), "Sent it to priya.");
        assert_eq!(finish("3 files moved"), "3 files moved.");
    }
    #[test]
    fn sentences_are_cut_but_not_names_and_numbers() {
        assert_eq!(cut("Dr. Miller paid $3.14. He left! Did he?", ".!?"), ["Dr. Miller paid $3.14.", "He left!", "Did he?"]);
    }
}
