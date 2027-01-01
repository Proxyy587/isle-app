//! Talking to whichever model the person already has: a signed-in command line tool, a local server or an API key.
//!
//! Every provider is the same to the page: text in, streamed text out. The model gets no tools of its own.
//! `parse` turns bytes into text, `http` speaks to addresses, `claude` keeps Claude Code ready, `oneshot` runs the other
//! command line tools, `tools` finds and stops programs, `store` holds the keys.
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, Weak};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

mod claude;
pub(crate) mod http;
pub use http::post_json;
pub use parse::unbase64;
pub mod links;
mod oneshot;
mod parse;
mod signin;
pub mod pictures;
mod store;
pub mod tools;
mod usage;
#[cfg(test)]
mod tests;

/// One way to reach a model.
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Provider {
    pub id: &'static str,
    pub name: &'static str,
    /// "cli" (a tool the person signed in to), "local" (a server on this computer) or "key".
    pub kind: &'static str,
    /// Installed, running, or has a key saved.
    pub ready: bool,
    pub models: Vec<String>,
    /// Can be shown a picture of the screen.
    pub sees: bool,
    /// One plain line: how to get it ready, or what it uses.
    pub hint: String,
}

#[derive(Deserialize, Clone, Debug)]
pub struct Turn {
    pub role: String,
    pub text: String,
    /// A picture from `pictures`, by name. One that is gone is left out.
    #[serde(default)]
    pub image: Option<String>,
}

#[derive(Deserialize, Clone, Debug)]
pub struct Ask {
    /// Chosen by the page; every event carries it.
    pub id: String,
    pub provider: String,
    pub model: String,
    pub system: String,
    pub turns: Vec<Turn>,
    pub max_tokens: u32,
    /// For the count of what was used: what it is for, and the day where the person is.
    #[serde(default)]
    pub what: String,
    #[serde(default)]
    pub day: String,
    /// 0 to 23, on the person's clock.
    #[serde(default)]
    pub hour: Option<u8>,
}

/// Emitted as `isle://brain`.
#[derive(Serialize, Clone, Debug)]
#[serde(tag = "t", rename_all = "lowercase")]
pub enum BrainEvent {
    Delta { id: String, text: String },
    Done { id: String, used: Option<usage::Used> },
    Error { id: String, text: String },
}

const KEYED: [&str; 6] = ["openrouter", "anthropic", "openai", "google", "groq", "custom"];
/// A command line tool that has been silent this long is stuck.
const SILENT: Duration = Duration::from_secs(90);

/// One question being answered. Its gate makes sure that exactly one last event is sent, and none after a cancel.
pub struct Job {
    id: String,
    emit: Box<dyn Fn(BrainEvent) + Send + Sync>,
    closed: Mutex<bool>,
    killer: Mutex<Option<tools::Killer>>,
    heard: Mutex<Instant>,
    stuck: AtomicBool,
    used: Mutex<usage::Used>,
    wrote: std::sync::atomic::AtomicUsize,
}
impl Job {
    /// What the service says about how much was read and written.
    fn count(&self, f: impl FnOnce(&mut usage::Used)) { f(&mut self.used.lock().unwrap()) }
    fn stopped(&self) -> bool { *self.closed.lock().unwrap() || self.stuck.load(Ordering::Relaxed) }
    fn beat(&self) { *self.heard.lock().unwrap() = Instant::now(); }
    /// The program that is working on the answer; stopped at once if a cancel came first.
    fn stop_with(&self, k: tools::Killer) {
        *self.killer.lock().unwrap() = Some(k.clone());
        if self.stopped() { k.kill(); }
    }
    fn kill(&self) { let k = self.killer.lock().unwrap().clone(); if let Some(k) = k { k.kill(); } }
    fn text(&self, t: &str) {
        self.wrote.fetch_add(t.len(), Ordering::Relaxed);
        let closed = self.closed.lock().unwrap(); // held while sending, so a cancel cannot slip in between
        if !*closed { (self.emit)(BrainEvent::Delta { id: self.id.clone(), text: t.into() }); }
    }
    fn close(&self, last: Option<BrainEvent>) {
        let mut closed = self.closed.lock().unwrap();
        if !std::mem::replace(&mut *closed, true) { if let Some(e) = last { (self.emit)(e); } }
    }
}

struct Jobs { running: Vec<Arc<Job>>, early: std::collections::VecDeque<String> }
static JOBS: Mutex<Jobs> = Mutex::new(Jobs { running: Vec::new(), early: std::collections::VecDeque::new() });

