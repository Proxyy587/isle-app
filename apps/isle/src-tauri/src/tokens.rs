//! How many tokens the coding agents of this computer used, by day (docs/isle/agents-widget.md). Only after the person has
//! switched it on: Claude Code, Codex and Gemini CLI write a log of every session, and each answer in it says what it came
//! to. Isle takes four things from an answer: when, which model, how many tokens, and its number, so that it is never counted
//! twice. What was said is passed over unread by the parser and is never kept, shown or sent; files with a sign-in are never
//! opened. opencode tells its numbers itself when asked.
use crate::brain::tools;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

/// A quarter of an hour: fine enough for midnight to fall on an edge in every time zone.
const SLOT: u64 = 900_000;
const DAY: u32 = 96;
/// The numbers stay for over a year; what has been counted is remembered for as long as an old session may be taken up again.
const KEEP: u32 = 400 * DAY;
const MEMORY: u32 = 90 * DAY;

#[derive(Serialize, Deserialize, Default, Clone, Debug, PartialEq)]
struct Row { who: String, model: String, all: u64, again: u64, answers: u64 }
/// How far a log has been read, and what its next lines need to be understood.
#[derive(Serialize, Deserialize, Default, Clone)]
struct At { at: u64, #[serde(default)] model: String, #[serde(default)] total: u64 }
#[derive(Serialize, Deserialize, Default)]
struct Book { slots: BTreeMap<u32, Vec<Row>>, last: BTreeMap<String, u64>, files: HashMap<u64, At>, seen: HashMap<u64, (u32, u64)> }
struct Answer { at: u64, model: String, all: u64, again: u64, id: u64 }

fn key(parts: &[&str]) -> u64 { let mut h = blake3::Hasher::new(); for p in parts { h.update(p.as_bytes()); h.update(&[0]); } u64::from_le_bytes(h.finalize().as_bytes()[..8].try_into().unwrap()) }
/// "2026-12-23T10:40:06.699Z" in milliseconds.
fn time(s: &str) -> Option<u64> {
    let n = |a: usize, b: usize| s.get(a..b)?.parse::<i64>().ok();
    let (y, m, d) = (n(0, 4)?, n(5, 7)?, n(8, 10)?); let y = if m <= 2 { y - 1 } else { y }; let yoe = y.rem_euclid(400);
    let days = y.div_euclid(400) * 146_097 + yoe * 365 + yoe / 4 - yoe / 100 + (153 * ((m + 9) % 12) + 2) / 5 + d - 1 - 719_468;
    let ms = s.get(20..23).and_then(|x| x.parse().ok()).unwrap_or(0i64);
    u64::try_from((days * 86_400 + n(11, 13)? * 3600 + n(14, 16)? * 60 + n(17, 19)?) * 1000 + ms).ok()
}
fn now() -> u64 { SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0) }

impl Book {
    fn row(&mut self, slot: u32, who: &str, model: &str) -> &mut Row {
        let l = self.slots.entry(slot).or_default();
        let i = l.iter().position(|r| r.who == who && r.model == model).unwrap_or_else(|| { l.push(Row { who: who.into(), model: model.into(), ..Default::default() }); l.len() - 1 });
        &mut l[i]
    }
    /// An answer is written down once for every piece of it, and again when a session is copied. A later line may know more.
    fn add(&mut self, who: &str, a: Answer) {
        let slot = (a.at / SLOT) as u32; if a.all == 0 { return; }
        let before = self.seen.get(&a.id).map(|s| s.1);
        if before.is_some_and(|b| b >= a.all) { return; }
        let at = self.seen.get(&a.id).map_or(slot, |s| s.0); self.seen.insert(a.id, (at, a.all));
        let r = self.row(at, who, &a.model); r.all += a.all - before.unwrap_or(0);
        if before.is_none() { r.again += a.again; r.answers += 1; }
        let l = self.last.entry(who.into()).or_default(); *l = (*l).max(a.at);
    }
    fn tidy(&mut self, now: u64) { let t = (now / SLOT) as u32; self.slots = self.slots.split_off(&t.saturating_sub(KEEP)); self.seen.retain(|_, s| s.0 + MEMORY > t); }
}

