//! What is being sent or received, cut into pieces. A batch is one drop: a file, several, or whole folders. Its pieces are
//! numbered across all its files, may arrive in any order over any number of connections, and the receiver remembers which
//! ones it has, so a broken transfer carries on where it stopped.
use crate::platform::{read_exact_at, write_all_at};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

pub const PIECE: u64 = 2 << 20;
/// More than this in one drop is a disk image waiting to happen, and the list itself would no longer fit a message.
pub const MAX_FILES: usize = 100_000;

/// One file as both ends see it: its path inside the drop with `/` between folders, its size, and when it last changed.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Item { pub n: String, pub s: u64, #[serde(default)] pub m: u64 }

/// Where each piece belongs. An empty file still has one empty piece, so it is created like any other.
#[derive(Debug)]
pub struct Map { first: Vec<u32>, sizes: Vec<u64>, pub count: u32, pub total: u64 }
impl Map {
    pub fn new(files: &[Item]) -> Result<Map, String> {
        if files.is_empty() { return Err("nothing to send".into()); }
        if files.len() > MAX_FILES { return Err(format!("too many files at once (more than {MAX_FILES})")); }
        let (mut first, mut n, mut total) = (Vec::with_capacity(files.len()), 0u64, 0u64);
        for f in files {
            first.push(n as u32);
            n += f.s.div_ceil(PIECE).max(1);
            total = total.checked_add(f.s).ok_or("too large")?;
            if n > 1 << 28 { return Err("too large".into()); }
        }
        Ok(Map { first, sizes: files.iter().map(|f| f.s).collect(), count: n as u32, total })
    }
    /// The file a piece belongs to, where it starts in it, and how long it is.
    pub fn at(&self, piece: u32) -> Option<(usize, u64, usize)> {
        if piece >= self.count { return None; }
        let f = self.first.partition_point(|&p| p <= piece) - 1;
        let off = (piece - self.first[f]) as u64 * PIECE;
        Some((f, off, (self.sizes[f] - off).min(PIECE) as usize))
    }
    fn pieces(&self, file: usize) -> std::ops::Range<u32> { self.first[file]..self.first.get(file + 1).copied().unwrap_or(self.count) }
}

/// One bit per piece, sent as hex.
#[derive(Clone, Default, Debug, PartialEq)]
pub struct Have(pub Vec<u8>);
impl Have {
    pub fn none(count: u32) -> Have { Have(vec![0; count.div_ceil(8) as usize]) }
    pub fn has(&self, i: u32) -> bool { self.0.get(i as usize / 8).is_some_and(|b| b >> (i % 8) & 1 == 1) }
    fn set(&mut self, i: u32) { self.0[i as usize / 8] |= 1 << (i % 8); }
    pub fn hex(&self) -> String { super::hex(&self.0) }
    pub fn parse(s: &str) -> Have { Have(super::unhex(s).unwrap_or_default()) }
}

// ---- names ----

/// A name that is safe to create here, whatever the other device calls it.
pub fn clean(name: &str) -> String {
    let n: String = name.chars().map(|c| if c.is_control() || "/\\:*?\"<>|".contains(c) { '_' } else { c }).collect();
    // Windows drops trailing dots and spaces, and a leading dot would hide the file.
    let n = n.trim().trim_start_matches('.').trim_end_matches(['.', ' ']);
    let (stem, ext) = split(n);
    let ext: String = ext.chars().take(20).collect();
    let mut stem = stem.to_string();
    while stem.len() + ext.len() > 200 { stem.pop(); }
    let reserved = ["CON", "PRN", "AUX", "NUL"].contains(&stem.to_ascii_uppercase().as_str()) || (stem.len() == 4 && ["COM", "LPT"].contains(&stem.get(..3).unwrap_or("").to_ascii_uppercase().as_str()) && stem.ends_with(|c: char| c.is_ascii_digit()));
    if reserved { stem.push('_'); }
    if stem.is_empty() && ext.is_empty() { "file".into() } else { stem + &ext }
}
fn split(name: &str) -> (&str, &str) { match name.rfind('.') { Some(i) if i > 0 => name.split_at(i), _ => (name, "") } }
/// The same for a path inside the drop. Nothing can climb out of the folder it is put in.
fn clean_path(n: &str) -> PathBuf { n.split('/').filter(|p| !p.is_empty() && *p != "." && *p != "..").take(40).map(clean).collect::<PathBuf>() }
/// A name nobody uses yet: "photo (2).jpg".
fn free(dir: &Path, name: &str) -> PathBuf {
    let p = dir.join(name);
    if p.symlink_metadata().is_err() { return p; }
    let (stem, ext) = if name.contains('.') { split(name) } else { (name, "") };
    (2..).map(|i| dir.join(format!("{stem} ({i}){ext}"))).find(|p| p.symlink_metadata().is_err()).unwrap()
}

