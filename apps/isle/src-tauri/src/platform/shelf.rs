//! The shelf, as far as it needs the system: a picture of any file, and carrying files out of the island into another app.
use std::path::{Path, PathBuf};
use tauri::WebviewWindow;

/// `shows`: a picture of what is in the file, not only the icon of its kind.
pub struct Picture { pub bytes: Vec<u8>, pub shows: bool }

#[cfg(target_os = "macos")]
mod here {
    use super::*;
    use std::ffi::{c_char, c_void, CString};
    unsafe extern "C" {
        fn isle_thumb(path: *const c_char, side: i32, kind: *mut i32, out: *mut *mut c_void) -> isize;
        fn isle_carry(web: *mut c_void, paths: *const c_char, done: extern "C" fn(bool)) -> bool;
        fn free(p: *mut c_void);
    }
    pub fn picture(p: &Path, side: u32) -> Option<Picture> {
        let c = CString::new(p.to_str()?).ok()?; let (mut kind, mut out) = (0, std::ptr::null_mut());
        let n = unsafe { isle_thumb(c.as_ptr(), side as i32, &mut kind, &mut out) }; if n <= 0 || out.is_null() { return None; }
        let bytes = unsafe { std::slice::from_raw_parts(out as *const u8, n as usize) }.to_vec(); unsafe { free(out) };
        Some(Picture { bytes, shows: kind == 1 })
    }
    static DONE: std::sync::Mutex<Option<Box<dyn FnOnce(bool) + Send>>> = std::sync::Mutex::new(None);
    extern "C" fn over(taken: bool) { let f = DONE.lock().unwrap().take(); if let Some(f) = f { f(taken) } }
    pub fn carry(win: &WebviewWindow, paths: &[PathBuf], done: Box<dyn FnOnce(bool) + Send>) -> Result<(), String> {
        let list = paths.iter().filter_map(|p| p.to_str()).filter(|p| !p.contains('\n')).collect::<Vec<_>>().join("\n"); let c = CString::new(list).map_err(|e| e.to_string())?;
        *DONE.lock().unwrap() = Some(done);
        win.with_webview(move |w| if !unsafe { isle_carry(w.inner(), c.as_ptr(), over) } { over(false) }).map_err(|e| e.to_string())
    }
}

