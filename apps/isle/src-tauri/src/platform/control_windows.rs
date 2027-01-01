//! Doing things in other apps on Windows: open, type, press, read.
//! UNVERIFIED: type checked only, never run on a Windows PC yet.
use super::voice_types::*;
use crate::hand;
use pure::{Key, best, same_app};
use std::sync::atomic::{AtomicU32, AtomicU64, Ordering};
use std::sync::{Mutex, Once};
use std::time::{Duration, Instant};
use windows::core::{w, BOOL, HSTRING, PCWSTR, PWSTR};
use windows::Win32::Foundation::{CloseHandle, HANDLE, HWND, LPARAM, POINT, RECT, WPARAM};
use windows::Win32::System::Com::{CoCreateInstance, CoIncrementMTAUsage, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE};
use windows::Win32::System::Threading::{GetCurrentProcess, GetCurrentProcessId, OpenProcess, OpenProcessToken, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION};
use windows::Win32::UI::Accessibility::*;
use windows::Win32::UI::Input::KeyboardAndMouse::*;
use windows::Win32::UI::WindowsAndMessaging::*;

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> { m.lock().unwrap_or_else(|e| e.into_inner()) }

// ---- Windows on the screen ----
#[derive(Clone)]
struct Win { h: isize, pid: u32, title: String }
impl Win { fn hwnd(&self) -> HWND { HWND(self.h as *mut _) } }

fn text_of(get: impl Fn(&mut [u16]) -> i32) -> String {
    let mut buf = [0u16; 512];
    let n = get(&mut buf).max(0) as usize;
    String::from_utf16_lossy(&buf[..n.min(buf.len())])
}

fn pid_of(h: HWND) -> u32 { let mut pid = 0; unsafe { GetWindowThreadProcessId(h, Some(&mut pid)); } pid }

/// A window a person would call "an app": visible, titled, not a tool window, not the desktop or taskbar, not Isle.
fn as_app_window(h: HWND) -> Option<Win> {
    use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
    unsafe {
        if h.is_invalid() || !IsWindowVisible(h).as_bool() { return None; }
        let pid = pid_of(h);
        if pid == 0 || pid == GetCurrentProcessId() { return None; }
        if GetWindowLongW(h, GWL_EXSTYLE) as u32 & WS_EX_TOOLWINDOW.0 != 0 { return None; }
        // Suspended Store apps keep an invisible ("cloaked") window around.
        let mut cloaked = 0u32;
        if DwmGetWindowAttribute(h, DWMWA_CLOAKED, &mut cloaked as *mut u32 as *mut _, 4).is_ok() && cloaked != 0 { return None; }
        let class = text_of(|b| GetClassNameW(h, b));
        if matches!(class.as_str(), "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd") { return None; }
        let title = text_of(|b| GetWindowTextW(h, b));
        (!title.trim().is_empty()).then_some(Win { h: h.0 as isize, pid, title })
    }
}

/// Every app window, front to back.
fn windows() -> Vec<Win> {
    unsafe extern "system" fn each(h: HWND, out: LPARAM) -> BOOL {
        if let Some(w) = as_app_window(h) { (*(out.0 as *mut Vec<Win>)).push(w); }
        true.into()
    }
    let mut out: Vec<Win> = Vec::new();
    let _ = unsafe { EnumWindows(Some(each), LPARAM(&mut out as *mut _ as isize)) };
    out
}

/// The app the person is working in. When Isle itself has the focus, that is the first app window behind it.
fn front() -> Option<Win> {
    let fg = unsafe { GetForegroundWindow() };
    if !fg.is_invalid() && pid_of(fg) != unsafe { GetCurrentProcessId() } { return as_app_window(fg); }
    windows().into_iter().find(|w| !unsafe { IsIconic(w.hwnd()) }.as_bool())
}

fn exe_of(pid: u32) -> Option<String> {
    unsafe {
        let p = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 1024];
        let mut n = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(p, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut n).is_ok();
        let _ = CloseHandle(p);
        ok.then(|| String::from_utf16_lossy(&buf[..n as usize]))
    }
}

/// The name written inside a program file: "chrome.exe" says "Google Chrome".
fn description_of(exe: &str) -> Option<String> {
    use windows::Win32::Storage::FileSystem::{GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW};
    let path = HSTRING::from(exe);
    unsafe {
        let size = GetFileVersionInfoSizeW(&path, None);
        if size == 0 || size > 4 << 20 { return None; }
        let mut data = vec![0u8; size as usize];
        GetFileVersionInfoW(&path, None, size, data.as_mut_ptr() as *mut _).ok()?;
        let query = |what: &str| {
            let (mut p, mut n) = (std::ptr::null_mut(), 0u32);
            (VerQueryValueW(data.as_ptr() as *const _, &HSTRING::from(what), &mut p, &mut n).as_bool() && !p.is_null() && n > 0).then_some((p as *const u16, n as usize))
        };
        let (tr, n) = query("\\VarFileInfo\\Translation")?; // n is in bytes here
        if n < 4 { return None; }
        let (lang, page) = (tr.read_unaligned(), tr.add(1).read_unaligned());
        let (s, n) = query(&format!("\\StringFileInfo\\{lang:04x}{page:04x}\\FileDescription"))?; // and in characters here
        let name = String::from_utf16_lossy(std::slice::from_raw_parts(s, n)).trim_end_matches('\0').trim().to_string();
        (!name.is_empty() && name.chars().count() <= 48).then_some(name)
    }
}

fn app_of(w: &Win) -> String {
    let exe = exe_of(w.pid).unwrap_or_default();
    let file = exe.rsplit('\\').next().unwrap_or("").to_lowercase();
    match file.as_str() {
        // Store apps live inside this frame; only the title knows which one it is ("Inbox - Mail").
        "" | "applicationframehost.exe" => w.title.rsplit(" - ").next().unwrap_or(&w.title).trim().to_string(),
        "explorer.exe" => "File Explorer".into(),
        _ => description_of(&exe).unwrap_or_else(|| {
            let stem = file.trim_end_matches(".exe");
            let mut c = stem.chars();
            c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default()
        }),
    }
}

pub fn front_app() -> Option<String> { front().map(|w| app_of(&w)).filter(|n| !n.is_empty()) }

/// Bring a window to the front. Windows only lets the program that made the last input do this, so an empty mouse event
/// (no movement, no button) comes first.
fn raise(w: &Win) -> bool {
    unsafe {
        if IsIconic(w.hwnd()).as_bool() { let _ = ShowWindow(w.hwnd(), SW_RESTORE); }
        own_the_input();
        let _ = SetForegroundWindow(w.hwnd());
        for _ in 0..12 {
            if GetForegroundWindow() == w.hwnd() { return true; }
            std::thread::sleep(Duration::from_millis(12));
        }
    }
    false
}
fn own_the_input() {
    let nothing = INPUT { r#type: INPUT_MOUSE, Anonymous: INPUT_0 { mi: MOUSEINPUT::default() } };
    unsafe { SendInput(&[nothing], std::mem::size_of::<INPUT>() as i32) };
}

// ---- Apps in the Start menu ----
/// (name, what the shell opens). Read again after five minutes, or at once when a name is not found.
static APPS: Mutex<Option<(Instant, Vec<(String, String)>)>> = Mutex::new(None);

/// The shell's own objects want a single-threaded apartment, which a pooled thread may not have: use a short-lived thread.
fn on_shell_thread<T: Send>(f: impl FnOnce() -> T + Send) -> Option<T> {
    std::thread::scope(|s| s.spawn(|| unsafe {
        let ready = CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE).is_ok();
        let out = f();
        if ready { CoUninitialize(); }
        out
    }).join().ok())
}

/// "All apps": every Start menu entry, Store apps included, under the names the person sees.
fn shell_apps() -> windows::core::Result<Vec<(String, String)>> {
    use windows::Win32::UI::Shell::{BHID_EnumItems, FOLDERID_AppsFolder, IEnumShellItems, IShellItem, SHGetKnownFolderItem, KF_FLAG_DEFAULT, SIGDN, SIGDN_NORMALDISPLAY, SIGDN_PARENTRELATIVEPARSING};
    unsafe fn name(i: &IShellItem, kind: SIGDN) -> Option<String> {
        let p = i.GetDisplayName(kind).ok()?;
        let s = p.to_string().ok();
        CoTaskMemFree(Some(p.0 as *const _));
        s
    }
    let mut out = Vec::new();
    unsafe {
        let folder: IShellItem = SHGetKnownFolderItem(&FOLDERID_AppsFolder, KF_FLAG_DEFAULT, None)?;
        let all: IEnumShellItems = folder.BindToHandler(None, &BHID_EnumItems)?;
        while out.len() < 4000 {
            let (mut item, mut got) = ([None], 0u32);
            if all.Next(&mut item, Some(&mut got)).is_err() || got == 0 { break; }
            let Some(i) = item[0].take() else { break };
            if let (Some(n), Some(id)) = (name(&i, SIGDN_NORMALDISPLAY), name(&i, SIGDN_PARENTRELATIVEPARSING)) {
                if pure::is_app(&n, &id) { out.push((n, format!("shell:AppsFolder\\{id}"))); }
            }
        }
    }
    Ok(out)
}

/// Shortcuts in the two Start menu folders (this person's and everyone's), for anything the shell's list leaves out.
fn shortcuts(dir: &std::path::Path, depth: u8, out: &mut Vec<(String, String)>) {
    for e in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        let p = e.path();
        if e.file_type().is_ok_and(|t| t.is_dir()) {
            if depth > 0 { shortcuts(&p, depth - 1, out); }
        } else if p.extension().is_some_and(|x| x.eq_ignore_ascii_case("lnk") || x.eq_ignore_ascii_case("appref-ms")) {
            let name = p.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
            if pure::is_app(&name, "") { out.push((name, p.to_string_lossy().to_string())); }
        }
    }
}

