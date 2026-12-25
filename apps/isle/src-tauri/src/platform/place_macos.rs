//! The screens this Mac has and whether an app fills one (place_macos.swift).
use super::super::Screen;
use std::ffi::{c_char, c_void, CStr};

unsafe extern "C" {
    fn isle_screens() -> *mut c_char;
    fn isle_covered(x: f64, y: f64, w: f64, h: f64) -> bool;
    fn free(p: *mut c_void);
}

/// Every screen. The names are only right on the main thread.
pub fn screens() -> Vec<Screen> {
    let t = unsafe { isle_screens() };
    if t.is_null() { return vec![]; }
    let list = serde_json::from_slice(unsafe { CStr::from_ptr(t) }.to_bytes()).unwrap_or_default();
    unsafe { free(t.cast()) };
    list
}

/// `screen`: left, top, width and height in points.
pub fn covered(screen: [f64; 4]) -> bool { let [x, y, w, h] = screen; unsafe { isle_covered(x, y, w, h) } }
