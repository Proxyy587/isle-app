//! Allow / Deny for coding agents, answered from the island (docs/isle/approvals.md).
//!
//! Claude Code runs the command in its `PermissionRequest` hook before it shows its own prompt. That command is this very
//! binary started with `--isle-hook` (`run_hook`): it reads the request from stdin, asks the running Isle over a loopback
//! socket, waits for the press on Allow or Deny, and prints the decision. Only a press in the UI can answer; nothing in the
//! request text can. If Isle is not running, is slow, or the socket is wrong, the hook prints nothing and Claude Code shows
//! its normal prompt in the terminal, so a broken Isle never blocks an agent.
//! Loopback TCP plus a random token (0600 file) so one code path works on macOS, Windows and Linux.
use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::mpsc::{channel, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

/// How long Isle holds a question open before handing it back to the terminal.
const HOLD: Duration = Duration::from_secs(110);

#[derive(Default)]
pub struct Asks {
    pending: Mutex<HashMap<String, Sender<&'static str>>>,
    live: Mutex<bool>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Ask {
    id: String,
    session: String,
    cwd: String,
    tool: String,
    summary: String,
}

fn info_path() -> std::path::PathBuf {
    crate::platform::app_data_dir().join("hook.json")
}

/// Exists once a real agent has asked through Isle: the setup is done, so the UI stops explaining it.
fn seen_path() -> std::path::PathBuf {
    crate::platform::app_data_dir().join("hook-seen")
}
pub fn connected() -> bool {
    seen_path().exists()
}
/// The session name of the "Try it" question.
const TEST: &str = "isle-test";

/// Tools whose prompt is a question or a plan to read. Allow or Deny here would answer something the person has not seen.
fn needs_terminal(tool: &str) -> bool {
    matches!(tool, "AskUserQuestion" | "ExitPlanMode")
}

/// Written whole and then renamed, so a hook never reads half a file.
fn write_info(path: &std::path::Path, body: &str) -> std::io::Result<()> {
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, body)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o600))?;
    }
    std::fs::rename(&tmp, path)
}
/// The file points hooks at one running Isle. A second copy (an update, a build being tried) takes it over when it starts;
/// when that copy quits, the file would lead nowhere and every question would silently go back to the terminal. So the
/// copy still running puts itself back whenever the file is missing, broken, or names a port nobody answers.
fn info_is_stale(path: &std::path::Path, own: u16) -> bool {
    let port = std::fs::read_to_string(path).ok().and_then(|s| serde_json::from_str::<Value>(&s).ok()).and_then(|v| v["port"].as_u64());
    match port {
        Some(p) if p == own as u64 => false,
        Some(p) => u16::try_from(p).map_or(true, |p| TcpStream::connect_timeout(&([127, 0, 0, 1], p).into(), Duration::from_millis(300)).is_err()),
        None => true,
    }
}

pub(crate) fn token() -> String {
    // In a file only this user can read. It keeps other users and web pages away from the socket; whoever has it can still only ask.
    let mut b = [0u8; 16];
    let _ = std::fs::File::open("/dev/urandom").and_then(|mut f| f.read_exact(&mut b));
    if b == [0u8; 16] {
        let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(1);
        b.copy_from_slice(&(t ^ (std::process::id() as u128) << 64).to_le_bytes());
    }
    b.iter().map(|x| format!("{x:02x}")).collect()
}

/// Where the running Isle listens, and the word it wants to hear first.
pub(crate) fn address() -> Option<(u16, String)> {
    let v = serde_json::from_str::<Value>(&std::fs::read_to_string(info_path()).ok()?).ok()?;
    Some((u16::try_from(v["port"].as_u64()?).ok()?, v["token"].as_str()?.to_string()))
}

pub fn spawn(app: AppHandle, asks: Arc<Asks>, guests: Arc<crate::guest::Guests>) {
    let Ok(listener) = TcpListener::bind("127.0.0.1:0") else { return };
    let Ok(addr) = listener.local_addr() else { return };
    let tok = token();
    let dir = crate::platform::app_data_dir();
    let _ = std::fs::create_dir_all(&dir);
    let body = serde_json::json!({ "port": addr.port(), "token": tok }).to_string();
    if write_info(&info_path(), &body).is_err() {
        return;
    }
    let port = addr.port();
    std::thread::spawn(move || {
        // While the file is ours and untouched, a look at its change time is enough.
        let path = info_path();
        let stamp = || std::fs::metadata(&path).and_then(|m| m.modified()).ok();
        let mut ours = None;
        loop {
            std::thread::sleep(Duration::from_secs(5));
            let now = stamp();
            if now.is_some() && now == ours { continue; }
            if info_is_stale(&path, port) && write_info(&path, &body).is_err() { continue; }
            let now = stamp();
            let mine = std::fs::read_to_string(&path).is_ok_and(|s| s == body);
            ours = if mine { now } else { None };
        }
    });
    *asks.live.lock().unwrap() = true;
    std::thread::spawn(move || {
        let mut n = 0u64;
        for conn in listener.incoming().flatten() {
            n += 1;
            let (app, asks, guests, tok) = (app.clone(), asks.clone(), guests.clone(), tok.clone());
            std::thread::spawn(move || serve(conn, app, asks, guests, tok, n));
        }
    });
}

