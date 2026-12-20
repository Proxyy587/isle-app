//! Relay to belayd, Belay's engine (docs/isle/agents-widget.md). One JSON object per line, protocol v1, over belayd's
//! 0600 Unix socket. The UI sends and receives whole lines; no product logic lives here. Isle works without belayd:
//! when it is not running the widget says so and this thread keeps retrying quietly (once every 3 s).
//! Windows needs belayd's loopback TCP + token (belayd ticket T-10); until then it reports "not connected".
use std::sync::{Arc, Mutex};
use tauri::AppHandle;
#[cfg(unix)]
use tauri::Emitter;

#[derive(Default)]
pub struct Link {
    #[cfg(unix)]
    writer: Mutex<Option<std::os::unix::net::UnixStream>>,
    #[cfg(not(unix))]
    _unused: Mutex<()>,
    connected: Mutex<bool>,
}

/// Where belayd listens: `ISLE_BELAYD_SOCKET` or `BELAY_SOCKET` wins; otherwise the app's own folder per OS, then the
/// headless one. Paths come from one place, as in belayd's `platform/paths.ts`.
#[cfg(unix)]
fn candidates() -> Vec<std::path::PathBuf> {
    use std::path::PathBuf;
    for k in ["ISLE_BELAYD_SOCKET", "BELAY_SOCKET"] {
        if let Ok(p) = std::env::var(k) {
            return vec![PathBuf::from(p)];
        }
    }
    let home = PathBuf::from(std::env::var("HOME").unwrap_or_default());
    let app = if cfg!(target_os = "macos") {
        home.join("Library/Application Support/Belay")
    } else {
        std::env::var("XDG_DATA_HOME").map(PathBuf::from).unwrap_or_else(|_| home.join(".local/share")).join("belay")
    };
    vec![app.join("belayd.sock"), home.join(".belay/headless/belayd.sock")]
}

#[cfg(unix)]
pub fn spawn(app: AppHandle, link: Arc<Link>) {
    use std::io::{BufRead, BufReader};
    use std::os::unix::net::UnixStream;
    std::thread::spawn(move || loop {
        let stream = candidates().into_iter().find_map(|p| UnixStream::connect(p).ok());
        match stream {
            Some(s) => {
                if let Ok(w) = s.try_clone() {
                    *link.writer.lock().unwrap() = Some(w);
                }
                *link.connected.lock().unwrap() = true;
                let _ = app.emit("isle://belayd-status", true);
                for line in BufReader::new(s).lines() {
                    match line {
                        Ok(l) if !l.is_empty() => {
                            let _ = app.emit("isle://belayd", l);
                        }
                        Ok(_) => {}
                        Err(_) => break,
                    }
                }
                *link.writer.lock().unwrap() = None;
                *link.connected.lock().unwrap() = false;
                let _ = app.emit("isle://belayd-status", false);
            }
            None => std::thread::sleep(std::time::Duration::from_secs(3)),
        }
        std::thread::sleep(std::time::Duration::from_millis(500));
    });
}

#[cfg(not(unix))]
pub fn spawn(_app: AppHandle, _link: Arc<Link>) {}

pub fn send(link: &Link, line: &str) -> bool {
    #[cfg(unix)]
    {
        use std::io::Write;
        if let Some(w) = link.writer.lock().unwrap().as_mut() {
            return w.write_all(line.as_bytes()).is_ok() && w.write_all(b"\n").is_ok();
        }
    }
    let _ = (link, line);
    false
}

pub fn connected(link: &Link) -> bool {
    *link.connected.lock().unwrap()
}