fn has(line: &[u8], word: &[u8]) -> bool { line.windows(word.len()).any(|w| w == word) }
/// The names of the fields stand at the ends of a line, outside what was said, which can be megabytes long.
fn ends(l: &[u8], word: &str) -> bool { has(&l[l.len().saturating_sub(6000)..], word.as_bytes()) || has(&l[..l.len().min(1500)], word.as_bytes()) }

#[derive(Deserialize)] struct ClaudeLine { #[serde(rename = "type")] kind: String, #[serde(default)] timestamp: String, #[serde(default)] uuid: String, message: Option<ClaudeMessage> }
#[derive(Deserialize)] struct ClaudeMessage { id: Option<String>, #[serde(default)] model: String, usage: Option<ClaudeUse> }
#[derive(Deserialize, Default)] #[serde(default)] struct ClaudeUse { input_tokens: Option<u64>, cache_creation_input_tokens: Option<u64>, cache_read_input_tokens: Option<u64>, output_tokens: Option<u64> }
fn claude(l: &[u8], _: &mut At) -> Option<Answer> {
    if !ends(l, "\"type\":\"assistant\"") { return None; }
    let v: ClaudeLine = serde_json::from_slice(l).ok()?; let m = v.message.filter(|_| v.kind == "assistant")?; let u = m.usage?;
    let n = |x: Option<u64>| x.unwrap_or(0); let again = n(u.cache_read_input_tokens);
    if m.model == "<synthetic>" { return None; }
    Some(Answer { at: time(&v.timestamp)?, all: n(u.input_tokens) + n(u.cache_creation_input_tokens) + again + n(u.output_tokens), again, id: key(&["claude", m.id.as_deref().unwrap_or(&v.uuid)]), model: m.model })
}

#[derive(Deserialize)] struct CodexLine { #[serde(default)] timestamp: String, payload: Option<CodexPayload> }
#[derive(Deserialize)] struct CodexPayload { model: Option<String>, info: Option<CodexInfo> }
#[derive(Deserialize)] struct CodexInfo { total_token_usage: CodexUse, last_token_usage: CodexUse }
#[derive(Deserialize, Default)] #[serde(default)] struct CodexUse { cached_input_tokens: u64, total_tokens: u64 }
/// Codex names the model when a turn begins, and repeats the count when only the limits have changed.
fn codex(l: &[u8], at: &mut At) -> Option<Answer> {
    let head = &l[..l.len().min(300)]; let turn = has(head, b"\"turn_context\""); if !turn && !has(head, b"\"token_count\"") { return None; }
    let v: CodexLine = serde_json::from_slice(l).ok()?; let p = v.payload?;
    if turn { if let Some(m) = p.model { at.model = m; } return None; }
    let i = p.info?; let total = i.total_token_usage.total_tokens; if total == at.total { return None; } at.total = total;
    Some(Answer { at: time(&v.timestamp)?, model: at.model.clone(), all: i.last_token_usage.total_tokens, again: i.last_token_usage.cached_input_tokens, id: key(&["codex", &v.timestamp, &total.to_string()]) })
}

#[derive(Deserialize)] struct GeminiMessage { #[serde(default)] id: String, #[serde(default)] timestamp: String, #[serde(default)] model: String, tokens: Option<GeminiUse> }
#[derive(Deserialize, Default)] #[serde(default)] struct GeminiUse { cached: u64, total: u64 }
#[derive(Deserialize)] struct GeminiFile { #[serde(default)] messages: Vec<GeminiMessage> }
fn gemini_message(m: GeminiMessage) -> Option<Answer> { let t = m.tokens?; Some(Answer { at: time(&m.timestamp)?, all: t.total, again: t.cached, id: key(&["gemini", &m.id, &m.timestamp]), model: m.model }) }
fn gemini(l: &[u8], _: &mut At) -> Option<Answer> { if !has(l, b"\"tokens\"") { return None; } gemini_message(serde_json::from_slice(l).ok()?) }

