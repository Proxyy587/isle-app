fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") { swift() }
    tauri_build::build()
}

/// Compiles the Swift part of the macOS layer. Swift comes with the same developer tools as the linker, so this needs
/// nothing extra. Everything newer than the oldest macOS Isle runs on is linked weakly: it is simply absent there.
fn swift() {
    use std::process::Command;
    let files = ["src/platform/native_macos.swift", "src/platform/ear_macos.swift", "src/platform/calendar_macos.swift", "src/platform/place_macos.swift", "src/platform/shelf_macos.swift"];
    for f in files { println!("cargo:rerun-if-changed={f}"); }
    println!("cargo:rerun-if-changed=build.rs");
    let out = std::env::var("OUT_DIR").unwrap();
    let arch = if std::env::var("CARGO_CFG_TARGET_ARCH").unwrap() == "aarch64" { "arm64" } else { "x86_64" };
    let xcrun = |args: &[&str]| Command::new("xcrun").args(args).output().ok().filter(|o| o.status.success()).map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string()).unwrap_or_default();
    let sdk: u32 = xcrun(&["--sdk", "macosx", "--show-sdk-version"]).split('.').next().and_then(|v| v.parse().ok()).unwrap_or(0);
    let mut c = Command::new("xcrun");
    c.args(["--sdk", "macosx", "swiftc", "-O", "-parse-as-library", "-emit-library", "-static", "-module-name", "IsleNative", "-target", &format!("{arch}-apple-macosx12.0"), "-Xfrontend", "-disable-all-autolinking", "-runtime-compatibility-version", "none"]);
    // The newer speech engine needs the macOS 26 developer tools. With older ones Isle still builds and uses the earlier engine.
    if sdk >= 26 { c.args(["-D", "NEW_SPEECH"]); } else { println!("cargo:warning=built without the macOS 26 speech engine: these developer tools are older"); }
    let ok = c.args(files).args(["-o", &format!("{out}/libislenative.a")]).status().is_ok_and(|s| s.success());
    assert!(ok, "swiftc could not compile {files:?}");
    println!("cargo:rustc-link-search=native={out}");
    println!("cargo:rustc-link-lib=static=islenative");
    let lib = xcrun(&["--sdk", "macosx", "--show-sdk-path"]) + "/usr/lib/swift";
    println!("cargo:rustc-link-search=native={lib}");
    // The compiler names the parts of Swift it wants inside the library; which ones depends on its version.
    let named = Command::new("xcrun").args(["nm", "-u", &format!("{out}/libislenative.a")]).output().map(|o| String::from_utf8_lossy(&o.stdout).to_string()).unwrap_or_default();
    let mut libs: Vec<&str> = named.lines().filter_map(|l| l.trim().strip_prefix("__swift_FORCE_LOAD_$_")).filter(|l| !l.contains("$_")).collect();
    libs.extend(["swiftCore", "swift_Concurrency", "swiftFoundation", "swiftDispatch", "swiftObjectiveC"]);
    libs.sort();
    libs.dedup();
    for l in libs {
        if std::path::Path::new(&format!("{lib}/lib{l}.tbd")).exists() { println!("cargo:rustc-link-arg=-Wl,-weak-l{l}"); }
    }
    for f in ["Speech", "ScreenCaptureKit", "AVFoundation", "AVFAudio", "CoreMedia", "ImageIO", "CoreGraphics", "Foundation", "AppKit", "WebKit", "PDFKit", "EventKit", "CoreML", "QuickLookThumbnailing"] { println!("cargo:rustc-link-arg=-Wl,-weak_framework,{f}"); }
    println!("cargo:rustc-link-arg=-Wl,-rpath,/usr/lib/swift");
}
