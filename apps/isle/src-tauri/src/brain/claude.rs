//! Claude Code kept ready. Starting it takes a moment and its first request opens the connection, so one process is
//! kept for a few minutes and answers every question of a conversation. Nothing reads its output while it waits, so
//! a ready process costs memory but no thread. It leaves by itself when its input closes, which is also what happens
//! when Isle quits in any way.
use super::parse::{anthropic_event, friendly, Lines, Piece};
use super::tools::{self, Owned, Temp};
use super::{flatten, Ask, Job, Turn};
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::sync::Mutex;
use std::time::{Duration, Instant};

const IDLE: Duration = Duration::from_secs(180);
/// Past this it remembers too much to stay quick: start again with only what the page still shows.
const LONG: usize = 200_000;
/// What a picture weighs next to text.
const PICTURE: usize = 5_000;

struct Proc {
    model: String,
    system: String,
    /// What this process has been told and has answered.
    history: Vec<Turn>,
    stdin: std::process::ChildStdin,
    stdout: std::process::ChildStdout,
    lines: Lines,
    /// Its closing report on the last answer is still to come: that takes a second or more, and nobody needs it.
    owed: bool,
    /// It was greeted (`greet`), and what it says to that is still to come.
    greeted: bool,
    /// The greeting has been sent once; its connection is open.
    open: bool,
    used: Instant,
    me: Owned,
    _prompt: Temp,
}

struct Pool { ready: Vec<Proc>, watched: bool }
static POOL: Mutex<Pool> = Mutex::new(Pool { ready: Vec::new(), watched: false });

fn model_or_default(m: &str) -> &str { if m.is_empty() { "haiku" } else { m } }

fn start(model: &str, system: &str) -> Result<Proc, String> {
    let program = tools::find("claude").ok_or("Claude Code is not installed on this computer")?;
    let prompt = Temp::new("md", system.as_bytes())?; // a file: other programs can see arguments
    let mut c = tools::command(&program, &tools::folder("cwd"));
    c.args(["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--include-partial-messages", "--verbose"]);
    // No tools, no servers, no settings, no commands, nothing written down: it can only talk.
    c.args(["--tools", "", "--strict-mcp-config", "--setting-sources", "", "--disable-slash-commands", "--no-session-persistence"]);
    c.args(["--effort", "low", "--model", model, "--system-prompt-file"]).arg(&prompt.0);
    c.envs([("MAX_THINKING_TOKENS", "0"), ("CLAUDE_CODE_MAX_RETRIES", "1"), ("CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC", "1"), ("DISABLE_AUTOUPDATER", "1")]);
    let (me, stdin, stdout) = tools::spawn(c, false).map_err(|_| "Claude Code could not be started")?;
    Ok(Proc { model: model.into(), system: system.into(), history: vec![], stdin, stdout, lines: Lines::default(), owed: false, greeted: false, open: false, used: Instant::now(), me, _prompt: prompt })
}

fn same(a: &Turn, b: &Turn) -> bool { a.role == b.role && a.text.split_whitespace().eq(b.text.split_whitespace()) }

/// How many of `turns` the process already knows, or None when it cannot continue this conversation.
/// The page may have dropped the oldest turns; that the process still remembers them does no harm.
pub fn known(history: &[Turn], turns: &[Turn]) -> Option<usize> {
    if history.is_empty() { return Some(0); }
    if history.iter().map(|t| t.text.len() + if t.image.is_some() { PICTURE } else { 0 }).sum::<usize>() > LONG { return None; }
    let fresh = turns.iter().rev().take_while(|t| t.role == "user").count(); // only questions can be new
    (0..history.len()).map(|skip| &history[skip..]).find(|h| h.len() < turns.len() && turns.len() - h.len() <= fresh && h.iter().zip(turns).all(|(a, b)| same(a, b))).map(|h| h.len())
}

/// Have a process ready for a new conversation. Does nothing when there is one. `greet`: somebody has begun to speak.
pub fn warm(model: &str, system: &str, greet: bool) {
    let model = model_or_default(model);
    let mut gone = Vec::new();
    let mut p = POOL.lock().unwrap();
    for x in std::mem::take(&mut p.ready) { if x.me.0.alive() && ((x.model == model && x.system == system) || x.busy()) { p.ready.push(x) } else { gone.push(x) } }
    match p.ready.iter_mut().find(|x| x.history.is_empty() && x.model == model && x.system == system) {
        Some(x) => { x.used = Instant::now(); if greet { x.greet(); } }
        None => if let Ok(mut x) = start(model, system) { if greet { x.greet(); } keep(&mut p, x, &mut gone); },
    }
    drop(p); // stopping the old ones waits for them, so not while others need the pool
}