/// Every log below a folder. Links are not followed.
fn logs(dir: &Path, deep: u8, ends: &[&str], out: &mut Vec<PathBuf>) {
    for e in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        let Ok(t) = e.file_type() else { continue }; let p = e.path();
        if t.is_dir() { if deep > 0 { logs(&p, deep - 1, ends, out); } } else if t.is_file() && p.extension().is_some_and(|x| ends.iter().any(|e| x == *e)) { out.push(p); }
    }
}
/// Reads what was added to a log since the last time. A line that is still being written waits for the next.
fn follow(p: &Path, at: &mut At, mut each: impl FnMut(&[u8], &mut At)) -> std::io::Result<bool> {
    let len = std::fs::metadata(p)?.len(); if len == at.at { return Ok(false); } if len < at.at { *at = At::default(); }
    let mut f = std::fs::File::open(p)?; f.seek(SeekFrom::Start(at.at))?; let mut r = BufReader::with_capacity(1 << 20, f); let mut l = Vec::new();
    loop { l.clear(); let n = r.read_until(b'\n', &mut l)?; if n == 0 || l.last() != Some(&b'\n') { return Ok(true); } each(&l, at); at.at += n as u64; }
}

struct Places { claude: Vec<PathBuf>, codex: Vec<PathBuf>, gemini: Vec<PathBuf> }
fn places() -> Places {
    let h = tools::home(); let own = |k: &str, d: &str| std::env::var_os(k).filter(|v| !v.is_empty()).map(PathBuf::from).unwrap_or_else(|| h.join(d));
    let c = own("CODEX_HOME", ".codex");
    Places { claude: vec![own("CLAUDE_CONFIG_DIR", ".claude").join("projects"), h.join(".config/claude/projects")], codex: vec![c.join("sessions"), c.join("archived_sessions")], gemini: vec![h.join(".gemini/tmp")] }
}
type Reader = fn(&[u8], &mut At) -> Option<Answer>;
/// True when something new was counted.
fn read(b: &mut Book, p: &Places) -> bool {
    let (mut news, mut there) = (false, HashSet::new());
    for (who, dirs, read) in [("claude", &p.claude, claude as Reader), ("codex", &p.codex, codex), ("gemini", &p.gemini, gemini)] {
        let mut l = Vec::new(); for d in dirs { logs(d, 6, if who == "gemini" { &["jsonl", "json"] } else { &["jsonl"] }, &mut l); }
        if who == "gemini" { l.retain(|f| f.parent().and_then(Path::file_name).is_some_and(|d| d == "chats")); }
        for f in l {
            let id = key(&[&f.to_string_lossy()]); if !there.insert(id) { continue; } let mut at = b.files.get(&id).cloned().unwrap_or_default();
            if f.extension().is_some_and(|x| x == "json") { // one piece, written anew every time
                let Ok(len) = std::fs::metadata(&f).map(|m| m.len()) else { continue }; if len == at.at || len > 64 << 20 { continue; }
                let Some(g) = std::fs::read(&f).ok().and_then(|t| serde_json::from_slice::<GeminiFile>(&t).ok()) else { continue };
                for a in g.messages.into_iter().filter_map(gemini_message) { b.add(who, a); } at.at = len; news = true;
            } else if follow(&f, &mut at, |l, at| if let Some(a) = read(l, at) { b.add(who, a) }).unwrap_or(false) { news = true; }
            b.files.insert(id, at);
        }
    }
    b.files.retain(|k, _| there.contains(k)); news
}

