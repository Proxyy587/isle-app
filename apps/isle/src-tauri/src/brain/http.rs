//! Models behind an address: the big services with the person's own key, and servers on this computer.
//! Uses the system's curl, so no TLS stack is added. Address, key and form go in on stdin, never in the process list.
use super::parse::{self, Lines, NoThink, Piece};
use super::store::Store;
use super::tools::{self, Temp};
use super::{Ask, Job, Turn};
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::time::Duration;

pub const OLLAMA: &str = "127.0.0.1:11434";
pub const LMSTUDIO: &str = "127.0.0.1:1234";

/// Where one provider lives.
pub struct Target { pub id: &'static str, pub name: &'static str, pub base: String, pub key: String }

pub fn target(id: &str, s: &Store) -> Result<Target, String> {
    let (id, name, base) = match id {
        "openrouter" => ("openrouter", "OpenRouter", "https://openrouter.ai/api/v1"),
        "anthropic" => ("anthropic", "Anthropic", "https://api.anthropic.com/v1"),
        "openai" => ("openai", "OpenAI", "https://api.openai.com/v1"),
        "google" => ("google", "Google", "https://generativelanguage.googleapis.com/v1beta/openai"),
        "groq" => ("groq", "Groq", "https://api.groq.com/openai/v1"),
        "ollama" => ("ollama", "Ollama", "http://127.0.0.1:11434/v1"),
        "lmstudio" => ("lmstudio", "LM Studio", "http://127.0.0.1:1234/v1"),
        "custom" if s.base.is_empty() => return Err("Add the address of your server in Settings".into()),
        "custom" => ("custom", "Custom server", s.base.as_str()),
        _ => return Err("Choose a model in Settings".into()),
    };
    let key = s.keys.get(id).cloned().unwrap_or_default();
    if key.is_empty() && !matches!(id, "ollama" | "lmstudio" | "custom") { return Err(format!("Add your {name} key in Settings")); }
    Ok(Target { id, name, base: base.into(), key })
}

/// How to ask each model to think as little as it allows. The flag: it may still think, so leave room for that in the token limit.
fn quick(id: &str, model: &str) -> (Value, bool) {
    let m = model.rsplit('/').next().unwrap_or(model);
    let can_stop = ["gpt-6-luna", "gpt-6-sol", "gpt-6.1-terra", "claude-haiku-5.5", "deepseek-v4", "qwen4", "gpt-5.6", "mistral-large-4"].iter().any(|p| m.starts_with(p)) && !m.contains("-pro");
    let old_chat = ["gpt-4", "gpt-3"].iter().any(|p| m.starts_with(p));
    match id {
        "openai" if old_chat => (json!({}), false),
        "openai" => (json!({ "reasoning_effort": if can_stop { "none" } else { "low" } }), !can_stop),
        "openrouter" => (json!({ "reasoning": { "effort": if can_stop { "none" } else { "low" }, "exclude": true }, "provider": { "sort": "latency" } }), !can_stop),
        "google" => (json!({ "reasoning_effort": if m.starts_with("gemini-helium") { "minimal" } else { "low" } }), true),
        "groq" if m.starts_with("gpt-oss") => (json!({ "reasoning_effort": "low", "include_reasoning": false }), true),
        "groq" if m.starts_with("qwen") => (json!({ "reasoning_effort": "none", "reasoning_format": "hidden" }), false),
        "ollama" => (json!({ "reasoning_effort": "none" }), false),
        "anthropic" if m.starts_with("claude-haiku-5") => (json!({ "thinking": { "type": "disabled" }, "output_config": { "effort": "low" } }), false),
        "anthropic" if ["claude-haiku-4", "claude-3", "claude-sonnet-4-5"].iter().any(|p| m.starts_with(p)) => (json!({}), false),
        "anthropic" => (json!({ "output_config": { "effort": "low" } }), true),
        _ => (json!({}), false),
    }
}

/// Plain text, or a picture and text, the way this service wants it.
fn content(id: &str, t: &Turn) -> Value {
    let Some(j) = t.image.as_deref().and_then(super::pictures::get) else { return t.text.as_str().into() };
    let data = crate::platform::base64(&j);
    if id == "anthropic" { return json!([{ "type": "image", "source": { "type": "base64", "media_type": "image/jpeg", "data": data } }, { "type": "text", "text": t.text }]); }
    json!([{ "type": "text", "text": t.text }, { "type": "image_url", "image_url": { "url": format!("data:image/jpeg;base64,{data}") } }])
}