// ---- sending ----

/// Everything under the dropped paths. Links and hidden files inside folders are left out; a hidden file dropped by itself goes.
pub fn collect(paths: &[String]) -> Result<(Vec<Item>, Vec<PathBuf>), String> {
    let (mut items, mut files) = (vec![], vec![]);
    fn walk(p: &Path, rel: String, depth: usize, items: &mut Vec<Item>, files: &mut Vec<PathBuf>) -> Result<(), String> {
        let m = if depth == 0 { std::fs::metadata(p) } else { std::fs::symlink_metadata(p) }.map_err(|e| format!("cannot read {rel}: {e}"))?;
        if m.is_file() {
            if files.len() >= MAX_FILES { return Err(format!("too many files at once (more than {MAX_FILES})")); }
            items.push(Item { n: rel, s: m.len(), m: modified(&m) }); files.push(p.to_path_buf());
        } else if m.is_dir() && depth < 40 {
            let mut v: Vec<_> = std::fs::read_dir(p).map_err(|e| format!("cannot read {rel}: {e}"))?.flatten().filter(|e| !e.file_name().to_string_lossy().starts_with('.')).collect();
            v.sort_by_key(|e| e.file_name());
            for e in v { walk(&e.path(), format!("{rel}/{}", e.file_name().to_string_lossy()), depth + 1, items, files)?; }
        }
        Ok(())
    }
    let mut used = std::collections::HashSet::new();
    for p in paths {
        let p = Path::new(p);
        let base = p.components().rev().find_map(|c| if let Component::Normal(n) = c { Some(n.to_string_lossy().to_string()) } else { None }).unwrap_or_else(|| "file".into());
        // Two dropped things may share a name when they come from different folders.
        let name = (1..).map(|i| if i == 1 { base.clone() } else { let (s, e) = split(&base); format!("{s} ({i}){e}") }).find(|n| !used.contains(n)).unwrap();
        used.insert(name.clone());
        walk(p, name, 0, &mut items, &mut files)?;
    }
    if items.is_empty() { return Err("nothing to send".into()); }
    Ok((items, files))
}
fn modified(m: &std::fs::Metadata) -> u64 { m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_secs()).unwrap_or(0) }

/// "holiday.mov", or "holiday.mov and 11 more".
pub fn title(files: &[Item]) -> String {
    let mut tops: Vec<&str> = files.iter().map(|f| f.n.split('/').next().unwrap_or("")).collect();
    tops.dedup();
    match tops.len() { 0 => "Files".into(), 1 => tops[0].into(), n => format!("{} and {} more", tops[0], n - 1) }
}

