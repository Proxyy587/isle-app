//! How much of a coding agent's plan is used, told by the agent itself (docs/isle/agents-widget.md).
//!
//! Claude Code gives the numbers behind `/usage` without a model and without a token, so Isle simply asks it. It can also hand its status line
//! command a few numbers after every answer: `isle --isle-status` is such a command, for who has set it up; it passes the
//! numbers on to the running Isle and prints a short line. Codex answers the same question over its own
//! `codex app-server`. Isle opens no file of either of them, and neither a word of a conversation nor a sign-in passes through here.
use crate::brain::tools;
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

/// Only numbers and names, whatever else is in there: the folder's name, never its path, and no path to a transcript.
fn numbers(v: &Value) -> Value {
    let text = |x: &Value| x.as_str().unwrap_or("").chars().take(60).collect::<String>();
    let window = |k: &str, mins: u32| { let w = &v["rate_limits"][k]; w["used_percentage"].as_f64().map(|used| json!({ "mins": mins, "used": used, "resets": w["resets_at"].as_f64() })) };
    let dir = v["workspace"]["project_dir"].as_str().or_else(|| v["cwd"].as_str()).unwrap_or("");
    let windows: Vec<Value> = [window("five_hour", 300), window("seven_day", 10080)].into_iter().flatten().collect();
    json!({
        "agent": "claude", "session": text(&v["session_id"]), "model": text(&v["model"]["display_name"]),
        "folder": dir.trim_end_matches(['/', '\\']).rsplit(['/', '\\']).next().unwrap_or("").chars().take(60).collect::<String>(),
        "cost": v["cost"]["total_cost_usd"].as_f64(), "context": v["context_window"]["used_percentage"].as_f64(),
        "windows": windows,
    })
}
/// What Isle passes to its page: the same few fields again, because anything that knows the word could have sent it.
pub fn checked(v: &Value) -> Option<Value> {
    if v["agent"] != "claude" { return None; }
    let n = |x: &Value, top: f64| x.as_f64().filter(|n| (0.0..=top).contains(n));
    let t = |k: &str| v[k].as_str().unwrap_or("").chars().take(60).collect::<String>();
    let windows: Vec<Value> = v["windows"].as_array().into_iter().flatten().take(4).filter_map(|w| Some(json!({ "mins": n(&w["mins"], 1e6)?, "used": n(&w["used"], 1000.0)?, "resets": n(&w["resets"], 1e13) }))).collect();
    Some(json!({ "agent": "claude", "session": t("session"), "model": t("model"), "folder": t("folder"), "cost": n(&v["cost"], 1e6), "context": n(&v["context"], 1000.0), "windows": windows }))
}
/// The line under Claude Code's prompt: "Opus  5h 28%  week 41%".
fn line(n: &Value) -> String {
    let mut l = vec![n["model"].as_str().unwrap_or("").to_string()];
    for w in n["windows"].as_array().into_iter().flatten() { l.push(format!("{} {:.0}%", if w["mins"] == 300 { "5h" } else { "week" }, w["used"].as_f64().unwrap_or(0.0))); }
    if let Some(c) = n["context"].as_f64() { l.push(format!("context {c:.0}%")); }
    l.retain(|x| !x.is_empty()); l.join("  ")
}

/// `isle --isle-status [their own command]`: runs inside Claude Code, not inside the app. A status line they already had
/// goes behind it, gets the same input and stays what they see.
pub fn run_status(theirs: &[String]) {
    let mut raw = String::new();
    let _ = std::io::stdin().take(1 << 20).read_to_string(&mut raw);
    let v = serde_json::from_str::<Value>(&raw).unwrap_or(Value::Null);
    let n = numbers(&v);
    if let Some((port, tok)) = crate::approvals::address() {
        if let Ok(mut c) = TcpStream::connect_timeout(&([127, 0, 0, 1], port).into(), Duration::from_millis(300)) {
            let _ = c.write_all(format!("{}\n", json!({ "token": tok, "kind": "status", "use": n })).as_bytes());
        }
    }
    if theirs.is_empty() { println!("{}", line(&n)); return; }
    let (sh, flag) = if cfg!(windows) { ("cmd", "/C") } else { ("sh", "-c") };
    if let Ok(mut c) = Command::new(sh).arg(flag).arg(theirs.join(" ")).stdin(Stdio::piped()).spawn() {
        if let Some(mut i) = c.stdin.take() { let _ = i.write_all(raw.as_bytes()); }
        let _ = c.wait();
    }
}

