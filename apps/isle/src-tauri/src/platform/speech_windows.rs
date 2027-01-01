//! Speech on Windows: the system recogniser (`Windows.Media.SpeechRecognition`), streamed, and the system voice (SAPI).
//! It works only once the person has turned on "Online speech recognition", which a fresh PC has not. Until then, or whenever
//! it will not start or has no internet, Windows' own offline recogniser takes over by itself (speech_windows_here.rs).
//! Isle never turns that switch on for them: it sends their voice to Microsoft, so it is theirs to decide.
//! UNVERIFIED: type checked only, never run on a Windows PC yet.
//!
//! One thread per session owns the recogniser. Its callbacks only post to that thread's channel, so a late callback from an
//! old session lands in a closed channel, and there is exactly one place that can send the final text.
use super::voice_types::*;
use pure::Heard;
#[path = "speech_windows_here.rs"]
mod here_only;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender, TryRecvError};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use windows::core::{HRESULT, HSTRING, PCWSTR};
use windows::Foundation::{TimeSpan, TypedEventHandler};
use windows::Globalization::Language;
use windows::Media::SpeechRecognition::{SpeechRecognitionConfidence as Confidence, SpeechRecognitionResultStatus as Status, SpeechRecognitionScenario, SpeechRecognitionTopicConstraint, SpeechRecognizer};

// The page looks for the words "Windows is blocking the microphone" and "Online speech recognition" to offer the right button.
const ONLINE_OFF: &str = "Turn on Online speech recognition in Windows, then try again";
const MIC_OFF: &str = "Windows is blocking the microphone";
const MIC_NONE: &str = "No microphone found. Plug one in, or choose one in the Windows sound settings";
const NO_LANGUAGE: &str = "Windows has no dictation for this language. Add its speech pack in Settings > Time & language > Speech";
/// SPERR_SPEECH_PRIVACY_POLICY_NOT_ACCEPTED: the dictation topic is refused until "Online speech recognition" is on.
const PRIVACY_NOT_ACCEPTED: u32 = 0x8004_5509;
/// After `stop` the recogniser gets this long to settle its last words. Kept under the 700 ms the page allows.
const LAST_WORDS: Duration = Duration::from_millis(600);

enum Msg { Hypothesis(String), Result(String), Done(Status), Stop, Cancel }

/// How a session ends: silently, with everything heard, or with something to tell the person.
enum End { Silent, Final(String), Error(String) }
impl From<windows::core::Error> for End {
    fn from(e: windows::core::Error) -> Self { End::Error(plain(e.code())) }
}

static LIVE: Mutex<Option<Sender<Msg>>> = Mutex::new(None);
fn live() -> std::sync::MutexGuard<'static, Option<Sender<Msg>>> { LIVE.lock().unwrap_or_else(|e| e.into_inner()) }

fn plain(code: HRESULT) -> String {
    match code.0 as u32 {
        PRIVACY_NOT_ACCEPTED => ONLINE_OFF.into(),
        0x8007_0005 => MIC_OFF.into(), // E_ACCESSDENIED
        c => format!("Windows speech did not start (code {c:08X}). A key or a local speech server works instead"),
    }
}

fn plain_status(s: Status) -> String {
    match s {
        Status::TopicLanguageNotSupported | Status::GrammarLanguageMismatch => NO_LANGUAGE,
        Status::NetworkFailure => "Windows speech needs the internet, and it could not connect",
        Status::MicrophoneUnavailable => MIC_NONE,
        Status::AudioQualityFailure => "The microphone sound was too unclear",
        _ => "Windows speech stopped unexpectedly",
    }.into()
}

fn mta() {
    use windows::Win32::System::WinRT::{RoInitialize, RO_INIT_MULTITHREADED};
    let _ = unsafe { RoInitialize(RO_INIT_MULTITHREADED) }; // "already initialised" is fine
}

// ---- What Windows allows (its own settings, read only) ----
fn reg_dword(path: &str, value: &str) -> Option<u32> {
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD};
    let (mut v, mut n) = (0u32, 4u32);
    unsafe { RegGetValueW(HKEY_CURRENT_USER, &HSTRING::from(path), &HSTRING::from(value), RRF_RT_REG_DWORD, None, Some(&mut v as *mut u32 as *mut _), Some(&mut n)) }.is_ok().then_some(v)
}