fn serve(conn: TcpStream, app: AppHandle, asks: Arc<Asks>, guests: Arc<crate::guest::Guests>, tok: String, n: u64) {
    let _ = conn.set_read_timeout(Some(Duration::from_secs(5)));
    let mut line = String::new();
    let Ok(rd) = conn.try_clone() else { return };
    if BufReader::new(rd).take(1 << 20).read_line(&mut line).is_err() {
        return;
    }
    let Ok(v) = serde_json::from_str::<Value>(&line) else { return };
    let mut conn = conn;
    if v["token"].as_str() != Some(tok.as_str()) {
        return;
    }
    // A shortcut of the system that starts `isle --isle-voice mute` (`guest::shortcut`).
    if v["kind"] == "voice" {
        use tauri::Emitter;
        match v["what"].as_str() {
            Some("toggle") => { let _ = app.emit("isle://toggle", ()); }
            Some("paste") => { let _ = app.emit("isle://paste", "text"); }
            Some(w) => if let Some(e) = crate::guest::key_of(w) { let _ = app.emit("isle://voice", e); },
            None => {}
        }
        return;
    }
    // What an agent has used of its plan (limits.rs). Only the numbers go on.
    if v["kind"] == "status" { if let Some(u) = crate::limits::checked(&v["use"]) { let _ = app.emit("isle://agent-use", u); } return; }
    if v["kind"] == "tool" { return crate::guest::serve(conn, app, guests, &v, n); }
    let s = |k: &str| v[k].as_str().unwrap_or("").chars().take(300).collect::<String>();
    if s("session") != TEST {
        let _ = std::fs::write(seen_path(), "");
    }
    let id = format!("h:{}:{n}", std::process::id());
    let (tx, rx) = channel();
    asks.pending.lock().unwrap().insert(id.clone(), tx);
    let _ = app.emit("isle://ask", Ask { id: id.clone(), session: s("session"), cwd: s("cwd"), tool: s("tool"), summary: s("summary") });
    let _ = conn.set_nonblocking(true);
    let start = Instant::now();
    let mut answer = "ask";
    while start.elapsed() < HOLD {
        if let Ok(a) = rx.recv_timeout(Duration::from_millis(400)) {
            answer = a;
            break;
        }
        // The hook process is gone (you answered in the terminal, or it was stopped): drop the question.
        let mut b = [0u8; 1];
        if matches!(conn.peek(&mut b), Ok(0)) {
            answer = "gone";
            break;
        }
    }
    asks.pending.lock().unwrap().remove(&id);
    let _ = app.emit("isle://ask-done", id);
    let _ = conn.set_nonblocking(false);
    let _ = conn.write_all(format!("{answer}\n").as_bytes());
}

/// A press on Allow or Deny. Unknown or expired ids are ignored.
pub fn answer(asks: &Asks, id: &str, allow: bool) -> bool {
    match asks.pending.lock().unwrap().remove(id) {
        Some(tx) => tx.send(if allow { "allow" } else { "deny" }).is_ok(),
        None => false,
    }
}

pub fn listening(asks: &Asks) -> bool {
    *asks.live.lock().unwrap()
}

/// This program as others can start it. An AppImage runs from a folder that is gone once it quits, so there it is the file itself.
pub fn exe() -> String {
    std::env::var("APPIMAGE").ok().filter(|p| !p.is_empty()).or_else(|| std::env::current_exe().ok().map(|p| p.to_string_lossy().to_string())).unwrap_or_else(|| "isle".into())
}
/// What goes in `~/.claude/settings.json`; shown to the user to paste, never written by Isle.
pub fn hook_command() -> String { format!("\"{}\" --isle-hook", exe()) }

/// Runs the hook command itself with a pretend request and reports what the agent would have been told.
pub fn test() -> &'static str {
    use std::process::{Command, Stdio};
    let Ok(exe) = std::env::current_exe() else { return "failed" };
    let Ok(mut child) = Command::new(exe).arg("--isle-hook").stdin(Stdio::piped()).stdout(Stdio::piped()).spawn() else { return "failed" };
    let req = serde_json::json!({ "session_id": TEST, "cwd": "Test question", "tool_name": "Bash", "tool_input": { "command": "echo hello from Isle" } });
    let start = Instant::now();
    if let Some(mut i) = child.stdin.take() {
        let _ = i.write_all(req.to_string().as_bytes());
    }
    let Ok(out) = child.wait_with_output() else { return "failed" };
    match serde_json::from_slice::<Value>(&out.stdout).ok().and_then(|v| v["hookSpecificOutput"]["decision"]["behavior"].as_str().map(|s| s == "allow")) {
        Some(true) => "allow",
        Some(false) => "deny",
        None if start.elapsed() < Duration::from_secs(2) => "failed", // came straight back: it never reached Isle
        None => "none",
    }
}