/// The request body. `plain` leaves out everything optional, for models that refuse one of the extras.
pub fn body(id: &str, model: &str, system: &str, turns: &[Turn], max: u32, plain: bool) -> Value {
    let (extra, thinks) = quick(id, model);
    let max = max.clamp(16, 16_000) + if thinks { 4_000 } else { 0 };
    let mut msgs: Vec<Value> = turns.iter().map(|t| json!({ "role": t.role, "content": content(id, t) })).collect();
    let mut b = json!({ "model": model, "stream": true });
    if id == "anthropic" {
        b["max_tokens"] = max.into();
        // Marked for caching: the same instructions come with every question, and reading them back is faster and cheaper.
        if !system.is_empty() { b["system"] = json!([{ "type": "text", "text": system, "cache_control": { "type": "ephemeral" } }]); }
    } else {
        b[if matches!(id, "openai" | "groq") || (id == "custom" && plain) { "max_completion_tokens" } else { "max_tokens" }] = max.into();
        if !system.is_empty() { msgs.insert(0, json!({ "role": "system", "content": system })); }
    }
    // Says at the end how much was used. Unknown to some servers, so it goes with the extras.
    if id != "anthropic" && !plain { b["stream_options"] = json!({ "include_usage": true }); }
    b["messages"] = msgs.into();
    if let (false, Value::Object(x)) = (plain, extra) { b.as_object_mut().unwrap().extend(x); }
    b
}

/// One line of a curl config file. Inside quotes curl reads backslash escapes.
pub fn opt(name: &str, value: &str) -> String {
    let mut v = String::with_capacity(value.len() + 8);
    for c in value.chars() {
        match c { '"' => v.push_str("\\\""), '\\' => v.push_str("\\\\"), '\n' => v.push_str("\\n"), '\r' => v.push_str("\\r"), '\t' => v.push_str("\\t"), c if c.is_control() => {}, c => v.push(c) }
    }
    format!("{name} = \"{v}\"\n")
}
fn auth(t: &Target) -> String {
    if t.id == "anthropic" { return opt("header", &format!("x-api-key: {}", t.key)) + &opt("header", "anthropic-version: 2026-10-21"); }
    if t.key.is_empty() { String::new() } else { opt("header", &format!("Authorization: Bearer {}", t.key)) }
}

/// Printed by curl after the body, so the status arrives on the same pipe. Reads as a comment in an event stream.
pub const STATUS: &str = ":isle-status ";

pub fn curl(cfg: &str, longest: u32, quiet: u32, job: Option<&Job>) -> Result<(tools::Owned, std::process::ChildStdout), String> {
    let (longest, quiet) = (longest.to_string(), quiet.to_string());
    let mut c = tools::command(std::path::Path::new("curl"), &tools::folder("tmp"));
    c.args(["-sSN", "--connect-timeout", "10", "--max-time", &longest, "--speed-limit", "1", "--speed-time", &quiet, "--proto", "=http,https", "-w", &format!("\\n{STATUS}%{{http_code}}\\n"), "--config", "-"]);
    let (me, mut i, o) = tools::spawn(c, false).map_err(|_| "Isle needs curl, and it is missing on this computer")?;
    if let Some(j) = job { j.stop_with(me.0.clone()); }
    let _ = i.write_all(cfg.as_bytes()); // a failure shows up as curl's exit code
    Ok((me, o))
}

/// curl's own exit code in plain words.
fn unreachable(t: &Target, code: Option<i32>) -> String {
    let near = matches!(t.id, "ollama" | "lmstudio");
    match code {
        Some(5..=7) if near => format!("{} is not running. Open it and try again", t.name),
        Some(5..=7) => format!("Could not reach {}. Are you online?", t.name),
        Some(28) => format!("{} took too long to answer", t.name),
        Some(35 | 51 | 53 | 54 | 58 | 59 | 60 | 77) => format!("Could not make a safe connection to {}", t.name),
        _ => format!("The connection to {} was lost. Try again", t.name),
    }
}

struct Refusal { status: u16, kind: String, message: String }
enum Bad { Said(Refusal), Other(String) }

