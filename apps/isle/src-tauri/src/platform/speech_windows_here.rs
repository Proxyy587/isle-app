//! Dictation that Windows does on the PC itself, with the recogniser it has always shipped (SAPI). It needs no switch, no
//! account and no internet, so it is what a fresh PC uses. The online recogniser (speech_windows.rs) hears better, and is
//! used as soon as the person has turned it on in Windows.
//! UNVERIFIED: type checked only, never run on a Windows PC yet.
use super::{level_meter, pure::{self, Heard}, End, Msg, LAST_WORDS, MIC_NONE};
use crate::platform::voice_types::SpeechEvent;
use std::sync::mpsc::{Receiver, TryRecvError};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use windows::core::{Interface, Result, HSTRING, IUnknown, PWSTR};
use windows::Win32::Media::Speech::*;
use windows::Win32::System::Com::{CoCreateInstance, CoTaskMemFree, CLSCTX_ALL};

/// The recogniser for "en-GB": that one, else the same language from another country. With no language asked for, the
/// person's own, else any.
fn engine(lang: &str) -> Option<ISpObjectToken> {
    let first = |needs: &str| unsafe {
        let all: ISpObjectTokenCategory = CoCreateInstance(&SpObjectTokenCategory, None, CLSCTX_ALL).ok()?;
        all.SetId(SPCAT_RECOGNIZERS, false).ok()?;
        let mut one = None;
        all.EnumTokens(&HSTRING::from(needs), &HSTRING::new()).ok()?.Next(1, &mut one, None).ok()?;
        one
    };
    let mine = if lang.trim().is_empty() { super::own_language() } else { lang.to_string() };
    let found = pure::sapi_languages(&mine).iter().find_map(|id| first(&format!("Language={id}")));
    if found.is_none() && lang.trim().is_empty() { first("") } else { found }
}
pub fn can(lang: &str) -> bool { engine(lang).is_some() }

const fn feature(e: SPEVENTENUM) -> u64 { (1u64 << e.0) | (1 << 30) | (1 << 33) } // the last two are SAPI's own check bits

unsafe fn words(r: &ISpRecoResult) -> String {
    let mut p = PWSTR::null();
    if r.GetText(u32::MAX, u32::MAX, true, &mut p, None).is_err() || p.is_null() { return String::new(); } // MAX: the whole phrase
    let text = p.to_string().unwrap_or_default();
    CoTaskMemFree(Some(p.0 as *const _));
    text
}

/// Hear until told to stop. Runs on the session's own thread, like the online recogniser.
pub fn run(app: &AppHandle, lang: &str, rx: &Receiver<Msg>) -> End {
    let Some(engine) = engine(lang) else { return End::Error(super::NO_LANGUAGE.into()) };
    unsafe { hear(app, &engine, rx) }.unwrap_or_else(|e| End::Error(super::plain(e.code())))
}

unsafe fn hear(app: &AppHandle, engine: &ISpObjectToken, rx: &Receiver<Msg>) -> Result<End> {
    let rec: ISpRecognizer = CoCreateInstance(&SpInprocRecognizer, None, CLSCTX_ALL)?;
    rec.SetRecognizer(engine)?;
    // Without a device of its own this is the microphone chosen in Windows, also when that changes later.
    let mic: IUnknown = CoCreateInstance(&SpMMAudioIn, None, CLSCTX_ALL)?;
    if rec.SetInput(&mic, true).is_err() { return Ok(End::Error(MIC_NONE.into())); }
    let ctx = rec.CreateRecoContext()?;
    ctx.SetNotifyWin32Event()?;
    let want = feature(SPEI_RECOGNITION) | feature(SPEI_HYPOTHESIS) | feature(SPEI_FALSE_RECOGNITION);
    ctx.SetInterest(want, want)?;
    let grammar = ctx.CreateGrammar(1)?;
    grammar.LoadDictation(None, SPLO_STATIC)?;
    grammar.SetDictationState(SPRS_ACTIVE)?;
    rec.SetRecoState(SPRST_ACTIVE)?;
    let say = |e: SpeechEvent| { let _ = app.emit("isle://speech", e); };
    say(SpeechEvent::Ready { clean: false });

    let (meter, mut heard) = (level_meter(), Heard::default());
    let (mut finish, mut last_level) = (None::<Instant>, Instant::now());
    let end = loop {
        match rx.try_recv() {
            Ok(Msg::Cancel) | Err(TryRecvError::Disconnected) => break End::Silent,
            Ok(Msg::Stop) => finish = finish.or(Some(Instant::now() + LAST_WORDS)),
            _ => {}
        }
        if finish.is_some_and(|at| Instant::now() >= at) { break End::Final(heard.text()); }
        let _ = ctx.WaitForNotifyEvent(40);
        let mut fresh = false;
        loop {
            let (mut e, mut n) = (SPEVENT::default(), 0u32);
            if ctx.GetEvents(1, &mut e, &mut n).is_err() || n == 0 { break; }
            // The low half says what happened, the high half what `lParam` is. An object is ours to let go of.
            let (what, holds) = (e._bitfield & 0xFFFF, e._bitfield >> 16);
            let result = (holds == SPET_LPARAM_IS_OBJECT.0 && e.lParam.0 != 0).then(|| IUnknown::from_raw(e.lParam.0 as *mut _)).and_then(|o| o.cast::<ISpRecoResult>().ok());
            match (SPEVENTENUM(what), result) {
                (SPEI_HYPOTHESIS, Some(r)) => heard.guess(words(&r)),
                (SPEI_RECOGNITION, Some(r)) => heard.settle(&words(&r)),
                (SPEI_FALSE_RECOGNITION, _) => heard.settle(""), // not speech after all: only the guess goes
                _ => continue,
            }
            fresh = true;
        }
        if finish.is_some() { continue; }
        if fresh { say(SpeechEvent::Partial { text: heard.text(), firm: heard.firm(), whole: false }); }
        if let Some(m) = meter.as_ref().filter(|_| last_level.elapsed() >= Duration::from_millis(48)) {
            last_level = Instant::now();
            if let Ok(p) = m.GetPeakValue() { say(SpeechEvent::Level { level: p.clamp(0.0, 1.0).sqrt() }); }
        }
    };
    let _ = grammar.SetDictationState(SPRS_INACTIVE);
    let _ = rec.SetRecoState(SPRST_INACTIVE_WITH_PURGE); // lets go of the microphone
    Ok(end)
}