type Count = BTreeMap<String, (u64, u64, u64)>;
/// What opencode says about its last days: when they began, and how much each model came to.
fn opencode_says(raw: &str) -> Option<(u64, Count)> {
    let v: Value = serde_json::from_str(raw).ok()?; let n = |x: &Value| x.as_u64().unwrap_or(0);
    let mut c = Count::new();
    for m in v["models"].as_array()? { // one model stands there once for every way it was run
        let t = &m["tokens"]; let again = n(&t["cache"]["read"]); let s = c.entry(m["model"]["id"].as_str().unwrap_or("").to_string()).or_default();
        *s = (s.0 + n(&t["input"]) + n(&t["output"]) + n(&t["reasoning"]) + n(&t["cache"]["write"]) + again, s.1 + again, s.2 + n(&m["steps"]));
    }
    Some((v["range"]["from"].as_u64()?, c))
}
/// It only adds up "the last so many days", so a day is the difference between two answers.
fn opencode(b: &mut Book, ask: impl Fn(u32) -> Option<(u64, Count)>) -> bool {
    let Some((today, first)) = ask(1) else { return false }; let slot = |ms: u64| (ms / SLOT) as u32;
    let known = b.last.get("opencode:day") == Some(&today); let mut days = vec![(today, first.clone())];
    if !known { let mut sum = first; for n in 2..=30 { let Some((from, s)) = ask(n) else { return false }; days.push((from, s.iter().map(|(m, t)| { let o = sum.get(m).copied().unwrap_or_default(); (m.clone(), (t.0.saturating_sub(o.0), t.1.saturating_sub(o.1), t.2.saturating_sub(o.2))) }).collect())); sum = s; } }
    let mut news = !known;
    for (from, d) in days {
        let is: Vec<Row> = d.into_iter().filter(|(_, t)| t.0 > 0).map(|(model, (all, again, answers))| Row { who: "opencode".into(), model, all, again, answers }).collect();
        let l = b.slots.entry(slot(from)).or_default(); let was: Vec<Row> = l.iter().filter(|r| r.who == "opencode").cloned().collect();
        if was == is { continue; }
        if known { b.last.insert("opencode".into(), now()); } // it grew while Isle was looking
        l.retain(|r| r.who != "opencode"); l.extend(is); news = true;
    }
    b.last.insert("opencode:day".into(), today); news
}
fn ask_opencode(p: &Path, days: u32) -> Option<(u64, Count)> {
    let mut c = tools::command(p, &tools::folder("cwd")); c.args(["stats", "--json", "--days", &days.to_string()]).env("OPENCODE_DISABLE_AUTOUPDATE", "1");
    let (_own, i, o) = tools::spawn(c, true).ok()?; drop(i);
    let (tx, rx) = std::sync::mpsc::channel(); std::thread::spawn(move || { let mut s = String::new(); let _ = o.take(1 << 22).read_to_string(&mut s); let _ = tx.send(s); });
    opencode_says(&rx.recv_timeout(Duration::from_secs(8)).ok()?)
}