fn attempt(t: &Target, ask: &Ask, job: &Job, plain: bool, out: &mut dyn FnMut(&str)) -> Result<(), Bad> {
    let payload = body(t.id, &ask.model, &ask.system, &ask.turns, ask.max_tokens, plain);
    let file = Temp::new("json", payload.to_string().as_bytes()).map_err(Bad::Other)?;
    let path = if t.id == "anthropic" { "messages" } else { "chat/completions" };
    let cfg = opt("url", &format!("{}/{path}", t.base)) + &auth(t) + &opt("header", "Content-Type: application/json") + &opt("data-binary", &format!("@{}", file.name()));
    let near = matches!(t.id, "ollama" | "lmstudio" | "custom"); // a local model may first have to be read from disk
    let (me, mut pipe) = curl(&cfg, 600, if near { 240 } else { 60 }, Some(job)).map_err(Bad::Other)?;
    let read = if t.id == "anthropic" { parse::anthropic } else { parse::openai };
    let (mut lines, mut think, mut raw, mut status, mut any) = (Lines::default(), NoThink::default(), String::new(), 0u16, false);
    let mut chunk = [0u8; 16 * 1024];
    let mut say = |s: &str, any: &mut bool| if !s.is_empty() { *any = true; out(s) };
    loop {
        let n = pipe.read(&mut chunk).unwrap_or(0);
        if n == 0 { break; }
        job.beat();
        lines.push(&chunk[..n]);
        while let Some(l) = lines.next() {
            if let Some(s) = l.strip_prefix(STATUS) { status = s.trim().parse().unwrap_or(0); continue; }
            job.count(|u| u.line(&l));
            match read(&l) {
                Piece::Text(x) => { let x = think.push(&x); say(&x, &mut any) }
                Piece::End => { say(&think.end(), &mut any); return if any { Ok(()) } else { Err(Bad::Other(format!("{} sent an empty answer. Try again", t.name))) }; }
                Piece::Refused => return Err(Bad::Other("The model declined to answer that".into())),
                Piece::Fail { kind, message } => return Err(Bad::Said(Refusal { status: 0, kind, message })),
                Piece::Nothing if !l.starts_with("data:") && !l.starts_with("event:") && !l.starts_with(':') && raw.len() < 64 * 1024 => { raw.push_str(&l); raw.push('\n'); }
                Piece::Nothing => {}
            }
        }
    }
    let code = me.0.code();
    if status >= 400 || (status != 0 && code == Some(0) && !any) {
        let v = serde_json::from_str::<Value>(raw.trim()).unwrap_or(Value::Null);
        if let (true, Some(x)) = (status < 300, parse::whole(&v)) { say(&x, &mut any); return Ok(()); } // the server ignored "stream"
        let (kind, message) = parse::error_of(&v).unwrap_or_default();
        return Err(Bad::Said(Refusal { status, kind, message }));
    }
    if code != Some(0) { return Err(Bad::Other(unreachable(t, code))); }
    say(&think.end(), &mut any);
    Ok(())
}

pub fn ask(t: &Target, ask: &Ask, job: &Job, out: &mut dyn FnMut(&str)) -> Result<(), String> {
    if ask.model.is_empty() { return Err(format!("Choose a model for {} in Settings", t.name)); }
    let mut any = false;
    let mut res = attempt(t, ask, job, false, &mut |s| { any = true; out(s) });
    // A model that does not know one of the speed settings says so with a 400. Ask again without them.
    if let (Err(Bad::Said(r)), false) = (&res, any || job.stopped()) {
        let m = r.message.to_lowercase();
        if matches!(r.status, 400 | 422) && ["reason", "effort", "think", "max_tokens", "max_completion_tokens", "unsupported", "unknown", "unrecognized", "not permitted", "extra", "stream_options"].iter().any(|w| m.contains(w)) {
            res = attempt(t, ask, job, true, out);
        }
    }
    // A model without eyes refuses the picture: it can still work from the list of what is on the screen.
    if let (Err(Bad::Said(r)), false, true) = (&res, any || job.stopped(), ask.turns.iter().any(|t| t.image.is_some())) {
        let m = r.message.to_lowercase();
        if (400..=422).contains(&r.status) && ["image", "vision", "multimodal", "content type", "must be a string"].iter().any(|w| m.contains(w)) {
            let blind = Ask { turns: ask.turns.iter().map(|t| Turn { image: None, ..t.clone() }).collect(), ..ask.clone() };
            res = attempt(t, &blind, job, false, out);
        }
    }
    res.map_err(|e| match e {
        Bad::Other(s) => s,
        Bad::Said(r) => {
            let safe = if t.key.is_empty() { r.message } else { r.message.replace(&t.key, "your key") };
            parse::friendly(t.name, None, &ask.model, r.status, &r.kind, &safe)
        }
    })
}

/// A short request whose whole answer is wanted. Gives the status and the body.
fn fetch(t: &Target, cfg: &str, longest: u32) -> Result<(u16, Value), String> {
    let (me, pipe) = curl(cfg, longest, longest, None)?;
    let mut text = Vec::new();
    let _ = pipe.take(4 << 20).read_to_end(&mut text);
    let text = String::from_utf8_lossy(&text);
    let (body, status) = text.rsplit_once(STATUS).unwrap_or((&text, "0"));
    match status.trim().parse().unwrap_or(0) { 0 => Err(unreachable(t, me.0.code())), s => Ok((s, serde_json::from_str(body.trim()).unwrap_or(Value::Null))) }
}

