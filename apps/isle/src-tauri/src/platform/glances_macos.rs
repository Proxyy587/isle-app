//! Volume, brightness, power and audio devices as they change, told to the page as `isle://system`.
use tauri::AppHandle;

/// Call once, on the main thread.
pub fn start(_app: &AppHandle) {}
