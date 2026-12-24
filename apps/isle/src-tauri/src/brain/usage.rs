//! What the models used, counted by Isle for Isle alone: numbers by day, model and purpose in `usage.json` on this
//! computer. No words are kept, and nothing of it is sent anywhere.
use super::tools::private_file;
use super::Ask;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// One answer. `input` is everything the model read, `cached` the part of it that it still knew.
#[derive(Serialize, Default, Clone, Debug, PartialEq)]
pub struct Used { pub model: String, pub input: u64, pub cached: u64, pub output: u64 }

impl Used {
    /// Takes what one event of a stream says about it, in any of the shapes the services use. Numbers only grow.
    pub fn take(&mut self, v: &Value) {
        let model = [&v["message"]["model"], &v["model"]].into_iter().find_map(|m| m.as_str()).unwrap_or("");
        if !model.is_empty() && model.len() < 200 { self.model = model.into(); }
        let Some(u) = [&v["usage"], &v["message"]["usage"], &v["part"]["tokens"], &v["stats"]].into_iter().find(|u| u.is_object()) else { return };
        let n = |x: &Value| x.as_u64().unwrap_or(0);
        let (mut input, output) = (n(&u["input_tokens"]).max(n(&u["prompt_tokens"])).max(n(&u["input"])), n(&u["output_tokens"]).max(n(&u["completion_tokens"])).max(n(&u["output"]) + n(&u["reasoning"])));
        let read = n(&u["cache_read_input_tokens"]).max(n(&u["cache"]["read"]));
        input += read + n(&u["cache_creation_input_tokens"]).max(n(&u["cache"]["write"])); // these two leave it out of the sum, the others count it in
        self.input = self.input.max(input);
        self.cached = self.cached.max(read).max(n(&u["cached_input_tokens"])).max(n(&u["prompt_tokens_details"]["cached_tokens"])).max(n(&u["cached"]));
        self.output = self.output.max(output);
    }
    pub fn line(&mut self, l: &str) {
        if !["\"usage\"", "\"tokens\"", "\"stats\""].iter().any(|w| l.contains(w)) { return; }
        if let Ok(v) = serde_json::from_str::<Value>(l.strip_prefix("data:").unwrap_or(l).trim()) { self.take(&v); }
    }
}

#[derive(Serialize, Deserialize, Default, Clone, Debug, PartialEq)]
#[serde(default)]
pub struct Row {
    pub provider: String,
    pub model: String,
    /// "ask", "job" or "dictate".
    pub what: String,
    pub answers: u64,
    pub input: u64,
    pub cached: u64,
    pub output: u64,
    /// Answers whose numbers are worked out from the length of the text, because nobody told.
    pub about: u64,
    /// Tokens by the hour of the day, read and written together. Days counted by older versions have none.
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub hours: BTreeMap<u8, u64>,
}
#[derive(Serialize, Deserialize, Default, Clone, Debug)]
#[serde(default)]
pub struct Book { pub days: BTreeMap<String, Vec<Row>> }

/// More than a year of days.
const KEEP: usize = 400;
static WRITING: Mutex<()> = Mutex::new(());
fn file() -> PathBuf { if cfg!(test) { std::env::temp_dir().join("isle-usage-test.json") } else { crate::platform::app_data_dir().join("usage.json") } }
fn day_ok(d: &str) -> bool { d.len() == 10 && d.bytes().enumerate().all(|(i, b)| if i == 4 || i == 7 { b == b'-' } else { b.is_ascii_digit() }) }

fn load_from(p: &Path) -> Book { std::fs::read_to_string(p).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default() }
fn save(p: &Path, b: &Book) -> std::io::Result<()> {
    if let Some(d) = p.parent() { std::fs::create_dir_all(d)?; }
    let tmp = p.with_extension("tmp");
    private_file(&tmp)?.write_all(&serde_json::to_vec(b).unwrap_or_default())?;
    std::fs::rename(&tmp, p)
}