pub struct Out {
    pub id: String, pub peer: String, pub items: Vec<Item>, pub map: Map, files: Vec<PathBuf>,
    todo: Mutex<VecDeque<u32>>, flying: Mutex<HashMap<u32, bool>>,
    /// How far into each file a browser has read, when it fetches whole files itself.
    read: Mutex<Vec<u64>>,
    pub left: AtomicUsize, pub sent: Arc<AtomicU64>,
    pub stop: AtomicBool, pub over: AtomicBool, pub wake: tokio::sync::Notify,
    /// Counts up each time the other side takes the offer; the workers of an earlier round notice and leave.
    pub round: AtomicU32,
}
impl Out {
    pub fn new(id: String, peer: String, paths: &[String]) -> Result<Out, String> {
        let (items, files) = collect(paths)?;
        let map = Map::new(&items)?;
        Ok(Out { id, peer, left: AtomicUsize::new(map.count as usize), items, read: Mutex::new(vec![0; files.len()]), map, files, todo: Default::default(), flying: Default::default(), sent: Default::default(), stop: Default::default(), over: Default::default(), wake: Default::default(), round: Default::default() })
    }
    /// The other side said what it already has: everything else is still to do.
    pub fn begin(&self, have: &Have) -> u32 {
        let mut t = self.todo.lock().unwrap();
        self.flying.lock().unwrap().clear();
        t.clear(); t.extend((0..self.map.count).filter(|&i| !have.has(i)));
        self.left.store(t.len(), Ordering::Release);
        let open: u64 = t.iter().filter_map(|&i| self.map.at(i)).map(|x| x.2 as u64).sum();
        self.sent.store(self.map.total - open, Ordering::Relaxed);
        self.round.fetch_add(1, Ordering::AcqRel) + 1
    }
    /// The next piece to carry. With nothing left to hand out, `spare` lets a free connection repeat one that is still on its
    /// way over another: at the very end nobody waits for the slowest route.
    pub fn take(&self, spare: bool) -> Option<u32> {
        if self.stop.load(Ordering::Relaxed) || self.over.load(Ordering::Relaxed) { return None; }
        let (mut t, mut f) = (self.todo.lock().unwrap(), self.flying.lock().unwrap());
        if let Some(p) = t.pop_front() { f.insert(p, false); return Some(p); }
        if !spare { return None; }
        let (p, twice) = f.iter_mut().find(|(_, twice)| !**twice)?;
        *twice = true; Some(*p)
    }
    /// It arrived. Counted once, however often it was sent.
    pub fn landed(&self, piece: u32) -> bool {
        if self.flying.lock().unwrap().remove(&piece).is_none() { return false; }
        self.left.fetch_sub(1, Ordering::AcqRel); true
    }
    /// A connection broke with these still on their way. Someone else carries them.
    pub fn give_back(&self, pieces: impl IntoIterator<Item = u32>) {
        let (mut t, mut f) = (self.todo.lock().unwrap(), self.flying.lock().unwrap());
        for p in pieces { if f.remove(&p).is_some() { t.push_front(p); } }
        drop((t, f)); self.wake.notify_waiters();
    }
    /// A browser has read a file up to here. True once it has read all of them.
    pub fn read_to(&self, file: usize, end: u64) -> bool {
        let mut r = self.read.lock().unwrap();
        if let Some(x) = r.get_mut(file) { *x = (*x).max(end); }
        self.sent.store(r.iter().sum(), Ordering::Relaxed);
        r.iter().zip(&self.items).all(|(a, i)| *a >= i.s)
    }
    pub fn file(&self, i: usize) -> Option<(&Item, &Path)> { Some((self.items.get(i)?, self.files.get(i)?)) }
}

/// Reads pieces, keeping the last file open since the next piece is usually from the same one.
#[derive(Default)]
pub struct Reader { open: Option<(usize, std::fs::File)> }
impl Reader {
    /// `buf` ends up holding exactly the piece, after `head` bytes left free for whoever sends it.
    pub fn read(&mut self, out: &Out, piece: u32, head: usize, buf: &mut Vec<u8>) -> Result<(), String> {
        let (f, off, len) = out.map.at(piece).ok_or("no such piece")?;
        let name = || out.items[f].n.rsplit('/').next().unwrap_or("").to_string();
        if self.open.as_ref().is_none_or(|o| o.0 != f) {
            let file = std::fs::File::open(&out.files[f]).map_err(|e| format!("cannot read {}: {e}", name()))?;
            if file.metadata().map(|m| m.len()).unwrap_or(0) != out.items[f].s { return Err(format!("{} changed while it was being sent", name())); }
            self.open = Some((f, file));
        }
        buf.resize(head + len, 0);
        read_exact_at(&self.open.as_ref().unwrap().1, &mut buf[head..], off).map_err(|_| format!("{} changed while it was being sent", name()))
    }
}