/// A short, honest line about what the tool will do.
pub fn summarize(tool: &str, input: &Value) -> String {
    let pick = |k: &str| input[k].as_str().map(|s| s.to_string());
    let text = match tool {
        "Bash" => pick("command"),
        "Edit" | "Write" | "MultiEdit" | "Read" | "NotebookEdit" => pick("file_path").or_else(|| pick("notebook_path")),
        "WebFetch" => pick("url"),
        "WebSearch" => pick("query"),
        _ => None,
    }
    .or_else(|| input.as_object().and_then(|o| o.values().find_map(|x| x.as_str().map(|s| s.to_string()))))
    .unwrap_or_default();
    text.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(160).collect()
}

/// `isle --isle-hook`: runs inside Claude Code, not inside the app. Prints a decision or nothing (= ask in the terminal).
pub fn run_hook() {
    let mut raw = String::new();
    let _ = std::io::stdin().take(1 << 20).read_to_string(&mut raw);
    let Ok(v) = serde_json::from_str::<Value>(&raw) else { return };
    if needs_terminal(v["tool_name"].as_str().unwrap_or("")) {
        return;
    }
    let Some((port, tok)) = address() else { return };
    let Ok(mut conn) = TcpStream::connect_timeout(&([127, 0, 0, 1], port).into(), Duration::from_millis(400)) else { return };
    let tool = v["tool_name"].as_str().unwrap_or("tool");
    let req = serde_json::json!({
        "token": tok, "session": v["session_id"], "cwd": v["cwd"], "tool": tool,
        "summary": summarize(tool, &v["tool_input"]),
    });
    if conn.write_all(format!("{req}\n").as_bytes()).is_err() {
        return;
    }
    let _ = conn.set_read_timeout(Some(HOLD + Duration::from_secs(10)));
    let mut ans = String::new();
    if BufReader::new(conn).read_line(&mut ans).is_err() {
        return;
    }
    let decision = match ans.trim() {
        "allow" => serde_json::json!({ "behavior": "allow" }),
        "deny" => serde_json::json!({ "behavior": "deny", "message": "Denied from Isle." }),
        _ => return,
    };
    println!("{}", serde_json::json!({ "hookSpecificOutput": { "hookEventName": "PermissionRequest", "decision": decision } }));
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn summaries_are_short_and_plain() {
        assert_eq!(summarize("Bash", &serde_json::json!({"command": "npm  test\n--silent"})), "npm test --silent");
        assert_eq!(summarize("Edit", &serde_json::json!({"file_path": "/a/b.ts"})), "/a/b.ts");
        assert_eq!(summarize("Bash", &serde_json::json!({"command": "x".repeat(500)})).len(), 160);
        assert_eq!(summarize("Mystery", &serde_json::json!({})), "");
    }
    #[test]
    fn a_dead_address_is_replaced_and_a_live_one_is_left_alone() {
        let path = std::env::temp_dir().join(format!("isle-hook-{}.json", std::process::id()));
        let _ = std::fs::remove_file(&path);
        assert!(info_is_stale(&path, 1));
        let other = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = other.local_addr().unwrap().port();
        write_info(&path, &serde_json::json!({ "port": port, "token": "t" }).to_string()).unwrap();
        assert!(!info_is_stale(&path, port), "our own address");
        assert!(!info_is_stale(&path, 1), "another Isle that is still running keeps it");
        drop(other);
        // A test running beside this one starts a program, which can hold a copy of the closed port for a moment. Look again, as the app does.
        assert!((0..40).any(|_| info_is_stale(&path, 1) || { std::thread::sleep(Duration::from_millis(50)); false }), "that Isle has quit");
        let _ = std::fs::remove_file(&path);
    }
    #[test]
    fn questions_and_plans_stay_in_the_terminal() {
        assert!(needs_terminal("AskUserQuestion") && needs_terminal("ExitPlanMode"));
        assert!(!needs_terminal("Bash"));
    }
    #[test]
    fn only_a_press_answers() {
        let a = Asks::default();
        let (tx, rx) = channel();
        a.pending.lock().unwrap().insert("h:1".into(), tx);
        assert!(!answer(&a, "nope", true));
        assert!(answer(&a, "h:1", false));
        assert_eq!(rx.recv().unwrap(), "deny");
        assert!(!answer(&a, "h:1", true));
    }
}