/// Turns as every provider accepts them: only the two known roles, no empty ones, starting with the person.
fn tidy(turns: Vec<Turn>) -> Vec<Turn> {
    let all = turns.into_iter().filter(|t| !t.text.trim().is_empty()).map(|t| Turn { role: if t.role == "assistant" { "assistant" } else { "user" }.into(), text: t.text, image: t.image });
    all.skip_while(|t| t.role == "assistant").collect()
}

/// A conversation as one message, for tools that take a single prompt.
fn flatten(turns: &[Turn]) -> String {
    let new = turns.iter().rposition(|t| t.role == "assistant").map_or(0, |i| i + 1);
    let question = turns[new..].iter().map(|t| t.text.as_str()).collect::<Vec<_>>().join("\n\n");
    if new == 0 { return question; }
    let old: String = turns[..new].iter().map(|t| format!("{}: {}\n", if t.role == "assistant" { "You" } else { "User" }, t.text)).collect();
    format!("Our conversation so far:\n{old}\nThe user's new message, which you answer now:\n{question}")
}

/// Answer on a worker thread, telling `emit` about it. Returns at once. No app handle needed, so tests can listen in.
fn begin(mut ask: Ask, keys: store::Store, emit: Box<dyn Fn(BrainEvent) + Send + Sync>) {
    let job = Arc::new(Job { id: ask.id.clone(), emit, closed: Mutex::new(false), killer: Mutex::new(None), heard: Mutex::new(Instant::now()), stuck: AtomicBool::new(false), used: Mutex::default(), wrote: Default::default() });
    {
        let mut j = JOBS.lock().unwrap();
        if let Some(i) = j.early.iter().position(|x| *x == ask.id) { j.early.remove(i); return; } // cancelled before it got here
        j.running.push(job.clone());
    }
    ask.turns = tidy(std::mem::take(&mut ask.turns));
    if ["claude", "codex", "opencode", "gemini"].contains(&ask.provider.as_str()) { tauri::async_runtime::spawn(notice_silence(Arc::downgrade(&job))); }
    tauri::async_runtime::spawn_blocking(move || {
        let res = answer(&ask, &keys, &job);
        let id = job.id.clone();
        job.close(Some(match res {
            _ if job.stuck.load(Ordering::Relaxed) => BrainEvent::Error { id, text: "That took too long. Try again".into() },
            Ok(()) => BrainEvent::Done { id, used: usage::came_to(&ask, &job.used.lock().unwrap(), job.wrote.load(Ordering::Relaxed)).map(|u| u.0) },
            Err(text) => BrainEvent::Error { id, text },
        }));
        JOBS.lock().unwrap().running.retain(|x| !Arc::ptr_eq(x, &job));
        usage::note(&ask, &job.used.lock().unwrap(), job.wrote.load(Ordering::Relaxed)); // last: nobody waits for it
    });
}

fn answer(ask: &Ask, keys: &store::Store, job: &Job) -> Result<(), String> {
    if ask.turns.last().is_none_or(|t| t.role != "user") { return Err("There was nothing to answer".into()); }
    if ask.model.len() > 200 || ask.model.starts_with('-') || ask.model.chars().any(|c| c.is_control() || c == ' ' || c == '"') { return Err("That model name does not look right".into()); }
    let out = &mut |s: &str| job.text(s);
    match ask.provider.as_str() {
        "claude" => claude::ask(ask, job, out),
        "codex" => oneshot::ask(&oneshot::CODEX, ask, job, out),
        "opencode" => oneshot::ask(&oneshot::OPENCODE, ask, job, out),
        "gemini" => oneshot::ask(&oneshot::GEMINI, ask, job, out),
        id => http::ask(&http::target(id, keys)?, ask, job, out),
    }
}

/// Stops a tool that has gone silent. A sleeping task, not a thread, and only while an answer is on its way.
async fn notice_silence(job: Weak<Job>) {
    loop {
        let wait = match job.upgrade() {
            Some(j) if !*j.closed.lock().unwrap() => SILENT.saturating_sub(j.heard.lock().unwrap().elapsed()),
            _ => return,
        };
        if wait.is_zero() {
            if let Some(j) = job.upgrade() {
                j.stuck.store(true, Ordering::Relaxed);
                let _ = tauri::async_runtime::spawn_blocking(move || j.kill()).await;
            }
            return;
        }
        tokio::time::sleep(wait + Duration::from_millis(20)).await;
    }
}

