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

fn token() -> String {
    // Not a secret that protects data: it only stops other programs from queuing fake questions. Unpredictable enough.
    let mut b = [0u8; 16];
    let _ = std::fs::File::open("/dev/urandom").and_then(|mut f| f.read_exact(&mut b));
    if b == [0u8; 16] {
        let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(1);
        b.copy_from_slice(&(t ^ (std::process::id() as u128) << 64).to_le_bytes());
    }
    b.iter().map(|x| format!("{x:02x}")).collect()
}

pub fn spawn(app: AppHandle, asks: Arc<Asks>) {
    let Ok(listener) = TcpListener::bind("127.0.0.1:0") else { return };
    let Ok(addr) = listener.local_addr() else { return };
    let tok = token();
    let dir = crate::platform::app_data_dir();
    let _ = std::fs::create_dir_all(&dir);
    let body = serde_json::json!({ "port": addr.port(), "token": tok }).to_string();
    if std::fs::write(info_path(), body).is_err() {
        return;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(info_path(), std::fs::Permissions::from_mode(0o600));
    }
    *asks.live.lock().unwrap() = true;
    std::thread::spawn(move || {
        let mut n = 0u64;
        for conn in listener.incoming().flatten() {
            n += 1;
            let (app, asks, tok) = (app.clone(), asks.clone(), tok.clone());
            std::thread::spawn(move || serve(conn, app, asks, tok, n));
        }
    });
}

fn serve(conn: TcpStream, app: AppHandle, asks: Arc<Asks>, tok: String, n: u64) {
    let _ = conn.set_read_timeout(Some(Duration::from_secs(5)));
    let mut line = String::new();
    let Ok(rd) = conn.try_clone() else { return };
    if BufReader::new(rd).take(64 * 1024).read_line(&mut line).is_err() {
        return;
    }
    let Ok(v) = serde_json::from_str::<Value>(&line) else { return };
    let mut conn = conn;
    if v["token"].as_str() != Some(tok.as_str()) {
        return;
    }
    let s = |k: &str| v[k].as_str().unwrap_or("").chars().take(300).collect::<String>();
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

/// What goes in `~/.claude/settings.json`; shown to the user to paste, never written by Isle.
pub fn hook_command() -> String {
    let exe = std::env::current_exe().map(|p| p.to_string_lossy().to_string()).unwrap_or_else(|_| "isle".into());
    format!("\"{exe}\" --isle-hook")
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
    let Ok(info) = std::fs::read_to_string(info_path()) else { return };
    let Ok(info) = serde_json::from_str::<Value>(&info) else { return };
    let (Some(port), Some(tok)) = (info["port"].as_u64(), info["token"].as_str()) else { return };
    let Ok(addr) = format!("127.0.0.1:{port}").parse() else { return };
    let Ok(mut conn) = TcpStream::connect_timeout(&addr, Duration::from_millis(400)) else { return };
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