impl Proc {
    /// The first request of a process opens its connection, which takes half a second or more, sometimes two. So it gets a
    /// word to answer while the person is still speaking, once: nearly all of it is read from the cache. It is counted with
    /// the first answer.
    fn greet(&mut self) {
        if self.open || !self.history.is_empty() { return; }
        self.open = true;
        let line = json!({ "type": "user", "message": { "role": "user", "content": "(The microphone was opened. Nothing has been said yet: answer with a single dot.)" } }).to_string() + "\n";
        self.greeted = self.stdin.write_all(line.as_bytes()).and_then(|_| self.stdin.flush()).is_ok();
    }
    /// It answered a moment ago: somebody is acting on that and will be back with the next question. Helpers that work
    /// side by side each have one.
    fn busy(&self) -> bool { !self.history.is_empty() && self.used.elapsed() < Duration::from_secs(25) }
}
/// Two wait at once: the current conversation, and a fresh one for the next. More only while helpers are at work.
fn keep(p: &mut Pool, x: Proc, gone: &mut Vec<Proc>) {
    if p.ready.len() >= 7 || p.ready.iter().filter(|x| !x.busy()).count() >= 2 { let old = (0..p.ready.len()).min_by_key(|i| (p.ready[*i].busy(), p.ready[*i].used)).unwrap_or(0); gone.push(p.ready.remove(old)); }
    p.ready.push(x);
    if !std::mem::replace(&mut p.watched, true) { tauri::async_runtime::spawn(watch()); }
}

/// Sleeps until the oldest one has been idle long enough; ends when none are left.
async fn watch() {
    loop {
        let (next, gone) = {
            let mut p = POOL.lock().unwrap();
            let (stay, gone): (Vec<_>, Vec<_>) = std::mem::take(&mut p.ready).into_iter().partition(|x| x.used.elapsed() < IDLE);
            p.ready = stay;
            let next = p.ready.iter().map(|x| IDLE.saturating_sub(x.used.elapsed())).min();
            p.watched = next.is_some();
            (next, gone)
        };
        drop(gone);
        let Some(next) = next else { return };
        tokio::time::sleep(next + Duration::from_millis(50)).await;
    }
}

/// The process that already knows most of this conversation, and how much. The others are stopped, except those that a
/// helper working alongside will need again in a moment.
fn take(model: &str, system: &str, turns: &[Turn]) -> Option<(Proc, usize)> {
    let mut p = POOL.lock().unwrap();
    let mut all = std::mem::take(&mut p.ready);
    let best = (0..all.len()).filter(|i| all[*i].model == model && all[*i].system == system && all[*i].me.0.alive()).filter_map(|i| Some((known(&all[i].history, turns)?, i))).max();
    let mine = best.map(|b| (all.swap_remove(b.1), b.0));
    let (stay, gone): (Vec<_>, Vec<_>) = all.into_iter().partition(Proc::busy);
    p.ready = stay;
    drop(p); // stopping the others waits for them
    drop(gone);
    mine
}

/// Plain text, or a picture followed by text.
fn content(text: &str, image: Option<&str>) -> Value {
    match image.and_then(super::pictures::get) {
        Some(j) => json!([{ "type": "image", "source": { "type": "base64", "media_type": "image/jpeg", "data": crate::platform::base64(&j) } }, { "type": "text", "text": text }]),
        None => text.into(),
    }
}

enum End { Done, Lost, Failed(String) }