#[cfg(target_os = "windows")]
mod here {
    use super::*;
    use windows::core::{Interface, HSTRING};
    use windows::Win32::Foundation::SIZE;
    use windows::Win32::Graphics::Gdi::{DeleteObject, HBITMAP};
    use windows::Win32::Graphics::Imaging::*;
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoUninitialize, IDataObject, StructuredStorage::CreateStreamOnHGlobal, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, STREAM_SEEK_END, STREAM_SEEK_SET};
    use windows::Win32::System::Ole::DROPEFFECT_COPY;
    use windows::Win32::UI::Shell::{Common::ITEMIDLIST, BHID_DataObject, ILCreateFromPathW, ILFree, IShellItemImageFactory, SHCreateItemFromParsingName, SHCreateShellItemArrayFromIDLists, SHDoDragDrop, SIIGBF, SIIGBF_ICONONLY, SIIGBF_THUMBNAILONLY};

    pub fn picture(p: &Path, side: u32) -> Option<Picture> {
        unsafe {
            let up = CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_ok();
            let get = |side: i32, how: SIIGBF| -> windows::core::Result<Vec<u8>> { let f: IShellItemImageFactory = SHCreateItemFromParsingName(&HSTRING::from(p.as_os_str()), None)?; let b = f.GetImage(SIZE { cx: side, cy: side }, how)?; let r = png(b); let _ = DeleteObject(b.into()); r };
            let out = get(side as i32, SIIGBF_THUMBNAILONLY).map(|bytes| Picture { bytes, shows: true }).or_else(|_| get(96, SIIGBF_ICONONLY).map(|bytes| Picture { bytes, shows: false })).ok();
            if up { CoUninitialize(); } out
        }
    }
    /// A bitmap of the system as a PNG, by the encoder that comes with Windows.
    unsafe fn png(b: HBITMAP) -> windows::core::Result<Vec<u8>> {
        let make: IWICImagingFactory = CoCreateInstance(&CLSID_WICImagingFactory, None, CLSCTX_INPROC_SERVER)?;
        let src = make.CreateBitmapFromHBITMAP(b, Default::default(), WICBitmapUsePremultipliedAlpha)?;
        let stream = CreateStreamOnHGlobal(Default::default(), true)?; let enc = make.CreateEncoder(&GUID_ContainerFormatPng, std::ptr::null())?; enc.Initialize(&stream, WICBitmapEncoderNoCache)?;
        let mut f: Option<IWICBitmapFrameEncode> = None; enc.CreateNewFrame(&mut f, std::ptr::null_mut())?; let f = f.ok_or_else(windows::core::Error::empty)?;
        f.Initialize(None)?; f.WriteSource(&src, std::ptr::null())?; f.Commit()?; enc.Commit()?;
        let mut size = 0u64; stream.Seek(0, STREAM_SEEK_END, Some(&mut size))?; stream.Seek(0, STREAM_SEEK_SET, None)?;
        let (mut out, mut got) = (vec![0u8; size as usize], 0u32); stream.Read(out.as_mut_ptr().cast(), out.len() as u32, Some(&mut got)).ok()?; out.truncate(got as usize); Ok(out)
    }
    /// The window's own thread waits here until the files are dropped; Windows keeps everything drawn meanwhile.
    pub fn carry(win: &WebviewWindow, paths: &[PathBuf], done: Box<dyn FnOnce(bool) + Send>) -> Result<(), String> {
        let (w, paths) = (win.clone(), paths.to_vec());
        win.run_on_main_thread(move || {
            let go = || -> windows::core::Result<bool> { unsafe {
                let ids: Vec<*const ITEMIDLIST> = paths.iter().map(|p| ILCreateFromPathW(&HSTRING::from(p.as_os_str())) as *const _).filter(|i: &*const ITEMIDLIST| !i.is_null()).collect();
                let data = SHCreateShellItemArrayFromIDLists(&ids).and_then(|l| l.BindToHandler::<_, IDataObject>(None, &BHID_DataObject)); for i in &ids { ILFree(Some(*i)); }
                let hwnd = w.hwnd().map_err(|_| windows::core::Error::empty())?;
                Ok(SHDoDragDrop(Some(windows::Win32::Foundation::HWND(hwnd.0)), &data?.cast::<IDataObject>()?, None, DROPEFFECT_COPY)?.0 != 0)
            } };
            done(go().unwrap_or(false));
        }).map_err(|e| e.to_string())
    }
}

#[cfg(all(unix, not(target_os = "macos")))]
mod here {
    use super::*;
    use gtk::prelude::*;
    /// The one the file manager made, if it did; a small picture is its own preview.
    pub fn picture(p: &Path, _side: u32) -> Option<Picture> {
        let f = gio::File::for_path(p);
        let made = gio::prelude::FileExt::query_info(&f, "thumbnail::path", gio::FileQueryInfoFlags::NONE, gio::Cancellable::NONE).ok().and_then(|i| i.attribute_byte_string("thumbnail::path")).and_then(|t| std::fs::read(t.as_str()).ok());
        let own = || { let e = p.extension()?.to_string_lossy().to_lowercase(); (matches!(e.as_str(), "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp" | "svg") && std::fs::metadata(p).ok()?.len() < 6_000_000).then(|| std::fs::read(p).ok()).flatten() };
        made.or_else(own).map(|bytes| Picture { bytes, shows: true })
    }
    pub fn carry(win: &WebviewWindow, paths: &[PathBuf], done: Box<dyn FnOnce(bool) + Send>) -> Result<(), String> {
        let uris: Vec<String> = paths.iter().map(|p| gio::prelude::FileExt::uri(&gio::File::for_path(p)).to_string()).collect();
        win.with_webview(move |w| {
            let view = w.inner(); let list = gtk::TargetList::new(&[]); list.add_uri_targets(0);
            let ids: std::rc::Rc<std::cell::RefCell<Vec<gtk::glib::SignalHandlerId>>> = Default::default(); let done = std::cell::Cell::new(Some(done));
            let give = view.connect_drag_data_get(move |_, _, data, _, _| { let l: Vec<&str> = uris.iter().map(String::as_str).collect(); data.set_uris(&l); });
            let kept = ids.clone(); let end = view.connect_drag_end(move |v, c| { for i in kept.borrow_mut().drain(..) { v.disconnect(i); } if let Some(f) = done.take() { f(!c.selected_action().is_empty()) } });
            ids.borrow_mut().extend([give, end]);
            let _ = view.drag_begin_with_coordinates(&list, gtk::gdk::DragAction::COPY, 1, None, -1, -1);
        }).map_err(|e| e.to_string())
    }
}
pub use here::*;