fn read_apps() -> Vec<(String, String)> {
    let mut all = on_shell_thread(|| shell_apps().unwrap_or_default()).unwrap_or_default();
    for var in ["APPDATA", "ProgramData"] {
        if let Some(d) = std::env::var_os(var) { shortcuts(&std::path::Path::new(&d).join("Microsoft\\Windows\\Start Menu\\Programs"), 4, &mut all); }
    }
    let mut seen = std::collections::HashSet::new();
    all.retain(|(n, _)| seen.insert(n.to_lowercase()));
    all.sort_by_cached_key(|(n, _)| n.to_lowercase());
    all
}

fn app_list(oldest: Duration) -> Vec<(String, String)> {
    let mut c = lock(&APPS);
    match &*c {
        Some((at, list)) if at.elapsed() < oldest => list.clone(),
        _ => { let list = read_apps(); *c = Some((Instant::now(), list.clone())); list }
    }
}

pub fn apps() -> Vec<String> { app_list(Duration::from_secs(300)).into_iter().map(|(n, _)| n).collect() }

/// Opens (or brings forward) the app that best matches a spoken name; returns its real name.
pub fn open_app(name: &str) -> Result<String, String> {
    let find = |list: &[(String, String)]| best(name, list.iter().map(|(n, _)| n.as_str())).map(|i| list[i].clone());
    let found = find(&app_list(Duration::from_secs(300))).or_else(|| find(&app_list(Duration::from_secs(5))));
    let open: Vec<(Win, String)> = windows().into_iter().map(|w| { let a = app_of(&w); (w, a) }).collect();
    let Some((real, target)) = found else {
        // Not in the Start menu, but perhaps already running (a portable app).
        let i = best(name, open.iter().map(|(_, a)| a.as_str())).ok_or_else(|| format!("No app called {} was found", name.trim()))?;
        return if raise(&open[i].0) { Ok(open[i].1.clone()) } else { Err(format!("{} could not be brought forward", open[i].1)) };
    };
    if let Some((w, _)) = open.iter().find(|(_, a)| same_app(a, &real)) {
        if raise(w) { return Ok(real); }
    }
    shell_open(&target).map(|_| real.clone()).map_err(|_| format!("Windows could not open {real}"))
}

/// Asks its windows to close, as the X button does, so the app can still offer to save. Nothing is ever forced.
pub fn quit_app(name: &str) -> Result<String, String> {
    let open: Vec<(Win, String)> = windows().into_iter().map(|w| { let a = app_of(&w); (w, a) }).collect();
    let i = best(name, open.iter().map(|(_, a)| a.as_str())).ok_or_else(|| format!("{} is not open", name.trim()))?;
    let real = open[i].1.clone();
    let mut asked = false;
    for (w, _) in open.iter().filter(|(_, a)| *a == real) {
        asked |= unsafe { PostMessageW(Some(w.hwnd()), WM_CLOSE, WPARAM(0), LPARAM(0)) }.is_ok();
    }
    if asked { Ok(real) } else { Err(format!("Windows does not let Isle close {real}")) }
}

/// Open anything the shell understands. No command line is involved, so nothing in `target` can run as a command.
fn shell_open(target: &str) -> Result<(), String> {
    use windows::Win32::UI::Shell::{ShellExecuteExW, SEE_MASK_FLAG_NO_UI, SEE_MASK_NOASYNC, SHELLEXECUTEINFOW};
    let target = HSTRING::from(target);
    own_the_input();
    on_shell_thread(move || unsafe {
        let _ = AllowSetForegroundWindow(u32::MAX); // ASFW_ANY: let the opened app come to the front
        // NOASYNC: this thread ends right after, so the shell must finish its work before returning.
        let mut info = SHELLEXECUTEINFOW { cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32, fMask: SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI, lpVerb: w!("open"), lpFile: PCWSTR(target.as_ptr()), nShow: SW_SHOWNORMAL.0, ..Default::default() };
        ShellExecuteExW(&mut info).map_err(|e| e.message())
    }).unwrap_or_else(|| Err("Windows could not open it".into()))
}

/// `url` is already checked by the caller.
pub fn open_url(url: &str) -> Result<(), String> { shell_open(url).map_err(|_| "Windows could not open that address".into()) }

// ---- Keys, text and scrolling ----
fn elevated(process: HANDLE) -> Option<bool> {
    use windows::Win32::Security::{GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY};
    unsafe {
        let mut token = HANDLE::default();
        OpenProcessToken(process, TOKEN_QUERY, &mut token).ok()?;
        let (mut e, mut n) = (TOKEN_ELEVATION::default(), 0u32);
        let ok = GetTokenInformation(token, TokenElevation, Some(&mut e as *mut _ as *mut _), std::mem::size_of::<TOKEN_ELEVATION>() as u32, &mut n).is_ok();
        let _ = CloseHandle(token);
        ok.then_some(e.TokenIsElevated != 0)
    }
}

/// Windows silently drops keys sent to a program that runs as administrator. Say so instead of claiming it worked.
fn reachable(w: &Win) -> Result<(), String> {
    let no = || Err(format!("{} runs as administrator, so Windows does not let Isle control it", app_of(w)));
    unsafe {
        if elevated(GetCurrentProcess()) == Some(true) { return Ok(()); }
        let Ok(p) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, w.pid) else { return no() };
        let e = elevated(p);
        let _ = CloseHandle(p);
        if e == Some(false) { Ok(()) } else { no() }
    }
}

/// The window that will get the keys, really in front. Isle never types into itself.
fn target() -> Result<Win, String> {
    let w = front().ok_or("No app is in front")?;
    reachable(&w)?;
    if unsafe { GetForegroundWindow() } != w.hwnd() && !raise(&w) { return Err(format!("{} could not be brought forward", app_of(&w))); }
    Ok(w)
}

fn key(vk: u16, up: bool) -> INPUT {
    // Arrows, the block above them and the Windows keys carry the "extended" mark; without it some apps see the number pad.
    let extended = matches!(vk, 0x21..=0x28 | 0x2C..=0x2E | 0x5B..=0x5D | 0xAD..=0xB3);
    let mut flags = KEYBD_EVENT_FLAGS(0);
    if extended { flags |= KEYEVENTF_EXTENDEDKEY; }
    if up { flags |= KEYEVENTF_KEYUP; }
    let scan = unsafe { MapVirtualKeyW(vk as u32, MAPVK_VK_TO_VSC) } as u16;
    INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: VIRTUAL_KEY(vk), wScan: scan, dwFlags: flags, time: 0, dwExtraInfo: 0 } } }
}

fn unicode(unit: u16, up: bool) -> INPUT {
    let flags = if up { KEYEVENTF_UNICODE | KEYEVENTF_KEYUP } else { KEYEVENTF_UNICODE };
    INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: VIRTUAL_KEY(0), wScan: unit, dwFlags: flags, time: 0, dwExtraInfo: 0 } } }
}

fn send(inputs: &[INPUT]) -> Result<(), String> {
    let n = unsafe { SendInput(inputs, std::mem::size_of::<INPUT>() as i32) };
    OURS.store(unsafe { windows::Win32::System::SystemInformation::GetTickCount() }, Ordering::Relaxed);
    if n as usize == inputs.len() { Ok(()) } else { Err("Windows blocked the keys".into()) }
}

/// Fingers may still be on the shortcut that started this: let go of those keys first, or they would join in.
fn release_held() {
    let held: Vec<INPUT> = [0xA0u16, 0xA1, 0xA2, 0xA3, 0xA4, 0xA5, 0x5B, 0x5C].into_iter().filter(|k| unsafe { GetAsyncKeyState(*k as i32) } < 0).map(|k| key(k, true)).collect();
    if !held.is_empty() { let _ = send(&held); }
}

/// "cmd+shift+t", "enter", "f5". `cmd` means Control on Windows and Linux.
pub fn keys(combo: &str, times: u32) -> Result<(), String> {
    let unknown = || format!("Isle does not know the key {}", combo.trim());
    let (mut mods, k) = pure::combo(combo).ok_or_else(unknown)?;
    let vk = match k {
        Key::Vk(v) => v,
        Key::Char(c) => {
            // Where this character sits depends on the keyboard layout; the high byte says which modifiers it needs.
            let mut unit = [0u16; 2];
            let r = if c.len_utf16() == 1 { unsafe { VkKeyScanW(c.encode_utf16(&mut unit)[0]) } } else { -1 };
            if r == -1 { return Err(unknown()); }
            for (bit, m) in [(1, 0x10u16), (2, 0x11), (4, 0x12)] { if (r >> 8) & bit != 0 && !mods.contains(&m) { mods.push(m); } }
            (r & 0xFF) as u16
        }
    };
    target()?;
    release_held();
    let mut all: Vec<INPUT> = mods.iter().map(|m| key(*m, false)).collect();
    for _ in 0..times.clamp(1, 200) { all.push(key(vk, false)); all.push(key(vk, true)); }
    all.extend(mods.iter().rev().map(|m| key(*m, true)));
    let sent = send(&all);
    // A half-sent shortcut must not leave Control held down.
    if sent.is_err() { let _ = send(&mods.iter().rev().map(|m| key(*m, true)).collect::<Vec<_>>()); }
    sent
}

/// Types into the app in front without touching the clipboard.
pub fn type_text(text: &str) -> Result<(), String> {
    let w = target()?;
    release_held();
    let text = text.replace("\r\n", "\n");
    let mut all = Vec::with_capacity(text.len() * 2);
    for c in text.chars() {
        match c {
            '\n' | '\r' => { all.push(key(0x0D, false)); all.push(key(0x0D, true)); }
            '\t' => { all.push(key(0x09, false)); all.push(key(0x09, true)); }
            c if c.is_control() => {}
            c => { let mut b = [0u16; 2]; for u in c.encode_utf16(&mut b) { all.push(unicode(*u, false)); all.push(unicode(*u, true)); } }
        }
    }
    // In pieces, so a slow app keeps up and typing stops if the person switches to another window.
    for (i, part) in all.chunks(120).enumerate() {
        if i > 0 {
            std::thread::sleep(Duration::from_millis(4));
            if unsafe { GetForegroundWindow() } != w.hwnd() { return Err("Another window came to the front, so Isle stopped typing".into()); }
        }
        send(part)?;
    }
    Ok(())
}

