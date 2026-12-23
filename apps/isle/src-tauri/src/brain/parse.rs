//! Pure text handling: turning bytes from a stream into lines, and lines into answer text.
use serde_json::Value;

/// Bytes in, whole lines out. A chunk may end anywhere, even inside a letter.
#[derive(Default)]
pub struct Lines { buf: Vec<u8>, seen: usize }
const LONGEST: usize = 4 << 20;

impl Lines {
    pub fn push(&mut self, chunk: &[u8]) { self.buf.extend_from_slice(chunk); }
    pub fn next(&mut self) -> Option<String> {
        match self.buf[self.seen..].iter().position(|b| *b == b'\n') {
            Some(i) => {
                let end = self.seen + i;
                let line = String::from_utf8_lossy(&self.buf[..end]).trim_end_matches('\r').to_string();
                self.buf.drain(..=end);
                self.seen = 0;
                Some(line)
            }
            None => {
                self.seen = self.buf.len();
                if self.seen > LONGEST { self.buf.clear(); self.seen = 0; } // not text we understand: do not grow for ever
                None
            }
        }
    }
    /// What is left when the stream ends without a final line break.
    pub fn rest(&mut self) -> Option<String> {
        self.seen = 0;
        let b = std::mem::take(&mut self.buf);
        (!b.is_empty()).then(|| String::from_utf8_lossy(&b).to_string())
    }
}

#[derive(Debug, PartialEq)]
pub enum Piece { Text(String), End, Refused, Fail { kind: String, message: String }, Nothing }

/// The text in a chat message's `content`: a string, or a list of parts of which only the text ones count.
fn content(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Array(a) => a.iter().filter(|p| p["type"] == "text").filter_map(|p| p["text"].as_str()).collect(),
        _ => String::new(),
    }
}

/// `{"error": {...}}` in any of the shapes providers use: `(kind, message)`.
pub fn error_of(v: &Value) -> Option<(String, String)> {
    let v = if v.is_array() { &v[0] } else { v }; // Google wraps errors in a list
    let e = v.get("error").filter(|e| !e.is_null())?;
    let s = |k: &str| e.get(k).map(|x| x.as_str().map(String::from).unwrap_or_else(|| x.to_string())).filter(|x| x != "null").unwrap_or_default();
    let message = e.as_str().map(String::from).unwrap_or_else(|| s("message"));
    Some((format!("{} {} {}", s("type"), s("code"), s("status")).trim().to_string(), message))
}

/// One line of an OpenAI-style stream. Thinking arrives in other fields (`reasoning`, `reasoning_content`) and is left out.
pub fn openai(line: &str) -> Piece {
    let Some(d) = line.strip_prefix("data:").map(str::trim) else { return Piece::Nothing };
    if d == "[DONE]" { return Piece::End; }
    let Ok(v) = serde_json::from_str::<Value>(d) else { return Piece::Nothing };
    if let Some((kind, message)) = error_of(&v) { return Piece::Fail { kind, message }; }
    let c = &v["choices"][0];
    let t = content(&c["delta"]["content"]);
    if !t.is_empty() { return Piece::Text(t); }
    if c["finish_reason"] == "content_filter" { return Piece::Refused; }
    Piece::Nothing
}

/// One line of an Anthropic Messages stream (also used for the `event` inside Claude Code's own stream).
pub fn anthropic(line: &str) -> Piece {
    line.strip_prefix("data:").and_then(|d| serde_json::from_str::<Value>(d.trim()).ok()).map(|v| anthropic_event(&v)).unwrap_or(Piece::Nothing)
}
pub fn anthropic_event(v: &Value) -> Piece {
    match v["type"].as_str().unwrap_or("") {
        "content_block_delta" if v["delta"]["type"] == "text_delta" => Piece::Text(v["delta"]["text"].as_str().unwrap_or("").into()),
        "message_delta" if v["delta"]["stop_reason"] == "refusal" => Piece::Refused,
        "message_stop" => Piece::End,
        "error" => { let (kind, message) = error_of(v).unwrap_or_default(); Piece::Fail { kind, message } }
        _ => Piece::Nothing,
    }
}

/// An answer that came back whole instead of as a stream.
pub fn whole(v: &Value) -> Option<String> {
    let t = if v["choices"].is_array() { content(&v["choices"][0]["message"]["content"]) } else { content(&v["content"]) };
    (!t.is_empty()).then_some(t)
}