/// The "Online speech recognition" switch. None: never set, so only trying will tell.
fn online_speech() -> Option<bool> {
    reg_dword("Software\\Microsoft\\Speech_OneCore\\Settings\\OnlineSpeechPrivacy", "HasAccepted").map(|v| v != 0)
}

/// Any of the three microphone switches (this PC, this person, desktop apps) is off.
fn mic_denied() -> bool {
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ};
    let root = "Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone";
    let apps = format!("{root}\\NonPackaged");
    let switches = [(HKEY_LOCAL_MACHINE, root), (HKEY_CURRENT_USER, root), (HKEY_CURRENT_USER, apps.as_str())];
    switches.iter().any(|&(hive, path)| {
        let mut buf = [0u16; 16];
        let mut n = std::mem::size_of_val(&buf) as u32;
        let ok = unsafe { RegGetValueW(hive, &HSTRING::from(path), &HSTRING::from("Value"), RRF_RT_REG_SZ, None, Some(buf.as_mut_ptr() as *mut _), Some(&mut n)) }.is_ok();
        ok && String::from_utf16_lossy(&buf).trim_end_matches('\0').eq_ignore_ascii_case("deny")
    })
}

/// Languages in which Windows can pick words out of a list, without its online service.
fn list_languages() -> Vec<String> {
    SpeechRecognizer::SupportedGrammarLanguages().map(|l| l.into_iter().filter_map(|x| x.LanguageTag().ok()).map(|t| t.to_string()).collect()).unwrap_or_default()
}
fn topic_languages() -> Vec<String> {
    SpeechRecognizer::SupportedTopicLanguages().map(|l| l.into_iter().filter_map(|x| x.LanguageTag().ok()).map(|t| t.to_string()).collect()).unwrap_or_default()
}

/// "en-IN": the language of the person's Windows.
fn own_language() -> String {
    windows::System::UserProfile::GlobalizationPreferences::Languages().and_then(|l| l.GetAt(0)).map(|t| t.to_string()).unwrap_or_default()
}
/// Is there a microphone at all? Asked before opening one, because the recognisers only answer with a number.
fn no_mic() -> bool {
    use windows::Win32::Media::Audio::{eCapture, eConsole, IMMDeviceEnumerator, MMDeviceEnumerator};
    use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_ALL};
    unsafe { CoCreateInstance::<_, IMMDeviceEnumerator>(&MMDeviceEnumerator, None, CLSCTX_ALL).is_ok_and(|all| all.GetDefaultAudioEndpoint(eCapture, eConsole).is_err()) }
}

/// The page of the Windows settings with the switch that only the person can turn.
pub fn open_settings(which: &str) -> Result<(), String> {
    super::control::open_url(match which { "speech" => "ms-settings:privacy-speech", "sound" => "ms-settings:sound", _ => "ms-settings:privacy-microphone" })
}

pub fn support() -> SpeechSupport {
    mta();
    let (online, denied, offline) = (online_speech() == Some(true) && !topic_languages().is_empty(), mic_denied(), here_only::can(""));
    let hint = if denied { MIC_OFF }
        else if no_mic() { MIC_NONE }
        else if online { "" }
        else if offline { "Works offline. Online speech recognition in Windows hears better" }
        else if !topic_languages().is_empty() { ONLINE_OFF }
        else { "Windows dictation is not available on this PC. Add a speech language in Settings > Time & language > Speech, or use a key" };
    SpeechSupport {
        available: online || offline,
        on_device: false, // not for certain: it is Microsoft's online recogniser once that is turned on
        here: !denied && !list_languages().is_empty(), // a list of words is heard on the PC itself
        sharp: false,
        permission: if denied { "denied" } else if online || offline { "granted" } else { "ask" },
        hint: hint.into(),
    }
}