/// Takes back `text`, which was just typed.
pub fn erase(text: &str) -> Result<bool, String> { keys("backspace", text.chars().count() as u32).map(|_| true) }

/// Positive scrolls down, negative up.
pub fn scroll(lines: i32) -> Result<(), String> {
    if lines == 0 { return Ok(()); }
    let w = front().ok_or("No app is in front")?;
    reachable(&w)?;
    // One wheel notch is 120 and usually moves three lines. Whole notches only: many apps ignore less.
    let notches = (lines.abs() + 2) / 3;
    let delta = -lines.signum() * 120;
    unsafe {
        let mut at = POINT::default();
        let over = GetCursorPos(&mut at).is_ok() && GetAncestor(WindowFromPoint(at), GA_ROOT) == w.hwnd();
        if over {
            let wheel = INPUT { r#type: INPUT_MOUSE, Anonymous: INPUT_0 { mi: MOUSEINPUT { mouseData: delta as u32, dwFlags: MOUSEEVENTF_WHEEL, ..Default::default() } } };
            for _ in 0..notches { send(&[wheel])?; std::thread::sleep(Duration::from_millis(8)); }
            return Ok(());
        }
        // The pointer is elsewhere (often on the island), where the wheel would scroll the wrong thing: hand it to the window.
        let mut r = RECT::default();
        GetWindowRect(w.hwnd(), &mut r).map_err(|e| e.message())?;
        let (x, y) = ((r.left + r.right) / 2, (r.top + r.bottom) / 2);
        let mut info = GUITHREADINFO { cbSize: std::mem::size_of::<GUITHREADINFO>() as u32, ..Default::default() };
        let focus = GetGUIThreadInfo(GetWindowThreadProcessId(w.hwnd(), None), &mut info).is_ok().then_some(info.hwndFocus).filter(|h| !h.is_invalid()).unwrap_or(w.hwnd());
        let (wp, lp) = (WPARAM((((delta as i16 as u16) as u32) << 16) as usize), LPARAM((((y as i16 as u16) as u32) << 16 | (x as i16 as u16) as u32) as i32 as isize));
        for _ in 0..notches { PostMessageW(Some(focus), WM_MOUSEWHEEL, wp, lp).map_err(|_| "Windows blocked scrolling".to_string())?; }
    }
    Ok(())
}

// ---- Reading and pressing, through UI Automation ----
const MAX_ELEMENTS: usize = 180;
const BUDGET: Duration = Duration::from_millis(250);
/// UIA_E_TIMEOUT: the app was slow to answer, often because the press opened a dialog. The press itself did happen.
const UIA_TIMED_OUT: u32 = 0x8013_1505;

struct Seen { el: IUIAutomationElement, kind: i32, name: String }
struct Last { h: isize, at: Instant, auto: IUIAutomation, items: Vec<Seen> }
// These objects live in the multithreaded apartment, which `mta()` keeps alive; any thread in it may use them.
unsafe impl Send for Last {}
static LAST: Mutex<Option<Last>> = Mutex::new(None);

/// Keep the shared COM apartment alive for as long as Isle runs, so elements outlive the pool thread that read them.
fn mta() {
    static ONCE: Once = Once::new();
    ONCE.call_once(|| { let _ = unsafe { CoIncrementMTAUsage() }; });
}

/// A slow or hung app may hold up one call for this long at most.
fn patience(auto: &IUIAutomation, ms: u32) {
    use windows::core::Interface;
    if let Ok(a) = auto.cast::<IUIAutomation2>() { unsafe { let _ = a.SetConnectionTimeout(ms); let _ = a.SetTransactionTimeout(ms); } }
}

unsafe fn pattern<T: windows::core::Interface>(el: &IUIAutomationElement, id: UIA_PATTERN_ID) -> Option<T> { el.GetCurrentPatternAs::<T>(id).ok() }

/// What is written in a field. The caller has made sure it is not a password.
unsafe fn field_text(el: &IUIAutomationElement) -> String {
    // A text pattern hands over just the start of a long document; a value pattern always hands over all of it.
    if let Some(t) = pattern::<IUIAutomationTextPattern>(el, UIA_TextPatternId) {
        if let Ok(s) = t.DocumentRange().and_then(|r| r.GetText(240)) { return pure::tidy(&s.to_string(), 200); }
    }
    pattern::<IUIAutomationValuePattern>(el, UIA_ValuePatternId).and_then(|v| v.CurrentValue().ok()).map(|s| pure::tidy(&s.to_string(), 200)).unwrap_or_default()
}

unsafe fn selected_text(auto: &IUIAutomation, pid: u32) -> Option<String> {
    let el = auto.GetFocusedElement().ok()?;
    if el.CurrentProcessId().ok()? as u32 != pid || el.CurrentIsPassword().ok()?.as_bool() { return None; }
    let ranges = pattern::<IUIAutomationTextPattern>(&el, UIA_TextPatternId)?.GetSelection().ok()?;
    if ranges.Length().ok()? == 0 { return None; }
    Some(ranges.GetElement(0).ok()?.GetText(4000).ok()?.to_string().trim().to_string())
}

/// What the front window shows, from the accessibility tree. Password fields are never read.
pub fn read_screen() -> Result<Screen, String> {
    let w = front().ok_or("No app is in front")?;
    mta();
    let mut screen = Screen { app: app_of(&w), title: w.title.clone(), ..Default::default() };
    let fail = |_: windows::core::Error| format!("{} does not let Isle read its window", screen.app);
    let start = Instant::now();
    let mut items = Vec::new();
    let mut found = Vec::new();
    let selection;
    let view = lock(&VIEW).clone().filter(|v| v.whole || v.h == w.h);
    let auto: IUIAutomation = unsafe { CoCreateInstance(&CUIAutomation8, None, CLSCTX_INPROC_SERVER) }.map_err(fail)?;
    unsafe {
        patience(&auto, 200);
        selection = selected_text(&auto, w.pid).unwrap_or_default();
        // One trip per parent brings back all its children with everything needed to judge them.
        let want = auto.CreateCacheRequest().map_err(fail)?;
        for p in [UIA_NamePropertyId, UIA_ControlTypePropertyId, UIA_IsPasswordPropertyId, UIA_IsOffscreenPropertyId, UIA_IsEnabledPropertyId, UIA_ToggleToggleStatePropertyId, UIA_SelectionItemIsSelectedPropertyId, UIA_ValueIsReadOnlyPropertyId, UIA_BoundingRectanglePropertyId] { want.AddProperty(p).map_err(fail)?; }
        want.SetTreeFilter(&auto.ControlViewCondition().map_err(fail)?).map_err(fail)?;
        let any = auto.CreateTrueCondition().map_err(fail)?;
        let root = auto.ElementFromHandle(w.hwnd()).map_err(fail)?;
        let mut todo = vec![(root, 0u8)];
        let (mut seen, mut texts) = (0, 0);
        while let Some((parent, depth)) = todo.pop() {
            // The parent was judged when it was found; the root is only a container.
            if depth > 0 {
                let kind = parent.CachedControlType().map(|k| k.0).unwrap_or(0);
                let (role, inside) = pure::role(kind);
                let name = pure::tidy(&parent.CachedName().map(|n| n.to_string()).unwrap_or_default(), 120);
                // Not knowing whether it is a password counts as "it is".
                let secret = parent.CachedIsPassword().map(|b| b.as_bool()).unwrap_or(true);
                let enabled = parent.CachedIsEnabled().map(|b| b.as_bool()).unwrap_or(false);
                let editable = || parent.GetCachedPropertyValue(UIA_ValueIsReadOnlyPropertyId).ok().and_then(|v| bool::try_from(&v).ok()) == Some(false);
                let role = if kind == UIA_DocumentControlTypeId.0 && editable() { "field" } else { role };
                let list = match role {
                    "" => false,
                    "text" => !name.is_empty() && texts < MAX_ELEMENTS / 2 && found.last().is_none_or(|l: &Element| l.name != name),
                    "field" => enabled,
                    _ => enabled && !name.is_empty(),
                };
                if list {
                    if role == "text" { texts += 1; }
                    let number = |p| parent.GetCachedPropertyValue(p).ok().and_then(|v| i32::try_from(&v).ok());
                    let chosen = || parent.GetCachedPropertyValue(UIA_SelectionItemIsSelectedPropertyId).ok().and_then(|v| bool::try_from(&v).ok()) == Some(true);
                    let value = match role {
                        "field" if !secret => field_text(&parent),
                        "checkbox" if kind == UIA_RadioButtonControlTypeId.0 => if chosen() { "on" } else { "off" }.into(),
                        "checkbox" => match number(UIA_ToggleToggleStatePropertyId) { Some(0) => "off".into(), Some(1) => "on".into(), _ => String::new() },
                        "tab" | "row" if chosen() => "selected".into(),
                        _ => String::new(),
                    };
                    found.push(Element { n: found.len() as u32 + 1, role, name: name.clone(), value, at: parent.CachedBoundingRectangle().ok().and_then(|r| view.as_ref()?.pixel((r.left + r.right) / 2, (r.top + r.bottom) / 2)) });
                    items.push(Seen { el: parent.clone(), kind, name });
                    if found.len() >= MAX_ELEMENTS { break; }
                }
                // Buttons and the like repeat their own label inside; a row without a name of its own has to be opened.
                if !inside && (list || role != "row") { continue; }
            }
            if start.elapsed() > BUDGET || seen > 3000 { break; }
            if depth > 60 { continue; }
            let Ok(kids) = parent.FindAllBuildCache(TreeScope_Children, &any, &want) else { continue };
            // Pushed backwards, so they come off the stack in reading order.
            for i in (0..kids.Length().unwrap_or(0).min(400)).rev() {
                let Ok(k) = kids.GetElement(i) else { continue };
                seen += 1;
                if !k.CachedIsOffscreen().map(|b| b.as_bool()).unwrap_or(false) { todo.push((k, depth + 1)); }
            }
        }
        patience(&auto, 2000);
    }
    screen.selection = selection;
    screen.elements = found;
    *lock(&LAST) = Some(Last { h: w.h, at: Instant::now(), auto, items });
    Ok(screen)
}

/// Act on element `n` of the last `read_screen`: "press", "focus" or "set" (with `text`). Refuses if it changed.
pub fn act(n: u32, action: &str, text: &str) -> Result<String, String> {
    const CHANGED: &str = "The window changed, so Isle left it alone";
    let mut last = lock(&LAST);
    if last.as_ref().is_some_and(|l| l.at.elapsed() > Duration::from_secs(120)) { *last = None; }
    let l = last.as_ref().ok_or("Read the screen first")?;
    let w = front().filter(|w| w.h == l.h).ok_or(CHANGED)?;
    let s = (n as usize).checked_sub(1).and_then(|i| l.items.get(i)).ok_or("There is no such thing on the screen")?;
    let what = if s.name.is_empty() { "it".to_string() } else { s.name.clone() };
    let el = &s.el;
    // A slow answer after the press still means it was pressed.
    let sent = |r: windows::core::Result<()>| match r { Err(e) if e.code().0 as u32 != UIA_TIMED_OUT => Err(format!("{what} did not react")), _ => Ok(what.clone()) };
    unsafe {
        let same = el.CurrentControlType().is_ok_and(|k| k.0 == s.kind) && el.CurrentName().is_ok_and(|x| pure::tidy(&x.to_string(), 120) == s.name);
        if !same { return Err(CHANGED.into()); }
        if !el.CurrentIsEnabled().is_ok_and(|b| b.as_bool()) { return Err(format!("{what} cannot be used right now")); }
        match action {
            "press" => {
                if let Some(p) = pattern::<IUIAutomationInvokePattern>(el, UIA_InvokePatternId) { return sent(p.Invoke()); }
                if let Some(p) = pattern::<IUIAutomationTogglePattern>(el, UIA_TogglePatternId) { return sent(p.Toggle()); }
                if let Some(p) = pattern::<IUIAutomationSelectionItemPattern>(el, UIA_SelectionItemPatternId) { return sent(p.Select()); }
                if let Some(p) = pattern::<IUIAutomationExpandCollapsePattern>(el, UIA_ExpandCollapsePatternId) { return sent(p.Expand()); }
                if let Some(p) = pattern::<IUIAutomationLegacyIAccessiblePattern>(el, UIA_LegacyIAccessiblePatternId) { return sent(p.DoDefaultAction()); }
                sent(el.SetFocus())
            }
            "focus" => { if in_front(&w) { sent(el.SetFocus()) } else { Err(CHANGED.into()) } }
            "set" => {
                if el.CurrentIsPassword().map(|b| b.as_bool()).unwrap_or(true) { return Err("That is a password field. Use secret for it: the person says it, and you never see it".into()); }
                if let Some(p) = pattern::<IUIAutomationValuePattern>(el, UIA_ValuePatternId) {
                    if !p.CurrentIsReadOnly().map(|b| b.as_bool()).unwrap_or(true) { return sent(p.SetValue(&windows::core::BSTR::from(text))); }
                }
                // Rich editors have no value to set: select everything in them and type, once they really have the focus.
                if !pure::can_type(s.kind) || !in_front(&w) { return Err(format!("{what} cannot be filled in")); }
                sent(el.SetFocus())?;
                std::thread::sleep(Duration::from_millis(60));
                let there = el.CurrentHasKeyboardFocus().is_ok_and(|b| b.as_bool()) || l.auto.GetFocusedElement().and_then(|f| l.auto.CompareElements(&f, el)).is_ok_and(|b| b.as_bool());
                if !there { return Err(format!("{what} cannot be filled in")); }
                keys("cmd+a", 1)?;
                if text.is_empty() { keys("delete", 1)?; } else { type_text(text)?; }
                Ok(what)
            }
            _ => Err("Isle can press, focus or fill things in".into()),
        }
    }
}

/// Focus only means something in the window that is in front.
fn in_front(w: &Win) -> bool { (unsafe { GetForegroundWindow() }) == w.hwnd() || raise(w) }

/// True when the system lets Isle type and read other apps. Windows has no permission for this.
pub fn allowed(_ask: bool) -> bool { true }
pub fn access() -> Access { Access { touch: true, see: true, reopen: false } }
pub fn print_access() {}
pub fn give_back() {}

/// Brings one window of an app forward, by a word from its title.
pub fn raise_window(app: &str, title: &str) -> Result<String, String> {
    let name = open_app(app)?;
    if title.trim().is_empty() { return Ok(name); }
    let want = title.trim().to_lowercase();
    let until = Instant::now() + Duration::from_secs(3);
    loop {
        let own: Vec<Win> = windows().into_iter().filter(|w| pure::same_app(&app_of(w), &name)).collect();
        if let Some(w) = own.iter().find(|w| w.title.to_lowercase().contains(&want)) {
            return if raise(w) { Ok(format!("{name}, {}", w.title)) } else { Err(format!("{} could not be brought forward", w.title)) };
        }
        if Instant::now() > until {
            let all = own.iter().map(|w| w.title.as_str()).take(12).collect::<Vec<_>>().join("; ");
            return Err(format!("{name} has no window called {title}. It has: {}", if all.is_empty() { "none" } else { &all }));
        }
        std::thread::sleep(Duration::from_millis(120));
    }
}

/// Opens a new console in `dir` with `program` working on `prompt`. No shell takes part, so nothing in the prompt can run by itself.
pub fn in_terminal(dir: &std::path::Path, program: &std::path::Path, prompt: &str) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    const NEW_CONSOLE: u32 = 0x10;
    // Launchers written as .cmd files cannot take a line break.
    let script = program.extension().is_some_and(|e| e.eq_ignore_ascii_case("cmd") || e.eq_ignore_ascii_case("bat"));
    let prompt = if script { prompt.split_whitespace().collect::<Vec<_>>().join(" ") } else { prompt.to_string() };
    let mut c = std::process::Command::new(program);
    c.current_dir(dir).creation_flags(NEW_CONSOLE);
    if !prompt.is_empty() { c.arg(prompt); }
    c.spawn().map(|_| ()).map_err(|_| "Windows could not start it in a terminal".into())
}