/// Hand a JSON text to a web address, and give back only the status. `longest`: seconds for all of it.
pub fn post_json(url: &str, body: &str, longest: u32) -> Result<u16, String> { post(url, &["Content-Type: application/json"], "json", body.as_bytes(), longest, "location\n") }
/// The same for anything else, with headers of its own. It is not sent on to another address.
pub fn post_bytes(url: &str, headers: &[&str], body: &[u8], longest: u32) -> Result<u16, String> { post(url, headers, "bin", body, longest, "") }
fn post(url: &str, headers: &[&str], ext: &str, body: &[u8], longest: u32, more: &str) -> Result<u16, String> {
    let file = Temp::new(ext, body)?;
    let cfg = opt("url", url) + &headers.iter().map(|h| opt("header", h)).collect::<String>() + &opt("user-agent", "Isle (notch app)") + more + &opt("data-binary", &format!("@{}", file.name()));
    let (me, pipe) = curl(&cfg, longest, 30, None)?;
    let mut text = Vec::new();
    let _ = pipe.take(1 << 20).read_to_end(&mut text);
    let status = String::from_utf8_lossy(&text).rsplit_once(STATUS).and_then(|(_, s)| s.trim().parse().ok()).unwrap_or(0);
    if status != 0 { return Ok(status); }
    Err(match me.0.code() { Some(5..=7) => "Could not connect. Are you online?", Some(28) => "It took too long. Try again", _ => "The connection was lost. Try again" }.into())
}

/// Models a "custom" server offers. Empty when it does not say.
pub fn models_of(t: &Target) -> Vec<String> {
    fetch(t, &(opt("url", &format!("{}/models", t.base)) + &auth(t)), 5).map(|(_, v)| names(&v)).unwrap_or_default()
}
fn names(v: &Value) -> Vec<String> {
    let list = v["data"].as_array().or(v["models"].as_array());
    list.into_iter().flatten().filter_map(|m| m["id"].as_str().or(m["name"].as_str())).filter(|n| !n.contains("embed") && !n.contains("whisper")).take(60).map(String::from).collect()
}

/// Is a server on this computer there, and what can it run? Plain sockets with a short limit: this runs whenever Settings opens.
pub fn probe(addr: &str, path: &str) -> Option<Vec<String>> {
    let until = std::time::Instant::now() + Duration::from_millis(220);
    let mut s = std::net::TcpStream::connect_timeout(&addr.parse().ok()?, Duration::from_millis(100)).ok()?;
    s.write_all(format!("GET {path} HTTP/1.0\r\nHost: {addr}\r\nAccept: application/json\r\n\r\n").as_bytes()).ok()?;
    let (mut all, mut chunk) = (Vec::new(), [0u8; 8192]);
    loop {
        let left = until.checked_duration_since(std::time::Instant::now()).filter(|d| !d.is_zero());
        let Some(left) = left else { break };
        s.set_read_timeout(Some(left)).ok()?;
        match s.read(&mut chunk) { Ok(0) | Err(_) => break, Ok(n) => all.extend_from_slice(&chunk[..n]) }
        if all.len() > 1 << 20 { break; }
    }
    let text = String::from_utf8_lossy(&all);
    let (head, body) = text.split_once("\r\n\r\n").unwrap_or(("", ""));
    // Something else may be listening on that port: only a proper answer counts.
    let v = serde_json::from_str::<Value>(body).ok().filter(|v| head.contains(" 200") && (v["data"].is_array() || v["models"].is_array()))?;
    Some(names(&v))
}

/// Have Ollama read the model and the instructions now, so the first question does not wait for the disk.
pub fn warm_ollama(model: &str, system: &str) {
    let Ok(t) = target("ollama", &Store::default()) else { return };
    let mut b = body("ollama", model, system, &[Turn { role: "user".into(), text: "Hi".into(), image: None }], 16, false);
    b["max_tokens"] = 1.into();
    b["stream"] = false.into();
    let Ok(f) = Temp::new("json", b.to_string().as_bytes()) else { return };
    let _ = fetch(&t, &(opt("url", &format!("{}/chat/completions", t.base)) + &opt("header", "Content-Type: application/json") + &opt("data-binary", &format!("@{}", f.name()))), 120);
}