/// What one answer came to, and whether that is worked out from the length of the text because nobody told. `wrote`: how many
/// letters came back. An answer that never began costs nothing.
pub fn came_to(ask: &Ask, used: &Used, wrote: usize) -> Option<(Used, bool)> {
    if used.input == 0 && wrote == 0 { return None; }
    let about = used.input == 0;
    let input = if about { ask.turns.iter().map(|t| t.text.len() / 4 + if t.image.is_some() { 1200 } else { 0 }).sum::<usize>() as u64 + ask.system.len() as u64 / 4 } else { used.input };
    let output = used.output.max(wrote as u64 / 4); // cut off in the middle: the sum never came
    let model = [&used.model, &ask.model].into_iter().find(|m| !m.is_empty()).cloned().unwrap_or_default();
    Some((Used { model, input, cached: used.cached.min(input), output }, about))
}
/// Writes one answer down.
pub fn note(ask: &Ask, used: &Used, wrote: usize) { note_at(&file(), ask, used, wrote) }
fn note_at(p: &Path, ask: &Ask, used: &Used, wrote: usize) {
    if !day_ok(&ask.day) { return; }
    let Some((Used { model, input, cached, output }, about)) = came_to(ask, used, wrote) else { return };
    let what = match ask.what.as_str() { w @ ("job" | "dictate") => w, _ => "ask" };
    let _one = WRITING.lock().unwrap();
    let mut b = load_from(p);
    let day = b.days.entry(ask.day.clone()).or_default();
    let i = day.iter().position(|r| r.provider == ask.provider && r.model == model && r.what == what).unwrap_or_else(|| { day.push(Row { provider: ask.provider.clone(), model, what: what.into(), ..Default::default() }); day.len() - 1 });
    let r = &mut day[i];
    (r.answers, r.input, r.cached, r.output, r.about) = (r.answers + 1, r.input + input, r.cached + cached, r.output + output, r.about + about as u64);
    if let Some(h) = ask.hour.filter(|h| *h < 24) { *r.hours.entry(h).or_default() += input + output; }
    while b.days.len() > KEEP { b.days.pop_first(); }
    let _ = save(p, &b);
}

pub fn all() -> Book { load_from(&file()) }
pub fn clear() -> Result<(), String> {
    let _one = WRITING.lock().unwrap();
    match std::fs::remove_file(file()) { Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err("Isle could not clear that".into()), _ => Ok(()) }
}

#[cfg(test)]
mod tests {
    use super::*;
    use super::super::Turn;
    fn used(lines: &[&str]) -> Used { let mut u = Used::default(); lines.iter().for_each(|l| u.line(l)); u }
    fn is(model: &str, input: u64, cached: u64, output: u64) -> Used { Used { model: model.into(), input, cached, output } }
    #[test]
    fn every_service_is_understood() {
        assert_eq!(used(&[r#"data: {"type":"message_start","message":{"model":"claude-haiku-5-5","usage":{"input_tokens":12,"cache_read_input_tokens":4000,"cache_creation_input_tokens":300,"output_tokens":1}}}"#, r#"data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":88}}"#]), is("claude-haiku-5-5", 4312, 4000, 88));
        assert_eq!(used(&[r#"data: {"model":"gpt-6-luna","choices":[{"delta":{"content":"x"}}],"usage":null}"#, r#"data: {"model":"gpt-6-luna","choices":[],"usage":{"prompt_tokens":900,"completion_tokens":40,"prompt_tokens_details":{"cached_tokens":512}}}"#]), is("gpt-6-luna", 900, 512, 40));
        assert_eq!(used(&[r#"{"type":"turn.completed","usage":{"input_tokens":700,"cached_input_tokens":600,"output_tokens":9}}"#]), is("", 700, 600, 9));
        assert_eq!(used(&[r#"{"type":"step_finish","part":{"tokens":{"input":10,"output":5,"reasoning":2,"cache":{"read":100,"write":20}}}}"#]), is("", 130, 100, 7));
        assert_eq!(used(&[r#"{"type":"result","status":"success","stats":{"total_tokens":30,"input_tokens":20,"output_tokens":10,"cached":4}}"#, "data: [DONE]", r#"not json "usage""#]), is("", 20, 4, 10));
    }
    #[test]
    fn answers_add_up_by_day_model_and_purpose() {
        let p = std::env::temp_dir().join(format!("isle-usage-{}.json", std::process::id()));
        let _ = std::fs::remove_file(&p);
        let mut a = Ask { id: "1".into(), provider: "claude".into(), model: "haiku".into(), system: "x".repeat(400), turns: vec![Turn { role: "user".into(), text: "y".repeat(40), image: None }], max_tokens: 9, what: "job".into(), day: "2026-12-24".into(), hour: Some(9) };
        note_at(&p, &a, &is("claude-haiku-5-5", 100, 80, 7), 28);
        a.hour = Some(22); note_at(&p, &a, &is("claude-haiku-5-5", 50, 0, 1), 400); a.hour = Some(24); // no such hour
        note_at(&p, &a, &Used::default(), 40);
        note_at(&p, &a, &Used::default(), 0); // never began
        a.day = "../../x".into(); note_at(&p, &a, &is("m", 1, 0, 1), 4);
        let b = load_from(&p);
        assert_eq!(b.days.len(), 1);
        assert_eq!(b.days["2026-12-24"], vec![Row { provider: "claude".into(), model: "claude-haiku-5-5".into(), what: "job".into(), answers: 2, input: 150, cached: 80, output: 107, about: 0, hours: BTreeMap::from([(9, 107), (22, 150)]) }, Row { provider: "claude".into(), model: "haiku".into(), what: "job".into(), answers: 1, input: 110, cached: 0, output: 10, about: 1, hours: BTreeMap::new() }]);
        let _ = std::fs::remove_file(&p);
    }
}
