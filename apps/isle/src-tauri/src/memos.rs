//! Voice memos: recordings made in the UI are saved as plain files in Isle's data folder (`memos/`). Nothing is uploaded.
use serde::Serialize;
use std::path::PathBuf;

#[derive(Serialize)]
pub struct Memo {
    name: String,
    size: u64,
    /// Seconds since the Unix epoch.
    at: u64,
}

fn dir() -> PathBuf {
    crate::platform::app_data_dir().join("memos")
}

/// Only names we generate ("memo-<digits>.<ext>"): no separators, so a name can never leave the folder.
pub(crate) fn valid_name(n: &str) -> bool {
    let Some(rest) = n.strip_prefix("memo-") else { return false };
    let Some((stamp, ext)) = rest.split_once('.') else { return false };
    !stamp.is_empty() && stamp.bytes().all(|b| b.is_ascii_digit()) && matches!(ext, "webm" | "mp4" | "ogg" | "m4a" | "wav")
}

#[tauri::command(async)]
pub fn memo_save(ext: String, bytes: Vec<u8>) -> Result<String, String> {
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
    let name = format!("memo-{now}.{ext}");
    if !valid_name(&name) {
        return Err("unsupported format".into());
    }
    std::fs::create_dir_all(dir()).map_err(|e| e.to_string())?;
    std::fs::write(dir().join(&name), bytes).map_err(|e| e.to_string())?;
    Ok(name)
}

#[tauri::command(async)]
pub fn memo_list() -> Vec<Memo> {
    let mut out: Vec<Memo> = std::fs::read_dir(dir())
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            if !valid_name(&name) {
                return None;
            }
            let m = e.metadata().ok()?;
            let at = m.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_secs();
            Some(Memo { name, size: m.len(), at })
        })
        .collect();
    out.sort_by(|a, b| b.at.cmp(&a.at).then(b.name.cmp(&a.name)));
    out
}

#[tauri::command(async)]
pub fn memo_read(name: String) -> Option<Vec<u8>> {
    if !valid_name(&name) {
        return None;
    }
    std::fs::read(dir().join(name)).ok()
}

#[tauri::command(async)]
pub fn memo_delete(name: String) -> bool {
    valid_name(&name) && std::fs::remove_file(dir().join(name)).is_ok()
}

#[cfg(test)]
mod tests {
    use super::valid_name;
    #[test]
    fn names_cannot_escape_the_folder() {
        assert!(valid_name("memo-1700000000000.webm"));
        assert!(valid_name("memo-5.mp4"));
        assert!(!valid_name("../memo-1.webm"));
        assert!(!valid_name("memo-1/../x.webm"));
        assert!(!valid_name("memo-.webm"));
        assert!(!valid_name("memo-1.exe"));
        assert!(!valid_name("other-1.webm"));
    }
}