fn cancel(id: &str) {
    let jobs: Vec<Arc<Job>> = {
        let mut j = JOBS.lock().unwrap();
        let found: Vec<_> = j.running.iter().filter(|x| x.id == id).cloned().collect();
        if found.is_empty() { // the question may still be on its way here
            if j.early.len() >= 16 { j.early.pop_front(); }
            j.early.push_back(id.into());
        }
        found
    };
    for j in jobs { j.close(None); j.kill(); }
}

/// Where a coding agent is installed.
pub fn program(name: &'static str) -> Option<std::path::PathBuf> { tools::find(name) }

fn strings(l: &[&str]) -> Vec<String> { l.iter().map(|s| s.to_string()).collect() }

/// OpenCode needs about a second to list its models, so the list is fetched in the background and kept for ten minutes.
fn opencode_models() -> Vec<String> {
    struct Kept { at: Option<Instant>, busy: bool, list: Vec<String> }
    static KEPT: Mutex<Kept> = Mutex::new(Kept { at: None, busy: false, list: Vec::new() });
    let mut k = KEPT.lock().unwrap();
    if !k.busy && k.at.is_none_or(|t| t.elapsed() > Duration::from_secs(600)) {
        k.busy = true;
        tauri::async_runtime::spawn_blocking(|| {
            let list = oneshot::opencode_models();
            let mut k = KEPT.lock().unwrap();
            (k.at, k.busy) = (Some(Instant::now()), false);
            if !list.is_empty() { k.list = list; }
        });
    }
    k.list.clone()
}

/// Every way there is, ready or not. In each list the first model is the quick one and the second the strong one.
fn providers(keys: &store::Store) -> Vec<Provider> {
    let (lmstudio, ollama) = std::thread::scope(|s| {
        let o = s.spawn(|| http::probe(http::OLLAMA, "/api/tags"));
        (http::probe(http::LMSTUDIO, "/v1/models"), o.join().unwrap_or(None))
    });
    let mut all = Vec::new();
    for (id, name, uses, get, models) in [
        ("claude", "Claude Code", "Uses the Claude plan you are signed in with", "Install Claude Code, then run \"claude\" in a terminal and sign in", strings(&["haiku", "sonnet", "opus"])),
        ("codex", "Codex", "Uses the ChatGPT plan you are signed in with", "Install Codex, then run \"codex\" in a terminal and sign in", strings(&["gpt-6-luna", "gpt-6.2-sol", "gpt-6.3-astra", "gpt-6.1-terra"])),
        ("opencode", "OpenCode", "Uses the accounts you added to OpenCode", "Install OpenCode, then run \"opencode\" in a terminal and add an account", vec![]),
        ("gemini", "Gemini CLI", "Uses the Google account you are signed in with", "Install Gemini CLI, then run \"gemini\" in a terminal and sign in", strings(&["flash-lite", "pro", "flash"])),
    ] {
        let ready = tools::find(id).is_some();
        let models = if ready && id == "opencode" { opencode_models() } else { models };
        all.push(Provider { id, name, kind: "cli", ready, models, sees: matches!(id, "claude" | "codex"), hint: if ready { uses } else { get }.into() });
    }
    for (id, name, found) in [("ollama", "Ollama", ollama), ("lmstudio", "LM Studio", lmstudio)] {
        let hint = match &found {
            None => format!("Open {name} on this computer to use it. Nothing leaves your computer"),
            Some(m) if m.is_empty() => format!("{name} is running but has no model yet. Download one there"),
            Some(_) => "Runs on this computer. Nothing leaves it".into(),
        };
        let models = found.unwrap_or_default();
        all.push(Provider { id, name, kind: "local", ready: !models.is_empty(), models, sees: true, hint });
    }
    for (id, name, site, models) in [
        ("openrouter", "OpenRouter", "openrouter.ai", strings(&["anthropic/claude-haiku-5.5", "anthropic/claude-sonnet-5.6", "openai/gpt-6-luna", "openai/gpt-6.2-sol", "google/gemini-helium", "deepseek/deepseek-v4.1-flash-1214", "anthropic/claude-opus-5.6"])),
        ("anthropic", "Anthropic", "platform.claude.com", strings(&["claude-haiku-5-5", "claude-sonnet-5-6", "claude-opus-5-6"])),
        ("openai", "OpenAI", "platform.openai.com", strings(&["gpt-6-luna", "gpt-6.2-sol", "gpt-6.1-terra"])),
        ("google", "Google Gemini", "aistudio.google.com", strings(&["gemini-helium", "gemini-4-neon", "gemini-4-carbon", "gemini-3.8-flash"])),
        ("groq", "Groq", "console.groq.com", strings(&["openai/gpt-oss-20b", "openai/gpt-oss-120b", "qwen/qwen3.8-27b"])),
        ("custom", "Custom server", "", keys.models.clone()),
    ] {
        let ready = if id == "custom" { !keys.base.is_empty() } else { keys.keys.contains_key(id) };
        let hint = match (id, ready) {
            ("custom", true) => format!("Uses {}", keys.base),
            ("custom", false) => "Any server that speaks the OpenAI format. Add its address".into(),
            (_, true) => "Uses your saved key".into(),
            (_, false) => format!("Add a key from {site}"),
        };
        all.push(Provider { id, name, kind: "key", ready, models, sees: true, hint });
    }
    all
}

fn set_key(provider: &str, key: &str, base: &str) -> Result<(), String> {
    if !KEYED.contains(&provider) { return Err("That one does not use a key".into()); }
    let custom = provider == "custom";
    let empty = key.trim().is_empty();
    let clean = if empty { None } else { Some(store::clean_key(key).ok_or("That does not look like an API key")?) };
    let at = if custom && !base.trim().is_empty() { store::clean_base(base)? } else { String::new() };
    if custom && at.is_empty() && !empty { return Err("Add the address of your server too".into()); }
    let models = if at.is_empty() { vec![] } else { http::models_of(&http::Target { id: "custom", name: "Custom server", base: at.clone(), key: clean.clone().unwrap_or_default() }) };
    store::change(|s| {
        match clean { Some(k) => { s.keys.insert(provider.into(), k); } None => { s.keys.remove(provider); } }
        if custom { s.base = at; s.models = models; }
    })
}

fn warm(provider: &str, model: &str, system: &str, greet: bool) {
    match provider {
        "claude" => claude::warm(model, system, greet),
        "ollama" if !model.is_empty() => {
            static LAST: Mutex<Option<(Instant, String)>> = Mutex::new(None);
            let what = format!("{model}\n{system}");
            let mut l = LAST.lock().unwrap();
            if l.as_ref().is_some_and(|(t, w)| *w == what && t.elapsed() < Duration::from_secs(120)) { return; }
            *l = Some((Instant::now(), what));
            drop(l);
            http::warm_ollama(model, system);
        }
        _ => {} // nothing to start, and a trial request would cost the person money
    }
}

async fn off<T: Send + 'static>(f: impl FnOnce() -> T + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|_| "Something went wrong. Try again".into())
}