struct Live { book: Book, looked: Instant, asked: Option<Instant>, saved: Option<Instant>, unsaved: bool }
static LIVE: Mutex<Option<Live>> = Mutex::new(None);
fn file() -> PathBuf { crate::platform::app_data_dir().join("tokens.json") }
fn save(p: &Path, b: &Book) -> std::io::Result<()> {
    if let Some(d) = p.parent() { std::fs::create_dir_all(d)?; }
    let tmp = p.with_extension("tmp"); tools::private_file(&tmp)?.write_all(&serde_json::to_vec(b).unwrap_or_default())?; std::fs::rename(&tmp, p)
}
/// The days that begin at `starts`, oldest first; the last one is today.
fn by_day(b: &Book, starts: &[u64]) -> Value {
    let days: Vec<Value> = starts.iter().enumerate().map(|(i, s)| {
        let (from, to) = ((s / SLOT) as u32, starts.get(i + 1).map_or(u32::MAX, |e| (e / SLOT) as u32)); let mut sum: BTreeMap<(&str, &str), (u64, u64, u64)> = BTreeMap::new();
        if from < to { for r in b.slots.range(from..to).flat_map(|(_, l)| l) { let t = sum.entry((&r.who, &r.model)).or_default(); *t = (t.0 + r.all, t.1 + r.again, t.2 + r.answers); } }
        sum.into_iter().map(|((who, model), t)| json!({ "who": who, "model": model, "all": t.0, "again": t.1, "answers": t.2 })).collect()
    }).collect();
    json!({ "days": days, "last": b.last.iter().filter(|(k, _)| !k.contains(':')).collect::<BTreeMap<_, _>>() })
}
/// Looks for what is new, at most every ten seconds, and adds it up. Starts from what was kept the last time.
pub fn days(starts: Vec<u64>) -> Value {
    let mut live = LIVE.lock().unwrap(); let first = live.is_none();
    let l = live.get_or_insert_with(|| Live { book: std::fs::read(file()).ok().and_then(|t| serde_json::from_slice(&t).ok()).unwrap_or_default(), looked: Instant::now(), asked: None, saved: None, unsaved: false });
    if first || l.looked.elapsed() > Duration::from_secs(10) {
        l.unsaved |= read(&mut l.book, &places());
        if l.asked.is_none_or(|t| t.elapsed() > Duration::from_secs(60)) { l.asked = Some(Instant::now()); if let Some(p) = tools::find("opencode") { l.unsaved |= opencode(&mut l.book, |n| ask_opencode(&p, n)); } }
        l.looked = Instant::now();
        if l.unsaved && l.saved.is_none_or(|t| t.elapsed() > Duration::from_secs(60)) { l.book.tidy(now()); let _ = save(&file(), &l.book); l.saved = Some(Instant::now()); l.unsaved = false; }
    }
    by_day(&l.book, &starts)
}
pub fn forget() -> Result<(), String> {
    *LIVE.lock().unwrap() = None;
    match std::fs::remove_file(file()) { Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err("Isle could not delete the numbers".into()), _ => Ok(()) }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn sum(b: &Book, who: &str) -> (u64, u64, u64) { b.slots.values().flatten().filter(|r| r.who == who).fold((0, 0, 0), |t, r| (t.0 + r.all, t.1 + r.again, t.2 + r.answers)) }
    #[test]
    fn times() {
        assert_eq!(time("1970-01-01T00:00:00.000Z"), Some(0)); assert_eq!(time("2026-12-23T10:40:06.699Z"), Some(1_798_022_406_699)); assert_eq!(time("2024-02-29T23:59:59Z"), Some(1_709_251_199_000)); assert_eq!(time("soon"), None);
    }
    #[test]
    fn logs_are_counted_once_and_only_in_numbers() {
        let dir = std::env::temp_dir().join(format!("isle-tokens-{}", std::process::id())); let _ = std::fs::remove_dir_all(&dir);
        let (c, x, g) = (dir.join("claude/p/s/subagents"), dir.join("codex/2026/12/24"), dir.join("gemini/h/chats")); for d in [&c, &x, &g] { std::fs::create_dir_all(d).unwrap(); }
        let say = |id: &str, out: u64| json!({ "message": { "model": "claude-opus-5-6", "id": id, "content": [{ "type": "text", "text": "SECRET words" }], "usage": { "input_tokens": 2, "cache_creation_input_tokens": 100, "cache_read_input_tokens": 900, "output_tokens": out } }, "type": "assistant", "uuid": "u", "timestamp": "2026-12-23T10:40:06.699Z" }).to_string();
        let f = c.join("a.jsonl"); std::fs::write(&f, format!("{}\n{}\n{}\n{{\"type\":\"user\",\"message\":{{\"content\":\"\\\"type\\\":\\\"assistant\\\"\"}}}}\n{}", say("m1", 8), say("m1", 8), say("m1", 18), &say("m2", 5)[..40])).unwrap();
        std::fs::write(c.join("copy.jsonl"), format!("{}\n", say("m1", 18))).unwrap();
        let count = |total: u64, last: u64, t: &str| json!({ "timestamp": t, "type": "event_msg", "payload": { "type": "token_count", "info": { "total_token_usage": { "total_tokens": total }, "last_token_usage": { "cached_input_tokens": 10, "total_tokens": last } } } }).to_string();
        std::fs::write(x.join("r.jsonl"), [json!({ "timestamp": "2026-12-24T14:28:10.000Z", "type": "turn_context", "payload": { "model": "gpt-6.1-sol" } }).to_string(), count(100, 100, "2026-12-24T14:28:20.745Z"), count(100, 100, "2026-12-24T14:28:21.000Z"), count(250, 150, "2026-12-24T14:28:23.336Z"), String::new()].join("\n")).unwrap();
        std::fs::write(g.join("session-1.json"), json!({ "messages": [{ "id": "1", "timestamp": "2026-12-24T09:00:00.000Z", "type": "user", "content": "SECRET" }, { "id": "2", "timestamp": "2026-12-24T09:00:05.000Z", "type": "gemini", "model": "gemini-3-pro", "tokens": { "input": 50, "output": 5, "cached": 20, "total": 60 } }] }).to_string()).unwrap();
        let p = Places { claude: vec![dir.join("claude")], codex: vec![dir.join("codex")], gemini: vec![dir.join("gemini")] }; let mut b = Book::default();
        assert!(read(&mut b, &p)); assert_eq!((sum(&b, "claude"), sum(&b, "codex"), sum(&b, "gemini")), ((1020, 900, 1), (250, 20, 2), (60, 20, 1)));
        // The line that was being written is finished, and another follows: only those two are new.
        std::fs::write(&f, format!("{}\n{}\n{}\n{{\"type\":\"user\",\"message\":{{\"content\":\"\\\"type\\\":\\\"assistant\\\"\"}}}}\n{}\n{}\n", say("m1", 8), say("m1", 8), say("m1", 18), say("m2", 5), say("m3", 1))).unwrap();
        assert!(read(&mut b, &p)); assert_eq!(sum(&b, "claude"), (1020 + 1007 + 1003, 2700, 3));
        let kept = serde_json::to_string(&b).unwrap(); assert!(!kept.contains("SECRET") && !kept.contains("isle-tokens") && kept.contains("gpt-6.1-sol"));
        let mut again: Book = serde_json::from_str(&kept).unwrap(); assert!(!read(&mut again, &p)); assert_eq!(sum(&again, "claude").0, 3030);
        let d = by_day(&b, &[time("2026-12-23T00:00:00Z").unwrap(), time("2026-12-24T00:00:00Z").unwrap()]);
        assert_eq!((d["days"][0][0]["all"].as_u64(), d["days"][1].as_array().unwrap().len(), d["last"]["gemini"].as_u64()), (Some(3030), 2, time("2026-12-24T09:00:05.000Z")));
        b.tidy(time("2028-12-24T00:00:00Z").unwrap()); assert!(b.slots.is_empty() && b.seen.is_empty());
        std::fs::remove_dir_all(&dir).unwrap();
    }
    #[test]
    fn opencode_days_are_differences() {
        let says = |from: u64, all: u64| opencode_says(&json!({ "range": { "from": from }, "models": [{ "model": { "id": "pickle" }, "steps": all / 10, "tokens": { "input": all, "output": 0, "reasoning": 0, "cache": { "read": 0, "write": 0 } } }, { "model": { "id": "pickle", "variant": "default" }, "steps": 0, "tokens": { "input": 0 } }] }).to_string());
        let day = 86_400_000u64; let today = 20_000 * day; let mut b = Book::default();
        assert!(opencode(&mut b, |n| says(today - (n as u64 - 1) * day, if n == 1 { 50 } else if n < 5 { 70 } else { 100 })));
        let d = by_day(&b, &[today - 4 * day, today - 3 * day, today - 2 * day, today - day, today]); let all = |i: usize| d["days"][i][0]["all"].as_u64();
        assert_eq!((all(0), all(1), all(3), all(4)), (Some(30), None, Some(20), Some(50))); assert!(!b.last.contains_key("opencode"));
        assert!(opencode(&mut b, |n| { assert_eq!(n, 1); says(today, 90) })); assert_eq!(sum(&b, "opencode").0, 140); assert!(b.last.contains_key("opencode"));
        assert!(!opencode(&mut b, |_| says(today, 90))); assert!(!opencode(&mut b, |_| None));
    }
    /// `cargo test live_tokens -- --ignored --nocapture`: counts this computer's own logs and keeps nothing.
    #[test]
    #[ignore]
    fn live_tokens() {
        let mut b = Book::default(); let t = Instant::now(); read(&mut b, &places()); println!("first {:?}", t.elapsed()); let t = Instant::now(); read(&mut b, &places()); println!("again {:?}", t.elapsed());
        if let Some(p) = tools::find("opencode") { let t = Instant::now(); opencode(&mut b, |n| ask_opencode(&p, n)); println!("opencode {:?}", t.elapsed()); }
        println!("{:?} {:?} {:?}, kept {} bytes, last {:?}", sum(&b, "claude"), sum(&b, "codex"), sum(&b, "opencode"), serde_json::to_vec(&b).unwrap().len(), b.last);
        // The very answer the screen gets, for a look at it: ISLE_DAYS="<file> <start of a day> <the next> …".
        if let Ok(v) = std::env::var("ISLE_DAYS") { let mut v = v.split(' '); let to = v.next().unwrap(); std::fs::write(to, by_day(&b, &v.filter_map(|d| d.parse().ok()).collect::<Vec<u64>>()).to_string()).unwrap(); }
    }
}