/// Speech to text with whichever key can do it, fastest first.
pub fn transcribe(s: &Store, wav: &[u8], lang: &str, vocab: &str) -> Result<String, String> {
    let Some(t) = ["groq", "openai", "custom"].iter().find_map(|id| target(id, s).ok()) else {
        return Err("Add a Groq or OpenAI key in Settings to turn speech into text here".into());
    };
    let file = Temp::new("wav", wav)?;
    let lang = lang.get(..2).filter(|l| l.bytes().all(|c| c.is_ascii_lowercase()) && lang.as_bytes().get(2).is_none_or(|c| *c == b'-' || *c == b'_')).unwrap_or("");
    let vocab: String = vocab.chars().map(|c| if c.is_control() || c == '<' || c == '>' { ' ' } else { c }).take(600).collect();
    let mut last = String::new();
    // OpenAI's older model stays as a second try until it is switched off in February 2027.
    let tries: &[(&str, &str)] = match t.id { "groq" => &[("whisper-large-v3-turbo", "language")], "openai" => &[("gpt-transcribe", "languages[]"), ("gpt-4o-mini-transcribe", "language")], _ => &[("whisper-1", "language")] };
    for (model, lang_field) in tries {
        let mut cfg = opt("url", &format!("{}/audio/transcriptions", t.base)) + &auth(&t) + &opt("form", &format!("file=@{};type=audio/wav", file.name())) + &opt("form-string", &format!("model={model}")) + &opt("form-string", "response_format=json");
        if !lang.is_empty() { cfg += &opt("form-string", &format!("{lang_field}={lang}")); }
        if !vocab.trim().is_empty() { cfg += &opt("form-string", &format!("prompt={}", vocab.trim())); }
        let (status, v) = fetch(&t, &cfg, 30)?;
        if let (true, Some(x)) = (status < 300, v["text"].as_str()) { return Ok(x.trim().to_string()); }
        let (kind, message) = parse::error_of(&v).unwrap_or_default();
        last = parse::friendly(t.name, None, model, status, &kind, &message.replace(&t.key, "your key"));
        if !matches!(status, 400 | 403 | 404) { break; }
    }
    Err(last)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn turns() -> Vec<Turn> { vec![Turn { role: "user".into(), text: "Hi".into(), image: None }] }

    #[test]
    fn bodies_ask_for_little_thinking() {
        let b = body("openai", "gpt-6-luna", "S", &turns(), 300, false);
        assert_eq!((b["reasoning_effort"].as_str(), b["max_completion_tokens"].as_u64(), b.get("max_tokens")), (Some("none"), Some(300), None));
        assert_eq!(b["messages"][0]["role"], "system");
        let b = body("openai", "gpt-6.2-sol", "", &turns(), 300, false);
        assert_eq!((b["reasoning_effort"].as_str(), b["max_completion_tokens"].as_u64()), (Some("low"), Some(4300)));
        assert_eq!(b["messages"].as_array().unwrap().len(), 1);
        assert!(body("openai", "gpt-6.2-sol", "", &turns(), 300, true).get("reasoning_effort").is_none());
        let b = body("anthropic", "claude-haiku-5-5", "S", &turns(), 300, false);
        assert_eq!((b["system"][0]["cache_control"]["type"].as_str(), b["thinking"]["type"].as_str(), b["max_tokens"].as_u64()), (Some("ephemeral"), Some("disabled"), Some(300)));
        let b = body("anthropic", "claude-opus-5-6", "S", &turns(), 300, false);
        assert_eq!((b["output_config"]["effort"].as_str(), b.get("thinking")), (Some("low"), None));
        assert_eq!(body("openrouter", "anthropic/claude-haiku-5.5", "S", &turns(), 300, false)["reasoning"]["effort"], "none");
        assert_eq!(body("google", "gemini-helium", "S", &turns(), 300, false)["reasoning_effort"], "minimal");
        assert_eq!(body("groq", "openai/gpt-oss-20b", "S", &turns(), 300, false)["include_reasoning"], false);
    }
    #[test]
    fn config_lines_cannot_be_broken_out_of() {
        assert_eq!(opt("header", "a\"b\\c\nurl = x"), "header = \"a\\\"b\\\\c\\nurl = x\"\n");
    }
    #[test]
    fn a_key_is_needed_except_on_this_computer() {
        let s = Store::default();
        assert!(target("groq", &s).err().unwrap().contains("Groq key"));
        assert!(target("custom", &s).is_err() && target("nope", &s).is_err());
        assert_eq!(target("ollama", &s).ok().unwrap().base, "http://127.0.0.1:11434/v1");
    }
}