// ---- receiving ----

/// What is written next to a half-received batch. After a power cut nothing proves the last pieces reached the disk, so a note
/// from an earlier start of the computer only counts if it was written after everything had been flushed.
#[derive(Serialize, Deserialize)]
struct Note { boot: u64, flushed: bool, have: String }

pub struct In {
    pub id: String, pub peer: String, pub items: Vec<Item>, pub map: Map,
    dir: PathBuf, tmp: PathBuf, paths: Vec<PathBuf>,
    have: Mutex<Have>, open: Mutex<HashMap<usize, Arc<std::fs::File>>>, file_left: Vec<AtomicU32>,
    pub left: AtomicUsize, pub got: Arc<AtomicU64>, pub stop: AtomicBool, finishing: Mutex<bool>,
    /// Where everything ended up, top level only.
    pub placed: Mutex<Vec<String>>,
}
fn key(items: &[Item]) -> String {
    let mut h = blake3::Hasher::new();
    for f in items { h.update(f.n.as_bytes()); h.update(&[0]); h.update(&f.s.to_le_bytes()); h.update(&f.m.to_le_bytes()); }
    h.finalize().to_hex()[..20].to_string()
}
const TMP: &str = ".isle-";
impl In {
    pub fn new(id: String, peer: String, items: Vec<Item>, dir: &Path, busy: &dyn Fn(&Path) -> bool) -> Result<In, String> {
        let map = Map::new(&items)?;
        std::fs::create_dir_all(dir).map_err(|e| format!("cannot use the folder {}: {e}", dir.display()))?;
        // The same drop sent twice at once gets two places; sent again after a break it finds its old one.
        let k = key(&items);
        let tmp = (0..).map(|i| dir.join(if i == 0 { format!("{TMP}{k}") } else { format!("{TMP}{k}-{i}") })).find(|p| !busy(p)).unwrap();
        let have = std::fs::read(tmp.join("note")).ok().and_then(|b| serde_json::from_slice::<Note>(&b).ok())
            .filter(|n| n.flushed || n.boot == sysinfo::System::boot_time()).map(|n| Have::parse(&n.have)).filter(|h| h.0.len() == map.count.div_ceil(8) as usize)
            .unwrap_or_else(|| Have::none(map.count));
        std::fs::create_dir_all(tmp.join("files")).map_err(|e| format!("cannot write to {}: {e}", dir.display()))?;
        #[cfg(windows)]
        let _ = std::process::Command::new("attrib").arg("+h").arg(&tmp).status();
        // Two different names can become the same one once cleaned; the later gets a number.
        let mut used = std::collections::HashSet::new();
        let paths: Vec<PathBuf> = items.iter().map(|f| {
            let p = clean_path(&f.n);
            let p = if p.as_os_str().is_empty() { PathBuf::from("file") } else { p };
            let name = p.file_name().unwrap_or_default().to_string_lossy().to_string();
            (1..).map(|i| if i == 1 { p.clone() } else { let (s, e) = split(&name); p.with_file_name(format!("{s} ({i}){e}")) }).find(|p| used.insert(p.to_string_lossy().to_lowercase())).unwrap()
        }).collect();
        let mut have = have;
        let mut file_left = Vec::with_capacity(items.len());
        let mut left = 0usize;
        let mut got = 0u64;
        for f in 0..items.len() {
            let r = map.pieces(f);
            let missing = r.clone().filter(|&i| !have.has(i)).count() as u32;
            // A half-finished file must still be there to be carried on.
            let missing = if missing > 0 && missing < r.len() as u32 && std::fs::metadata(tmp.join("files").join(&paths[f])).map(|m| m.len()).unwrap_or(0) != items[f].s {
                for i in r.clone() { have.0[i as usize / 8] &= !(1 << (i % 8)); }
                r.len() as u32
            } else { missing };
            got += r.filter(|&i| have.has(i)).filter_map(|i| map.at(i)).map(|x| x.2 as u64).sum::<u64>();
            left += missing as usize;
            file_left.push(AtomicU32::new(missing));
        }
        Ok(In { id, peer, map, items, dir: dir.into(), tmp, paths, have: Mutex::new(have), open: Default::default(), file_left, left: AtomicUsize::new(left), got: Arc::new(AtomicU64::new(got)), stop: Default::default(), finishing: Mutex::new(false), placed: Default::default() })
    }
    pub fn place(&self) -> &Path { &self.tmp }
    pub fn have(&self) -> Have { self.have.lock().unwrap().clone() }
    pub fn done(&self) -> bool { self.left.load(Ordering::Acquire) == 0 }