/// Some local models write their thinking into the answer as `<think>...</think>` at the start. Drops that block,
/// and holds back only as much text as could still turn out to be the opening tag.
#[derive(Default)]
pub struct NoThink { held: String, state: u8 } // 0: start, 1: inside the block, 2: answer, 3: between the two
impl NoThink {
    pub fn push(&mut self, t: &str) -> String {
        const PAIRS: [(&str, &str); 2] = [("<think>", "</think>"), ("<thinking>", "</thinking>")];
        if self.state == 2 { return t.to_string(); }
        self.held.push_str(t);
        if self.state == 0 {
            let s = self.held.trim_start();
            if PAIRS.iter().any(|(o, _)| s.starts_with(o)) { self.state = 1; }
            else if PAIRS.iter().any(|(o, _)| o.starts_with(s)) { return String::new(); }
            else { self.state = 2; return std::mem::take(&mut self.held); }
        }
        if self.state == 3 { // the blank lines between the thinking and the answer
            let after = self.held.trim_start().to_string();
            self.held.clear();
            if !after.is_empty() { self.state = 2; }
            return after;
        }
        for (_, close) in PAIRS {
            if let Some(i) = self.held.find(close) {
                let after = self.held[i + close.len()..].trim_start().to_string();
                self.held.clear();
                self.state = if after.is_empty() { 3 } else { 2 };
                return after;
            }
        }
        let keep = self.held.len().saturating_sub(16); // only the tail can hold a closing tag that is still arriving
        let keep = (keep..=self.held.len()).find(|i| self.held.is_char_boundary(*i)).unwrap_or(0);
        if keep > 0 { self.held.drain(..keep); }
        String::new()
    }
    /// Text that looked like the start of a tag but was the whole answer.
    pub fn end(&mut self) -> String { if self.state == 0 { std::mem::take(&mut self.held) } else { String::new() } }
}

/// What to tell the person, in a short plain sentence. `status` is 0 when there was none.
pub fn friendly(who: &str, cli: Option<&str>, model: &str, status: u16, kind: &str, message: &str) -> String {
    let t = format!("{kind} {message}").to_lowercase();
    let has = |words: &[&str]| words.iter().any(|w| t.contains(w));
    if status == 402 || has(&["insufficient_quota", "credit balance", "insufficient credits", "out of credit", "more credits", "billing_error", "payment required", "no payment method"]) {
        return format!("Your {who} account is out of credit");
    }
    if status == 401 || has(&["not logged in", "/login", "invalid_api_key", "invalid api key", "api key not valid", "incorrect api key", "authentication", "unauthorized", "unauthenticated", "not authenticated", "login required", "oauth token", "auth method"]) {
        return match cli {
            Some(c) => format!("{who} is not signed in. Open a terminal, run \"{c}\" and sign in"),
            None => format!("{who} did not accept the key. Check it in Settings"),
        };
    }
    if status == 404 || has(&["model_not_found", "model not found", "selected model", "model unavailable", "no such model", "not a valid model", "does not exist", "no endpoints found", "is not supported when using", "unknown model", "unrecognized_model"]) {
        return if model.is_empty() { format!("{who} could not find that model") } else { format!("{who} does not have the model {model}") };
    }
    if status == 429 || has(&["rate limit", "rate_limit", "usage limit", "limit reached", "free-limit", "too many requests", "resource_exhausted", "hit your limit"]) {
        return format!("You have reached your {who} limit for now. Try again a little later");
    }
    if matches!(status, 500 | 502 | 503 | 504 | 529) || has(&["overloaded", "unavailable"]) { return format!("{who} is busy right now. Try again"); }
    if has(&["connection refused", "connection error", "enotfound", "econnre", "unable to connect", "network error", "fetch failed", "could not resolve", "getaddrinfo", "error sending request"]) {
        return format!("Could not reach {who}. Are you online?");
    }
    if has(&["unrecognized flag", "unexpected argument", "unknown argument", "unknown option", "unrecognized option"]) { return format!("{who} is too old for Isle. Update it and try again"); }
    if status == 403 { return format!("{who} does not allow this with your account"); }
    let m: String = message.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(160).collect();
    if m.is_empty() { format!("{who} stopped without an answer. Try again") } else { format!("{who}: {m}") }
}

