//! Codex, OpenCode and Gemini CLI: started once per question, told to answer in plain text and given nothing to act with.
use super::parse::{friendly, Lines};
use super::tools::{self, private_file, Temp};
use super::{flatten, Ask, Job};
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::path::Path;
use std::process::Command;

pub struct Tool { pub id: &'static str, pub name: &'static str }
pub const CODEX: Tool = Tool { id: "codex", name: "Codex" };
pub const OPENCODE: Tool = Tool { id: "opencode", name: "OpenCode" };
pub const GEMINI: Tool = Tool { id: "gemini", name: "Gemini CLI" };

/// Flags from `codex-rs/exec/src/cli.rs` and `core/config.schema.json` (December 2026). Not tried: Codex is not on the build computer.
fn codex(c: &mut Command, model: &str, system: &Path, picture: Option<&Path>) {
    let path = serde_json::to_string(&system.to_string_lossy()).unwrap_or_default(); // a JSON string is also a TOML one
    c.args(["exec", "--json", "--ephemeral", "--skip-git-repo-check", "--ignore-user-config", "--ignore-rules", "--sandbox", "read-only", "--color", "never"]);
    if !model.is_empty() { c.args(["--model", model]); }
    if let Some(p) = picture { c.arg(format!("--image={}", p.to_string_lossy())); }
    for s in ["model_reasoning_effort=\"low\"", "web_search=\"disabled\"", "project_doc_max_bytes=0", "features.shell_tool=false", "features.view_image=false", "features.multi_agent=false", "features.apps=false", "features.plugins=false"] { c.args(["-c", s]); }
    c.args(["-c", &format!("model_instructions_file={path}"), "-"]);
}

/// A private agent with every tool off. `--standalone`: the shared background service would not see it.
fn opencode(c: &mut Command, model: &str, system: &str) {
    c.args(["run", "--standalone", "--archived", "--agent", "isle", "--format", "json"]);
    if !model.is_empty() { c.args(["--model", model]); }
    let agent = json!({ "mode": "primary", "prompt": system, "tools": { "*": false }, "permission": { "*": "deny" } });
    c.env("OPENCODE_CONFIG_CONTENT", json!({ "agent": { "isle": agent }, "share": "disabled", "autoupdate": false }).to_string());
}