    fn handle(&self, f: usize) -> Result<Arc<std::fs::File>, String> {
        let mut o = self.open.lock().unwrap();
        if let Some(h) = o.get(&f) { return Ok(h.clone()); }
        let p = self.tmp.join("files").join(&self.paths[f]);
        let make = || -> std::io::Result<std::fs::File> {
            if let Some(d) = p.parent() { std::fs::create_dir_all(d)?; }
            let h = std::fs::OpenOptions::new().read(true).write(true).create(true).truncate(false).open(&p)?;
            if h.metadata()?.len() != self.items[f].s { h.set_len(self.items[f].s)?; }
            Ok(h)
        };
        let h = Arc::new(make().map_err(|e| format!("cannot write {}: {e}", self.items[f].n))?);
        o.insert(f, h.clone());
        Ok(h)
    }
    /// Puts a piece where it belongs. True when it was new. A piece that comes twice changes nothing.
    pub fn write(&self, piece: u32, data: &[u8]) -> Result<bool, String> {
        let (f, off, len) = self.map.at(piece).ok_or("no such piece")?;
        if data.len() != len { return Err("a piece had the wrong size".into()); }
        if self.stop.load(Ordering::Relaxed) { return Err("stopped".into()); }
        if self.have.lock().unwrap().has(piece) { return Ok(false); }
        let h = self.handle(f)?;
        if len > 0 { write_all_at(&h, data, off).map_err(|e| format!("cannot write {}: {e}", self.items[f].n))?; }
        { let mut m = self.have.lock().unwrap(); if m.has(piece) { return Ok(false); } m.set(piece); }
        if self.file_left[f].fetch_sub(1, Ordering::AcqRel) == 1 {
            self.open.lock().unwrap().remove(&f);
            if self.items[f].m > 0 { let _ = h.set_modified(std::time::UNIX_EPOCH + std::time::Duration::from_secs(self.items[f].m)); }
        }
        self.left.fetch_sub(1, Ordering::AcqRel);
        Ok(true)
    }
    /// Remembers what arrived. `flush` first makes sure it is really on the disk.
    pub fn save(&self, flush: bool) {
        if *self.finishing.lock().unwrap() { return; }
        let have = self.have().hex();
        let flushed = flush && { let open: Vec<_> = self.open.lock().unwrap().values().cloned().collect(); open.iter().all(|f| f.sync_data().is_ok()) };
        if let Ok(b) = serde_json::to_vec(&Note { boot: sysinfo::System::boot_time(), flushed, have }) {
            let p = self.tmp.join("note.new");
            if std::fs::write(&p, b).is_ok() { let _ = std::fs::rename(&p, self.tmp.join("note")); }
        }
    }
    /// Everything is here: move it out of the hidden folder under names nobody uses yet. Runs once.
    pub fn finish(&self) -> Result<bool, String> {
        let mut once = self.finishing.lock().unwrap();
        if *once || !self.done() { return Ok(false); }
        self.open.lock().unwrap().clear();
        let from = self.tmp.join("files");
        let mut seen = std::collections::HashSet::new();
        let mut placed = vec![];
        for p in &self.paths {
            let Some(top) = p.components().next().map(|c| c.as_os_str().to_string_lossy().to_string()) else { continue };
            if !seen.insert(top.clone()) { continue; }
            let to = free(&self.dir, &top);
            std::fs::rename(from.join(&top), &to).map_err(|e| format!("cannot put {top} in {}: {e}", self.dir.display()))?;
            placed.push(to.to_string_lossy().to_string());
        }
        *once = true;
        *self.placed.lock().unwrap() = placed;
        let _ = std::fs::remove_dir_all(&self.tmp);
        Ok(true)
    }
    /// The user stopped it: nothing half-finished stays behind.
    pub fn discard(&self) { self.stop.store(true, Ordering::Relaxed); let mut once = self.finishing.lock().unwrap(); if !*once { *once = true; self.open.lock().unwrap().clear(); let _ = std::fs::remove_dir_all(&self.tmp); } }
}
/// Half-received drops nobody came back for in a week.
pub fn sweep(dir: &Path) {
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let ours = e.file_name().to_string_lossy().starts_with(TMP) && e.path().join("files").is_dir();
        let old = |p: PathBuf| std::fs::metadata(p).and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).is_some_and(|a| a.as_secs() > 7 * 86_400);
        if ours && old(e.path()) && (old(e.path().join("note")) || !e.path().join("note").exists()) { let _ = std::fs::remove_dir_all(e.path()); }
    }
}
/// Room left on the disk that holds `dir`, when the system says.
pub fn room(dir: &Path) -> Option<u64> {
    let dir = dir.ancestors().find_map(|p| p.canonicalize().ok())?;
    let disks = sysinfo::Disks::new_with_refreshed_list();
    disks.iter().filter(|d| dir.starts_with(d.mount_point())).max_by_key(|d| d.mount_point().as_os_str().len()).map(|d| d.available_space())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn it(n: &str, s: u64) -> Item { Item { n: n.into(), s, m: 0 } }
    fn dir(n: &str) -> PathBuf { let d = std::env::temp_dir().join(format!("isle-batch-{n}-{}", std::process::id())); let _ = std::fs::remove_dir_all(&d); std::fs::create_dir_all(&d).unwrap(); d }

    #[test]
    fn pieces_cover_every_byte_once() {
        let m = Map::new(&[it("a", 0), it("b", PIECE), it("c", PIECE * 2 + 5), it("d", 1)]).unwrap();
        assert_eq!((m.count, m.total), (6, PIECE * 3 + 6));
        assert_eq!([0, 1, 2, 4, 5].map(|i| m.at(i).unwrap()), [(0, 0, 0), (1, 0, PIECE as usize), (2, 0, PIECE as usize), (2, PIECE * 2, 5), (3, 0, 1)]);
        assert!(m.at(6).is_none());
        assert!(Map::new(&[]).is_err() && Map::new(&[it("a", u64::MAX), it("b", 2)]).is_err());
    }
    #[test]
    fn no_name_leaves_the_folder_or_breaks_a_system() {
        assert_eq!(clean_path("../../etc/passwd"), PathBuf::from("etc/passwd"));
        assert_eq!(clean_path("/a/./b"), PathBuf::from("a/b"));
        assert_eq!(clean_path("a\\..\\b"), PathBuf::from("a_.._b"));
        for (a, b) in [("..", "file"), ("", "file"), (".ssh", "ssh"), ("CON", "CON_"), ("com1.txt", "com1_.txt"), ("a:b?.txt", "a_b_.txt"), ("name. ", "name"), ("Ünï 日本.png", "Ünï 日本.png")] { assert_eq!(clean(a), b, "{a}"); }
        let long = clean(&format!("{}.jpeg", "é".repeat(300))); assert!(long.len() <= 200 && long.ends_with(".jpeg"));
    }
    #[test]
    fn a_broken_transfer_goes_on_and_ends_up_whole() {
        let d = dir("resume"); let from = d.join("from"); std::fs::create_dir_all(from.join("trip/day 1")).unwrap();
        let big: Vec<u8> = (0..PIECE * 2 + 77).map(|i| (i * 31 >> 3) as u8).collect();
        std::fs::write(from.join("trip/day 1/a.bin"), &big).unwrap(); std::fs::write(from.join("trip/empty"), b"").unwrap(); std::fs::write(from.join("note.txt"), b"hi").unwrap();
        let out = Out::new("x".into(), "p".into(), &[from.join("trip").to_string_lossy().into(), from.join("note.txt").to_string_lossy().into()]).unwrap();
        let to = d.join("to");
        let recv = || In::new("x".into(), "p".into(), out.items.clone(), &to, &|_| false).unwrap();
        let (mut r, mut buf) = (Reader::default(), vec![]);
        let a = recv(); out.begin(&a.have());
        for _ in 0..2 { let p = out.take(false).unwrap(); r.read(&out, p, 0, &mut buf).unwrap(); assert!(a.write(p, &buf).unwrap()); assert!(!a.write(p, &buf).unwrap()); }
        a.save(true); drop(a);
        let b = recv(); out.begin(&b.have());
        assert_eq!(out.left.load(Ordering::Relaxed), out.map.count as usize - 2);
        assert_eq!(out.sent.load(Ordering::Relaxed), b.got.load(Ordering::Relaxed));
        assert!(!b.finish().unwrap());
        while let Some(p) = out.take(false) { r.read(&out, p, 0, &mut buf).unwrap(); b.write(p, &buf).unwrap(); }
        std::fs::write(to.join("note.txt"), b"mine").unwrap();
        assert!(b.finish().unwrap() && !b.finish().unwrap());
        assert_eq!(std::fs::read(to.join("trip/day 1/a.bin")).unwrap(), big);
        assert_eq!((std::fs::read(to.join("trip/empty")).unwrap().len(), std::fs::read(to.join("note.txt")).unwrap(), std::fs::read(to.join("note (2).txt")).unwrap()), (0, b"mine".to_vec(), b"hi".to_vec()));
        assert!(!b.place().exists());
        let _ = std::fs::remove_dir_all(d);
    }
    #[test]
    fn a_lost_connection_loses_no_piece() {
        let d = dir("lost"); std::fs::write(d.join("a"), vec![1u8; PIECE as usize * 3]).unwrap();
        let o = Out::new("x".into(), "p".into(), &[d.join("a").to_string_lossy().into()]).unwrap(); o.begin(&Have::none(3));
        assert_eq!([o.take(false), o.take(false), o.take(false), o.take(false)], [Some(0), Some(1), Some(2), None]);
        assert!(o.landed(1) && !o.landed(1)); o.give_back([0, 1]);
        assert_eq!((o.take(false), o.take(false)), (Some(0), None));
        let mut again = [o.take(true).unwrap(), o.take(true).unwrap()]; again.sort(); assert_eq!((again, o.take(true)), ([0, 2], None));
        assert!(o.landed(0) && o.landed(2)); assert_eq!(o.left.load(Ordering::Relaxed), 0);
        let _ = std::fs::remove_dir_all(d);
    }
    #[test]
    fn a_file_that_changes_is_not_sent_as_if_it_had_not() {
        let d = dir("change"); std::fs::write(d.join("a"), b"12345").unwrap();
        let out = Out::new("x".into(), "p".into(), &[d.join("a").to_string_lossy().into()]).unwrap();
        std::fs::write(d.join("a"), b"123").unwrap();
        assert!(Reader::default().read(&out, 0, 0, &mut vec![]).unwrap_err().contains("changed"));
        let _ = std::fs::remove_dir_all(d);
    }
    #[test]
    fn a_stopped_one_leaves_nothing() {
        let d = dir("stop"); let i = In::new("x".into(), "p".into(), vec![it("a", 3)], &d, &|_| false).unwrap();
        i.discard(); assert!(i.write(0, b"abc").is_err() && !i.place().exists());
        i.save(false); assert!(!i.place().exists());
        let _ = std::fs::remove_dir_all(d);
    }
    #[test]
    fn a_title_says_what_was_dropped() {
        assert_eq!(title(&[it("a.txt", 1)]), "a.txt");
        assert_eq!(title(&[it("trip/a", 1), it("trip/b", 1)]), "trip");
        assert_eq!(title(&[it("a", 1), it("b", 1), it("c", 1)]), "a and 2 more");
    }
}