/// One step of a program of the system; its words are nobody's business.
fn quiet(program: &str, dir: Option<&Path>, args: &[std::ffi::OsString]) -> bool {
    let mut c = std::process::Command::new(program); c.args(args).stdin(std::process::Stdio::null()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()); if let Some(d) = dir { c.current_dir(d); }
    #[cfg(target_os = "windows")]
    { use std::os::windows::process::CommandExt; c.creation_flags(0x0800_0000); }
    c.status().is_ok_and(|s| s.success())
}
/// "./name", so a name that begins with a dash is still a name.
fn inside(p: &Path) -> std::ffi::OsString { let mut s = std::ffi::OsString::from("./"); s.push(p.file_name().unwrap_or_default()); s }

pub fn zip(l: &[PathBuf], to: &Path) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    let ok = l.iter().all(|p| quiet("/usr/bin/zip", p.parent(), &["-q".into(), "-r".into(), "-y".into(), "-X".into(), to.into(), inside(p)]));
    #[cfg(target_os = "windows")]
    let ok = { let mut a: Vec<std::ffi::OsString> = ["-a", "-c", "-f"].map(Into::into).to_vec(); a.push(to.into()); for p in l { a.push("-C".into()); a.push(p.parent().unwrap_or(p).into()); a.push(inside(p)); } quiet("tar", None, &a) };
    #[cfg(all(unix, not(target_os = "macos")))]
    let ok = l.iter().all(|p| quiet("zip", p.parent(), &["-q".into(), "-r".into(), "-y".into(), to.into(), inside(p)])) || { let _ = std::fs::remove_file(to); let mut a: Vec<std::ffi::OsString> = ["-I", "-m", "zipfile", "-c"].map(Into::into).to_vec(); a.push(to.into()); a.extend(l.iter().map(Into::into)); quiet("python3", None, &a) };
    if ok { Ok(()) } else { let _ = std::fs::remove_file(to); Err("The zip could not be made".into()) }
}
/// Into the empty folder `to`. Whether it worked is seen by what is in there.
pub fn unzip(p: &Path, to: &Path) {
    #[cfg(target_os = "macos")]
    { quiet("/usr/bin/ditto", None, &["-x".into(), "-k".into(), p.into(), to.into()]); }
    #[cfg(target_os = "windows")]
    { quiet("tar", None, &["-x".into(), "-f".into(), p.into(), "-C".into(), to.into()]); }
    #[cfg(all(unix, not(target_os = "macos")))]
    { if !quiet("unzip", None, &["-q".into(), "-P".into(), "".into(), p.into(), "-d".into(), to.into()]) { quiet("python3", None, &["-I".into(), "-m".into(), "zipfile".into(), "-e".into(), p.into(), to.into()]); } }
}