// ---- Eyes and pointer ----
use windows::Win32::Graphics::Gdi::*;

/// The part of the desktop that was last looked at. Points in its picture mean nothing without it.
#[derive(Clone, Default)]
struct View { h: isize, whole: bool, x: i32, y: i32, w: i32, t: i32, px: (i32, i32), grey: Vec<u8> }
static VIEW: Mutex<Option<View>> = Mutex::new(None);
const COLS: i32 = 96;
const ROWS: i32 = 60;
/// The longest side of a picture: every model reads this size as it is.
const EDGE: i32 = 1280;
const NO_PICTURE: &str = "Windows could not take a picture of the screen";

impl View {
    fn pixel(&self, x: i32, y: i32) -> Option<(i32, i32)> {
        if self.w <= 0 || self.t <= 0 || x < self.x || y < self.y || x >= self.x + self.w || y >= self.y + self.t { return None; }
        Some((((x - self.x) as i64 * self.px.0 as i64 / self.w as i64) as i32, ((y - self.y) as i64 * self.px.1 as i64 / self.t as i64) as i32))
    }
    fn point(&self, x: f64, y: f64) -> Option<(i32, i32)> {
        (x >= 0.0 && y >= 0.0 && x <= self.px.0 as f64 && y <= self.px.1 as f64 && self.px.0 > 0 && self.px.1 > 0)
            .then(|| (self.x + (x / self.px.0 as f64 * self.w as f64) as i32, self.y + (y / self.px.1 as f64 * self.t as f64) as i32))
    }
    /// This part of the screen, shrunk to `w` by `h`, as rows of blue, green, red. Password managers are painted over.
    fn copy(&self, w: i32, h: i32) -> Option<Vec<u8>> {
        let hide: Vec<RECT> = windows().iter().filter(|x| secret(&app_of(x))).filter_map(frame).collect();
        let stride = ((w * 3 + 3) & !3) as usize;
        let mut out = vec![0u8; stride * h as usize];
        unsafe {
            let screen = GetDC(None);
            if screen.is_invalid() { return None; }
            let (dc, bmp) = (CreateCompatibleDC(Some(screen)), CreateCompatibleBitmap(screen, w, h));
            let old = SelectObject(dc, bmp.into());
            SetStretchBltMode(dc, HALFTONE);
            let mut ok = StretchBlt(dc, 0, 0, w, h, Some(screen), self.x, self.y, self.w, self.t, SRCCOPY).as_bool();
            for r in hide {
                let at = |v: i32, from: i32, size: i32, to: i32| ((v - from) as i64 * to as i64 / size as i64) as i32;
                let (l, t) = (at(r.left, self.x, self.w, w), at(r.top, self.y, self.t, h));
                ok &= PatBlt(dc, l, t, at(r.right, self.x, self.w, w) - l + 1, at(r.bottom, self.y, self.t, h) - t + 1, BLACKNESS).as_bool();
            }
            SelectObject(dc, old);
            let mut info = BITMAPINFO { bmiHeader: BITMAPINFOHEADER { biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32, biWidth: w, biHeight: -h, biPlanes: 1, biBitCount: 24, biCompression: BI_RGB.0, ..Default::default() }, ..Default::default() };
            ok = ok && GetDIBits(dc, bmp, 0, h as u32, Some(out.as_mut_ptr().cast()), &mut info, DIB_RGB_COLORS) == h;
            let _ = DeleteObject(bmp.into());
            let _ = DeleteDC(dc);
            ReleaseDC(None, screen);
            ok.then_some(out)
        }
    }
    fn glance(&self) -> Option<Vec<u8>> { self.grey(COLS, ROWS) }
    fn grey(&self, cols: i32, rows: i32) -> Option<Vec<u8>> {
        let (b, stride) = (self.copy(cols, rows)?, ((cols * 3 + 3) & !3) as usize);
        Some((0..rows as usize).flat_map(|y| (0..cols as usize).map(move |x| (y, x))).map(|(y, x)| { let i = y * stride + x * 3; ((b[i] as u32 * 29 + b[i + 1] as u32 * 150 + b[i + 2] as u32 * 77) >> 8) as u8 }).collect())
    }
}