/// A number Claude Code could not fetch this time, because its server was busy. The page keeps the last ones and asks again.
pub const BUSY: &str = "busy";
/// Claude Code, asked over stdin for the numbers behind `/usage`. An older one does not know the question and is asked `/usage`
/// the way somebody types it. `None`: it is not installed. Costs nothing: no model is involved.
pub fn claude() -> Result<Option<Value>, String> {
    let Some(p) = tools::find("claude") else { return Ok(None) };
    let run = |args: &[&str], say: &str, done: &mut dyn FnMut(&Value) -> bool| -> Result<Value, String> {
        let mut c = tools::command(&p, &tools::folder("cwd"));
        c.args(["-p", "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence"]).args(args);
        c.envs([("CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC", "1"), ("DISABLE_AUTOUPDATER", "1")]);
        let (_own, mut i, o) = tools::spawn(c, true).map_err(|_| "Claude Code did not start".to_string())?;
        let _ = i.write_all(say.as_bytes()); let _ = i.flush(); let _open = (!say.is_empty()).then_some(i); // it stops when nobody can ask it any more
        let (tx, rx) = std::sync::mpsc::channel(); std::thread::spawn(move || for l in BufReader::new(o).lines().map_while(Result::ok) { if let Ok(v) = serde_json::from_str::<Value>(&l) { if tx.send(v).is_err() { break; } } });
        let end = Instant::now() + Duration::from_secs(25);
        loop { let v = rx.recv_timeout(end.saturating_duration_since(Instant::now())).map_err(|_| BUSY.to_string())?; if done(&v) { return Ok(v); } }
    };
    let ask = format!("{}\n{}\n", json!({ "type": "control_request", "request_id": "0", "request": { "subtype": "initialize" } }), json!({ "type": "control_request", "request_id": "1", "request": { "subtype": "get_usage", "skip_behaviors": true } }));
    let mut nobody = false; // the first answer says whether anybody is signed in
    let new = run(&["--input-format", "stream-json", "--output-format", "stream-json", "--verbose"], &ask, &mut |v| { nobody |= v["response"]["response"]["account"]["tokenSource"] == "none"; v["response"]["request_id"] == "1" });
    if let Ok(v) = new { if v["response"]["subtype"] == "success" { return claude_numbers(&v["response"]["response"]).map(Some).map_err(|e| if nobody { SIGNED_OUT.into() } else { e }); } }
    claude_lines(&run(&["--output-format", "json", "/usage"], "", &mut |v| v["result"].is_string())?).map(|l| Some(json!({ "lines": l })))
}
fn claude_numbers(v: &Value) -> Result<Value, String> {
    let r = &v["rate_limits"];
    if !r.is_object() { return Err(if v["subscription_type"].is_null() { NO_PLAN } else { BUSY }.into()); }
    let w = |mins: u32, x: &Value, name: Option<&str>| x["utilization"].as_f64().map(|used| json!({ "mins": mins, "used": used, "resets": x["resets_at"].as_str(), "name": name }));
    let mut l: Vec<Value> = [w(300, &r["five_hour"], None), w(10080, &r["seven_day"], None), w(10080, &r["seven_day_opus"], Some("Opus")), w(10080, &r["seven_day_sonnet"], Some("Sonnet"))].into_iter().flatten().collect();
    l.extend(r["model_scoped"].as_array().into_iter().flatten().take(4).filter_map(|m| w(10080, m, m["display_name"].as_str())));
    if l.is_empty() { return Err(BUSY.into()); }
    Ok(json!({ "agent": "claude", "plan": v["subscription_type"], "windows": l }))
}
const SIGNED_OUT: &str = "Claude Code is not signed in. Run \"claude\" in a terminal and sign in.";
const NO_PLAN: &str = "Claude Code runs on a key here, so there is no plan to show.";
fn claude_lines(v: &Value) -> Result<Vec<String>, String> {
    let said = v["result"].as_str().unwrap_or("");
    let l: Vec<String> = said.lines().map(str::trim).filter(|l| l.starts_with("Current ") && l.contains('%')).take(6).map(|l| l.chars().take(140).collect()).collect();
    if !l.is_empty() { return Ok(l); }
    let low = said.to_lowercase();
    Err(if low.contains("/login") || low.contains("not logged in") { SIGNED_OUT } else if low.contains("api key") || low.contains("api usage") { NO_PLAN } else { BUSY }.into())
}