/// Images as the pages of one PDF, each the way up it was taken.
#[cfg(target_os = "macos")]
pub fn pages(l: &[PathBuf], to: &Path) -> Result<(), String> {
    unsafe extern "C" { fn isle_pages(paths: *const std::ffi::c_char, to: *const std::ffi::c_char) -> bool; }
    let c = |s: String| std::ffi::CString::new(s).map_err(|e| e.to_string());
    let (list, to) = (c(l.iter().map(|p| p.to_string_lossy().into_owned()).collect::<Vec<_>>().join("\n"))?, c(to.to_string_lossy().into_owned())?);
    if unsafe { isle_pages(list.as_ptr(), to.as_ptr()) } { Ok(()) } else { Err("One of those images cannot be read".into()) }
}
#[cfg(not(target_os = "macos"))]
pub fn pages(l: &[PathBuf], to: &Path) -> Result<(), String> {
    let mut all = vec![];
    for (i, p) in l.iter().enumerate() { let t = std::env::temp_dir().join(format!("isle-page-{}-{i}.jpg", std::process::id())); let _ = std::fs::remove_file(&t); let r = super::tidy::image(p, &t, 3000, 86); let b = std::fs::read(&t); let _ = std::fs::remove_file(&t); r?; all.push(b.map_err(|e| e.to_string())?); }
    std::fs::write(to, bound(&all).ok_or("One of those images cannot be read")?).map_err(|e| e.to_string())
}
/// JPEGs as they are, one on each page: a PDF can hold them without changing a byte.
#[cfg(any(not(target_os = "macos"), test))]
fn bound(all: &[Vec<u8>]) -> Option<Vec<u8>> {
    let mut out = b"%PDF-1.4\n%\xff\xff\xff\xff\n".to_vec(); let mut at = vec![];
    let mut put = |out: &mut Vec<u8>, head: String, body: Option<&[u8]>| { at.push(out.len()); out.extend(format!("{} 0 obj\n{head}\n", at.len()).bytes()); if let Some(b) = body { out.extend(b"stream\n"); out.extend(b); out.extend(b"\nendstream\n"); } out.extend(b"endobj\n"); };
    put(&mut out, "<</Type/Catalog/Pages 2 0 R>>".into(), None);
    put(&mut out, format!("<</Type/Pages/Count {}/Kids[{}]>>", all.len(), (0..all.len()).map(|i| format!("{} 0 R ", 3 + i * 3)).collect::<String>()), None);
    for (i, b) in all.iter().enumerate() {
        let (w, h, parts) = jpeg(b)?; let k = (842.0 / w.max(h) as f64).min(0.75); let (pw, ph, n) = (w as f64 * k, h as f64 * k, 3 + i * 3);
        put(&mut out, format!("<</Type/Page/Parent 2 0 R/MediaBox[0 0 {pw:.2} {ph:.2}]/Contents {} 0 R/Resources<</XObject<</I {} 0 R>>>>>>", n + 1, n + 2), None);
        let c = format!("q {pw:.2} 0 0 {ph:.2} 0 0 cm /I Do Q"); put(&mut out, format!("<</Length {}>>", c.len()), Some(c.as_bytes()));
        put(&mut out, format!("<</Type/XObject/Subtype/Image/Width {w}/Height {h}/BitsPerComponent 8/ColorSpace/{}/Filter/DCTDecode/Length {}>>", if parts == 1 { "DeviceGray" } else { "DeviceRGB" }, b.len()), Some(b));
    }
    let x = out.len(); out.extend(format!("xref\n0 {}\n0000000000 65535 f \n{}trailer\n<</Size {}/Root 1 0 R>>\nstartxref\n{x}\n%%EOF\n", at.len() + 1, at.iter().map(|a| format!("{a:010} 00000 n \n")).collect::<String>(), at.len() + 1).bytes()); Some(out)
}
/// Width, height and how many colours, from the header of a JPEG.
#[cfg(any(not(target_os = "macos"), test))]
fn jpeg(b: &[u8]) -> Option<(u32, u32, u8)> {
    if !b.starts_with(&[0xff, 0xd8]) { return None; } let mut i = 2;
    loop {
        while *b.get(i)? == 0xff && *b.get(i + 1)? == 0xff { i += 1; } if *b.get(i)? != 0xff { return None; }
        let (kind, n) = (*b.get(i + 1)?, u16::from_be_bytes([*b.get(i + 2)?, *b.get(i + 3)?]) as usize);
        if (0xc0..=0xcf).contains(&kind) && !matches!(kind, 0xc4 | 0xc8 | 0xcc) { let u = |o: usize| Some(u16::from_be_bytes([*b.get(i + o)?, *b.get(i + o + 1)?]) as u32); return Some((u(7)?, u(5)?, *b.get(i + 9)?)); }
        i += 2 + n;
    }
}

