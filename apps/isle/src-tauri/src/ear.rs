//! The better ear: an open speech model, fetched once when the person asks for it, checked, and then used on this
//! computer without the network and without anybody's tokens. How it hears is in platform/ear_macos.*.
use crate::natural::{fetch, here, Piece};
use crate::platform::speech;
use serde::Serialize;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering::SeqCst};
use tauri::ipc::Channel;

/// One exact version, so what is downloaded is what was checked. Parakeet TDT 0.6b v3 by NVIDIA, tuned by Moondream,
/// made ready for Apple's chips by FluidInference. CC BY 4.0.
const FROM: &str = "https://huggingface.co/FluidInference/parakeet-ultra-coreml/resolve/95eaa59a39d4394f047a4dc5cce480388a60d1b6";
macro_rules! p { ($n:literal, $s:literal, $h:literal) => { Piece { name: $n, path: $n, part: None, size: $s, sha: $h } } }
/// Small ones first, so a missing connection shows at once.
const PIECES: [Piece; 17] = [
    p!("Decoder.mlmodelc/analytics/coremldata.bin", 243, "fe92b6cfaa012abd5248c0bc877832f19807015abffc60d87b8ccc8ccb48b3b5"),
    p!("Encoder.mlmodelc/analytics/coremldata.bin", 243, "d87101d824d6723cf95304da33755c3c60e762663b9ef2b0c4bd0aa166a09a0d"),
    p!("JointDecisionv3.mlmodelc/analytics/coremldata.bin", 243, "68d38ca646aebafa7a9329e2efda50f5767c49e89fdb5f77f212072bb66f97c4"),
    p!("Preprocessor.mlmodelc/analytics/coremldata.bin", 243, "c9beeb989c8d66f8be11df59bc6df277ec76cee404f6865b46243835ef562f6d"),
    p!("Preprocessor.mlmodelc/coremldata.bin", 486, "dbde3f2300842c1fd51ef3ff948a0bcffe65ffd2dca10707f2509f32c1d65b1d"),
    p!("Encoder.mlmodelc/coremldata.bin", 514, "397a84a4062f563cbc5f56077c674f09a61d85be5090f61d2f1932afb92ac0fe"),
    p!("Decoder.mlmodelc/coremldata.bin", 560, "3b06e66768f0df7e21795f50e2b29300e33eeb1a2579dc42c695279c2d308497"),
    p!("JointDecisionv3.mlmodelc/coremldata.bin", 592, "5e3af5a4ce686f6c237cadbd9284e10d333bc0e1546633cd0e430e6194044bc4"),
    p!("JointDecisionv3.mlmodelc/model.mil", 11_777, "791b3c3cf3eb2079c84623fc880f6bba008d1366e5f8b03e9a8ed8bd4d7194a0"),
    p!("Decoder.mlmodelc/model.mil", 13_110, "956f600207f88396017ca5c96cfa3acd5bfee60835a5b44b762e033a8fb28955"),
    p!("Preprocessor.mlmodelc/model.mil", 28_181, "4b8518a956450fec57f06c2a21bdffc26973f7f1fa6842fb38fe917f896b6b93"),
    p!("parakeet_vocab.json", 151_122, "7ec60e05f1b24480736ec0eed40900f4626bce1fa9a60fd700ec7e2a59198735"),
    p!("Preprocessor.mlmodelc/weights/weight.bin", 491_072, "129b76e3aeafa8afa3ea76d995b964b145fe83700d579f6ff42c4c38fa0968ea"),
    p!("Encoder.mlmodelc/model.mil", 1_002_653, "f5d601568a4171d99a314c0fe3f6bc67715da2623732a3fb566e050ea83e5848"),
    p!("JointDecisionv3.mlmodelc/weights/weight.bin", 12_642_764, "3f310b85b82341c53ec383025ab094a4e462ee1c592e1ad7c6bfe39cff66ca25"),
    p!("Decoder.mlmodelc/weights/weight.bin", 23_604_992, "02a0d219f281b9665bc10c8768649403b2eebbbf4b44c627041d948e0de11bb4"),
    p!("Encoder.mlmodelc/weights/weight.bin", 594_211_328, "315ba01f33cadbf601d43ac7f5c86208b7aa75fdaa34705c9869d5abe3521c9b"),
];

pub fn folder() -> PathBuf { crate::platform::app_data_dir().join("ear") }
pub fn whole() -> bool { let d = folder(); PIECES.iter().all(|p| here(&d, p)) }

#[derive(Serialize)]
pub struct State { /** This computer can use it. */ can: bool, ready: bool, bytes: u64 }
#[tauri::command]
pub async fn ear_state() -> State { State { can: speech::ear_can(), ready: whole(), bytes: PIECES.iter().map(|p| p.size).sum() } }

static BUSY: AtomicBool = AtomicBool::new(false);
static STOP: AtomicBool = AtomicBool::new(false);

/// Fetches what is missing and makes it ready. `on` hears how far it is, from 0 to 1; at 1 the computer still has to
/// prepare the model for its chip, which takes some seconds the first time.
#[tauri::command]
pub async fn ear_get(on: Channel<f64>) -> Result<(), String> {
    if !speech::ear_can() { return Err("This needs a Mac with an Apple chip and macOS 14 or later".into()); }
    if BUSY.swap(true, SeqCst) { return Err("It is already being downloaded".into()); }
    STOP.store(false, SeqCst);
    let r = tauri::async_runtime::spawn_blocking(move || {
        let (d, all, mut done) = (folder(), PIECES.iter().map(|p| p.size).sum::<u64>() as f64, 0);
        for p in &PIECES {
            if !here(&d, p) {
                if let Some(up) = d.join(p.name).parent() { std::fs::create_dir_all(up).map_err(|_| "Isle could not make a folder for it")?; }
                fetch(&d, FROM, p, &STOP, &mut |n| { let _ = on.send((done + n) as f64 / all); })?;
            }
            done += p.size;
        }
        let _ = on.send(1.0);
        if speech::ear_warm() { Ok(()) } else { Err("This Mac could not start the model. Isle goes on with the built-in one".to_string()) }
    }).await.map_err(|e| e.to_string());
    BUSY.store(false, SeqCst);
    r?
}
#[tauri::command]
pub fn ear_get_stop() { STOP.store(true, SeqCst); }

/// Takes only Isle's own files away, so nothing else in there can be lost.
#[tauri::command]
pub async fn ear_remove() -> Result<(), String> {
    speech::ear_leave();
    let d = folder();
    for p in &PIECES { let f = d.join(p.name); if f.exists() { std::fs::remove_file(f).map_err(|_| "Isle could not remove it")?; } }
    for p in &PIECES { let mut up = std::path::Path::new(p.name).parent(); while let Some(x) = up.filter(|x| !x.as_os_str().is_empty()) { let _ = std::fs::remove_dir(d.join(x)); up = x.parent(); } }
    let _ = std::fs::remove_dir(d);
    Ok(())
}
