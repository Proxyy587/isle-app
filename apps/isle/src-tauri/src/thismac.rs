//! Extra facts for the "This Mac" widget: the main disk's size and free space. Uses sysinfo (already a dependency).
use serde::Serialize;

#[derive(Serialize, Debug, PartialEq)]
pub struct Disk {
    /// Gigabytes (10^9 bytes, the unit disks are sold in and the OS shows).
    pub total: f64,
    pub free: f64,
}

/// One candidate volume: mount point and sizes in bytes.
pub struct Vol {
    pub mount: String,
    pub total: u64,
    pub free: u64,
}

/// Which volume is "the" disk. macOS keeps user data on /System/Volumes/Data (the "/" volume is a small read-only
/// snapshot), Windows has the system drive "C:\", elsewhere it is "/". Falls back to the largest volume.
pub fn pick(vols: &[Vol]) -> Option<Disk> {
    let by = |m: &str| vols.iter().find(|v| v.mount.eq_ignore_ascii_case(m) && v.total > 0);
    let v = by("/System/Volumes/Data").or_else(|| by("C:\\")).or_else(|| by("/")).or_else(|| vols.iter().max_by_key(|v| v.total))?;
    if v.total == 0 {
        return None;
    }
    let g = 1e9;
    Some(Disk { total: v.total as f64 / g, free: v.free.min(v.total) as f64 / g })
}

#[tauri::command(async)]
pub fn disk() -> Option<Disk> {
    let disks = sysinfo::Disks::new_with_refreshed_list();
    let vols: Vec<Vol> = disks.iter().map(|d| Vol { mount: d.mount_point().to_string_lossy().into_owned(), total: d.total_space(), free: d.available_space() }).collect();
    pick(&vols)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn v(m: &str, t: u64, f: u64) -> Vol {
        Vol { mount: m.into(), total: t, free: f }
    }
    #[test]
    fn prefers_the_data_volume_on_macos() {
        let d = pick(&[v("/", 100_000_000_000, 90_000_000_000), v("/System/Volumes/Data", 500_000_000_000, 120_000_000_000)]).unwrap();
        assert_eq!(d, Disk { total: 500.0, free: 120.0 });
    }
    #[test]
    fn falls_back_to_root_then_largest() {
        assert_eq!(pick(&[v("/boot", 1_000_000_000, 1), v("/", 8_000_000_000, 2_000_000_000)]).unwrap().total, 8.0);
        assert_eq!(pick(&[v("/mnt/a", 1_000_000_000, 1), v("/mnt/b", 5_000_000_000, 1)]).unwrap().total, 5.0);
    }
    #[test]
    fn nothing_or_empty_gives_none() {
        assert!(pick(&[]).is_none());
        assert!(pick(&[v("/", 0, 0)]).is_none());
    }
    #[test]
    fn free_never_exceeds_total() {
        assert_eq!(pick(&[v("/", 10_000_000_000, 99_000_000_000)]).unwrap().free, 10.0);
    }
}