fn secret(app: &str) -> bool { let a = app.to_lowercase(); ["1password", "bitwarden", "keepass", "lastpass", "dashlane", "proton pass", "nordpass", "enpass"].iter().any(|s| a.contains(s)) }

/// The window as it is drawn, without its invisible border.
fn frame(w: &Win) -> Option<RECT> {
    use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_EXTENDED_FRAME_BOUNDS};
    let mut r = RECT::default();
    unsafe { DwmGetWindowAttribute(w.hwnd(), DWMWA_EXTENDED_FRAME_BOUNDS, &mut r as *mut RECT as *mut _, std::mem::size_of::<RECT>() as u32) }.ok()?;
    Some(r)
}

/// Pixels as a JPEG, by the encoder that comes with Windows.
fn jpeg(b: &[u8], w: i32, h: i32) -> windows::core::Result<Vec<u8>> {
    use windows::Win32::Graphics::Imaging::*;
    use windows::Win32::System::Com::{StructuredStorage::{CreateStreamOnHGlobal, IPropertyBag2, PROPBAG2}, STREAM_SEEK_END, STREAM_SEEK_SET};
    use windows::Win32::System::Variant::VARIANT;
    unsafe {
        let make: IWICImagingFactory = CoCreateInstance(&CLSID_WICImagingFactory, None, CLSCTX_INPROC_SERVER)?;
        let stream = CreateStreamOnHGlobal(Default::default(), true)?;
        let enc = make.CreateEncoder(&GUID_ContainerFormatJpeg, std::ptr::null())?;
        enc.Initialize(&stream, WICBitmapEncoderNoCache)?;
        let (mut f, mut bag): (Option<IWICBitmapFrameEncode>, Option<IPropertyBag2>) = (None, None);
        enc.CreateNewFrame(&mut f, &mut bag)?;
        let f = f.ok_or_else(windows::core::Error::empty)?;
        if let Some(bag) = &bag {
            let mut name: Vec<u16> = "ImageQuality\0".encode_utf16().collect();
            let _ = bag.Write(1, &PROPBAG2 { pstrName: PWSTR(name.as_mut_ptr()), ..Default::default() }, &VARIANT::from(0.65f32));
        }
        f.Initialize(bag.as_ref())?;
        f.SetSize(w as u32, h as u32)?;
        let mut format = GUID_WICPixelFormat24bppBGR;
        f.SetPixelFormat(&mut format)?;
        f.WritePixels(h as u32, ((w * 3 + 3) & !3) as u32, b)?;
        f.Commit()?;
        enc.Commit()?;
        let mut size = 0u64;
        stream.Seek(0, STREAM_SEEK_END, Some(&mut size))?;
        stream.Seek(0, STREAM_SEEK_SET, None)?;
        let (mut out, mut got) = (vec![0u8; size as usize], 0u32);
        stream.Read(out.as_mut_ptr().cast(), out.len() as u32, Some(&mut got)).ok()?;
        out.truncate(got as usize);
        Ok(out)
    }
}

/// Windows has no permission for this.
pub fn sight_allowed(_ask: bool) -> bool { true }

/// A picture of the window in front (or of the whole display), taken once it has stopped moving.
/// `part` (x, y, w, h in the last picture): only that, as big as it gets, to read small things.
pub fn shot(whole: bool, part: Option<[f64; 4]>) -> Result<Shot, String> {
    let w = front().ok_or("No app is in front")?;
    if secret(&app_of(&w)) { return Err(format!("Isle does not look at {}", app_of(&w))); }
    mta();
    let mut info = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
    if !unsafe { GetMonitorInfoW(MonitorFromWindow(w.hwnd(), MONITOR_DEFAULTTONEAREST), &mut info) }.as_bool() { return Err(NO_PICTURE.into()); }
    let m = info.rcMonitor;
    let near = match part {
        None => None,
        Some([x, y, pw, ph]) => {
            let v = lock(&VIEW).clone().filter(|v| v.h == w.h).ok_or("Look at the whole of it first")?;
            let (a, b) = (v.point(x.max(0.0), y.max(0.0)).ok_or("That part is outside the picture")?, v.point((x + pw).min(v.px.0 as f64), (y + ph).min(v.px.1 as f64)).ok_or("That part is outside the picture")?);
            Some(RECT { left: a.0, top: a.1, right: b.0, bottom: b.1 })
        }
    };
    let r = if let Some(r) = near { r } else if whole { m } else { frame(&w).map_or(m, |r| RECT { left: r.left.max(m.left), top: r.top.max(m.top), right: r.right.min(m.right), bottom: r.bottom.min(m.bottom) }) };
    let (rw, rh) = (r.right - r.left, r.bottom - r.top);
    if rw < 8 || rh < 8 { return Err("Its window is minimised or off the screen".into()); }
    let k = (EDGE as f64 / rw.max(rh) as f64).min(1.0);
    let before = lock(&VIEW).take();
    let mut v = View { h: w.h, whole, x: r.left, y: r.top, w: rw, t: rh, px: (((rw as f64 * k) as i32).max(1), ((rh as f64 * k) as i32).max(1)), grey: vec![] };
    let until = Instant::now() + Duration::from_millis(1300);
    v.grey = v.glance().ok_or(NO_PICTURE)?;
    while Instant::now() < until {
        std::thread::sleep(Duration::from_millis(90));
        let now = v.glance().ok_or(NO_PICTURE)?;
        let still = differ(&v.grey, &now) == 0;
        v.grey = now;
        if still { break; }
    }
    let (width, height) = v.px;
    let picture = v.copy(width, height).and_then(|b| jpeg(&b, width, height).ok()).ok_or(NO_PICTURE)?;
    let changed = before.is_none_or(|b| b.h != v.h || (b.x, b.y, b.w, b.t) != (v.x, v.y, v.w, v.t) || differ(&b.grey, &v.grey) > 0);
    *lock(&VIEW) = Some(v);
    Ok(Shot { jpeg: picture, width, height, changed })
}

/// Goes up when nobody waits for a change any more.
static WATCH: AtomicU64 = AtomicU64::new(0);
pub fn unwatch() { WATCH.fetch_add(1, Ordering::Relaxed); }

/// Waits until what was last looked at changes, without a model in the loop. True when it did.
pub fn watch(most: Duration) -> bool {
    let me = WATCH.fetch_add(1, Ordering::Relaxed) + 1;
    let Some(mut v) = lock(&VIEW).clone() else { std::thread::sleep(Duration::from_millis(500)); return false };
    let mut until = Instant::now() + most;
    // What Isle did itself just before does not count: let that come to rest and wait for the next change. That one may
    // already have come and gone, so then the wait is short and a new look tells.
    std::thread::sleep(Duration::from_millis(120));
    if v.glance().is_some_and(|g| differ(&v.grey, &g) > 0) {
        until = Instant::now() + most.min(Duration::from_secs(6));
        let mut last = vec![];
        for _ in 0..12 { let Some(g) = v.glance() else { break }; let still = differ(&last, &g) == 0; last = g; if still { break; } std::thread::sleep(Duration::from_millis(90)); }
        v.grey = last;
    }
    while Instant::now() < until && WATCH.load(Ordering::Relaxed) == me {
        if v.glance().is_some_and(|g| differ(&v.grey, &g) > 0) { return true; }
        std::thread::sleep(Duration::from_millis(if hand::brisk() { 150 } else { 450 }));
    }
    false
}

/// When Isle last sent keys or clicks: Windows counts those as input too, so they have to be told apart.
static OURS: AtomicU32 = AtomicU32::new(0);
/// Seconds since the person last touched the keyboard or mouse.
/// Windows tells only that there was input, not that it was the wheel.
pub fn scrolled() -> f64 { 1e6 }
/// A point of the last picture as a place on the desktop.
pub fn desk(x: f64, y: f64) -> Option<(f64, f64)> { let p = lock(&VIEW).clone()?.point(x, y)?; Some((p.0 as f64, p.1 as f64)) }
/// Where element `n` of the last look is on the desktop: x, y, width, height.
pub fn outline_of(n: u32) -> Option<(f64, f64, f64, f64)> {
    let last = lock(&LAST);
    let s = last.as_ref()?.items.get((n as usize).checked_sub(1)?)?;
    unsafe {
        let r = s.el.CurrentBoundingRectangle().ok()?;
        Some((r.left as f64, r.top as f64, (r.right - r.left) as f64, (r.bottom - r.top) as f64))
    }
}
pub fn untouched() -> f64 {
    let mut i = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
    if !unsafe { GetLastInputInfo(&mut i) }.as_bool() { return 1e6; }
    let (now, ours) = (unsafe { windows::Win32::System::SystemInformation::GetTickCount() }, OURS.load(Ordering::Relaxed));
    if ours != 0 && i.dwTime.wrapping_sub(ours.wrapping_sub(60)) < u32::MAX / 2 && i.dwTime.wrapping_sub(ours) as i32 <= 120 { return 1e6; }
    now.wrapping_sub(i.dwTime) as f64 / 1000.0
}

fn spot(el: &IUIAutomationElement) -> Option<Spot> {
    unsafe {
        let kind = el.CurrentControlType().ok()?.0;
        let role = pure::role(kind).0;
        Some(Spot { role: if kind == UIA_DocumentControlTypeId.0 { "field" } else { role }, name: pure::tidy(&el.CurrentName().map(|n| n.to_string()).unwrap_or_default(), 120), secure: el.CurrentIsPassword().map(|b| b.as_bool()).unwrap_or(false), ..Default::default() })
    }
}