/// The inverse of `platform::base64`.
pub fn unbase64(s: &str) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(s.len() / 4 * 3);
    let (mut acc, mut bits) = (0u32, 0u32);
    for c in s.bytes() {
        let v = match c { b'A'..=b'Z' => c - b'A', b'a'..=b'z' => c - b'a' + 26, b'0'..=b'9' => c - b'0' + 52, b'+' => 62, b'/' => 63, b'=' | b'\n' | b'\r' => continue, _ => return None };
        acc = acc << 6 | v as u32;
        bits += 6;
        if bits >= 8 { bits -= 8; out.push((acc >> bits) as u8); acc &= (1 << bits) - 1; }
    }
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lines_survive_any_split() {
        let text = "data: {\"a\":\"héllo 🌊\"}\r\n\r\ndata: ñ\nlast";
        for size in 1..=text.len() {
            let (mut l, mut got) = (Lines::default(), vec![]);
            for c in text.as_bytes().chunks(size) { l.push(c); while let Some(x) = l.next() { got.push(x); } }
            got.extend(l.rest());
            assert_eq!(got, ["data: {\"a\":\"héllo 🌊\"}", "", "data: ñ", "last"], "chunks of {size}");
        }
    }
    #[test]
    fn a_line_that_never_ends_is_dropped() {
        let mut l = Lines::default();
        for _ in 0..70 { l.push(&[b'x'; 65536]); assert!(l.next().is_none()); }
        assert!(l.buf.len() <= LONGEST);
    }
    #[test]
    fn openai_lines() {
        let t = |s: &str| openai(&format!("data: {s}"));
        assert_eq!(t(r#"{"choices":[{"delta":{"content":"Hi"}}]}"#), Piece::Text("Hi".into()));
        assert_eq!(openai(r#"data:{"choices":[{"delta":{"content":"no space"}}]}"#), Piece::Text("no space".into()));
        assert_eq!(t(r#"{"choices":[{"delta":{"content":"","reasoning":"hmm"}}]}"#), Piece::Nothing);
        assert_eq!(t(r#"{"choices":[{"delta":{"reasoning_content":"hmm"}}]}"#), Piece::Nothing);
        assert_eq!(t(r#"{"choices":[{"delta":{"content":[{"type":"thinking","thinking":[]},{"type":"text","text":"A"}]}}]}"#), Piece::Text("A".into()));
        assert_eq!(t(r#"{"choices":[],"usage":{}}"#), Piece::Nothing);
        assert_eq!(t("[DONE]"), Piece::End);
        assert_eq!(openai(": OPENROUTER PROCESSING"), Piece::Nothing);
        assert_eq!(t(r#"{"error":{"code":429,"message":"slow down"}}"#), Piece::Fail { kind: "429".into(), message: "slow down".into() });
    }
    #[test]
    fn anthropic_lines() {
        assert_eq!(anthropic(r#"data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hi"}}"#), Piece::Text("Hi".into()));
        assert_eq!(anthropic(r#"data: {"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"hmm"}}"#), Piece::Nothing);
        assert_eq!(anthropic("event: message_stop"), Piece::Nothing);
        assert_eq!(anthropic(r#"data: {"type":"message_stop"}"#), Piece::End);
        assert_eq!(anthropic(r#"data: {"type":"message_delta","delta":{"stop_reason":"refusal"}}"#), Piece::Refused);
        assert_eq!(anthropic(r#"data: {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}"#), Piece::Fail { kind: "overloaded_error".into(), message: "Overloaded".into() });
    }
    #[test]
    fn thinking_in_the_answer_is_dropped() {
        for (from, to) in [("<think>a <b> c</think>\n\nYes 🌊", "Yes 🌊"), ("Hello <think>", "Hello <think>"), ("<thinking>x</thinking>ok", "ok"), ("<th", "<th"), ("< 5", "< 5"), ("<think>é never closed é é é é é é é", "")] {
            for size in 1..=from.chars().count() {
                let (mut f, chars) = (NoThink::default(), from.chars().collect::<Vec<_>>());
                let mut got: String = chars.chunks(size).map(|c| f.push(&c.iter().collect::<String>())).collect();
                got += &f.end();
                assert_eq!(got, to, "{from} in pieces of {size}");
            }
        }
    }
    #[test]
    fn errors_read_well() {
        let f = |s, k, m| friendly("OpenAI", None, "gpt-x", s, k, m);
        assert_eq!(f(401, "invalid_request_error invalid_api_key", "Incorrect API key provided: sk-abc"), "OpenAI did not accept the key. Check it in Settings");
        assert_eq!(f(429, "insufficient_quota", "You exceeded your current quota"), "Your OpenAI account is out of credit");
        assert_eq!(f(429, "rate_limit_exceeded", "Rate limit reached"), "You have reached your OpenAI limit for now. Try again a little later");
        assert_eq!(f(404, "", ""), "OpenAI does not have the model gpt-x");
        assert_eq!(f(529, "overloaded_error", "Overloaded"), "OpenAI is busy right now. Try again");
        assert_eq!(f(400, "", "Bad\n  thing"), "OpenAI: Bad thing");
        let c = |m| friendly("Claude Code", Some("claude"), "nope-1", 0, "", m);
        assert!(c("Not logged in · Please run /login").contains("not signed in"));
        assert_eq!(c("There's an issue with the selected model (nope-1). It may not exist"), "Claude Code does not have the model nope-1");
        assert_eq!(c("API Error: Connection refused - a firewall or proxy"), "Could not reach Claude Code. Are you online?");
        assert_eq!(friendly("OpenCode", Some("opencode"), "m", 429, "provider.free-limit", "Free usage limit reached."), "You have reached your OpenCode limit for now. Try again a little later");
    }
    #[test]
    fn base64_back() {
        for s in [&b""[..], b"f", b"fo", b"foo", &[0u8, 255, 128, 7, 9][..]] { assert_eq!(unbase64(&crate::platform::base64(s)).unwrap(), s); }
        assert!(unbase64("a$b").is_none());
    }
}
