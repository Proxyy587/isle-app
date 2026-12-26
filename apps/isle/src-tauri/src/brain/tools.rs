//! Finding command line tools from an app that has almost no PATH, and starting and stopping them.
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};

fn env_dir(k: &str) -> Option<PathBuf> { std::env::var_os(k).filter(|v| !v.is_empty()).map(PathBuf::from) }
pub fn home() -> PathBuf { env_dir("HOME").or_else(|| env_dir("USERPROFILE")).unwrap_or_default() }

/// Newest first, so a tool installed under several Node versions is taken from the latest.
fn node_versions(root: &Path) -> Vec<PathBuf> {
    let key = |p: &PathBuf| -> Vec<u32> { p.file_name().map(|n| n.to_string_lossy().trim_start_matches('v').split('.').filter_map(|x| x.parse().ok()).collect()).unwrap_or_default() };
    let mut all: Vec<PathBuf> = std::fs::read_dir(root).into_iter().flatten().flatten().map(|e| e.path()).collect();
    all.sort_by_key(|p| std::cmp::Reverse(key(p)));
    all
}

/// Where installers put these tools. The person's own PATH comes last: a windowed app usually gets a bare one.
fn dirs() -> Vec<PathBuf> {
    let h = home();
    let mut d: Vec<PathBuf> = Vec::new();
    if cfg!(windows) {
        d.extend(env_dir("APPDATA").map(|p| p.join("npm")));
        d.extend(env_dir("LOCALAPPDATA").into_iter().flat_map(|p| [p.join("pnpm"), p.join("Volta/bin"), p.join("Microsoft/WinGet/Links")]));
        d.extend(env_dir("ProgramFiles").map(|p| p.join("nodejs")));
        d.push(h.join("scoop/shims"));
    } else {
        d.extend(["/opt/homebrew/bin", "/usr/local/bin"].map(PathBuf::from));
    }
    d.extend([".local/bin", ".bun/bin", ".npm-global/bin", ".opencode/bin"].map(|p| h.join(p)));
    d.extend(node_versions(&h.join(".nvm/versions/node")).into_iter().map(|p| p.join("bin")));
    d.extend([".volta/bin", ".cargo/bin", ".local/share/mise/shims", ".asdf/shims", "Library/pnpm", ".local/share/pnpm"].map(|p| h.join(p)));
    if !cfg!(windows) { d.extend(["/usr/bin", "/bin", "/snap/bin", "/home/linuxbrew/.linuxbrew/bin"].map(PathBuf::from)); }
    d.extend(std::env::var_os("PATH").iter().flat_map(|p| std::env::split_paths(p).collect::<Vec<_>>()));
    let mut seen = std::collections::HashSet::new();
    d.retain(|p| p.is_absolute() && seen.insert(p.clone()));
    d
}

pub fn find_in(dirs: &[PathBuf], name: &str) -> Option<PathBuf> {
    let names: Vec<String> = if cfg!(windows) { vec![format!("{name}.exe"), format!("{name}.cmd")] } else { vec![name.into()] };
    dirs.iter().flat_map(|d| names.iter().map(move |n| d.join(n))).find(|p| p.is_file())
}

/// Path of a tool. A found one is remembered; a missing one is looked for again, so installing it needs no restart.
pub fn find(name: &'static str) -> Option<PathBuf> {
    static FOUND: Mutex<Vec<(&'static str, PathBuf)>> = Mutex::new(Vec::new());
    let mut f = FOUND.lock().unwrap();
    if let Some((_, p)) = f.iter().find(|(n, _)| *n == name) {
        if p.is_file() { return Some(p.clone()); }
    }
    f.retain(|(n, _)| *n != name);
    let p = find_in(&dirs(), name)?;
    f.push((name, p.clone()));
    Some(p)
}

/// The same for a name somebody typed. Not remembered: it is only looked for when it is started.
pub fn locate(name: &str) -> Option<PathBuf> { find_in(&dirs(), name) }

fn child_path() -> &'static OsString {
    static P: OnceLock<OsString> = OnceLock::new();
    P.get_or_init(|| std::env::join_paths(dirs().into_iter().filter(|d| d.is_dir())).unwrap_or_default())
}

/// Should the child see this variable? When Isle was itself started from inside a coding agent, that session's own
/// settings (its id, its proxy, its token) must not leak into ours. What the person configured stays.
pub fn keep_env(name: &str, nested: bool) -> bool {
    if matches!(name, "CLAUDE_CONFIG_DIR" | "CLAUDE_CODE_USE_BEDROCK" | "CLAUDE_CODE_USE_VERTEX" | "CLAUDE_CODE_USE_FOUNDRY") { return true; }
    if matches!(name, "CLAUDE_CODE_OAUTH_TOKEN" | "CLAUDE_CODE_GIT_BASH_PATH") || name.starts_with("ANTHROPIC_") { return !nested; }
    !(name.starts_with("CLAUDE") || name == "AI_AGENT")
}