/// Open the microphone and stream `isle://speech` events. Returns at once.
/// `here`: nothing may leave the PC. Then it hears only the words and phrases of `vocab`, which Windows does by itself.
/// Otherwise `vocab` is not used: the dictation topic has no place for a word list.
pub fn start(app: &AppHandle, lang: &str, vocab: &[String], _over: bool, here: bool) -> Result<(), String> {
    cancel();
    let list = here.then(|| vocab.to_vec());
    if here && vocab.is_empty() { return Err("Nothing to listen for".into()); }
    if mic_denied() { return Err(MIC_OFF.into()); }
    let (tx, rx) = channel();
    *live() = Some(tx.clone());
    let (app, lang) = (app.clone(), lang.to_string());
    std::thread::Builder::new().name("isle-speech".into()).spawn(move || session(&app, &lang, list.as_deref(), &tx, &rx)).map(|_| ()).map_err(|e| e.to_string())
}
/// The person finished: one last `final` event follows.
pub fn stop() { if let Some(tx) = live().as_ref() { let _ = tx.send(Msg::Stop); } }
/// Forget everything: no event follows.
pub fn cancel() { if let Some(tx) = live().take() { let _ = tx.send(Msg::Cancel); } }

fn session(app: &AppHandle, lang: &str, list: Option<&[String]>, tx: &Sender<Msg>, rx: &Receiver<Msg>) {
    mta();
    let mut rec = None;
    let mut end = listen(app, lang, list, tx, rx, &mut rec);
    // A cancel that raced with the end still wins.
    if rx.try_iter().any(|m| matches!(m, Msg::Cancel)) { end = End::Silent; }
    let last = match end {
        End::Silent => None,
        End::Final(text) => Some(SpeechEvent::Final { text, other: String::new() }),
        End::Error(text) => Some(SpeechEvent::Error { text }),
    };
    if let Some(e) = last { let _ = app.emit("isle://speech", e); }
    // Only after the text is out: letting go of the microphone may take a moment.
    if let Some(r) = rec {
        if let Ok(s) = r.ContinuousRecognitionSession() { let _ = s.CancelAsync(); }
        let _ = r.Close();
    }
}

fn listen(app: &AppHandle, lang: &str, list: Option<&[String]>, tx: &Sender<Msg>, rx: &Receiver<Msg>, keep: &mut Option<SpeechRecognizer>) -> End {
    if no_mic() { return End::Error(MIC_NONE.into()); }
    let online = list.is_some() || online_speech() == Some(true);
    let end = if online { run_session(app, lang, list, tx, rx, keep).unwrap_or_else(|e| e) } else { End::Error(ONLINE_OFF.into()) };
    // An error means that nothing was heard yet, so nothing is lost by hearing it on the PC instead.
    match end {
        End::Error(why) if list.is_none() => {
            if let Some(r) = keep.take() { let _ = r.Close(); }
            if here_only::can(lang) { here_only::run(app, lang, rx) } else { End::Error(why) }
        }
        end => end,
    }
}

/// Wait for a WinRT call while still hearing "stop" and "cancel", and never for ever.
macro_rules! wait {
    ($op:expr, $rx:expr) => {{
        let op = $op;
        let until = Instant::now() + Duration::from_secs(8);
        while op.Status()?.0 == 0 {
            match $rx.try_recv() {
                Ok(Msg::Cancel) | Err(TryRecvError::Disconnected) => { let _ = op.Cancel(); return Err(End::Silent); }
                Ok(Msg::Stop) => { let _ = op.Cancel(); return Err(End::Final(String::new())); }
                Ok(Msg::Done(s)) => return Err(End::Error(plain_status(s))),
                _ => {}
            }
            if Instant::now() > until { let _ = op.Cancel(); return Err(End::Error("Windows speech took too long to start".into())); }
            std::thread::sleep(Duration::from_millis(4));
        }
        op.GetResults()?
    }};
}