/// The field something private is for: element `n` of the last look, or where the cursor is.
fn private_field(n: Option<u32>) -> Result<(IUIAutomationElement, IUIAutomation, Win, PrivateSpot), String> {
    const CHANGED: &str = "The window changed, so Isle left it alone";
    let w = front().ok_or("No app is in front")?;
    mta();
    let (auto, el) = match n {
        Some(n) => {
            let last = lock(&LAST);
            let l = last.as_ref().filter(|l| l.h == w.h && l.at.elapsed() < Duration::from_secs(300)).ok_or(CHANGED)?;
            let s = (n as usize).checked_sub(1).and_then(|i| l.items.get(i)).ok_or("There is no such thing on the screen")?;
            let same = unsafe { s.el.CurrentControlType().is_ok_and(|k| k.0 == s.kind) && s.el.CurrentName().is_ok_and(|x| pure::tidy(&x.to_string(), 120) == s.name) };
            if !same { return Err(CHANGED.into()); }
            (l.auto.clone(), s.el.clone())
        }
        None => {
            let auto: IUIAutomation = unsafe { CoCreateInstance(&CUIAutomation8, None, CLSCTX_INPROC_SERVER) }.map_err(|_| "Windows does not say where the cursor is")?;
            patience(&auto, 500);
            let el = unsafe { auto.GetFocusedElement() }.ok().filter(|e| unsafe { e.CurrentProcessId() }.is_ok_and(|p| p as u32 == w.pid)).ok_or("Put the cursor in the field first")?;
            (auto, el)
        }
    };
    let s = spot(&el).ok_or(CHANGED)?;
    let kind = unsafe { el.CurrentControlType() }.map(|k| k.0).unwrap_or(0);
    if !s.secure && !pure::can_type(kind) { return Err("Put the cursor in the field first".into()); }
    // The innermost page the field is on: that is who gets what is typed there.
    let mut site = String::new();
    if let Ok(up) = unsafe { auto.ControlViewWalker() } {
        let mut at = el.clone();
        for _ in 0..60 {
            if unsafe { at.CurrentControlType() }.is_ok_and(|k| k == UIA_DocumentControlTypeId) {
                site = unsafe { pattern::<IUIAutomationValuePattern>(&at, UIA_ValuePatternId).and_then(|v| v.CurrentValue().ok()) }.map(|u| super::voice_types::site_of(&u.to_string())).unwrap_or_default();
                if !site.is_empty() { break; }
            }
            match unsafe { up.GetParentElement(&at) } { Ok(p) => at = p, Err(_) => break }
        }
    }
    let at = PrivateSpot { app: app_of(&w), title: pure::tidy(&w.title, 80), site, name: s.name, secure: s.secure };
    Ok((el, auto, w, at))
}
pub fn private_spot(n: Option<u32>) -> Result<PrivateSpot, String> { private_field(n).map(|f| f.3) }
/// Types what the person said into that field. Only there: before every few letters it is made sure that the cursor is still in it.
pub fn private_fill(n: Option<u32>, site: &str, text: &str) -> Result<(), String> {
    let (el, auto, w, at) = private_field(n)?;
    if at.site != site { return Err("Another page is there now, so nothing was typed".into()); }
    let here = || unsafe { GetForegroundWindow() } == w.hwnd() && unsafe { auto.GetFocusedElement().and_then(|f| auto.CompareElements(&f, &el)) }.is_ok_and(|b| b.as_bool());
    if !in_front(&w) { return Err("That window did not come to the front".into()); }
    if !here() { let _ = unsafe { el.SetFocus() }; }
    for _ in 0..20 { if here() { break; } std::thread::sleep(Duration::from_millis(20)); }
    if !here() { return Err("The cursor could not be put in that field".into()); }
    keys("cmd+a", 1)?;
    let letters: Vec<char> = text.chars().collect();
    for part in letters.chunks(16) {
        if !here() { return Err("The field changed meanwhile, so nothing more was typed".into()); }
        let mut all = vec![];
        for c in part { let mut b = [0u16; 2]; for u in c.encode_utf16(&mut b) { all.push(unicode(*u, false)); all.push(unicode(*u, true)); } }
        send(&all)?;
        std::thread::sleep(Duration::from_millis(6));
    }
    Ok(())
}

/// Where typing would go now.
pub fn focus_spot() -> Option<Spot> {
    let w = front()?;
    mta();
    let auto: IUIAutomation = unsafe { CoCreateInstance(&CUIAutomation8, None, CLSCTX_INPROC_SERVER) }.ok()?;
    patience(&auto, 300);
    let s = unsafe { auto.GetFocusedElement() }.ok().filter(|e| unsafe { e.CurrentProcessId() }.is_ok_and(|p| p as u32 == w.pid)).and_then(|e| spot(&e)).unwrap_or_default();
    Some(Spot { app: app_of(&w), title: w.title, ..s })
}

// ---- pasting the copy that belongs ----
struct Aim { h: isize, auto: IUIAutomation, el: Option<IUIAutomationElement> }
unsafe impl Send for Aim {} // as `Last`: these live in the multithreaded apartment
/// The window and the field that `field_here` looked at.
static AIM: Mutex<Option<Aim>> = Mutex::new(None);

unsafe fn focus_in(auto: &IUIAutomation, pid: u32) -> Option<IUIAutomationElement> { auto.GetFocusedElement().ok().filter(|e| e.CurrentProcessId().is_ok_and(|p| p as u32 == pid)) }

/// The field the cursor is in, and the forty things around it in reading order.
pub fn field_here() -> Result<Field, String> {
    const NEAR: usize = 40;
    *lock(&AIM) = None;
    let w = front().ok_or("No app is in front")?;
    let screen = read_screen().unwrap_or_default();
    mta();
    let auto: IUIAutomation = unsafe { CoCreateInstance(&CUIAutomation8, None, CLSCTX_INPROC_SERVER) }.map_err(|e| e.message())?;
    patience(&auto, 300);
    let el = unsafe { focus_in(&auto, w.pid) };
    let s = el.as_ref().and_then(spot).unwrap_or_default();
    let here = el.as_ref().and_then(|el| lock(&LAST).as_ref()?.items.iter().position(|i| unsafe { auto.CompareElements(&i.el, el) }.is_ok_and(|b| b.as_bool())));
    let mut out = Field { app: app_of(&w), title: pure::tidy(&w.title, 160), role: s.role, name: s.name, secure: s.secure, ..Default::default() };
    if let (false, Some(el)) = (out.secure, &el) {
        unsafe {
            if out.role == "field" { out.before = field_text(el); }
            out.also = [el.CurrentHelpText().ok(), el.CurrentAutomationId().ok()].into_iter().flatten().map(|t| pure::tidy(&t.to_string(), 80)).filter(|t| !t.is_empty() && *t != out.name).collect::<Vec<_>>().join(", ");
        }
        let from = here.unwrap_or(0).saturating_sub(NEAR * 5 / 8);
        out.near = screen.elements.into_iter().enumerate().skip(from).take(NEAR).map(|(i, e)| Element { role: if Some(i) == here { "here" } else { e.role }, at: None, ..e }).collect();
    }
    *lock(&AIM) = Some(Aim { h: w.h, auto, el });
    Ok(out)
}

/// Pastes into the field `field_here` looked at. One line is typed, which leaves the clipboard alone. More than that is pasted,
/// because typing a line end could send a message, and stays on the clipboard.
pub fn paste(what: Option<super::Lent>) -> Result<(), String> {
    const MOVED: &str = "The cursor is somewhere else now, so nothing was pasted";
    let w = target()?;
    {
        let aim = lock(&AIM);
        let a = aim.as_ref().filter(|a| a.h == w.h).ok_or(MOVED)?;
        if let Some(el) = &a.el {
            let same = unsafe { focus_in(&a.auto, w.pid).is_some_and(|f| a.auto.CompareElements(&f, el).is_ok_and(|b| b.as_bool())) };
            if !same { return Err(MOVED.into()); }
            if unsafe { el.CurrentIsPassword() }.map(|b| b.as_bool()).unwrap_or(true) { return Err("That is a password field".into()); }
        }
    }
    super::paste_simply(what, || keys("ctrl+v", 1), type_text)
}

/// What a click at a point of the picture would hit: the nearest thing that can be pressed, or what is there.
pub fn under(x: f64, y: f64) -> Option<Spot> {
    let (px, py) = lock(&VIEW).clone()?.point(x, y)?;
    mta();
    unsafe {
        let auto: IUIAutomation = CoCreateInstance(&CUIAutomation8, None, CLSCTX_INPROC_SERVER).ok()?;
        patience(&auto, 300);
        let up = auto.ControlViewWalker().ok()?;
        let mut el = auto.ElementFromPoint(POINT { x: px, y: py }).ok()?;
        let mut best: Option<Spot> = None;
        for _ in 0..5 {
            if let Some(s) = spot(&el) {
                if !matches!(s.role, "" | "text" | "row") { return Some(s); }
                if best.is_none() && !s.name.is_empty() { best = Some(s); }
            }
            match up.GetParentElement(&el) { Ok(p) => el = p, Err(_) => break }
        }
        best
    }
}

/// `n` by `n` shades of grey of a square of the last picture: a game board, looked at without a model.
pub fn board(x: f64, y: f64, size: f64, n: usize) -> Result<Vec<u8>, String> {
    let mut v = lock(&VIEW).clone().ok_or("Look at the screen first")?;
    if !v.whole && front().is_none_or(|w| w.h != v.h) { return Err("The window changed, so Isle left it alone".into()); }
    let (a, b) = (v.point(x, y).ok_or("That part is outside the picture")?, v.point(x + size, y + size).ok_or("That part is outside the picture")?);
    (v.x, v.y, v.w, v.t) = (a.0, a.1, b.0 - a.0, b.1 - a.1);
    v.grey(n as i32, n as i32).ok_or_else(|| NO_PICTURE.into())
}

