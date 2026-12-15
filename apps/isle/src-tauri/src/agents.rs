//! Finds AI coding harnesses that are running on this computer (Claude Code, Codex, Gemini CLI, opencode, ...).
//! It only looks at the process list: names, arguments, working folder and CPU. It never opens an agent's own files,
//! sessions or credentials (AGENTS.md rule). Rich detail (plans, sub-agents, questions) still comes from hooks and ACP;
//! this scan is what makes a harness show up at all, with no set-up.
use serde::Serialize;
use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AgentProc {
    pub pid: u32,
    /// Stable id of the harness: claude, codex, gemini, opencode, ...
    pub harness: String,
    pub name: String,
    pub cwd: Option<String>,
    pub cpu: f32,
    pub run_secs: u64,
    /// Started by another tool (print mode, a server, a desktop app) rather than typed in a terminal.
    pub background: bool,
}

/// (id, display name, executable names, package fragments seen in a `node script.js` command line)
const HARNESSES: &[(&str, &str, &[&str], &[&str])] = &[
    ("claude", "Claude Code", &["claude"], &["@anthropic-ai/claude-code"]),
    ("codex", "Codex", &["codex"], &["@openai/codex"]),
    ("gemini", "Gemini CLI", &["gemini"], &["@google/gemini-cli"]),
    ("opencode", "opencode", &["opencode"], &["opencode-ai"]),
    ("aider", "Aider", &["aider"], &[]),
    ("cursor", "Cursor Agent", &["cursor-agent"], &[]),
    ("amp", "Amp", &["amp"], &["@sourcegraph/amp"]),
    ("droid", "Droid", &["droid"], &[]),
    ("goose", "Goose", &["goose"], &[]),
    ("qwen", "Qwen Code", &["qwen"], &["@qwen-code/qwen-code"]),
    ("crush", "Crush", &["crush"], &[]),
];

pub fn harness_name(id: &str) -> &'static str {
    HARNESSES.iter().find(|h| h.0 == id).map(|h| h.1).unwrap_or("Agent")
}

fn stem(s: &str) -> String {
    let base = s.rsplit(['/', '\\']).next().unwrap_or(s);
    let base = base.strip_suffix(".exe").unwrap_or(base);
    base.to_string()
}

const RUNTIMES: &[&str] = &["node", "bun", "deno", "python", "python3", "tsx"];

/// Which harness is this command line, if any. Exact, case-sensitive executable names, so the Claude desktop app
/// ("Claude") and its helpers never match; `exe`/`cmd` come straight from the process list.
pub fn classify(exe: &str, cmd: &[String]) -> Option<&'static str> {
    // Apps (the desktop chat clients) are not terminal harnesses: skip anything inside an installed app folder
    // unless it is the harness binary itself that the app bundles.
    let in_app = exe.contains("AnthropicClaude") || exe.contains("WindowsApps");
    if in_app {
        return None;
    }
    let first = cmd.first().map(|s| stem(s)).unwrap_or_default();
    let exe_stem = stem(exe);
    for (id, _, names, frags) in HARNESSES {
        if names.iter().any(|n| *n == first || *n == exe_stem) {
            return Some(id);
        }
        if RUNTIMES.contains(&first.as_str()) || RUNTIMES.contains(&exe_stem.as_str()) {
            if let Some(script) = cmd.get(1) {
                let norm = script.replace('\\', "/");
                if frags.iter().any(|f| norm.contains(f)) || names.iter().any(|n| stem(&norm) == *n) {
                    return Some(id);
                }
            }
        }
    }
    None
}

fn is_background(cmd: &[String]) -> bool {
    cmd.iter().any(|a| matches!(a.as_str(), "-p" | "--print" | "serve" | "exec" | "--output-format" | "app-server" | "mcp" | "--headless"))
}

pub struct Scanner {
    sys: System,
    me: u32,
}

impl Default for Scanner {
    fn default() -> Self {
        Self { sys: System::new(), me: std::process::id() }
    }
}

impl Scanner {
    pub fn scan(&mut self) -> Vec<AgentProc> {
        let kind = ProcessRefreshKind::nothing()
            .with_cpu()
            .with_cmd(UpdateKind::OnlyIfNotSet)
            .with_exe(UpdateKind::OnlyIfNotSet)
            .with_cwd(UpdateKind::OnlyIfNotSet);
        self.sys.refresh_processes_specifics(ProcessesToUpdate::All, true, kind);
        let mut out: Vec<AgentProc> = Vec::new();
        for (pid, p) in self.sys.processes() {
            if pid.as_u32() == self.me {
                continue;
            }
            let cmd: Vec<String> = p.cmd().iter().map(|s| s.to_string_lossy().to_string()).collect();
            let exe = p.exe().map(|e| e.to_string_lossy().to_string()).unwrap_or_default();
            if cmd.is_empty() && exe.is_empty() {
                continue;
            }
            let Some(h) = classify(&exe, &cmd) else { continue };
            out.push(AgentProc {
                pid: pid.as_u32(),
                harness: h.into(),
                name: harness_name(h).into(),
                cwd: p.cwd().map(|c| c.to_string_lossy().to_string()),
                cpu: p.cpu_usage(),
                run_secs: p.run_time(),
                background: is_background(&cmd),
            });
        }
        // A harness often spawns a worker with the same command line; keep the oldest of a parent and child pair.
        let parents: Vec<(u32, Option<u32>)> =
            self.sys.processes().iter().map(|(pid, p)| (pid.as_u32(), p.parent().map(|x| x.as_u32()))).collect();
        let snapshot: Vec<(u32, String)> = out.iter().map(|a| (a.pid, a.harness.clone())).collect();
        out.retain(|a| match parents.iter().find(|(p, _)| *p == a.pid).and_then(|(_, par)| *par) {
            Some(par) => !snapshot.iter().any(|(pid, h)| *pid == par && *h == a.harness),
            None => true,
        });
        out.sort_by_key(|a| a.pid);
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn c(s: &[&str]) -> Vec<String> {
        s.iter().map(|x| x.to_string()).collect()
    }
    #[test]
    fn finds_claude_and_codex() {
        assert_eq!(classify("/opt/homebrew/bin/claude", &c(&["claude", "-p"])), Some("claude"));
        assert_eq!(classify("/usr/local/bin/node", &c(&["node", "/x/node_modules/@openai/codex/bin/codex.js"])), Some("codex"));
        assert_eq!(classify("C:\\Users\\a\\.local\\bin\\claude.exe", &c(&["claude.exe"])), Some("claude"));
    }
    #[test]
    fn ignores_the_desktop_apps_and_helpers() {
        assert_eq!(classify("/Applications/Claude.app/Contents/MacOS/Claude", &c(&["/Applications/Claude.app/Contents/MacOS/Claude"])), None);
        assert_eq!(classify("/x/Claude Helper (Renderer)", &c(&["Claude Helper (Renderer)", "--type=renderer"])), None);
        assert_eq!(classify("C:\\Users\\a\\AppData\\Local\\AnthropicClaude\\claude.exe", &c(&["claude.exe"])), None);
        assert_eq!(classify("/usr/bin/bun", &c(&["bun", "/belay/core/main.ts", "--headless"])), None);
    }
}
