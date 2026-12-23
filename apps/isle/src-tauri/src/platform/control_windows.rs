//! Doing things in other apps on Windows: open, type, press, read.
//! UNVERIFIED: type checked only, never run on a Windows PC yet.
use super::voice_types::*;
use pure::{Key, best, same_app};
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
    let auto: IUIAutomation = unsafe { CoCreateInstance(&CUIAutomation8, None, CLSCTX_INPROC_SERVER) }.map_err(fail)?;
    unsafe {
        patience(&auto, 200);
        selection = selected_text(&auto, w.pid).unwrap_or_default();
        // One trip per parent brings back all its children with everything needed to judge them.
        let want = auto.CreateCacheRequest().map_err(fail)?;
        for p in [UIA_NamePropertyId, UIA_ControlTypePropertyId, UIA_IsPasswordPropertyId, UIA_IsOffscreenPropertyId, UIA_IsEnabledPropertyId, UIA_ToggleToggleStatePropertyId, UIA_SelectionItemIsSelectedPropertyId, UIA_ValueIsReadOnlyPropertyId] { want.AddProperty(p).map_err(fail)?; }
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
                    found.push(Element { n: found.len() as u32 + 1, role, name: name.clone(), value });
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
                if el.CurrentIsPassword().map(|b| b.as_bool()).unwrap_or(true) { return Err("Isle does not fill in passwords".into()); }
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

/// Everything that can be tested without Windows.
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