/// A command with a full PATH (Node tools need `node`), a clean environment and no console window on Windows.
pub fn command(program: &Path, cwd: &Path) -> Command {
    let mut c = Command::new(program);
    let nested = std::env::var_os("CLAUDECODE").is_some();
    for (k, _) in std::env::vars_os() {
        if !keep_env(&k.to_string_lossy(), nested) { c.env_remove(&k); }
    }
    c.env("PATH", child_path()).current_dir(cwd).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut c, 0x0800_0000); // CREATE_NO_WINDOW
    c
}

/// A child that can be stopped from another thread. Stopped and reaped when the last owner lets go of `Owned`.
#[derive(Clone)]
pub struct Killer { child: Arc<Mutex<Child>>, group: bool }
pub struct Owned(pub Killer);

/// `group`: the tool starts children of its own (Node wrappers), so stop the whole family.
pub fn spawn(mut c: Command, group: bool) -> std::io::Result<(Owned, std::process::ChildStdin, std::process::ChildStdout)> {
    #[cfg(unix)]
    if group { std::os::unix::process::CommandExt::process_group(&mut c, 0); }
    let mut child = c.spawn()?;
    let (i, o) = (child.stdin.take(), child.stdout.take());
    let me = Owned(Killer { child: Arc::new(Mutex::new(child)), group: group || cfg!(windows) });
    match (i, o) { (Some(i), Some(o)) => Ok((me, i, o)), _ => Err(std::io::ErrorKind::BrokenPipe.into()) }
}

impl Killer {
    pub fn alive(&self) -> bool { matches!(self.child.lock().unwrap().try_wait(), Ok(None)) }
    pub fn kill(&self) {
        let mut c = self.child.lock().unwrap();
        if !matches!(c.try_wait(), Ok(None)) { return; } // already gone: its number may belong to someone else now
        if self.group {
            let pid = c.id().to_string();
            if cfg!(windows) { crate::platform::run("taskkill", &["/T", "/F", "/PID", &pid]); }
            else { crate::platform::run("/bin/kill", &["-KILL", "--", &format!("-{pid}")]); }
        }
        let _ = c.kill();
    }
    /// Wait for it to end and give its exit code.
    pub fn code(&self) -> Option<i32> {
        loop {
            match self.child.lock().unwrap().try_wait() { Ok(Some(s)) => return s.code(), Err(_) => return None, Ok(None) => {} }
            std::thread::sleep(std::time::Duration::from_millis(3)); // not wait(): that would hold the lock and block kill()
        }
    }
}
impl Drop for Owned {
    fn drop(&mut self) {
        self.0.kill();
        let _ = self.0.child.lock().unwrap().wait();
    }
}

/// Isle's private folder for this module: `cwd` stays empty and is where the tools run, `tmp` holds short-lived files.
/// Fixed, not random: some tools remember every folder they were ever started in.
pub fn folder(name: &str) -> PathBuf {
    static SWEPT: OnceLock<()> = OnceLock::new();
    let root = if cfg!(test) { std::env::temp_dir().join("isle-brain-test") } else { crate::platform::app_data_dir().join("brain") };
    let dir = root.join(name);
    let mut b = std::fs::DirBuilder::new();
    b.recursive(true);
    #[cfg(unix)]
    std::os::unix::fs::DirBuilderExt::mode(&mut b, 0o700);
    let _ = b.create(&dir);
    SWEPT.get_or_init(|| {
        // Left behind if Isle was stopped in the middle of an answer.
        for e in std::fs::read_dir(root.join("tmp")).into_iter().flatten().flatten() {
            let old = e.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).is_some_and(|a| a.as_secs() > 3600);
            if old { let _ = std::fs::remove_file(e.path()); }
        }
    });
    dir
}

/// Create a file only the owner can read.
pub fn private_file(path: &Path) -> std::io::Result<std::fs::File> {
    let mut o = std::fs::OpenOptions::new();
    o.write(true).create(true).truncate(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut o, 0o600);
    o.open(path)
}

/// A private file in `tmp` that is removed when dropped.
pub struct Temp(pub PathBuf);
impl Temp {
    pub fn new(ext: &str, bytes: &[u8]) -> Result<Temp, String> {
        static N: AtomicU64 = AtomicU64::new(0);
        let t = Temp(folder("tmp").join(format!("{}-{}.{ext}", std::process::id(), N.fetch_add(1, Ordering::Relaxed))));
        private_file(&t.0).and_then(|mut f| std::io::Write::write_all(&mut f, bytes)).map_err(|_| "Isle could not write to its own folder. Is the disk full?")?;
        Ok(t)
    }
    pub fn name(&self) -> String { self.0.file_name().unwrap_or_default().to_string_lossy().into() }
}
impl Drop for Temp { fn drop(&mut self) { let _ = std::fs::remove_file(&self.0); } }