fn run_session(app: &AppHandle, lang: &str, list: Option<&[String]>, tx: &Sender<Msg>, rx: &Receiver<Msg>, keep: &mut Option<SpeechRecognizer>) -> Result<End, End> {
    // The words of a list are English, whatever language the person dictates in.
    let english = list.and_then(|_| pure::pick_language("en-US", &list_languages()));
    let rec = if let Some(tag) = english { SpeechRecognizer::Create(&Language::CreateLanguage(&HSTRING::from(tag))?)? } else if lang.trim().is_empty() { SpeechRecognizer::new()? } else {
        let tag = pure::pick_language(lang, &topic_languages()).ok_or_else(|| End::Error(plain_status(Status::TopicLanguageNotSupported)))?;
        SpeechRecognizer::Create(&Language::CreateLanguage(&HSTRING::from(tag))?)?
    };
    let rec = &*keep.insert(rec);
    match list {
        Some(words) => {
            // Made with some list of texts that Windows has at hand, then given its own words: that way no further library is needed.
            let list = windows::Media::SpeechRecognition::SpeechRecognitionListConstraint::Create(&windows::Globalization::Calendar::new()?.Languages()?)?;
            let commands = list.Commands()?;
            commands.Clear()?;
            for w in words { commands.Append(&HSTRING::from(w.as_str()))?; }
            rec.Constraints()?.Append(&list)?;
        }
        None => rec.Constraints()?.Append(&SpeechRecognitionTopicConstraint::Create(SpeechRecognitionScenario::Dictation, &HSTRING::from("dictation"))?)?,
    }
    let compiled = wait!(rec.CompileConstraintsAsync()?, rx).Status()?;
    if compiled != Status::Success { return Err(End::Error(plain_status(compiled))); }

    let talk = rec.ContinuousRecognitionSession()?;
    // A thinking pause must not end the session (Windows gives up after about 20 s of silence). It may refuse a longer time.
    let _ = talk.SetAutoStopSilenceTimeout(TimeSpan { Duration: 60 * 10_000_000 });
    let post = tx.clone();
    rec.HypothesisGenerated(&TypedEventHandler::new(move |_, a: windows::core::Ref<windows::Media::SpeechRecognition::SpeechRecognitionHypothesisGeneratedEventArgs>| {
        let _ = post.send(Msg::Hypothesis(a.ok()?.Hypothesis()?.Text()?.to_string()));
        Ok(())
    }))?;
    let post = tx.clone();
    talk.ResultGenerated(&TypedEventHandler::new(move |_, a: windows::core::Ref<windows::Media::SpeechRecognition::SpeechContinuousRecognitionResultGeneratedEventArgs>| {
        let r = a.ok()?.Result()?;
        // Rejected means "not speech": it still clears the guess that was on show.
        let text = if r.Confidence()? == Confidence::Rejected { String::new() } else { r.Text()?.to_string() };
        let _ = post.send(Msg::Result(text));
        Ok(())
    }))?;
    let post = tx.clone();
    talk.Completed(&TypedEventHandler::new(move |_, a: windows::core::Ref<windows::Media::SpeechRecognition::SpeechContinuousRecognitionCompletedEventArgs>| {
        let _ = post.send(Msg::Done(a.ok()?.Status()?));
        Ok(())
    }))?;
    wait!(talk.StartAsync()?, rx);
    let say = |e: SpeechEvent| { let _ = app.emit("isle://speech", e); };
    say(SpeechEvent::Ready { clean: false });

    let meter = level_meter();
    let mut heard = Heard::default();
    let mut finish: Option<Instant> = None;
    let mut last_level = Instant::now();
    loop {
        let wait = match finish {
            Some(at) => match at.checked_duration_since(Instant::now()) { Some(d) => d, None => return Ok(End::Final(heard.text())) },
            None if meter.is_some() => Duration::from_millis(50),
            None => Duration::from_secs(3600),
        };
        match rx.recv_timeout(wait) {
            Ok(Msg::Hypothesis(t)) => { heard.guess(t); if finish.is_none() { say(SpeechEvent::Partial { text: heard.text(), firm: heard.firm(), whole: false }); } }
            Ok(Msg::Result(t)) => { heard.settle(&t); if finish.is_none() { say(SpeechEvent::Partial { text: heard.text(), firm: heard.firm(), whole: false }); } }
            Ok(Msg::Done(s)) => {
                let text = heard.text();
                // Ended by itself after a long silence, or as asked: what was heard counts. Words are never thrown away.
                let fine = finish.is_some() || !text.is_empty() || matches!(s, Status::Success | Status::TimeoutExceeded | Status::UserCanceled);
                return Ok(if fine { End::Final(text) } else { End::Error(plain_status(s)) });
            }
            Ok(Msg::Stop) => if finish.is_none() { finish = Some(Instant::now() + LAST_WORDS); let _ = talk.StopAsync(); },
            Ok(Msg::Cancel) | Err(RecvTimeoutError::Disconnected) => return Ok(End::Silent),
            Err(RecvTimeoutError::Timeout) => {}
        }
        if let (None, Some(m)) = (finish, &meter) {
            if last_level.elapsed() >= Duration::from_millis(48) {
                last_level = Instant::now();
                // Peaks of normal speech are small; the square root spreads them over the range the page draws.
                if let Ok(p) = unsafe { m.GetPeakValue() } { say(SpeechEvent::Level { level: p.clamp(0.0, 1.0).sqrt() }); }
            }
        }
    }
}