/// Flags and variables from the Gemini CLI reference (December 2026). Not tried: it is not on the build computer.
/// The folder it runs in carries settings that allow only a tool that does not exist.
fn gemini(c: &mut Command, model: &str, system: &Path) -> Result<(), String> {
    let dir = tools::folder("gemini/.gemini");
    let bad = |_| "Isle could not write to its own folder. Is the disk full?".to_string();
    private_file(&dir.join("settings.json")).and_then(|mut f| f.write_all(br#"{"tools":{"core":["isle_none"]}}"#)).map_err(bad)?;
    c.current_dir(tools::folder("gemini")).env("GEMINI_SYSTEM_MD", system);
    c.args(["--output-format", "stream-json", "--skip-trust", "--approval-mode", "default", "--extensions", "none", "--allowed-mcp-server-names", "isle_none"]);
    if !model.is_empty() { c.args(["--model", model]); }
    Ok(())
}

#[derive(Debug, PartialEq)]
pub enum Said { Text(String), Fail(u16, String, String), Nothing }

/// Reads the tools' event lines. Codex sends a message's whole text each time it grows, so remember how much was passed on.
#[derive(Default)]
pub struct Reader { part: String, sent: usize, any: bool }
impl Reader {
    /// New text of the message `id`, which now reads `text`. A second message starts on its own line.
    fn grow(&mut self, id: &str, text: &str) -> Said {
        let mut gap = "";
        if self.part != id { self.part = id.into(); self.sent = 0; if self.any { gap = "\n"; } }
        let Some(new) = text.get(self.sent..).filter(|n| !n.is_empty()) else { return Said::Nothing };
        self.sent = text.len();
        self.any = true;
        Said::Text(format!("{gap}{new}"))
    }
    pub fn line(&mut self, tool: &str, line: &str) -> Said {
        let Ok(v) = serde_json::from_str::<Value>(line) else { return Said::Nothing };
        let kind = v["type"].as_str().unwrap_or("");
        let fail = |e: &Value| {
            let m = e["message"].as_str().or(e["data"]["message"].as_str()).or(e.as_str()).unwrap_or("");
            Said::Fail(e["status"].as_u64().or(e["data"]["statusCode"].as_u64()).unwrap_or(0) as u16, e["type"].as_str().or(e["name"].as_str()).unwrap_or("").into(), m.into())
        };
        match (tool, kind) {
            ("codex", "item.started" | "item.updated" | "item.completed") if v["item"]["type"] == "agent_message" && v["item"]["phase"] != "commentary" => self.grow(v["item"]["id"].as_str().unwrap_or(""), v["item"]["text"].as_str().unwrap_or("")),
            ("codex", "turn.failed") => fail(&v["error"]),
            ("codex", "error") => fail(&v), // also sent while it reconnects: only counts if no answer follows
            ("opencode", "text") => self.grow(v["part"]["id"].as_str().unwrap_or(""), v["part"]["text"].as_str().unwrap_or("")),
            ("opencode", "error") => fail(&v["error"]),
            ("gemini", "message") if v["role"] == "assistant" => { self.any = true; Said::Text(v["content"].as_str().unwrap_or("").into()) }
            ("gemini", "result") if v["status"] == "error" => fail(&v["error"]),
            _ => Said::Nothing,
        }
    }
}

pub fn ask(tool: &Tool, ask: &Ask, job: &Job, out: &mut dyn FnMut(&str)) -> Result<(), String> {
    let program = tools::find(tool.id).ok_or_else(|| format!("{} is not installed on this computer", tool.name))?;
    let (system, errors) = (Temp::new("md", ask.system.as_bytes())?, Temp::new("err", b"")?);
    let shown = ask.turns.last().and_then(|t| t.image.as_deref()).and_then(super::pictures::get).filter(|_| tool.id == "codex");
    let picture = match &shown { Some(j) => Some(Temp::new("jpg", j)?), None => None }; // gone again when this returns
    let mut c = tools::command(&program, &tools::folder("cwd"));
    match tool.id { "codex" => codex(&mut c, &ask.model, &system.0, picture.as_ref().map(|p| p.0.as_path())), "opencode" => opencode(&mut c, &ask.model, &ask.system), _ => gemini(&mut c, &ask.model, &system.0)? }
    if let Ok(f) = private_file(&errors.0) { c.stderr(f); } // a file, not a pipe: no second thread needed to keep it empty
    let (me, mut stdin, mut pipe) = tools::spawn(c, true).map_err(|_| format!("{} could not be started", tool.name))?;
    job.stop_with(me.0.clone());
    let _ = stdin.write_all(flatten(&ask.turns).as_bytes());
    drop(stdin);
    let (mut lines, mut reader, mut any, mut failed) = (Lines::default(), Reader::default(), false, None);
    let mut chunk = [0u8; 16 * 1024];
    loop {
        let n = pipe.read(&mut chunk).unwrap_or(0);
        if n > 0 { lines.push(&chunk[..n]); job.beat(); }
        while let Some(l) = lines.next().or_else(|| if n == 0 { lines.rest() } else { None }) {
            job.count(|u| u.line(&l));
            match reader.line(tool.id, &l) {
                Said::Text(t) => { if !t.is_empty() { any = true; failed = None; out(&t) } }
                Said::Fail(status, kind, message) => failed = Some((status, kind, message)),
                Said::Nothing => {}
            }
        }
        if n == 0 { break; }
    }
    let code = me.0.code();
    if any && failed.is_none() && code == Some(0) { return Ok(()); }
    let (status, kind, message) = failed.unwrap_or_else(|| {
        let mut text = String::new();
        let _ = std::fs::File::open(&errors.0).map(|f| f.take(16 * 1024).read_to_string(&mut text));
        (0, String::new(), text.trim().to_string())
    });
    Err(friendly(tool.name, Some(tool.id), &ask.model, status, &kind, &message))
}

/// What OpenCode can reach with the accounts it knows. Takes about a second, so it is asked in the background.
pub fn opencode_models() -> Vec<String> {
    let Some(p) = tools::find("opencode") else { return vec![] };
    let mut c = tools::command(&p, &tools::folder("cwd"));
    c.args(["models", "--standalone"]);
    let Ok((_me, stdin, pipe)) = tools::spawn(c, true) else { return vec![] };
    drop(stdin);
    let mut text = String::new();
    let _ = pipe.take(256 * 1024).read_to_string(&mut text);
    text.lines().map(str::trim).filter(|l| l.contains('/') && !l.contains(' ')).take(80).map(String::from).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    fn all(tool: &str, lines: &[&str]) -> (String, Option<(u16, String, String)>) {
        let (mut r, mut t, mut f) = (Reader::default(), String::new(), None);
        for l in lines { match r.line(tool, l) { Said::Text(x) => t += &x, Said::Fail(a, b, c) => f = Some((a, b, c)), Said::Nothing => {} } }
        (t, f)
    }
    #[test]
    fn codex_lines() {
        let (t, f) = all("codex", &[r#"{"type":"thread.started","thread_id":"x"}"#, r#"{"type":"item.completed","item":{"id":"0","type":"reasoning","text":"hmm"}}"#, r#"{"type":"item.updated","item":{"id":"1","type":"agent_message","text":"Hé"}}"#, r#"{"type":"item.completed","item":{"id":"1","type":"agent_message","text":"Hé you"}}"#, r#"{"type":"item.completed","item":{"id":"2","type":"agent_message","text":"Two"}}"#, r#"{"type":"turn.completed","usage":{}}"#]);
        assert_eq!((t.as_str(), f), ("Hé you\nTwo", None));
        let (_, f) = all("codex", &[r#"{"type":"turn.failed","error":{"message":"Not signed in"}}"#]);
        assert_eq!(f.unwrap().2, "Not signed in");
    }
    #[test]
    fn opencode_lines() {
        let (t, _) = all("opencode", &[r#"{"type":"step_start","part":{"type":"step-start"}}"#, r#"{"type":"text","part":{"id":"p","type":"text","text":"Paris."}}"#]);
        assert_eq!(t, "Paris.");
        let (_, f) = all("opencode", &[r#"{"type":"error","error":{"type":"provider.free-limit","message":"Free usage limit reached.","status":429}}"#]);
        assert_eq!(f.unwrap().0, 429);
        let (_, f) = all("opencode", &[r#"{"type":"error","error":{"name":"APIError","data":{"message":"nope","statusCode":401}}}"#]);
        assert_eq!(f.unwrap(), (401, "APIError".into(), "nope".into()));
    }
    #[test]
    fn gemini_lines() {
        let (t, f) = all("gemini", &[r#"{"type":"init","model":"x"}"#, r#"{"type":"message","role":"user","content":"Hi"}"#, r#"{"type":"message","role":"assistant","content":"Hel","delta":true}"#, r#"{"type":"message","role":"assistant","content":"lo","delta":true}"#, r#"{"type":"result","status":"success"}"#]);
        assert_eq!((t.as_str(), f), ("Hello", None));
    }
}