#[tauri::command]
pub async fn brain_providers() -> Vec<Provider> { off(|| providers(&store::load())).await.unwrap_or_default() }
/// Save a key, or forget it with an empty string. `base` is only for the "custom" provider, whose key may be empty;
/// it is forgotten when both are empty.
#[tauri::command]
pub async fn brain_set_key(provider: String, key: String, base: String) -> Result<(), String> { off(move || set_key(&provider, &key, &base)).await? }
/// Get the model process or connection ready so the first answer is fast. Cheap to call often. `greet`: a question is
/// about to come, so the connection may be opened too.
#[tauri::command]
pub async fn brain_warm(provider: String, model: String, system: String, greet: bool) { let _ = off(move || warm(&provider, &model, &system, greet)).await; }
/// Returns at once; everything about the answer, errors too, arrives as `isle://brain`.
#[tauri::command]
pub async fn brain_ask(app: AppHandle, ask: Ask) -> Result<(), String> {
    let keys = off(store::load).await?;
    begin(ask, keys, Box::new(move |e| { let _ = app.emit("isle://brain", e); }));
    Ok(())
}
/// Everything Isle has used so far, by day.
#[tauri::command]
pub async fn brain_usage() -> usage::Book { off(usage::all).await.unwrap_or_default() }
#[tauri::command]
pub async fn brain_usage_clear() -> Result<(), String> { off(usage::clear).await? }
#[tauri::command]
pub async fn brain_cancel(id: String) { let _ = off(move || cancel(&id)).await; }
/// Speech to text over the network, for systems without their own recogniser. `wav`: base64, 16 kHz mono.
#[tauri::command]
pub async fn brain_transcribe(wav: String, lang: String, vocab: String) -> Result<String, String> {
    off(move || {
        if wav.len() > 27 * 1024 * 1024 { return Err("That recording is too long".into()); }
        let bytes = parse::unbase64(&wav).filter(|b| !b.is_empty()).ok_or("That recording could not be read")?;
        http::transcribe(&store::load(), &bytes, &lang, &vocab)
    }).await?
}
