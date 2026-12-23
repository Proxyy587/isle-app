//! Finds AI coding harnesses that are running on this computer (Claude Code, Codex, Gemini CLI, opencode, ...).
//! It only looks at the process list: names, arguments, working folder and CPU. It never opens an agent's own files,
//! sessions or credentials (AGENTS.md rule). Rich detail (plans, sub-agents, questions) still comes from hooks and ACP;
//! this scan is what makes a harness show up at all, with no set-up.
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};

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

/// Looks at each program once, when it is new, and after that only at the agents it found: a full look at every process
/// costs several system calls each, and nearly all of them never change.
pub struct Scanner {
    /// The agents, for CPU use since the last scan.
    sys: System,
    me: u32,
    known: HashSet<u32>,
    /// Programs first seen in the last scan. They get a second look: a start script may have become the agent since.
    young: HashSet<u32>,
    /// pid to (harness, started by another tool).
    found: HashMap<u32, (&'static str, bool)>,
    last: Vec<AgentProc>,
}

impl Default for Scanner {
    fn default() -> Self {
        Self { sys: System::new(), me: std::process::id(), known: HashSet::new(), young: HashSet::new(), found: HashMap::new(), last: Vec::new() }
    }
}

/// The agents among the processes in `sys`.
fn harnesses_in(sys: &System) -> impl Iterator<Item = (u32, (&'static str, bool))> + '_ {
    sys.processes().iter().filter_map(|(pid, p)| {
        let cmd: Vec<String> = p.cmd().iter().map(|s| s.to_string_lossy().to_string()).collect();
        let exe = p.exe().map(|e| e.to_string_lossy().to_string()).unwrap_or_default();
        Some((pid.as_u32(), (classify(&exe, &cmd)?, is_background(&cmd))))
    })
}

impl Scanner {
    pub fn scan(&mut self) -> Vec<AgentProc> {
        if crate::platform::screen_off() {
            return self.last.clone(); // nobody is looking
        }
        let who = ProcessRefreshKind::nothing().with_cmd(UpdateKind::OnlyIfNotSet).with_exe(UpdateKind::OnlyIfNotSet);
        let live = ProcessRefreshKind::nothing().with_cpu().with_cwd(UpdateKind::OnlyIfNotSet);
        match crate::platform::pids() {
            Some(now) => {
                let now: HashSet<u32> = now.into_iter().collect();
                let new: HashSet<u32> = now.difference(&self.known).copied().collect();
                let look: Vec<Pid> = new.iter().chain(self.young.iter().filter(|p| now.contains(p) && !self.found.contains_key(p))).map(|p| Pid::from_u32(*p)).collect();
                self.found.retain(|p, _| now.contains(p) && !new.contains(p));
                if !look.is_empty() {
                    let mut probe = System::new();
                    probe.refresh_processes_specifics(ProcessesToUpdate::Some(&look), true, who);
                    self.found.extend(harnesses_in(&probe));
                }
                self.young = if self.known.is_empty() { HashSet::new() } else { new };
                self.known = now;
                let agents: Vec<Pid> = self.found.keys().map(|p| Pid::from_u32(*p)).collect();
                self.sys.refresh_processes_specifics(ProcessesToUpdate::Some(&agents), true, live);
            }
            None => {
                self.sys.refresh_processes_specifics(ProcessesToUpdate::All, true, live.with_cmd(UpdateKind::OnlyIfNotSet).with_exe(UpdateKind::OnlyIfNotSet));
                self.found = harnesses_in(&self.sys).collect();
            }
        }
        self.found.remove(&self.me);
        let mut out: Vec<AgentProc> = Vec::new();
        for (pid, (h, background)) in &self.found {
            let Some(p) = self.sys.process(Pid::from_u32(*pid)) else { continue };
            // A harness often spawns a worker with the same command line; keep the oldest of a parent and child pair.
            if p.parent().and_then(|par| self.found.get(&par.as_u32())).is_some_and(|(ph, _)| ph == h) {
                continue;
            }
            out.push(AgentProc {
                pid: *pid,
                harness: (*h).into(),
                name: harness_name(h).into(),
                cwd: p.cwd().map(|c| c.to_string_lossy().to_string()),
                cpu: p.cpu_usage(),
                run_secs: p.run_time(),
                background: *background,
            });
        }
        out.sort_by_key(|a| a.pid);
        self.last = out.clone();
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
    /// What the scan used to do every time: look at every process in full.
    #[cfg(unix)]
    fn full_scan(sys: &mut System) -> Vec<u32> {
        sys.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing().with_cpu().with_cmd(UpdateKind::OnlyIfNotSet).with_exe(UpdateKind::OnlyIfNotSet).with_cwd(UpdateKind::OnlyIfNotSet));
        let found: HashMap<_, _> = harnesses_in(sys).collect();
        let mut out: Vec<u32> = found.iter().filter(|(p, (h, _))| sys.process(Pid::from_u32(**p)).and_then(|x| x.parent()).and_then(|x| found.get(&x.as_u32())).map(|x| x.0) != Some(*h)).map(|(p, _)| *p).collect();
        out.sort();
        out
    }
    /// Run by hand (`--ignored --nocapture`): prints what a scan costs, against a full look each time.
    #[cfg(unix)]
    #[test]
    #[ignore]
    fn cost_and_same_answer() {
        fn time(mut f: impl FnMut()) -> f64 { let t = std::time::Instant::now(); for _ in 0..20 { f(); } t.elapsed().as_secs_f64() * 50.0 }
        let (mut a, mut sys) = (Scanner::default(), System::new());
        a.scan(); full_scan(&mut sys);
        let pids: Vec<u32> = a.scan().iter().map(|x| x.pid).collect();
        assert_eq!(pids, full_scan(&mut sys));
        println!("agents {} | full {:.2} ms | now {:.2} ms", pids.len(), time(|| { full_scan(&mut sys); }), time(|| { a.scan(); }));
    }
}
