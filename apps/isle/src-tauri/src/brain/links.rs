//! Connections: the tools of other services and programs, which Isle can use over the Model Context Protocol (MCP).
//! The person adds each one in Settings; nothing a model writes can add or change one. A program is started when it is
//! first needed and stopped again when it has had nothing to do for a while. An address is reached with the system's curl,
//! like the models are. What a connection answers was written by others, and is passed on marked as that.
use super::{http, signin, store, tools};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::{BTreeMap, HashMap};
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::time::{Duration, Instant};

const VERSION: &str = "2025-11-25";
/// The first start may have to download the program (npx, uvx), or wait for a sign-in in the browser.
const START: u64 = 180;
const CALL: u64 = 120;
const IDLE: Duration = Duration::from_secs(300);
const MOST: usize = 20;
const MOST_TOOLS: usize = 200;
const MOST_TEXT: usize = 40_000;

#[derive(Serialize, Deserialize, Default, Clone, PartialEq, Debug)]
#[serde(default)]
pub struct Tool { pub name: String, pub about: String, /** What it takes, in one short line. */ pub args: String, /** It says that it only reads. */ pub reads: bool, /** It says whether it does at all. */ pub told: bool }
/// One connection as it is kept, in a file of the owner's only: it may hold keys.
#[derive(Serialize, Deserialize, Default, Clone, PartialEq, Debug)]
#[serde(default)]
pub struct Link {
    pub id: String, pub name: String, pub on: bool,
    pub command: String, pub args: Vec<String>, pub env: BTreeMap<String, String>,
    pub url: String, pub headers: BTreeMap<String, String>,
    /// What signing in gave, for an address that wants that.
    pub auth: Option<signin::Auth>,
    /// What it could do when it was last asked, so that a model can be told without starting it.
    pub tools: Vec<Tool>, pub error: String,
}
/// What the page gets to see: no keys, and no part of a command or address that could hold one.
#[derive(Serialize)]
pub struct View { id: String, name: String, on: bool, at: String, tools: Vec<Tool>, error: String }
#[derive(Serialize)]
pub struct Answer { ok: bool, text: String }

fn view(l: &Link) -> View {
    let at = if l.url.is_empty() {
        let first = l.args.iter().find(|a| !matches!(a.as_str(), "-y" | "--yes" | "-q")).filter(|a| !a.starts_with('-')).map(|a| format!(" {}", if is_url(a) { host(a) } else { cut(a, 60) })).unwrap_or_default();
        format!("{}{first}", Path::new(&l.command).file_name().unwrap_or_default().to_string_lossy())
    } else { host(&l.url) };
    View { id: l.id.clone(), name: l.name.clone(), on: l.on, at, tools: l.tools.clone(), error: l.error.clone() }
}
fn host(url: &str) -> String { tauri::Url::parse(url).ok().and_then(|u| u.host_str().map(String::from)).unwrap_or_default() }
fn cut(s: &str, n: usize) -> String { if s.chars().count() <= n { s.into() } else { s.chars().take(n - 1).collect::<String>() + "…" } }
/// One line of plain words out of text that others wrote.
fn plain(s: &str, n: usize) -> String { cut(&s.replace(['<', '>'], " ").split_whitespace().collect::<Vec<_>>().join(" ").chars().filter(|c| !c.is_control()).collect::<String>(), n) }