/// "click", "double", "right", "move" or "drag" (from the first point to the second), in the pixels of the last picture.
/// `held`: keys held down meanwhile; not on Windows yet.
pub fn pointer(kind: &str, from: (f64, f64), to: (f64, f64), held: &str) -> Result<(), String> {
    if !held.trim().is_empty() { return Err("Holding a key while clicking does not work on Windows yet".into()); }
    let v = lock(&VIEW).clone().ok_or("Look at the screen first")?;
    if kind == "show" { let p = v.point(from.0, from.1).ok_or("That point is outside the picture")?; return if hand::go(p.0 as f64, p.1 as f64, "", None) { Ok(()) } else { Err("The pointer is off".into()) }; }
    let w = target()?;
    if !v.whole && w.h != v.h { return Err("The window changed, so Isle left it alone".into()); }
    let outside = || "That point is outside the picture".to_string();
    let (a, b) = (v.point(from.0, from.1).ok_or_else(outside)?, v.point(to.0, to.1).ok_or_else(outside)?);
    if kind != "move" && [a, b].into_iter().any(|p| crate::on_island(p.0 as f64, p.1 as f64)) { return Err(crate::OWN.into()); }
    let mouse = |flags: MOUSE_EVENT_FLAGS, dx: i32, dy: i32| send(&[INPUT { r#type: INPUT_MOUSE, Anonymous: INPUT_0 { mi: MOUSEINPUT { dx, dy, dwFlags: flags, ..Default::default() } } }]);
    let (vx, vy, vw, vh) = unsafe { (GetSystemMetrics(SM_XVIRTUALSCREEN), GetSystemMetrics(SM_YVIRTUALSCREEN), GetSystemMetrics(SM_CXVIRTUALSCREEN).max(2), GetSystemMetrics(SM_CYVIRTUALSCREEN).max(2)) };
    let put = |x: i32, y: i32| mouse(MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK, (((x - vx) as i64 * 65536 + 32768) / vw as i64) as i32, (((y - vy) as i64 * 65536 + 32768) / vh as i64) as i32);
    // A short glide: people can follow it, and pages that react to the pointer see it arrive.
    let glide = |a: (i32, i32), b: (i32, i32), steps: i32| -> Result<(), String> {
        for i in 1..=steps {
            let k = i as f64 / steps as f64;
            let k = k * k * (3.0 - 2.0 * k);
            put(a.0 + ((b.0 - a.0) as f64 * k) as i32, a.1 + ((b.1 - a.1) as f64 * k) as i32)?;
            std::thread::sleep(Duration::from_millis(9));
        }
        Ok(())
    };
    let mut now = POINT::default();
    let now = if unsafe { GetCursorPos(&mut now) }.is_ok() { (now.x, now.y) } else { a };
    release_held();
    let own = hand::go(a.0 as f64, a.1 as f64, if kind == "move" { "" } else { "press" }, None);
    if own { put(a.0 - 3, a.1 - 2)?; put(a.0, a.1)?; } else { glide(now, a, 10)?; }
    let quick = hand::brisk();
    std::thread::sleep(Duration::from_millis(if quick { 10 } else { 25 }));
    let hold = Duration::from_millis(if quick { 14 } else { 28 });
    match kind {
        "move" => {}
        "right" => { hand::does("press", ""); mouse(MOUSEEVENTF_RIGHTDOWN, 0, 0)?; std::thread::sleep(hold); mouse(MOUSEEVENTF_RIGHTUP, 0, 0)?; }
        "drag" => {
            hand::does("down", "");
            mouse(MOUSEEVENTF_LEFTDOWN, 0, 0)?;
            std::thread::sleep(Duration::from_millis(90));
            hand::go(b.0 as f64, b.1 as f64, "drag", Some(240));
            let moved = glide(a, b, 22);
            std::thread::sleep(Duration::from_millis(70));
            mouse(MOUSEEVENTF_LEFTUP, 0, 0)?; // let go whatever happened on the way
            hand::does("up", "");
            moved?;
        }
        _ => for _ in 0..(match kind { "double" => 2, "triple" => 3, _ => 1 }) { hand::does("press", ""); mouse(MOUSEEVENTF_LEFTDOWN, 0, 0)?; std::thread::sleep(hold); mouse(MOUSEEVENTF_LEFTUP, 0, 0)?; std::thread::sleep(hold); }
    }
    Ok(())
}

/// Everything that can be tested without Windows.
/// Helpers with a window each: only on macOS so far.
pub fn seats() -> bool { false }
pub fn sit(_app: &str, _url: &str, _slot: usize, _of: usize) -> Result<String, String> { Err("Several helpers at once work only on macOS so far".into()) }
pub fn leave() {}
pub fn seated() -> bool { false }
pub fn tidy_up() -> usize { 0 }
/// Not known here yet.
pub fn locked() -> bool { false }
pub fn menu(_path: &[String]) -> Result<String, String> { Err("Menus by name work only on macOS so far. Use the keyboard or a click".into()) }

mod pure {
    // ---- Matching a spoken name. Kept the same as in control_linux.rs. ----
    /// Lower case words only: "Notepad++" -> "notepad plus plus".
    fn words(s: &str) -> String {
        let s = s.to_lowercase().replace('+', " plus ").replace('&', " and ");
        s.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).collect::<Vec<_>>().join(" ")
    }

    fn typos(a: &str, b: &str) -> usize {
        let b: Vec<char> = b.chars().collect();
        let mut row: Vec<usize> = (0..=b.len()).collect();
        for (i, x) in a.chars().enumerate() {
            let mut diag = row[0];
            row[0] = i + 1;
            for (j, y) in b.iter().enumerate() {
                let next = (diag + (x != *y) as usize).min(row[j] + 1).min(row[j + 1] + 1);
                diag = row[j + 1];
                row[j + 1] = next;
            }
        }
        row[b.len()]
    }

    /// 0: no match. Higher is better.
    fn score(q: &str, name: &str) -> i32 {
        let n = words(name);
        if q.is_empty() || n.is_empty() { return 0; }
        let (qt, nt): (Vec<&str>, Vec<&str>) = (q.split(' ').collect(), n.split(' ').collect());
        let (qc, nc) = (qt.concat(), nt.concat());
        let len = qc.chars().count();
        let spare = (nt.len() as i32 - qt.len() as i32).clamp(0, 9);
        if q == n { return 100; }
        if qc == nc { return 97; }
        if qt.iter().all(|t| nt.contains(t)) { return 90 - spare; }
        if len >= 3 && nc.starts_with(&qc) { return 78 - spare; }
        if len >= 3 && qt.iter().all(|t| nt.iter().any(|w| w.starts_with(t))) { return 70 - spare; }
        if nc.chars().count() >= 4 && nt.iter().all(|t| qt.contains(t)) { return 62; }
        if len >= 3 && nt.len() >= 3 && nt.iter().filter_map(|t| t.chars().next()).collect::<String>() == qc { return 60; }
        // Misheard: one wrong letter in five, against the whole name or, for a single word, any word of it.
        let slack = len / 5;
        let d = if qt.len() == 1 { nt.iter().map(|t| typos(&qc, t)).min().unwrap_or(99).min(typos(&qc, &nc)) } else { typos(&qc, &nc) };
        if slack > 0 && d <= slack { 50 - 4 * d as i32 - spare } else { 0 }
    }

    /// Which name a person most likely meant. The shorter name wins a tie.
    pub fn best<'a>(spoken: &str, names: impl Iterator<Item = &'a str>) -> Option<usize> {
        let mut q = words(spoken);
        for lead in ["the ", "my "] { if let Some(r) = q.strip_prefix(lead) { q = r.to_string(); } }
        for tail in [" app", " application"] { if let Some(r) = q.strip_suffix(tail) { q = r.to_string(); } }
        // What people call it, next to what they said: "files" may also be the real name.
        let also = match q.as_str() { "vs code" | "vscode" | "v s code" | "code" => "visual studio code", "explorer" | "files" => "file explorer", "cmd" => "command prompt", _ => "" };
        names.enumerate().map(|(i, n)| (score(&q, n).max(score(also, n) - 1), std::cmp::Reverse(n.len()), std::cmp::Reverse(i))).filter(|x| x.0 > 0).max().map(|x| x.2.0)
    }

    /// "Word" in the Start menu is "Microsoft Word" in its own file.
    pub fn same_app(a: &str, b: &str) -> bool {
        let bare = |s: &str| { let w = words(s); ["microsoft ", "google ", "mozilla "].iter().find_map(|m| w.strip_prefix(m).map(str::to_string)).unwrap_or(w) };
        !bare(a).is_empty() && bare(a) == bare(b)
    }

    /// Start menus also hold web links, manuals and, worst of all, uninstallers. And Isle never opens itself.
    pub fn is_app(name: &str, id: &str) -> bool {
        let (n, id) = (name.trim().to_lowercase(), id.to_lowercase());
        !n.is_empty() && n != "isle" && !n.contains("uninstall") && !n.starts_with("readme") && !n.starts_with("release notes")
            && !id.starts_with("http:") && !id.starts_with("https:")
            && ![".txt", ".htm", ".html", ".chm", ".pdf", ".url", ".rtf"].iter().any(|x| id.ends_with(x))
    }

    // ---- Keys ----
    #[derive(Debug, PartialEq)]
    pub enum Key { Vk(u16), Char(char) }

    /// "cmd+shift+t" -> ([Control, Shift], T), as virtual key codes. A lone modifier ("win") is a key by itself.
    pub fn combo(s: &str) -> Option<(Vec<u16>, Key)> {
        let s = s.trim().to_lowercase();
        // "ctrl++" means the plus key.
        let (front, last) = if s == "+" { ("", "+") } else if let Some(f) = s.strip_suffix("++") { (f, "+") } else { s.rsplit_once('+').unwrap_or(("", &s)) };
        let mut mods = Vec::new();
        for m in front.split('+').map(str::trim).filter(|m| !m.is_empty()) {
            let v = modifier(m)?;
            if !mods.contains(&v) { mods.push(v); }
        }
        let last = last.trim();
        let k = match modifier(last) { Some(m) => Key::Vk(m), None => named(last)? };
        Some((mods, k))
    }

    fn modifier(s: &str) -> Option<u16> {
        Some(match s {
            "cmd" | "command" | "ctrl" | "control" | "cmdorctrl" => 0x11,
            "shift" => 0x10,
            "alt" | "option" | "opt" => 0x12,
            "win" | "windows" | "super" | "meta" => 0x5B,
            _ => return None,
        })
    }

    fn named(s: &str) -> Option<Key> {
        let mut c = s.chars();
        if let (Some(one), None) = (c.next(), c.next()) {
            return Some(if one.is_ascii_alphanumeric() { Key::Vk(one.to_ascii_uppercase() as u16) } else { Key::Char(one) });
        }
        if let Some(n) = s.strip_prefix('f').and_then(|n| n.parse::<u16>().ok()) { return (1..=24).contains(&n).then_some(Key::Vk(0x6F + n)); }
        Some(match s {
            "plus" => Key::Char('+'), "minus" => Key::Char('-'), "comma" => Key::Char(','), "period" | "dot" => Key::Char('.'), "slash" => Key::Char('/'),
            _ => Key::Vk(match s {
                "enter" | "return" => 0x0D, "tab" => 0x09, "escape" | "esc" => 0x1B, "space" => 0x20, "backspace" => 0x08,
                "delete" | "del" | "forwarddelete" => 0x2E, "insert" => 0x2D,
                "left" => 0x25, "up" => 0x26, "right" => 0x27, "down" => 0x28,
                "home" => 0x24, "end" => 0x23, "pageup" | "page up" => 0x21, "pagedown" | "page down" => 0x22,
                "printscreen" | "print screen" => 0x2C, "menu" => 0x5D, "capslock" | "caps lock" => 0x14,
                "volumemute" | "mute" => 0xAD, "volumedown" => 0xAE, "volumeup" => 0xAF, "nexttrack" => 0xB0, "previoustrack" => 0xB1, "playpause" => 0xB3,
                _ => return None,
            }),
        })
    }

    // ---- The screen ----
    /// One line, no runs of spaces, at most `max` characters.
    pub fn tidy(s: &str, max: usize) -> String {
        // U+FFFC stands for a picture or widget inside text.
        s.replace('\u{fffc}', " ").split_whitespace().collect::<Vec<_>>().join(" ").chars().take(max).collect()
    }

    /// UI Automation control type -> (role, look inside too). An empty role is only a container.
    pub fn role(kind: i32) -> (&'static str, bool) {
        match kind {
            50000 | 50031 => ("button", false),            // button, split button
            50002 | 50013 => ("checkbox", false),          // check box, radio button
            50003 | 50004 | 50016 => ("field", false),     // combo box, edit, spinner
            50005 => ("link", false),
            50011 => ("menu", false),                      // menu item
            50019 => ("tab", false),
            50020 => ("text", false),
            50007 | 50024 | 50029 => ("row", false),       // list, tree and data items; opened when they have no name
            50006 | 50012 | 50014 | 50015 | 50022 | 50027 | 50038 => ("", false), // image, progress, scroll bar, slider, tooltip, thumb, separator
            _ => ("", true),
        }
    }

    /// Edit boxes, combo boxes and documents take typed text.
    pub fn can_type(kind: i32) -> bool { matches!(kind, 50003 | 50004 | 50030) }
#[cfg(test)]
    mod tests {
        use super::*;
        const APPS: &[&str] = &["Calculator", "Command Prompt", "File Explorer", "Firefox", "Google Chrome", "Microsoft Edge", "Notepad", "Notepad++", "PowerPoint", "Settings", "Spotify", "Terminal", "Visual Studio 2022", "Visual Studio Code", "WhatsApp", "Word", "WordPad"];
        fn hit(q: &str) -> &'static str { best(q, APPS.iter().copied()).map(|i| APPS[i]).unwrap_or("-") }
        #[test]
        fn spoken_names_find_the_right_app() {
            for (q, a) in [("chrome", "Google Chrome"), ("Google Chrome browser", "Google Chrome"), ("the calculator app", "Calculator"), ("vs code", "Visual Studio Code"), ("visual studio", "Visual Studio 2022"),
                ("word", "Word"), ("notepad", "Notepad"), ("notepad plus plus", "Notepad++"), ("power point", "PowerPoint"), ("whats app", "WhatsApp"), ("spotfy", "Spotify"), ("calc", "Calculator"),
                ("fire fox", "Firefox"), ("edge", "Microsoft Edge"), ("files", "File Explorer"), ("cmd", "Command Prompt"), ("terminal", "Terminal"),
                ("photoshop", "-"), ("", "-"), ("a", "-"), ("the", "-"), ("slack", "-")] { assert_eq!(hit(q), a, "{q}"); }
        }
        #[test]
        fn windows_and_start_menu_names_meet() {
            assert!(same_app("Microsoft Word", "Word") && same_app("Google Chrome", "Google Chrome") && !same_app("Word", "WordPad") && !same_app("", ""));
        }
        #[test]
        fn uninstallers_and_manuals_are_not_apps() {
            for (n, id) in [("Uninstall Foo", ""), ("Foo website", "https://foo.com"), ("Manual", "{x}\\foo\\help.chm"), ("Isle", "x"), ("README", "")] { assert!(!is_app(n, id), "{n}"); }
            assert!(is_app("Settings", "windows.immersivecontrolpanel_cw5n1h2txyewy!microsoft.windows.immersivecontrolpanel") && is_app("Foo", "{1AC1}\\foo.exe"));
        }
        #[test]
        fn shortcuts_are_understood() {
            assert_eq!(combo("cmd+shift+T"), Some((vec![0x11, 0x10], Key::Vk(0x54))));
            assert_eq!(combo("ctrl + cmd + a"), Some((vec![0x11], Key::Vk(0x41))));
            assert_eq!(combo("enter"), Some((vec![], Key::Vk(0x0D))));
            assert_eq!(combo("f5"), Some((vec![], Key::Vk(0x74))));
            assert_eq!(combo("alt+f4"), Some((vec![0x12], Key::Vk(0x73))));
            assert_eq!(combo("win"), Some((vec![], Key::Vk(0x5B))));
            assert_eq!(combo("win+d"), Some((vec![0x5B], Key::Vk(0x44))));
            assert_eq!(combo("cmd++"), Some((vec![0x11], Key::Char('+'))));
            assert_eq!(combo("+"), Some((vec![], Key::Char('+'))));
            assert_eq!(combo("cmd+/"), Some((vec![0x11], Key::Char('/'))));
            for bad in ["", "cmd+", "cmd+banana", "banana+c", "f25", "f0"] { assert_eq!(combo(bad), None, "{bad}"); }
        }
        #[test]
        fn text_is_one_short_line() {
            assert_eq!(tidy("  a\n\n b\u{fffc}c ", 99), "a b c");
            assert_eq!(tidy("ééé", 2), "éé");
        }
    }
}

/// Isle's own pointer goes to what was opened. Only on macOS so far.
pub fn arrive() {}

/// One of the words `src/voice/computer.ts` knows. Says in a few words what it did.
pub fn computer(what: &str, to: f64, of: &str) -> Result<String, String> {
    use std::os::windows::process::CommandExt;
    let run = |program: &str, args: &[&str]| std::process::Command::new(program).args(args).stdin(std::process::Stdio::null()).creation_flags(0x0800_0000).output().ok().filter(|o| o.status.success()).map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string());
    let press = |combo: &str, said: &str| keys(combo, 1).map(|_| said.to_string());
    match what {
        "dark" | "light" => {
            let v = if what == "dark" { "0" } else { "1" };
            let ok = ["AppsUseLightTheme", "SystemUsesLightTheme"].iter().all(|n| run("reg", &["add", r"HKCU\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "/v", n, "/t", "REG_DWORD", "/d", v, "/f"]).is_some());
            if ok { Ok(if what == "dark" { "Dark mode".into() } else { "Light mode".into() }) } else { Err("Windows did not let Isle change that".into()) }
        }
        "bright" | "brighter" => {
            // Only numbers go into this line.
            let n = to.clamp(-100.0, 100.0).round() as i32;
            let aim = if what == "bright" { format!("{}", n.max(2)) } else { format!("[Math]::Min(100,[Math]::Max(2,(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness).CurrentBrightness+({n})))") };
            let line = format!("$ErrorActionPreference='Stop';$b={aim};Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods|Invoke-CimMethod -MethodName WmiSetBrightness -Arguments @{{Timeout=[uint32]0;Brightness=[byte]$b}}|Out-Null;$b");
            run("powershell", &["-NoProfile", "-NonInteractive", "-Command", &line]).filter(|s| !s.is_empty()).map(|s| format!("Brightness {s}%")).ok_or_else(|| "Isle can only change the built-in screen".into())
        }
        "lock" => run("rundll32", &["user32.dll,LockWorkStation"]).map(|_| "Locked".into()).ok_or_else(|| "It would not lock".into()),
        "shot" => press("win+printscreen", "Screenshot taken").or_else(|_| press("win+shift+s", "Drag over what you want")),
        "shot.area" | "shot.window" => press("win+shift+s", "Choose what you want"),
        "record" => press("win+alt+r", "Recording this window"),
        "desktop" => press("win+d", "Your desktop"),
        "windows" => press("win+tab", "All windows"),
        "win.min" | "win.hide" => press("win+down", "Minimised"),
        "win.close" => press("alt+f4", "Closed the window"),
        "win.full" => press("f11", "Full screen"),
        "win.max" => press("win+up", "As big as it goes"),
        "win.left" => press("win+left", "On the left"),
        "win.right" => press("win+right", "On the right"),
        "private" => press("ctrl+shift+n", "Private window"),
        "wifi.on" | "wifi.off" => open_url("ms-settings:network-wifi").map(|_| "Opened the Wi-Fi settings".into()),
        "settings" => {
            const PANES: [(&str, &str); 19] = [("wifi", "network-wifi"), ("bluetooth", "bluetooth"), ("keyboard", "typing"), ("displays", "display"), ("sound", "sound"), ("battery", "powersleep"), ("focus", "quiethours"), ("notifications", "notifications"), ("privacy", "privacy"), ("appearance", "colors"),
                ("wallpaper", "personalization-background"), ("trackpad", "devices-touchpad"), ("mouse", "mousetouchpad"), ("network", "network"), ("update", "windowsupdate"), ("storage", "storagesense"), ("login", "startupapps"), ("printers", "printers"), ("date", "dateandtime")];
            let id = PANES.iter().find(|p| p.0 == of).ok_or("Which settings?")?.1;
            open_url(&format!("ms-settings:{id}")).map(|_| format!("Opened the {of} settings"))
        }
        _ => Err("Isle cannot do that on Windows yet".into()),
    }
}