fn talk(p: &mut Proc, text: &str, image: Option<&str>, job: &Job, out: &mut dyn FnMut(&str)) -> End {
    let line = json!({ "type": "user", "message": { "role": "user", "content": content(text, image) } }).to_string() + "\n";
    if p.stdin.write_all(line.as_bytes()).and_then(|_| p.stdin.flush()).is_err() { return End::Lost; }
    let mut chunk = [0u8; 16 * 1024];
    let (mut any, mut refused, mut whole) = (false, false, false);
    let mut before = super::usage::Used::default();
    loop {
        let n = p.stdout.read(&mut chunk).unwrap_or(0);
        if n == 0 { return End::Lost; }
        job.beat();
        p.lines.push(&chunk[..n]);
        while let Some(l) = p.lines.next() {
            let Ok(v) = serde_json::from_str::<Value>(&l) else { continue };
            if p.greeted { // the answer to the greeting is for nobody
                if v["type"] == "stream_event" {
                    before.take(&v["event"]);
                    if v["event"]["type"] == "message_stop" { (p.greeted, p.owed) = (false, true); }
                } else if v["type"] == "result" { p.greeted = false; } // it went wrong; the question will tell why
                continue;
            }
            match v["type"].as_str() {
                Some("stream_event") => {
                    if v["event"]["type"] == "message_start" || v["event"]["type"] == "message_delta" { job.count(|u| u.take(&v["event"])); }
                    if matches!(v["event"]["delta"]["stop_reason"].as_str(), Some("end_turn" | "stop_sequence")) { whole = true; }
                    match anthropic_event(&v["event"]) {
                        Piece::Text(t) if !t.is_empty() => { any = true; out(&t) }
                        Piece::Refused => refused = true,
                        // The answer is complete. It takes the next question at once, so there is nothing to wait for.
                        Piece::End if whole && any && !refused => {
                            p.owed = true;
                            job.count(|u| { u.input += before.input; u.cached += before.cached; u.output += before.output; });
                            return End::Done;
                        }
                        _ => {}
                    }
                }
                Some("result") if std::mem::take(&mut p.owed) && v["is_error"] != true => {} // about the answer before
                Some("result") => {
                    let said = v["result"].as_str().unwrap_or("");
                    if v["is_error"] == true {
                        let list = v["errors"].as_array().into_iter().flatten().filter_map(|e| e.as_str()).collect::<Vec<_>>().join(" ");
                        return End::Failed(friendly("Claude Code", Some("claude"), &p.model, v["api_error_status"].as_u64().unwrap_or(0) as u16, "", if said.is_empty() { &list } else { said }));
                    }
                    if refused { return End::Failed("The model declined to answer that".into()); }
                    if !any && said.is_empty() { return End::Failed("Claude Code sent an empty answer. Try again".into()); }
                    if !any { out(said); }
                    return End::Done;
                }
                _ => {}
            }
        }
    }
}

pub fn ask(ask: &Ask, job: &Job, out: &mut dyn FnMut(&str)) -> Result<(), String> {
    let model = model_or_default(&ask.model);
    for again in [true, false] {
        let (mut p, have) = match take(model, &ask.system, &ask.turns) { Some(x) => x, None => (start(model, &ask.system)?, 0) };
        job.stop_with(p.me.0.clone());
        let text = if have == 0 { flatten(&ask.turns) } else { ask.turns[have..].iter().map(|t| t.text.as_str()).collect::<Vec<_>>().join("\n\n") };
        let image = ask.turns.last().and_then(|t| t.image.as_deref());
        let mut answer = String::new();
        let end = talk(&mut p, &text, image, job, &mut |s| { answer.push_str(s); out(s) });
        if job.stopped() {
            drop(p); // it was cut off in the middle; have another ready, people usually speak again at once
            warm(model, &ask.system, false); // not greeted: the next question would have to wait for that
            return Ok(());
        }
        match end {
            End::Done => {
                p.history.extend_from_slice(&ask.turns[have..]);
                p.history.push(Turn { role: "assistant".into(), text: answer, image: None });
                p.used = Instant::now();
                let mut gone = Vec::new();
                keep(&mut POOL.lock().unwrap(), p, &mut gone);
                return Ok(());
            }
            End::Failed(e) => return Err(e),
            End::Lost if again && answer.is_empty() => continue, // a waiting process may have died, for example over a sleep
            End::Lost => break,
        }
    }
    Err("Claude Code stopped without an answer. Try again".into())
}

#[cfg(test)]
pub fn ready() -> Vec<usize> { POOL.lock().unwrap().ready.iter().map(|p| p.history.len()).collect() }

#[cfg(test)]
mod tests {
    use super::*;
    fn t(s: &str) -> Vec<Turn> { s.split(' ').map(|w| Turn { role: if w.starts_with('a') { "assistant" } else { "user" }.into(), text: w.into(), image: None }).collect() }
    #[test]
    fn a_process_continues_only_its_own_conversation() {
        assert_eq!(known(&[], &t("u1")), Some(0));
        assert_eq!(known(&t("u1 a1"), &t("u1 a1 u2")), Some(2));
        assert_eq!(known(&t("u1 a1"), &t("u1 a1 u2 u3")), Some(2));
        assert_eq!(known(&t("u1 a1 u2 a2"), &t("u2 a2 u3")), Some(2), "the page dropped the oldest turns");
        assert_eq!(known(&t("u1 a1"), &t("u2")), None, "a new conversation");
        assert_eq!(known(&t("u1 a1"), &t("u1 aX u2")), None);
        assert_eq!(known(&t("u1 a1"), &t("u1 a1")), None);
        assert_eq!(known(&t("u1 a1"), &t("u1 a1 u2 a2 u3")), None, "an answer it never gave");
        assert_eq!(known(&[Turn { role: "user".into(), text: "x".repeat(LONG + 1), image: None }], &t("u1")), None);
    }
}
