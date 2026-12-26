//! Several helpers can work at once. Each one has a seat: a window of its own, its own memory of what it saw there, and
//! its own pointer. Seat 0 is Isle itself, working in whatever app is in front. A command says which seat it is for, and
//! everything it calls on its thread belongs to that seat.
use std::cell::Cell;
use std::collections::BTreeMap;
use std::sync::{Arc, Mutex, MutexGuard};

thread_local! {
    static NOW: Cell<u32> = const { Cell::new(0) };
    static HOLDS: Cell<bool> = const { Cell::new(false) };
}
pub fn now() -> u32 { NOW.with(Cell::get) }

/// Runs `f` for one seat. The thread goes back to what it was, also after a panic: threads are used again.
pub fn with<T>(seat: u32, f: impl FnOnce() -> T) -> T {
    struct Back(u32);
    impl Drop for Back { fn drop(&mut self) { NOW.with(|n| n.set(self.0)); } }
    let _back = Back(NOW.with(|n| n.replace(seat)));
    f()
}

/// One value for every seat.
pub struct Each<T>(Mutex<BTreeMap<u32, Arc<Mutex<T>>>>);
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
impl<T: Default> Each<T> {
    pub const fn new() -> Self { Each(Mutex::new(BTreeMap::new())) }
    pub fn mine(&self) -> Arc<Mutex<T>> { self.0.lock().unwrap_or_else(|e| e.into_inner()).entry(now()).or_default().clone() }
    pub fn forget(&self) { self.0.lock().unwrap_or_else(|e| e.into_inner()).remove(&now()); }
}

/// There is one keyboard, one mouse and one app in front. Whoever needs them holds this meanwhile; asking for it again on
/// the same thread is fine.
static FLOOR: Mutex<()> = Mutex::new(());
pub struct Floor(Option<MutexGuard<'static, ()>>);
impl Drop for Floor { fn drop(&mut self) { if self.0.is_some() { HOLDS.with(|h| h.set(false)); } } }
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn floor() -> Floor {
    if HOLDS.with(Cell::get) { return Floor(None); }
    let g = FLOOR.lock().unwrap_or_else(|e| e.into_inner());
    HOLDS.with(|h| h.set(true));
    Floor(Some(g))
}

/// Where the window of helper `slot` of `of` goes in the free part of a display: side by side, so all of them can be seen.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn tile(slot: usize, of: usize, (x, y, w, h): (f64, f64, f64, f64)) -> (f64, f64, f64, f64) {
    const GAP: f64 = 8.0;
    let of = of.max(1);
    let cols = match of { 1 => 1, 2 => 2, 3 if w >= 1700.0 => 3, _ => 2 };
    let rows = of.div_ceil(cols);
    let (c, r) = (slot.min(of - 1) % cols, slot.min(of - 1) / cols);
    // The last one alone in its row takes all of it.
    let wide = if of % cols == 1 && slot.min(of - 1) == of - 1 && cols > 1 { cols } else { 1 } as f64;
    let (cw, ch) = ((w - GAP * (cols as f64 + 1.0)) / cols as f64, (h - GAP * (rows as f64 + 1.0)) / rows as f64);
    ((x + GAP + c as f64 * (cw + GAP)).round(), (y + GAP + r as f64 * (ch + GAP)).round(), (cw * wide + GAP * (wide - 1.0)).round(), ch.round())
}

/// Half of the free part of a display, all of it, or the middle.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn part(which: &str, (x, y, w, h): (f64, f64, f64, f64)) -> Option<(f64, f64, f64, f64)> {
    let (a, b) = ((w / 2.0).round(), (h / 2.0).round());
    Some(match which {
        "left" => (x, y, a, h), "right" => (x + a, y, w - a, h), "top" => (x, y, w, b), "bottom" => (x, y + b, w, h - b), "max" => (x, y, w, h),
        "center" => { let (cw, ch) = ((w * 0.68).round(), (h * 0.82).round()); (x + ((w - cw) / 2.0).round(), y + ((h - ch) / 2.0).round(), cw, ch) }
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    #[test]
    fn halves_fill_the_display_together() {
        let f = (10.0, 30.0, 1501.0, 901.0);
        let (l, r) = (part("left", f).unwrap(), part("right", f).unwrap());
        assert_eq!((l.0, r.0 + r.2, l.0 + l.2), (10.0, 1511.0, r.0));
        assert_eq!(part("max", f), Some(f));
        let c = part("center", f).unwrap();
        assert!(c.0 > 10.0 && c.0 + c.2 < 1511.0 && part("sideways", f).is_none());
    }
    use super::*;
    #[test]
    fn every_seat_has_its_own_and_the_thread_comes_back() {
        static N: Each<u32> = Each::new();
        with(2, || { *N.mine().lock().unwrap() = 7; with(3, || assert_eq!(*N.mine().lock().unwrap(), 0)); assert_eq!(now(), 2); });
        assert_eq!((now(), *N.mine().lock().unwrap()), (0, 0));
        with(2, || { assert_eq!(*N.mine().lock().unwrap(), 7); N.forget(); assert_eq!(*N.mine().lock().unwrap(), 0); });
        let _ = std::panic::catch_unwind(|| with(5, || panic!("on purpose")));
        assert_eq!(now(), 0);
    }
    #[test]
    fn the_floor_is_held_by_one_thread_which_may_ask_twice() {
        let a = floor(); { let _b = floor(); }
        let t = std::thread::spawn(|| { let _c = floor(); std::time::Instant::now() });
        std::thread::sleep(std::time::Duration::from_millis(60));
        let free = std::time::Instant::now(); drop(a);
        assert!(t.join().unwrap() >= free);
    }
    #[test]
    fn tiles_fill_the_screen_and_never_overlap() {
        for w in [1400.0, 2200.0] { for of in 1..=4 {
            let all: Vec<_> = (0..of).map(|i| tile(i, of, (0.0, 38.0, w, 900.0))).collect();
            for (i, a) in all.iter().enumerate() {
                assert!(a.0 >= 0.0 && a.1 >= 38.0 && a.0 + a.2 <= w && a.1 + a.3 <= 938.0 && a.2 > 400.0, "{of} {a:?}");
                for b in &all[i + 1..] { assert!(a.0 + a.2 <= b.0 || b.0 + b.2 <= a.0 || a.1 + a.3 <= b.1 || b.1 + b.3 <= a.1, "{of} {a:?} {b:?}"); }
            }
        } }
    }
}