/// Where the Flick app is, if it is on this computer.
#[cfg(target_os = "macos")]
pub fn flick() -> Option<PathBuf> {
    unsafe extern "C" { fn isle_app(id: *const std::ffi::c_char, out: *mut u8, room: i32) -> i32; }
    let mut b = vec![0u8; 2048]; let n = unsafe { isle_app(c"dev.gizmobit.app".as_ptr(), b.as_mut_ptr(), b.len() as i32) }; (n > 0).then(|| PathBuf::from(String::from_utf8_lossy(&b[..n as usize]).into_owned()))
}
/// The program its own links open, as its installer wrote it down.
#[cfg(target_os = "windows")]
pub fn flick() -> Option<PathBuf> {
    ["HKCU", "HKLM"].iter().filter_map(|k| super::run("reg", &["query", &format!(r"{k}\Software\Classes\gizmobit\shell\open\command"), "/ve"])).find_map(|t| { let s = t.split('"').nth(1)?.trim_end_matches('\\').to_string(); let p = PathBuf::from(s); (p.extension().is_some_and(|e| e.eq_ignore_ascii_case("exe")) && p.is_file()).then_some(p) })
}
#[cfg(all(unix, not(target_os = "macos")))]
pub fn flick() -> Option<PathBuf> {
    let known = ["/usr/bin/gizmobit", "/usr/local/bin/gizmobit"].map(PathBuf::from).into_iter().find(|p| p.is_file()); if known.is_some() { return known; }
    // An AppImage: the entry it made for its links says where it lives.
    let name = super::run("xdg-mime", &["query", "default", "x-scheme-handler/gizmobit"])?; let name = name.trim(); if name.is_empty() || name.contains('/') { return None; }
    let home = std::env::var_os("XDG_DATA_HOME").map(PathBuf::from).or_else(|| std::env::var_os("HOME").map(|h| Path::new(&h).join(".local/share")));
    home.into_iter().chain([PathBuf::from("/usr/local/share"), PathBuf::from("/usr/share")]).find_map(|d| {
        let t = std::fs::read_to_string(d.join("applications").join(name)).ok()?; let e = t.lines().find_map(|l| l.strip_prefix("Exec="))?.trim(); let p = if let Some(r) = e.strip_prefix('"') { r.split('"').next()? } else { e.split(' ').next()? }; let p = PathBuf::from(p); p.is_file().then_some(p)
    })
}
/// Opens the files there with one of its moves. A Flick that is running takes them over from the second one, which goes away again.
pub fn start(app: &Path, action: &str, l: &[PathBuf]) -> bool {
    let mut a: Vec<std::ffi::OsString> = vec!["--background".into(), "--action".into(), action.into()]; a.extend(l.iter().map(Into::into));
    #[cfg(target_os = "macos")]
    { let mut o: Vec<std::ffi::OsString> = vec!["-n".into(), "-a".into(), app.into(), "--args".into()]; o.extend(a); quiet("/usr/bin/open", None, &o) }
    #[cfg(not(target_os = "macos"))]
    { std::process::Command::new(app).args(a).stdin(std::process::Stdio::null()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).spawn().map(|mut c| { std::thread::spawn(move || c.wait()); }).is_ok() }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn jpegs_are_bound_into_a_pdf() {
        let mut j = vec![0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xc0, 0, 17, 8, 0, 100, 0, 200, 3]; j.extend([0u8; 9]); assert_eq!(jpeg(&j), Some((200, 100, 3))); assert_eq!(jpeg(&j[..12]), None); assert_eq!(jpeg(b"\x89PNG"), None);
        let p = bound(&[j.clone(), j]).unwrap(); let t = String::from_utf8_lossy(&p); assert!(t.contains("/Count 2") && t.contains("[0 0 150.00 75.00]") && t.contains("xref\n0 9\n")); let x: usize = t[t.rfind("startxref\n").unwrap() + 10..].lines().next().unwrap().parse().unwrap(); assert!(p[x..].starts_with(b"xref"));
    }
}
