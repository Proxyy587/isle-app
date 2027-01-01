//! "Send with Isle" in the menu of every file: Finder's right click, and the Services menu of any app that has files selected.
//! The entry itself is in Info.plist (NSServices); macOS hands the files over here, and starts Isle first when it is closed.
use objc2::rc::Retained;
use objc2::runtime::{AnyObject, NSObject};
use objc2::{define_class, msg_send, ClassType};
use objc2_app_kit::NSPasteboard;
use tauri::AppHandle;

define_class!(
    #[unsafe(super(NSObject))]
    #[name = "IsleServices"]
    struct Services;
    impl Services {
        #[unsafe(method(sendFiles:userData:error:))]
        fn send_files(&self, board: &NSPasteboard, _data: *mut AnyObject, _error: *mut *mut AnyObject) {
            let mut paths = vec![];
            unsafe {
                let list: *mut AnyObject = msg_send![board, propertyListForType: super::ns_str("NSFilenamesPboardType")];
                let n: usize = if list.is_null() { 0 } else { msg_send![list, count] };
                for i in 0..n {
                    let s: *mut AnyObject = msg_send![list, objectAtIndex: i];
                    let c: *const std::ffi::c_char = msg_send![s, UTF8String];
                    if !c.is_null() { paths.push(std::ffi::CStr::from_ptr(c).to_string_lossy().into_owned()); }
                }
            }
            crate::given(paths);
        }
    }
);

#[link(name = "AppKit", kind = "framework")]
extern "C" { fn NSRegisterServicesProvider(provider: *mut AnyObject, name: *mut AnyObject); }

/// Once, at the start, on the main thread. The object stays for as long as Isle runs.
pub fn start(_app: &AppHandle) {
    objc2::rc::autoreleasepool(|_| unsafe {
        let s: Retained<Services> = msg_send![Services::class(), new];
        NSRegisterServicesProvider(Retained::into_raw(s).cast(), super::ns_str("Isle"));
    });
}