// ---- the file
static WRITING: Mutex<()> = Mutex::new(());
fn file() -> PathBuf { if cfg!(test) { std::env::temp_dir().join(format!("isle-links-{}/connections.json", std::process::id())) } else { crate::platform::app_data_dir().join("connections.json") } }
fn load() -> Vec<Link> { std::fs::read_to_string(file()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default() }
fn change<T>(f: impl FnOnce(&mut Vec<Link>) -> T) -> Result<T, String> {
    let _one = WRITING.lock().unwrap();
    let mut l = load();
    let r = f(&mut l);
    store::write_private(&file(), &serde_json::to_vec(&l).unwrap_or_default()).map_err(|_| "Isle could not save that. Is the disk full?")?;
    Ok(r)
}

// ---- what people paste: the JSON from a manual, a command, `claude mcp add …`, or an address
/// The words of a command line, the way a shell takes them apart.
fn split(s: &str) -> Vec<String> {
    let (mut out, mut w, mut any, mut quote) = (Vec::new(), String::new(), false, None);
    let mut it = s.chars().peekable();
    while let Some(c) = it.next() {
        match (c, quote) {
            (q, Some(o)) if q == o => quote = None,
            ('\'' | '"', None) => { quote = Some(c); any = true; }
            ('\\', q) if !cfg!(windows) && q != Some('\'') => match it.next() {
                None | Some('\n') => {}
                Some(n) if n.is_whitespace() && !any => {} // the end of a line, pasted into one
                Some(n) => { w.push(n); any = true; }
            },
            (c, None) if c.is_whitespace() => if any { out.push(std::mem::take(&mut w)); any = false; },
            (c, _) => { w.push(c); any = true; }
        }
    }
    if any { out.push(w); }
    out
}
fn pair(s: &str, by: char) -> Option<(String, String)> { s.split_once(by).map(|(k, v)| (k.trim().to_string(), v.trim().to_string())).filter(|(k, _)| !k.is_empty()) }
fn is_env(s: &str) -> bool { s.split_once('=').is_some_and(|(k, _)| !k.is_empty() && k.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_')) }
pub fn is_url(s: &str) -> bool { s.starts_with("https://") || s.starts_with("http://") }

/// "@modelcontextprotocol/server-github@latest" and "mcp.notion.com" are GitHub and Notion.
fn nice(raw: &str) -> String {
    let n = if is_url(raw) {
        let h = host(raw);
        let p: Vec<&str> = h.split('.').filter(|x| !matches!(*x, "www" | "mcp" | "api")).collect();
        if h.parse::<std::net::IpAddr>().is_ok() || p.len() < 2 { h.clone() } else { p[p.len() - 2].to_string() }
    } else {
        let s = raw.trim_end_matches(['/', '\\']).rsplit(['/', '\\']).next().unwrap_or(raw);
        let s = s.split(['@', '=']).next().unwrap_or(s);
        ["js", "mjs", "ts", "py", "exe", "cmd", "sh"].iter().find_map(|e| s.strip_suffix(&format!(".{e}"))).unwrap_or(s).to_string()
    };
    let words: Vec<String> = n.split(['-', '_', ' ']).filter(|w| !w.is_empty() && !matches!(w.to_ascii_lowercase().as_str(), "mcp" | "server")).map(|w| match w.to_ascii_lowercase().as_str() {
        "github" => "GitHub".into(), "gitlab" => "GitLab".into(), "sqlite" => "SQLite".into(), "aws" => "AWS".into(), "youtube" => "YouTube".into(),
        _ => { let mut c = w.chars(); c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default() }
    }).collect();
    let n = plain(&words.join(" "), 30);
    if n.is_empty() { "Connection".into() } else { n }
}
fn slug(name: &str) -> String { let s: String = name.to_lowercase().chars().map(|c| if c.is_alphanumeric() { c } else { '-' }).collect(); s.split('-').filter(|x| !x.is_empty()).collect::<Vec<_>>().join("-") }

/// A name, then what is behind it. Everything that comes in goes through here.
fn finish(name: &str, mut l: Link) -> Result<Link, String> {
    l.command = l.command.trim().into();
    l.url = l.url.trim().into();
    if !l.url.is_empty() {
        let u = tauri::Url::parse(&l.url).map_err(|_| "That address does not look right")?;
        let host = u.host_str().unwrap_or("");
        if host.is_empty() || !u.username().is_empty() || u.password().is_some() || l.url.len() > 2000 || l.url.chars().any(char::is_control) { return Err("That address does not look right".into()); }
        if u.scheme() != "https" && !(u.scheme() == "http" && store::is_near(host)) { return Err("Use an address that starts with https, so nobody can read along on the way".into()); }
        l.command.clear();
    } else if l.command.is_empty() { return Err("Paste its address, its command or its JSON".into()); }
    let whole = |s: &str| !s.chars().any(|c| c == '\0' || c == '\n' || c == '\r');
    if l.headers.iter().any(|(k, v)| !k.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') || !whole(v)) || l.env.iter().any(|(k, v)| k.contains('=') || k.contains('\0') || v.contains('\0')) || !l.args.iter().all(|a| !a.contains('\0')) { return Err("There is something in there that Isle cannot read".into()); }
    if l.args.iter().any(|a| a == "--isle-mcp") { return Err("That is Isle itself".into()); }
    if let Some((k, _)) = l.env.iter().chain(&l.headers).find(|(_, v)| { let v = v.trim_start_matches("Bearer ").to_ascii_lowercase(); v.is_empty() || (v.starts_with('<') && v.ends_with('>')) || v.starts_with("your_") || v.starts_with("your-") || v.starts_with("${") }) { return Err(format!("Put your own value for {k} in there first")); }
    // Its given name, else what the package, the program or the address is called.
    let loud = |a: &str| a.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_'); // the name of a variable
    let from = l.args.iter().find(|a| !a.starts_with('-') && !loud(a) && !is_env(a) && !matches!(a.as_str(), "run" | "dlx" | "exec" | "tool" | "x")).map(|a| if a.starts_with("mcp-remote") { l.args.iter().find(|u| is_url(u)).unwrap_or(a) } else { a }).cloned();
    let runner = matches!(Path::new(&l.command).file_stem().and_then(|s| s.to_str()), Some("npx" | "bunx" | "uvx" | "uv" | "bun" | "node" | "python" | "python3" | "pnpm" | "deno" | "docker" | "pipx" | "yarn" | "npm" | "cmd"));
    l.name = if !name.is_empty() { nice(name) } else if !l.url.is_empty() { nice(&l.url) } else { nice(&from.filter(|_| runner).unwrap_or(l.command.clone())) };
    l.id = slug(&l.name);
    if l.id.is_empty() { l.id = "connection".into(); }
    l.on = true;
    Ok(l)
}
fn from_json(name: &str, v: &Value) -> Result<Link, String> {
    let s = |k: &str| v[k].as_str().unwrap_or("").to_string();
    let map = |k: &str| v[k].as_object().map(|m| m.iter().map(|(k, v)| (k.clone(), v.as_str().map(String::from).unwrap_or_else(|| v.to_string()))).collect()).unwrap_or_default();
    let url = ["url", "serverUrl", "httpUrl"].iter().map(|k| s(k)).find(|u| !u.is_empty()).unwrap_or_default();
    // Some write the command as one list, or with its arguments in it.
    let mut words: Vec<String> = match &v["command"] { Value::Array(l) => l.iter().filter_map(|x| x.as_str().map(String::from)).collect(), _ => vec![s("command")] };
    if words.len() == 1 && words[0].contains(' ') && v["args"].is_null() { words = split(&words[0]); }
    let mut env: BTreeMap<String, String> = map("env");
    env.extend(map("environment"));
    let command = if words.is_empty() { String::new() } else { words.remove(0) };
    words.extend(v["args"].as_array().into_iter().flatten().filter_map(|x| x.as_str().map(String::from)));
    finish(name, Link { command, args: words, env, url, headers: map("headers"), ..Default::default() })
}
fn from_words(mut w: Vec<String>) -> Result<Link, String> {
    let (mut l, mut name) = (Link::default(), String::new());
    if w.len() > 3 && w[1] == "mcp" && w[2].starts_with("add") { // the line many manuals give, for Claude Code or Codex
        let as_json = w[2] == "add-json";
        let mut it = std::mem::take(&mut w).into_iter().skip(3).peekable();
        while let Some(a) = it.next() {
            let (a, mut given) = match a.split_once('=') { Some((k, v)) if k.starts_with("--") => (k.to_string(), Some(v.to_string())), _ => (a, None) };
            match a.as_str() {
                "--" => { w.extend(it); break; }
                "-s" | "--scope" | "-t" | "--transport" => { if given.is_none() { it.next(); } }
                "-e" | "--env" => { let mut v = given.take().or_else(|| it.next()); while let Some((k, x)) = v.take().and_then(|x| pair(&x, '=')) { l.env.insert(k, x); if it.peek().is_some_and(|n| is_env(n)) { v = it.next(); } } }
                "-H" | "--header" => { if let Some((k, x)) = given.take().or_else(|| it.next()).and_then(|x| pair(&x, ':')) { l.headers.insert(k, x); } }
                "--url" => w.extend(given.take().or_else(|| it.next())),
                _ if a.starts_with('-') && w.is_empty() => {}
                _ if name.is_empty() => name = a,
                _ if as_json => return from_json(&name, &serde_json::from_str(&a).map_err(|_| "That JSON is not complete")?),
                _ => { w.push(a); if !is_url(&w[0]) { w.extend(it); break; } }
            }
        }
    }
    while w.first().is_some_and(|x| is_env(x)) { let (k, v) = pair(&w.remove(0), '=').unwrap_or_default(); l.env.insert(k, v); }
    if w.is_empty() { return finish(&name, l); }
    let first = w.remove(0);
    if is_url(&first) { l.url = first; } else {
        let home = |s: String| match s.strip_prefix("~/") { Some(r) => tools::home().join(r).to_string_lossy().into_owned(), None => s };
        l.command = home(first);
        l.args = w.into_iter().map(home).collect();
    }
    finish(&name, l)
}
pub fn read(text: &str) -> Result<Vec<Link>, String> {
    let t = text.trim().replace(['“', '”'], "\"");
    if t.is_empty() { return Err("Paste its address, its command or its JSON".into()); }
    if t.len() > 60_000 { return Err("That is too long".into()); }
    if !t.starts_with(['{', '"']) { let t = t.trim_start_matches("$ "); return Ok(vec![if is_url(t) || !t.contains("://") || t.contains(' ') { from_words(split(t))? } else { return Err("That address does not look right".into()) }]); }
    let v: Value = serde_json::from_str(&t).or_else(|_| serde_json::from_str(&format!("{{{}}}", t.trim_end_matches(',')))).map_err(|_| "That JSON is not complete")?;
    let inner = [&v["mcpServers"], &v["mcp_servers"], &v["mcp"]["servers"], &v["servers"], &v["mcp"]].into_iter().find(|x| x.is_object()).unwrap_or(&v);
    if ["command", "url", "serverUrl", "httpUrl"].iter().any(|k| inner[*k].is_string() || inner[*k].is_array()) { return Ok(vec![from_json(inner["name"].as_str().unwrap_or(""), inner)?]); }
    let all: Vec<Link> = inner.as_object().into_iter().flatten().filter(|(_, x)| x.is_object()).map(|(n, x)| from_json(n, x)).collect::<Result<_, _>>()?;
    if all.is_empty() { Err("There is no connection in that JSON".into()) } else { Ok(all) }
}

// ---- what a tool takes, in few words: `query, limit?: number, kind?: "page"|"database"`
fn sign(schema: &Value) -> String {
    let all = fields(schema, schema, 0);
    let mut out = String::new();
    for (i, f) in all.iter().enumerate() {
        if out.len() + f.len() > 360 { out.push_str(if i == 0 { "…" } else { ", …" }); break; }
        if i > 0 { out.push_str(", "); }
        out.push_str(f);
    }
    out
}
fn follow<'a>(root: &'a Value, v: &'a Value) -> &'a Value {
    let v = v["$ref"].as_str().and_then(|r| r.strip_prefix('#')).and_then(|p| root.pointer(p)).unwrap_or(v);
    ["anyOf", "oneOf"].iter().find_map(|k| v[*k].as_array().and_then(|l| l.iter().find(|x| x["type"] != "null"))).unwrap_or(v)
}
fn fields(root: &Value, v: &Value, deep: u8) -> Vec<String> {
    let must: Vec<&str> = v["required"].as_array().into_iter().flatten().filter_map(Value::as_str).collect();
    let mut l: Vec<(&String, &Value)> = v["properties"].as_object().into_iter().flatten().collect();
    l.sort_by_key(|(k, _)| must.iter().position(|m| m == k).unwrap_or(usize::MAX)); // what it cannot do without comes first
    l.into_iter().map(|(k, x)| { let t = kind(root, follow(root, x), deep); format!("{}{}{}", plain(k, 40), if must.contains(&k.as_str()) { "" } else { "?" }, if t == "string" { String::new() } else { format!(": {t}") }) }).collect()
}
fn kind(root: &Value, v: &Value, deep: u8) -> String {
    if let Some(e) = v["enum"].as_array().filter(|e| !e.is_empty()) { return e.iter().take(8).map(|x| plain(&x.to_string(), 30)).collect::<Vec<_>>().join("|"); }
    let t = match &v["type"] { Value::Array(l) => l.iter().filter_map(Value::as_str).find(|x| *x != "null").unwrap_or("any"), t => t.as_str().unwrap_or(if v["properties"].is_object() { "object" } else { "any" }) };
    match t {
        "integer" => "number".into(),
        "array" => format!("[{}]", if deep > 2 { "any".into() } else { kind(root, follow(root, &v["items"]), deep + 1) }),
        "object" if deep < 2 && v["properties"].as_object().is_some_and(|p| !p.is_empty()) => format!("{{{}}}", cut(&fields(root, v, deep + 1).join(", "), 200)),
        t => plain(t, 12),
    }
}
fn tool(t: &Value) -> Option<Tool> {
    let name = t["name"].as_str().filter(|n| !n.is_empty() && n.len() <= 128 && n.chars().all(|c| c.is_ascii_graphic() && !matches!(c, '"' | '\\' | '<' | '>')))?;
    let says = |k: &str| t["annotations"][k].as_bool();
    Some(Tool { name: name.into(), about: plain(t["description"].as_str().or(t["title"].as_str()).unwrap_or(""), 160), args: sign(&t["inputSchema"]), reads: says("readOnlyHint") == Some(true), told: says("readOnlyHint").is_some() || says("destructiveHint").is_some() })
}

// ---- talking to one
/// `Gone`: it never got the request, so it may be asked again.
/// `SignIn`: it wants the person to sign in, with what it said about that.
enum Fault { Gone, Said(String), SignIn(String) }
impl Fault { fn words(self, name: &str) -> String { match self { Fault::Said(s) => s, Fault::Gone => format!("{name} stopped by itself. Run its command in a terminal to see why"), Fault::SignIn(_) => format!("{name} wants you to sign in. Press Try again in Settings, Connections") } } }
#[derive(Default)]
struct Waits { gone: bool, list: HashMap<u64, mpsc::Sender<Value>> }
enum Wire { Program { stdin: Arc<Mutex<Option<std::process::ChildStdin>>>, waits: Arc<Mutex<Waits>>, _own: tools::Owned }, Web { url: String, headers: BTreeMap<String, String>, auth: Mutex<Option<signin::Auth>>, session: Mutex<String>, version: Mutex<String> } }
struct Live { id: String, name: String, wire: Wire, next: AtomicU64, used: Mutex<Instant>, busy: AtomicU64 }

static LIVE: Mutex<BTreeMap<String, Arc<Live>>> = Mutex::new(BTreeMap::new());
static TENDED: AtomicBool = AtomicBool::new(false);

fn send(stdin: &Mutex<Option<std::process::ChildStdin>>, v: &Value) -> std::io::Result<()> {
    let mut g = stdin.lock().unwrap();
    let i = g.as_mut().ok_or(std::io::ErrorKind::BrokenPipe)?;
    i.write_all((v.to_string() + "\n").as_bytes())?;
    i.flush()
}
/// Reads what the program says until it ends, and hands each answer to whoever waits for it.
fn listen(out: std::process::ChildStdout, stdin: Arc<Mutex<Option<std::process::ChildStdin>>>, waits: Arc<Mutex<Waits>>) {
    let mut r = BufReader::new(out);
    let mut line = Vec::new();
    loop {
        line.clear();
        if !matches!((&mut r).take(16 << 20).read_until(b'\n', &mut line), Ok(n) if n > 0) { break; }
        let Ok(v) = serde_json::from_slice::<Value>(&line) else { continue }; // some print words of their own as well
        if v["method"].is_string() {
            if v["id"].is_null() { continue; }
            let a = if v["method"] == "ping" { json!({ "jsonrpc": "2.0", "id": v["id"], "result": {} }) } else { json!({ "jsonrpc": "2.0", "id": v["id"], "error": { "code": -32601, "message": "Isle does not do that" } }) };
            let _ = send(&stdin, &a);
        } else if let Some(w) = v["id"].as_u64().and_then(|id| waits.lock().unwrap().list.remove(&id)) { let _ = w.send(v); }
    }
    let mut w = waits.lock().unwrap();
    w.gone = true;
    w.list.clear(); // whoever waits is told at once
}

impl Live {
    fn open(l: &Link) -> Result<Live, String> {
        let wire = if l.url.is_empty() {
            let direct = l.command.contains(['/', '\\']);
            let bare = l.command.trim_end_matches(".cmd").trim_end_matches(".exe");
            let p = if direct { Some(PathBuf::from(&l.command)).filter(|p| p.is_file()) } else { tools::locate(bare) }.ok_or_else(|| missing(bare))?;
            let mut c = tools::command(&p, &tools::folder("cwd"));
            c.args(&l.args).envs(&l.env);
            let (own, i, o) = tools::spawn(c, true).map_err(|_| format!("{} could not be started", l.name))?;
            let (stdin, waits) = (Arc::new(Mutex::new(Some(i))), Arc::new(Mutex::new(Waits::default())));
            let (a, b) = (stdin.clone(), waits.clone());
            std::thread::spawn(move || listen(o, a, b));
            Wire::Program { stdin, waits, _own: own }
        } else { Wire::Web { url: l.url.clone(), headers: l.headers.clone(), auth: Mutex::new(l.auth.clone()), session: Mutex::default(), version: Mutex::default() } };
        Ok(Live { id: l.id.clone(), name: l.name.clone(), wire, next: AtomicU64::new(1), used: Mutex::new(Instant::now()), busy: AtomicU64::new(0) })
    }
    fn tell(&self, method: &str, params: Value) {
        let v = json!({ "jsonrpc": "2.0", "method": method, "params": params });
        match &self.wire { Wire::Program { stdin, .. } => { let _ = send(stdin, &v); } Wire::Web { .. } => { let _ = self.web(&v, None, 20); } }
    }
    fn ask(&self, method: &str, params: Value, secs: u64) -> Result<Value, Fault> {
        let id = self.next.fetch_add(1, Ordering::Relaxed);
        let v = json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params });
        self.busy.fetch_add(1, Ordering::SeqCst);
        let r = match &self.wire {
            Wire::Web { .. } => self.web(&v, Some(id), secs),
            Wire::Program { stdin, waits, .. } => {
                let (tx, rx) = mpsc::channel();
                let gone = { let mut w = waits.lock().unwrap(); if !w.gone { w.list.insert(id, tx); } w.gone };
                if gone || send(stdin, &v).is_err() { waits.lock().unwrap().list.remove(&id); Err(Fault::Gone) } else {
                    match rx.recv_timeout(Duration::from_secs(secs)) {
                        Ok(v) => Ok(v),
                        Err(mpsc::RecvTimeoutError::Disconnected) => Err(Fault::Said(format!("{} stopped in the middle of it", self.name))),
                        Err(_) => { waits.lock().unwrap().list.remove(&id); self.tell("notifications/cancelled", json!({ "requestId": id, "reason": "took too long" })); Err(Fault::Said(format!("{} took too long to answer", self.name))) }
                    }
                }
            }
        };
        self.busy.fetch_sub(1, Ordering::SeqCst);
        *self.used.lock().unwrap() = Instant::now();
        let v = r?;
        if let Some(e) = v.get("error").filter(|e| !e.is_null()) { return Err(Fault::Said(format!("{}: {}", self.name, plain(e["message"].as_str().unwrap_or("it did not work"), 300)))); }
        Ok(v.get("result").cloned().unwrap_or(Value::Null))
    }
    /// Keeps a new pass, here and in the file.
    fn signed(&self, a: signin::Auth) {
        let Wire::Web { url, auth, .. } = &self.wire else { return };
        *auth.lock().unwrap() = Some(a.clone());
        let _ = change(|all| if let Some(l) = all.iter_mut().find(|l| l.id == self.id && &l.url == url) { l.auth = Some(a); });
    }
    /// A request to an address, with a fresh pass when the old one has run out.
    fn web(&self, v: &Value, id: Option<u64>, secs: u64) -> Result<Value, Fault> {
        static RENEWING: Mutex<()> = Mutex::new(());
        let Wire::Web { auth, .. } = &self.wire else { return Err(Fault::Gone) };
        let had = auth.lock().unwrap().clone();
        let r = if had.as_ref().is_some_and(|a| a.stale()) { Err(Fault::SignIn(String::new())) } else { self.post(v, id, secs) };
        let (Err(Fault::SignIn(why)), Some(had)) = (&r, had) else { return r };
        {
            let _one = RENEWING.lock().unwrap(); // a pass can often be renewed only once, so two must not try at the same time
            if auth.lock().unwrap().as_ref() == Some(&had) { match signin::renew(&had) { Some(a) => self.signed(a), None => return Err(Fault::SignIn(why.clone())) } }
        }
        self.post(v, id, secs)
    }
    /// One request to an address. The answer comes as JSON, or as a stream of events with ours among them.
    fn post(&self, v: &Value, id: Option<u64>, secs: u64) -> Result<Value, Fault> {
        let Wire::Web { url, headers, auth, session, version } = &self.wire else { return Err(Fault::Gone) };
        let said = |s: String| Fault::Said(s);
        let sent = tools::Temp::new("json", v.to_string().as_bytes()).map_err(said)?;
        let mut cfg = http::opt("url", url) + "include\nsuppress-connect-headers\n" + &http::opt("header", "Content-Type: application/json") + &http::opt("header", "Accept: application/json, text/event-stream") + &http::opt("data-binary", &format!("@{}", sent.name()));
        for (k, x) in headers { cfg += &http::opt("header", &format!("{k}: {x}")); }
        if let Some(a) = auth.lock().unwrap().as_ref() { cfg += &http::opt("header", &format!("Authorization: Bearer {}", a.access)); }
        for (k, x) in [("Mcp-Session-Id", session), ("MCP-Protocol-Version", version)] { let x = x.lock().unwrap(); if !x.is_empty() { cfg += &http::opt("header", &format!("{k}: {x}")); } }
        let (me, pipe) = http::curl(&cfg, secs as u32, secs as u32, None).map_err(said)?;
        let mut r = BufReader::new(pipe);
        let (status, head) = headers_of(&mut r);
        let had = !session.lock().unwrap().is_empty();
        if let Some(s) = head.get("mcp-session-id").filter(|s| s.len() < 500 && s.chars().all(|c| c.is_ascii_graphic())) { *session.lock().unwrap() = s.clone(); }
        match status {
            200..=299 => {}
            404 if had => return Err(Fault::Gone), // it has forgotten this conversation
            0 => return Err(said(match me.0.code() { Some(28) => format!("{} took too long to answer", self.name), Some(35 | 51 | 53 | 54 | 58 | 59 | 60 | 77) => format!("Could not make a safe connection to {}", self.name), _ => format!("Could not reach {}. Are you online?", self.name) })),
            401 if !headers.keys().any(|k| k.eq_ignore_ascii_case("authorization")) => return Err(Fault::SignIn(head.get("www-authenticate").cloned().unwrap_or_default())),
            401 | 403 => return Err(said(format!("{} did not let Isle in", self.name))),
            404 | 405 => return Err(said(format!("There is nothing Isle can talk to at that address. {} may have a newer one, often ending in /mcp", self.name))),
            s => return Err(said(format!("{} answered with an error ({s})", self.name))),
        }
        let Some(id) = id else { return Ok(Value::Null) };
        let lost = || said(format!("The connection to {} was lost", self.name));
        if head.get("content-type").is_some_and(|t| t.contains("text/event-stream")) { return event(&mut r, id).ok_or_else(lost); }
        match body(r) { Value::Array(l) => l.into_iter().find(|v| v["id"] == id).ok_or_else(lost), v if v.is_object() => Ok(v), _ => Err(lost()) }
    }
    /// Says hello and asks what it can do.
    fn greet(&self) -> Result<Vec<Tool>, Fault> {
        let hi = self.ask("initialize", json!({ "protocolVersion": VERSION, "capabilities": {}, "clientInfo": { "name": "isle", "title": "Isle", "version": env!("CARGO_PKG_VERSION") } }), START)?;
        if let Wire::Web { version, .. } = &self.wire { *version.lock().unwrap() = hi["protocolVersion"].as_str().filter(|v| v.len() < 20 && v.chars().all(|c| c.is_ascii_digit() || c == '-')).unwrap_or(VERSION).into(); }
        self.tell("notifications/initialized", json!({}));
        let (mut all, mut next) = (Vec::new(), Value::Null);
        for _ in 0..10 {
            let r = self.ask("tools/list", if next.is_null() { json!({}) } else { json!({ "cursor": next }) }, 30)?;
            all.extend(r["tools"].as_array().into_iter().flatten().filter_map(tool));
            next = r["nextCursor"].clone();
            if next.is_null() || all.len() >= MOST_TOOLS { break; }
        }
        all.truncate(MOST_TOOLS);
        Ok(all)
    }
}
fn missing(name: &str) -> String {
    match name { "npx" | "node" | "npm" => format!("{name} is not on this computer. Install Node.js first"), "uvx" | "uv" => format!("{name} is not on this computer. Install uv first"), "docker" => "Docker is not on this computer".into(), _ => format!("There is no program {} on this computer", plain(name, 80)) }
}
/// A plain request, answered with JSON or with nothing that matters.
pub fn fetch(cfg: &str, secs: u32) -> Result<(u16, Value), String> {
    let (_me, pipe) = http::curl(&format!("{cfg}include\nsuppress-connect-headers\n"), secs, secs, None)?;
    let mut r = BufReader::new(pipe);
    let (status, _) = headers_of(&mut r);
    if status == 0 { return Err("The place to sign in could not be reached".into()); }
    Ok((status, body(r)))
}
fn body(r: impl Read) -> Value {
    let mut all = Vec::new();
    let _ = r.take(16 << 20).read_to_end(&mut all);
    let t = String::from_utf8_lossy(&all);
    serde_json::from_str(t.rfind(http::STATUS).map(|i| &t[..i]).unwrap_or(&t).trim()).unwrap_or(Value::Null)
}
/// The status and the headers. Interim answers (100) are skipped.
fn headers_of(r: &mut impl BufRead) -> (u16, HashMap<String, String>) {
    loop {
        let (mut status, mut head) = (0, HashMap::new());
        loop {
            let mut l = Vec::new();
            if !matches!(r.take(64 << 10).read_until(b'\n', &mut l), Ok(n) if n > 0) { return (status, head); }
            let l = String::from_utf8_lossy(&l);
            let l = l.trim_end();
            if l.starts_with(http::STATUS) { return (0, head); }
            if l.is_empty() { if status == 0 { continue; } break; }
            if let Some(s) = l.strip_prefix("HTTP/") { status = s.split(' ').nth(1).and_then(|x| x.parse().ok()).unwrap_or(0); } else if let Some((k, v)) = l.split_once(':') { head.insert(k.trim().to_lowercase(), v.trim().to_string()); }
        }
        if status >= 200 { return (status, head); }
    }
}
fn event(r: &mut impl BufRead, id: u64) -> Option<Value> {
    let mut data = String::new();
    loop {
        let mut l = Vec::new();
        let n = r.take(16 << 20).read_until(b'\n', &mut l).ok()?;
        let s = String::from_utf8_lossy(&l);
        let s = s.trim_end_matches(['\r', '\n']);
        if let Some(d) = s.strip_prefix("data:") { if !data.is_empty() { data.push('\n'); } data.push_str(d.strip_prefix(' ').unwrap_or(d)); if data.len() > 16 << 20 { return None; } }
        else if (s.is_empty() || n == 0) && !data.is_empty() {
            if let Ok(v) = serde_json::from_str::<Value>(&std::mem::take(&mut data)) { if v["id"] == id && v["method"].is_null() { return Some(v); } }
        }
        if n == 0 { return None; }
    }
}

type Open<'a> = Option<&'a dyn Fn(&str) -> Result<(), String>>;
/// The running one, or a fresh one. Two that ask at once wait for the same start. `open`: shows an address in the browser,
/// given when the person is there to sign in.
fn live(l: &Link, fresh: bool, open: Open) -> Result<Arc<Live>, String> {
    static STARTING: Mutex<BTreeMap<String, Arc<Mutex<()>>>> = Mutex::new(BTreeMap::new());
    let one = STARTING.lock().unwrap().entry(l.id.clone()).or_default().clone();
    let _one = one.lock().unwrap();
    if fresh { stop(&l.id); }
    if let Some(x) = LIVE.lock().unwrap().get(&l.id) { return Ok(x.clone()); }
    let x = Arc::new(Live::open(l)?);
    let res = match (x.greet(), open) {
        (Err(Fault::SignIn(why)), Some(open)) => signin::sign_in(&l.url, &why, open).map_err(|e| Fault::Said(format!("{}: {e}", l.name))).and_then(|a| { x.signed(a); x.greet() }),
        (r, _) => r,
    }.map_err(|f| f.words(&l.name));
    let (tools, error) = match &res { Ok(t) => (Some(t.clone()), String::new()), Err(e) => (None, e.clone()) };
    // Kept only while it is still the same connection: it may have been removed or changed meanwhile.
    let still = change(|all| all.iter_mut().find(|k| k.id == l.id && k.command == l.command && k.args == l.args && k.url == l.url).map(|k| { if let Some(t) = tools { k.tools = t; } k.error = error; k.on }))?;
    res?;
    if still != Some(true) { return Err(format!("{} is turned off", l.name)); }
    LIVE.lock().unwrap().insert(l.id.clone(), x.clone());
    if !TENDED.swap(true, Ordering::SeqCst) { std::thread::spawn(tend); }
    Ok(x)
}
/// Stops what has had nothing to do for a while, and itself once nothing is left.
fn tend() {
    loop {
        std::thread::sleep(Duration::from_secs(60));
        let mut l = LIVE.lock().unwrap();
        let old: Vec<String> = l.iter().filter(|(_, x)| x.busy.load(Ordering::SeqCst) == 0 && x.used.lock().unwrap().elapsed() > IDLE).map(|(k, _)| k.clone()).collect();
        let gone: Vec<_> = old.iter().filter_map(|k| l.remove(k)).collect();
        let done = l.is_empty();
        if done { TENDED.store(false, Ordering::SeqCst); }
        drop(l);
        drop(gone); // ends the programs, which may take a moment
        if done { return; }
    }
}
fn stop(id: &str) { let x = LIVE.lock().unwrap().remove(id); drop(x); }
/// When Isle closes.
pub fn stop_all() { let all = std::mem::take(&mut *LIVE.lock().unwrap()); drop(all); }

fn text(r: &Value) -> String {
    let parts: Vec<String> = r["content"].as_array().into_iter().flatten().map(|p| match p["type"].as_str().unwrap_or("") {
        "text" => p["text"].as_str().unwrap_or("").to_string(),
        "resource" => p["resource"]["text"].as_str().map(String::from).unwrap_or_else(|| "(a file)".into()),
        "resource_link" => format!("{} {}", p["name"].as_str().unwrap_or(""), p["uri"].as_str().unwrap_or("")),
        "image" => "(a picture)".into(), "audio" => "(a sound)".into(), _ => String::new(),
    }).filter(|s| !s.is_empty()).collect();
    let t = if parts.is_empty() && r["structuredContent"].is_object() { r["structuredContent"].to_string() } else { parts.join("\n") };
    cut(&t, MOST_TEXT)
}
fn call(id: &str, name: &str, args: Value) -> Result<Answer, String> {
    let l = load().into_iter().find(|l| l.id == id).ok_or("That connection is not there any more")?;
    if !l.on { return Err(format!("{} is turned off", l.name)); }
    let args = if args.is_object() { args } else { Value::Object(Map::new()) };
    for again in [false, true] {
        let x = live(&l, again, None)?;
        match x.ask("tools/call", json!({ "name": name, "arguments": args }), CALL) {
            Ok(r) => return Ok(Answer { ok: r["isError"] != true, text: text(&r) }),
            Err(Fault::Gone) if !again => continue,
            Err(f) => return Err(f.words(&l.name)),
        }
    }
    Err(format!("{} did not answer", l.name))
}
fn browser(url: &str) -> Result<(), String> { crate::platform::control::open_url(url) }
fn views() -> Vec<View> { load().iter().map(view).collect() }

#[tauri::command]
pub async fn links_all() -> Vec<View> { super::off(views).await.unwrap_or_default() }
/// Keeps what was pasted and tries each one. The names of those that were added come back; what went wrong with one is in its view.
#[tauri::command]
pub async fn link_add(text: String) -> Result<Vec<String>, String> {
    super::off(move || {
        let new = read(&text)?;
        change(|all| {
            if new.iter().filter(|n| !all.iter().any(|l| l.id == n.id)).count() + all.len() > MOST { return Err(format!("{MOST} connections are the most. Remove one first")); }
            for n in &new { stop(&n.id); match all.iter_mut().find(|l| l.id == n.id) { Some(l) => *l = n.clone(), None => all.push(n.clone()) } }
            Ok(())
        })??;
        std::thread::scope(|s| { for n in &new { s.spawn(move || { let _ = live(n, true, Some(&browser)); }); } });
        Ok(new.into_iter().map(|n| n.name).collect())
    }).await?
}
#[tauri::command]
pub async fn link_set(id: String, on: bool) -> Result<(), String> { super::off(move || { change(|all| if let Some(l) = all.iter_mut().find(|l| l.id == id) { l.on = on; })?; if !on { stop(&id); } Ok(()) }).await? }
#[tauri::command]
pub async fn link_remove(id: String) -> Result<(), String> { super::off(move || { change(|all| all.retain(|l| l.id != id))?; stop(&id); Ok(()) }).await? }
#[tauri::command]
pub async fn link_check(id: String) -> Result<(), String> { super::off(move || { let l = load().into_iter().find(|l| l.id == id).ok_or("That connection is not there any more")?; live(&l, true, Some(&browser)).map(|_| ()) }).await? }
#[tauri::command]
pub async fn link_call(id: String, tool: String, args: Value) -> Result<Answer, String> { super::off(move || call(&id, &tool, args)).await? }

#[cfg(test)]
mod tests {
    use super::*;
    fn one(t: &str) -> Link { read(t).unwrap_or_else(|e| panic!("{t}: {e}")).remove(0) }

    #[test]
    fn what_manuals_print_can_be_pasted() {
        let l = one(r#"{"mcpServers":{"github":{"command":"npx","args":["-y","@modelcontextprotocol/server-github"],"env":{"GITHUB_TOKEN":"ghp_1"}}}}"#);
        assert_eq!((l.name.as_str(), l.id.as_str(), l.command.as_str(), l.args.len(), l.env["GITHUB_TOKEN"].as_str()), ("GitHub", "github", "npx", 2, "ghp_1"));
        assert_eq!(one(r#""mcpServers": {"notes": {"command": "notes-mcp"}},"#).name, "Notes");
        assert_eq!(one(r#"{"command":"npx -y foo-mcp /tmp"}"#).args, ["-y", "foo-mcp", "/tmp"]);
        assert_eq!(read(r#"{"a":{"command":"a"},"b":{"url":"https://b.dev/mcp"}}"#).unwrap().len(), 2);
        let l = one("npx -y @modelcontextprotocol/server-filesystem \"/Users/me/My Files\" ~/Desktop");
        assert_eq!((l.name.as_str(), l.args[2].as_str()), ("Filesystem", "/Users/me/My Files"));
        assert!(!l.args[3].starts_with('~'));
        for (t, name) in [("https://mcp.notion.com/mcp", "Notion"), ("npx -y mcp-remote https://mcp.linear.app/mcp", "Linear"), ("uvx mcp-server-git --repository .", "Git"), ("docker run -i --rm -e GITHUB_TOKEN mcp/github", "GitHub"), ("KEY=abc weather-mcp", "Weather"), ("http://127.0.0.1:3845/mcp", "127.0.0.1")] { assert_eq!(one(t).name, name, "{t}"); }
        let l = one("claude mcp add --transport http --scope user stripe https://mcp.stripe.com --header \"Authorization: Bearer sk_1\"");
        assert_eq!((l.name.as_str(), l.url.as_str(), l.headers["Authorization"].as_str()), ("Stripe", "https://mcp.stripe.com", "Bearer sk_1"));
        let l = one("claude mcp add airtable -e AIRTABLE_KEY=k1 -e B=2 -- npx -y airtable-mcp-server --verbose");
        assert_eq!((l.name.as_str(), l.command.as_str(), l.args.join(" ").as_str(), l.env.len()), ("Airtable", "npx", "-y airtable-mcp-server --verbose", 2));
        assert_eq!(one("codex mcp add docs --url https://docs.dev/mcp").url, "https://docs.dev/mcp");
        for bad in ["", "{", "{}", "http://example.com/mcp", "https://u:p@x.com/mcp", r#"{"a":{"command":"a","env":{"K":"<your key>"}}}"#, r#"{"a":{"url":"https://a.dev","headers":{"X":"a\nB: c"}}}"#] { assert!(read(bad).is_err(), "{bad}"); }
    }
    #[test]
    fn keys_never_reach_the_page() {
        for t in [r#"{"x":{"command":"x-mcp","args":["--key","s3cret"],"env":{"K":"s3cret"}}}"#, r#"{"x":{"url":"https://x.dev/s3cret/mcp?key=s3cret","headers":{"A":"s3cret"}}}"#] { let v = serde_json::to_string(&view(&one(t))).unwrap(); assert!(!v.contains("s3cret"), "{v}"); }
    }
    #[test]
    fn a_tool_is_told_in_one_line() {
        let s = json!({ "type": "object", "required": ["query"], "$defs": { "P": { "type": "object", "properties": { "id": { "type": "string" } } } }, "properties": { "limit": { "type": ["integer", "null"] }, "query": { "type": "string" }, "kind": { "enum": ["page", "db"] }, "parent": { "$ref": "#/$defs/P" }, "tags": { "type": "array", "items": { "type": "string" } }, "since": { "anyOf": [{ "type": "null" }, { "type": "number" }] } } });
        assert_eq!(sign(&s), r#"query, kind?: "page"|"db", limit?: number, parent?: {id?}, since?: number, tags?: [string]"#);
        let t = tool(&json!({ "name": "find", "description": "Finds\n<b>it</b> ", "annotations": { "readOnlyHint": true } })).unwrap();
        assert_eq!((t.about.as_str(), t.reads, t.args.as_str()), ("Finds b it /b", true, ""));
        assert!(tool(&json!({ "name": "a b" })).is_none());
        assert!(sign(&json!({ "properties": (0..200).map(|i| (format!("field{i}"), json!({ "type": "string" }))).collect::<Map<_, _>>() })).len() < 400);
    }

    /// Answers like a server over its input and output would.
    #[cfg(unix)]
    const SERVER: &str = r#"echo "some words of its own"
while read -r l; do id=$(printf %s "$l" | sed -n 's/.*"id":\([0-9]*\).*/\1/p'); case "$l" in
*'"initialize"'*) echo '{"jsonrpc":"2.0","id":"q","method":"roots/list"}'; echo "{\"jsonrpc\":\"2.0\",\"id\":$id,\"result\":{\"protocolVersion\":\"2025-06-18\"}}";;
*tools/list*) echo "{\"jsonrpc\":\"2.0\",\"id\":$id,\"result\":{\"tools\":[{\"name\":\"say\",\"inputSchema\":{\"required\":[\"text\"],\"properties\":{\"text\":{\"type\":\"string\"}}}}]}}";;
*'"die"'*) exit 0;;
*'"bad"'*) echo "{\"jsonrpc\":\"2.0\",\"id\":$id,\"error\":{\"code\":1,\"message\":\"no such tool\"}}";;
*tools/call*) echo "{\"jsonrpc\":\"2.0\",\"id\":$id,\"result\":{\"content\":[{\"type\":\"text\",\"text\":\"$ISLE_T\"}]}}";;
esac; done"#;
    #[test]
    #[cfg(unix)]
    fn a_program_is_asked_and_comes_back_after_it_died() {
        let l = Link { id: "t-prog".into(), name: "T".into(), on: true, command: "/bin/sh".into(), args: vec!["-c".into(), SERVER.into()], env: BTreeMap::from([("ISLE_T".into(), "hello".into())]), ..Default::default() };
        change(|a| a.push(l.clone())).unwrap();
        let a = call("t-prog", "say", json!({ "text": "x" })).unwrap();
        assert_eq!((a.ok, a.text.as_str()), (true, "hello"));
        assert_eq!(load().iter().find(|x| x.id == "t-prog").unwrap().tools[0].args, "text", "kept for the model");
        assert_eq!(call("t-prog", "bad", Value::Null).err().unwrap(), "T: no such tool");
        assert_eq!(call("t-prog", "die", Value::Null).err().unwrap(), "T stopped in the middle of it", "not asked twice: it may have done it");
        assert_eq!(call("t-prog", "say", Value::Null).unwrap().text, "hello");
        change(|a| a.iter_mut().for_each(|x| if x.id == "t-prog" { x.on = false })).unwrap();
        assert!(call("t-prog", "say", Value::Null).is_err());
        stop("t-prog");
    }
    #[test]
    fn an_address_is_asked_and_greeted_again_when_it_forgot() {
        let server = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/mcp", server.local_addr().unwrap());
        std::thread::spawn(move || {
            let (mut calls, mut hellos) = (0, 0);
            for s in server.incoming().flatten() {
                let mut r = BufReader::new(s.try_clone().unwrap());
                let (mut n, mut head) = (0usize, String::new());
                loop { let mut l = String::new(); if r.read_line(&mut l).unwrap_or(0) < 3 { break; } if let Some(x) = l.to_lowercase().strip_prefix("content-length:") { n = x.trim().parse().unwrap(); } head += &l; }
                let mut b = vec![0; n];
                r.read_exact(&mut b).unwrap();
                let v: Value = serde_json::from_slice(&b).unwrap();
                let id = &v["id"];
                let (code, kind, body) = match v["method"].as_str().unwrap() {
                    "initialize" => { hellos += 1; ("200 OK", "application/json", json!({ "id": id, "result": { "protocolVersion": "2025-06-18" } }).to_string()) }
                    "tools/list" => ("200 OK", "text/event-stream", format!(": hi\n\nevent: message\ndata: {{\"method\":\"notifications/x\"}}\n\ndata: {}\n\n", json!({ "id": id, "result": { "tools": [{ "name": "a" }] } }))),
                    "tools/call" => { calls += 1; assert!(head.contains("Mcp-Session-Id: s-1") && head.contains("X-Key: k") && head.contains("2025-06-18")); if calls == 1 { ("404 Not Found", "text/plain", "gone".into()) } else { ("200 OK", "application/json", json!({ "id": id, "result": { "isError": true, "content": [{ "type": "text", "text": format!("hellos {hellos}") }] } }).to_string()) } }
                    _ => ("202 Accepted", "text/plain", String::new()),
                };
                let _ = (&s).write_all(format!("HTTP/1.1 {code}\r\nContent-Type: {kind}\r\nMcp-Session-Id: s-1\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).as_bytes());
            }
        });
        change(|a| a.push(Link { id: "t-web".into(), name: "W".into(), on: true, url, headers: BTreeMap::from([("X-Key".into(), "k".into())]), ..Default::default() })).unwrap();
        let a = call("t-web", "a", json!({})).unwrap();
        assert_eq!((a.ok, a.text.as_str()), (false, "hellos 2"));
        stop("t-web");
    }
    #[test]
    fn one_that_wants_a_sign_in_gets_it_once() {
        // a1 is good for saying hello and no more, so that using it has to renew it.
        let url = signin::tests::server(|v, auth| {
            let id = &v["id"];
            match (v["method"].as_str().unwrap(), auth) {
                ("tools/call", "Bearer a2") => Some(json!({ "id": id, "result": { "content": [{ "type": "text", "text": "in" }] } }).to_string()),
                ("tools/call", _) | (_, "") => None,
                ("tools/list", _) => Some(json!({ "id": id, "result": { "tools": [{ "name": "a" }] } }).to_string()),
                _ => Some(json!({ "id": id, "result": {} }).to_string()),
            }
        });
        let l = Link { id: "t-in".into(), name: "In".into(), on: true, url, ..Default::default() };
        change(|a| a.push(l.clone())).unwrap();
        assert!(call("t-in", "a", Value::Null).err().unwrap().contains("sign in"), "never by itself");
        live(&l, true, Some(&signin::tests::browser("code=good"))).map(|_| ()).unwrap();
        assert_eq!(call("t-in", "a", Value::Null).unwrap().text, "in");
        assert_eq!(load().iter().find(|x| x.id == "t-in").unwrap().auth.as_ref().unwrap().access, "a2");
        stop("t-in");
        assert_eq!(call("t-in", "a", Value::Null).unwrap().text, "in", "kept for next time");
        stop("t-in");
    }
    #[test]
    fn strange_answers_do_no_harm() {
        for t in ["", "HTTP/2 200\r\n", "garbage\n\n", "HTTP/1.1 100 Continue\r\n\r\nHTTP/1.1 204 No\r\n\r\n"] { headers_of(&mut std::io::Cursor::new(t)); }
        assert!(event(&mut std::io::Cursor::new("data: 5\n\ndata: \"x\"\n\ndata: {\"id\":2}\n\n"), 1).is_none());
        assert_eq!(text(&json!(5)), "");
        assert!(tool(&json!(5)).is_none());
        assert_eq!(sign(&json!([1])), "");
    }
}