/// The recogniser reports no loudness, but Windows meters the microphone itself while anyone records from it.
fn level_meter() -> Option<windows::Win32::Media::Audio::Endpoints::IAudioMeterInformation> {
    use windows::Win32::Media::Audio::{eCapture, eConsole, IMMDeviceEnumerator, MMDeviceEnumerator};
    use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_ALL};
    unsafe {
        let all: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
        all.GetDefaultAudioEndpoint(eCapture, eConsole).ok()?.Activate(CLSCTX_ALL, None).ok()
    }
}

// ---- The system voice ----
/// The newest thing to say. A speaking thread stops as soon as it is no longer the newest.
static SAYING: AtomicU64 = AtomicU64::new(0);

/// Read `text` aloud with the system voice, replacing whatever is being said.
/// The system chooses the voice here, so there is nothing to pick from yet.
pub fn saying() -> bool { false }
pub fn say(text: &str, _voice: &str) {
    let me = SAYING.fetch_add(1, Ordering::SeqCst) + 1;
    let text = HSTRING::from(text);
    let _ = std::thread::Builder::new().name("isle-voice".into()).spawn(move || { mta(); let _ = unsafe { speak(&text, me) }; });
}
pub fn say_stop() { SAYING.fetch_add(1, Ordering::SeqCst); }

unsafe fn speak(text: &HSTRING, me: u64) -> windows::core::Result<()> {
    use windows::Win32::Foundation::WAIT_OBJECT_0;
    use windows::Win32::Media::Speech::{ISpVoice, SpVoice, SPF_ASYNC, SPF_IS_NOT_XML, SPF_PURGEBEFORESPEAK};
    use windows::Win32::System::{Com::{CoCreateInstance, CLSCTX_ALL}, Threading::WaitForSingleObject};
    let voice: ISpVoice = CoCreateInstance(&SpVoice, None, CLSCTX_ALL)?;
    let current = || SAYING.load(Ordering::SeqCst) == me;
    if !current() { return Ok(()); }
    // IS_NOT_XML: the text may come from a web page or a model, and must not be read as voice commands.
    voice.Speak(text, (SPF_ASYNC.0 | SPF_IS_NOT_XML.0) as u32, None)?;
    let done = voice.SpeakCompleteEvent();
    let until = Instant::now() + Duration::from_secs(300);
    while current() && Instant::now() < until {
        if WaitForSingleObject(done, 40) == WAIT_OBJECT_0 { return Ok(()); }
    }
    voice.Speak(PCWSTR::null(), (SPF_ASYNC.0 | SPF_PURGEBEFORESPEAK.0) as u32, None)
}

mod pure {
    /// Finished sentences, plus the recogniser's current guess for the one being said.
    #[derive(Default)]
    pub struct Heard { done: String, now: String }
    impl Heard {
        pub fn guess(&mut self, t: String) { self.now = t; }
        pub fn settle(&mut self, t: &str) { self.done = join(&self.done, t); self.now.clear(); }
        pub fn text(&self) -> String { join(&self.done, &self.now) }
        /// Windows does not change these any more.
        pub fn firm(&self) -> String { self.done.clone() }
    }
    fn join(a: &str, b: &str) -> String {
        let (a, b) = (a.trim(), b.trim());
        if a.is_empty() || b.is_empty() { format!("{a}{b}") } else { format!("{a} {b}") }
    }

