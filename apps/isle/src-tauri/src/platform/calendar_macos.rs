//! Today's and tomorrow's events from the calendars this Mac has (EventKit, in calendar_macos.swift).
use super::super::CalEvent;
use tauri::AppHandle;

/// Call once, on the main thread.
pub fn start(_app: &AppHandle) {}

/// `ask`: may show the system's permission question. None: not allowed.
pub fn calendar(_ask: bool) -> Option<Vec<CalEvent>> { None }