/// Codex, asked over its own server on stdin and stdout. `None`: it is not installed. It signs in by itself, or says it is not signed in.
pub fn codex() -> Result<Option<Value>, String> {
    let Some(p) = tools::find("codex") else { return Ok(None) };
    let mut c = tools::command(&p, &std::env::temp_dir()); c.arg("app-server");
    let (_own, mut i, o) = tools::spawn(c, true).map_err(|_| "Codex did not start".to_string())?;
    let (tx, rx) = std::sync::mpsc::channel::<Value>();
    std::thread::spawn(move || for l in BufReader::new(o).lines().map_while(Result::ok) { if let Ok(v) = serde_json::from_str::<Value>(&l) { if tx.send(v).is_err() { break; } } });
    let mut say = |v: Value| i.write_all(format!("{v}\n").as_bytes()).and_then(|_| i.flush()).map_err(|_| "Codex stopped".to_string());
    let end = Instant::now() + Duration::from_secs(15);
    let hear = |id: u64| -> Result<Value, String> { loop {
        let v = rx.recv_timeout(end.saturating_duration_since(Instant::now())).map_err(|_| "Codex did not answer".to_string())?;
        if v["id"] == id && v.get("method").is_none() { return if v["error"].is_object() { Err(v["error"]["message"].as_str().unwrap_or("Codex could not say").chars().take(160).collect()) } else { Ok(v["result"].clone()) }; }
    } };
    say(json!({ "method": "initialize", "id": 0, "params": { "clientInfo": { "name": "isle", "title": "Isle", "version": env!("CARGO_PKG_VERSION") }, "capabilities": null } }))?;
    hear(0)?;
    say(json!({ "method": "initialized", "params": {} }))?;
    say(json!({ "method": "account/rateLimits/read", "id": 1, "params": {} }))?;
    let limits = hear(1)?;
    say(json!({ "method": "account/usage/read", "id": 2, "params": {} }))?;
    Ok(Some(codex_numbers(&limits, &hear(2).unwrap_or(Value::Null)))) // the days are a newer addition: without them there are still the limits
}
fn codex_numbers(l: &Value, u: &Value) -> Value {
    let whole = |x: &Value| x.as_f64().or_else(|| x.as_str().and_then(|s| s.parse().ok()));
    let w = |k: &str| { let w = &l["rateLimits"][k]; w["usedPercent"].as_f64().map(|used| json!({ "mins": w["windowDurationMins"].as_f64(), "used": used, "resets": whole(&w["resetsAt"]) })) };
    let days: serde_json::Map<String, Value> = u["dailyUsageBuckets"].as_array().into_iter().flatten().rev().take(60).filter_map(|d| Some((d["startDate"].as_str()?.chars().take(10).collect(), json!(whole(&d["tokens"])?)))).collect();
    let windows: Vec<Value> = [w("primary"), w("secondary")].into_iter().flatten().collect();
    json!({ "agent": "codex", "plan": l["rateLimits"]["planType"], "windows": windows, "days": days })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn claude_numbers_and_nothing_else() {
        let v = json!({ "session_id": "abc", "transcript_path": "/secret/t.jsonl", "cwd": "/Users/x/site", "model": { "id": "m", "display_name": "Opus" }, "workspace": { "project_dir": "/Users/x/site/" }, "cost": { "total_cost_usd": 1.25 },
            "context_window": { "used_percentage": 42.4 }, "rate_limits": { "five_hour": { "used_percentage": 28.0, "resets_at": 1738425600 }, "seven_day": { "used_percentage": 41.2, "resets_at": 1738857600 } } });
        let n = numbers(&v);
        assert_eq!((n["folder"].as_str(), n["cost"].as_f64(), n["windows"][1]["mins"].as_u64()), (Some("site"), Some(1.25), Some(10080)));
        assert!(!n.to_string().contains("secret") && !n.to_string().contains("Users"));
        assert_eq!(line(&n), "Opus  5h 28%  week 41%  context 42%");
        assert_eq!(checked(&n).unwrap()["windows"].as_array().unwrap().len(), 2);
        // Before the first answer, and with a key instead of a plan, there are no limits.
        let none = numbers(&json!({ "model": { "display_name": "Opus" } }));
        assert_eq!((none["windows"].as_array().unwrap().len(), line(&none).as_str()), (0, "Opus"));
        assert!(checked(&json!({ "agent": "x" })).is_none());
        assert_eq!(checked(&json!({ "agent": "claude", "cost": -4, "windows": [{ "mins": 300, "used": "9" }] })).unwrap()["windows"], json!([]));
    }
    #[test]
    fn claude_says_its_usage() {
        let v = json!({ "result": "You are using your subscription\n\nCurrent session: 22% used · resets Dec 29 at 3:40am (Asia/Calcutta)\nCurrent week (all models): 66% used · resets Dec 30 at 7:30pm (Asia/Calcutta)\n\nLast 24h\n  93%  Start fresh" });
        let l = claude_lines(&v).unwrap(); assert_eq!(l.len(), 2); assert!(l[1].starts_with("Current week (all models): 66%"));
        assert!(claude_lines(&json!({ "is_error": true, "result": "Not logged in · Please run /login" })).unwrap_err().contains("not signed in"));
        // Its server was busy: it names the plan and leaves the numbers out. That is a reason to ask again, not a fault.
        assert_eq!(claude_lines(&json!({ "result": "You are currently using your subscription to power your Claude Code usage" })).unwrap_err(), BUSY);
    }
    #[test]
    fn claude_gives_the_numbers_behind_it() {
        let w = |used: u32| json!({ "utilization": used, "resets_at": "2027-01-01T12:10:00+00:00" });
        let n = claude_numbers(&json!({ "subscription_type": "max", "rate_limits": { "five_hour": w(30), "seven_day": w(40), "seven_day_opus": null, "seven_day_sonnet": w(3), "model_scoped": [{ "display_name": "Fable", "utilization": 7, "resets_at": null }] } })).unwrap();
        let l = n["windows"].as_array().unwrap(); assert_eq!((l.len(), l[0]["used"].as_f64(), l[2]["name"].as_str(), l[3]["name"].as_str(), l[3]["resets"].is_null()), (4, Some(30.0), Some("Sonnet"), Some("Fable"), true));
        assert_eq!(claude_numbers(&json!({ "subscription_type": "pro", "rate_limits": null })).unwrap_err(), BUSY); assert_eq!(claude_numbers(&json!({ "subscription_type": null, "rate_limits": null })).unwrap_err(), NO_PLAN);
    }
    /// `cargo test live_usage -- --ignored --nocapture`: asks the Claude Code of this computer. It costs nothing.
    #[test]
    #[ignore]
    fn live_usage() { println!("{:?}", claude()); }
    #[test]
    fn codex_shapes() {
        let l = json!({ "rateLimits": { "primary": { "usedPercent": 12, "windowDurationMins": 300, "resetsAt": 1767225600 }, "secondary": null, "planType": "plus" } });
        let n = codex_numbers(&l, &json!({ "dailyUsageBuckets": [{ "startDate": "2026-12-25", "tokens": 1200 }, { "startDate": "2026-12-26", "tokens": "900" }] }));
        assert_eq!((n["windows"].as_array().unwrap().len(), n["windows"][0]["used"].as_f64(), n["days"]["2026-12-26"].as_f64()), (1, Some(12.0), Some(900.0)));
        assert_eq!(codex_numbers(&l, &Value::Null)["days"], json!({}));
    }
}