    /// The installed dictation language for "en-GB": the same tag, else the same language from another country.
    pub fn pick_language(want: &str, have: &[String]) -> Option<String> {
        let w = want.trim().replace('_', "-").to_lowercase();
        let base = |t: &str| t.split('-').next().unwrap_or("").to_lowercase();
        have.iter().find(|h| h.to_lowercase() == w).or_else(|| have.iter().find(|h| base(h) == base(&w))).cloned()
    }

    /// How SAPI names a language, best match first: the country's own number, then the language's.
    pub fn sapi_languages(tag: &str) -> Vec<&'static str> {
        let t = tag.trim().replace('_', "-").to_lowercase();
        let exact = match t.as_str() {
            "en-us" => Some("409"), "en-gb" => Some("809"), "en-au" => Some("C09"), "en-ca" => Some("1009"), "en-in" => Some("4009"),
            "fr-fr" => Some("40C"), "fr-ca" => Some("C0C"), "de-de" => Some("407"), "es-es" => Some("C0A"), "es-mx" => Some("80A"), "it-it" => Some("410"),
            "ja-jp" => Some("411"), "zh-cn" | "zh-hans-cn" => Some("804"), "zh-tw" | "zh-hant-tw" => Some("404"), "pt-br" => Some("416"), "pt-pt" => Some("816"), "ko-kr" => Some("412"), _ => None,
        };
        // Recognisers list the plain language as well ("409;9"); where one does not, its best known country is tried.
        let wide: &[&str] = match t.split('-').next().unwrap_or("") {
            "en" => &["9", "409", "809"], "fr" => &["C", "40C"], "de" => &["7", "407"], "es" => &["A", "C0A"], "it" => &["10", "410"], "ja" => &["11", "411"],
            "zh" if t.contains("tw") || t.contains("hant") => &["404"], "zh" => &["804"], "pt" => &["16", "416"], "ko" => &["12", "412"], _ => &[],
        };
        exact.into_iter().chain(wide.iter().copied().filter(|w| Some(*w) != exact)).collect()
    }

    #[cfg(test)]
    mod tests {
        use super::*;
        #[test]
        fn sapi_gets_the_country_then_the_language() {
            assert_eq!(sapi_languages("en-IN"), ["4009", "9", "409", "809"]);
            assert_eq!(sapi_languages("en_us"), ["409", "9", "809"]);
            assert_eq!(sapi_languages("zh-TW"), ["404"]);
            assert_eq!(sapi_languages("de"), ["7", "407"]);
            assert!(sapi_languages("").is_empty() && sapi_languages("xx-YY").is_empty());
        }
        #[test]
        fn partials_carry_the_whole_text() {
            let mut h = Heard::default();
            assert_eq!(h.text(), "");
            h.guess("open".into()); h.guess("open the".into());
            assert_eq!(h.text(), "open the");
            h.settle("Open the door.");
            assert_eq!(h.text(), "Open the door.");
            h.guess("then ".into());
            assert_eq!(h.text(), "Open the door. then");
            h.settle(""); // rejected: the guess goes, the rest stays
            assert_eq!(h.text(), "Open the door.");
        }
        #[test]
        fn a_language_falls_back_to_its_other_country() {
            let have = ["en-US".to_string(), "fr-FR".into()];
            assert_eq!(pick_language("en-us", &have).as_deref(), Some("en-US"));
            assert_eq!(pick_language("en_IN", &have).as_deref(), Some("en-US"));
            assert_eq!(pick_language("fr", &have).as_deref(), Some("fr-FR"));
            assert_eq!(pick_language("de-DE", &have), None);
        }
    }
}

// The better ear runs on Apple's chips only so far (src/ear.rs).
pub fn ear_can() -> bool { false }
pub fn ear_warm() -> bool { false }
pub fn ear_leave() {}
