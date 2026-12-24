//! The whole path from a question to its events, against a small server on this computer.
use super::*;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::mpsc::{channel, Receiver};

const OK: &str = "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nConnection: close\r\n\r\n";

/// Serves `n` requests with `f(number, request, connection)`; gives its address.
fn server(n: usize, f: impl Fn(usize, String, TcpStream) + Send + 'static) -> String {
    let l = TcpListener::bind("127.0.0.1:0").unwrap();
    let at = format!("http://{}/v1", l.local_addr().unwrap());
    std::thread::spawn(move || for i in 0..n {
        let (mut s, _) = l.accept().unwrap();
        let (mut got, mut b) = (Vec::new(), [0u8; 65536]);
        loop {
            let k = s.read(&mut b).unwrap_or(0);
            got.extend_from_slice(&b[..k]);
            let t = String::from_utf8_lossy(&got).to_string();
            let want = t.to_lowercase().split("content-length: ").nth(1).and_then(|x| x.lines().next()?.trim().parse::<usize>().ok()).unwrap_or(0);
            if k == 0 || t.find("\r\n\r\n").is_some_and(|h| got.len() >= h + 4 + want) { f(i, t, s); break; }
        }
    });
    at
}
fn question(id: &str, provider: &str, model: &str, turns: &[(&str, &str)]) -> Ask {
    Ask { id: id.into(), provider: provider.into(), model: model.into(), system: "Be brief.".into(), turns: turns.iter().map(|(r, t)| Turn { role: r.to_string(), text: t.to_string(), image: None }).collect(), max_tokens: 200, what: String::new(), day: "2026-01-01".into(), hour: None }
}
fn listen(ask: Ask, base: &str) -> Receiver<(Instant, BrainEvent)> {
    let (tx, rx) = channel();
    let tx = Mutex::new(tx);
    let mut keys = store::Store { base: base.into(), ..Default::default() };
    keys.keys.insert("custom".into(), "secret-key-1".into());
    begin(ask, keys, Box::new(move |e| { let _ = tx.lock().unwrap().send((Instant::now(), e)); }));
    rx
}
/// All text, the last event as "done" or the error, and how many last events there were.
fn all(rx: Receiver<(Instant, BrainEvent)>) -> (String, String, usize) {
    let (mut t, mut last, mut n) = (String::new(), String::new(), 0);
    while let Ok((_, e)) = rx.recv_timeout(Duration::from_secs(20)) {
        match e { BrainEvent::Delta { text, .. } => { assert_eq!(n, 0, "text after the end"); t += &text } BrainEvent::Done { .. } => { last = "done".into(); n += 1 } BrainEvent::Error { text, .. } => { last = text; n += 1 } }
    }
    (t, last, n)
}
fn delta(t: &str) -> String { format!("data: {}\n\n", serde_json::json!({ "choices": [{ "delta": { "content": t } }] })) }

#[test]
fn streams_text_split_anywhere() {
    let at = server(1, |_, req, mut s| {
        assert!(req.starts_with("POST /v1/chat/completions"), "{req}");
        assert!(req.contains("Bearer secret-key-1") && req.contains("Be brief."));
        s.write_all(OK.as_bytes()).unwrap();
        let body = format!(": hello\n\n{}data: {{\"choices\":[{{\"delta\":{{\"reasoning\":\"secret thought\"}}}}]}}\n\n{}data: [DONE]\n\n", delta("Olá 🌊 "), delta("ñandú"));
        for c in body.as_bytes().chunks(7) { s.write_all(c).unwrap(); s.flush().unwrap(); std::thread::sleep(Duration::from_millis(1)); }
    });
    assert_eq!(all(listen(question("a", "custom", "m", &[("user", "hi")]), &at)), ("Olá 🌊 ñandú".into(), "done".into(), 1));
}

#[test]
fn text_arrives_while_the_answer_is_still_being_written() {
    let at = server(1, |_, _, mut s| {
        s.write_all((OK.to_string() + &delta("one")).as_bytes()).unwrap();
        std::thread::sleep(Duration::from_millis(900));
        let _ = s.write_all((delta("two") + "data: [DONE]\n\n").as_bytes());
    });
    let rx = listen(question("b", "custom", "m", &[("user", "hi")]), &at);
    let first = rx.recv_timeout(Duration::from_secs(10)).unwrap().0;
    let second = rx.recv_timeout(Duration::from_secs(10)).unwrap().0;
    assert!(second - first > Duration::from_millis(600));
}

#[test]
fn a_cancel_stops_it_at_once_and_for_good() {
    let at = server(1, |_, _, mut s| {
        s.write_all(OK.as_bytes()).unwrap();
        for _ in 0..400 { if s.write_all(delta("x").as_bytes()).is_err() { return; } std::thread::sleep(Duration::from_millis(10)); }
    });
    let rx = listen(question("c", "custom", "m", &[("user", "hi")]), &at);
    rx.recv_timeout(Duration::from_secs(10)).unwrap();
    let t = Instant::now();
    cancel("c");
    assert!(t.elapsed() < Duration::from_millis(300), "{:?}", t.elapsed());
    let after = Instant::now();
    while let Ok((at, _)) = rx.recv_timeout(Duration::from_millis(500)) { assert!(at <= after, "an event after the cancel"); }
    assert!(JOBS.lock().unwrap().running.iter().all(|j| j.id != "c"));
}

#[test]
fn a_cancel_that_overtakes_its_question_still_counts() {
    cancel("early");
    let rx = listen(question("early", "custom", "m", &[("user", "hi")]), "http://127.0.0.1:9/v1");
    assert!(rx.recv_timeout(Duration::from_millis(400)).is_err());
}

#[test]
fn errors_are_plain_and_never_show_the_key() {
    let reply = |status: &'static str, body: &'static str| server(1, move |_, _, mut s| { let _ = s.write_all(format!("HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).as_bytes()); });
    for (status, body, want) in [
        ("401 Unauthorized", r#"{"error":{"message":"Incorrect API key provided: secret-key-1"}}"#, "Custom server did not accept the key. Check it in Settings"),
        ("429 Too Many Requests", r#"{"error":{"message":"slow down","code":"rate_limit_exceeded"}}"#, "You have reached your Custom server limit for now. Try again a little later"),
        ("402 Payment Required", "", "Your Custom server account is out of credit"),
        ("404 Not Found", "nope", "Custom server does not have the model m"),
        ("418 Teapot", r#"[{"error":{"message":"odd secret-key-1 thing"}}]"#, "Custom server: odd your key thing"),
    ] {
        assert_eq!(all(listen(question(status, "custom", "m", &[("user", "hi")]), &reply(status, body))), (String::new(), want.into(), 1));
    }
    let (_, e, n) = all(listen(question("off", "custom", "m", &[("user", "hi")]), "http://127.0.0.1:9/v1"));
    assert_eq!((e.as_str(), n), ("Could not reach Custom server. Are you online?", 1));
    let (t, e, _) = all(listen(question("mid", "custom", "m", &[("user", "hi")]), &server(1, |_, _, mut s| { let _ = s.write_all((OK.to_string() + &delta("so") + "data: {\"error\":{\"message\":\"Overloaded\"}}\n\n").as_bytes()); })));
    assert_eq!((t.as_str(), e.as_str()), ("so", "Custom server is busy right now. Try again"));
}

#[test]
fn an_unknown_setting_is_left_out_on_a_second_try() {
    let at = server(2, |i, req, mut s| {
        let body = r#"{"error":{"message":"Unsupported parameter: max_tokens"}}"#;
        if i == 0 { assert!(req.contains("\"max_tokens\"")); let _ = s.write_all(format!("HTTP/1.1 400 Bad\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).as_bytes()); }
        else { assert!(req.contains("max_completion_tokens")); let _ = s.write_all((OK.to_string() + &delta("ok") + "data: [DONE]\n\n").as_bytes()); }
    });
    assert_eq!(all(listen(question("d", "custom", "m", &[("user", "hi")]), &at)), ("ok".into(), "done".into(), 1));
}

#[test]
fn a_server_that_does_not_stream_still_answers() {
    let at = server(1, |_, _, mut s| { let _ = s.write_all(b"HTTP/1.1 200 OK\r\nConnection: close\r\n\r\n{\"choices\":[{\"message\":{\"content\":\"whole\"}}]}"); });
    assert_eq!(all(listen(question("e", "custom", "m", &[("user", "hi")]), &at)), ("whole".into(), "done".into(), 1));
}

#[test]
fn sound_becomes_text() {
    let at = server(1, |_, req, mut s| {
        for part in ["/audio/transcriptions", "RIFFdata", "audio/wav", "Isle, \"Freefall\"", "name=\"language\"\r\n\r\nen"] { assert!(req.contains(part), "{part} missing in {req}"); }
        let _ = s.write_all(b"HTTP/1.1 200 OK\r\nConnection: close\r\n\r\n{\"text\":\" Hello there. \"}");
    });
    let keys = store::Store { base: at, ..Default::default() };
    assert_eq!(http::transcribe(&keys, b"RIFFdata", "en-US", "Isle, \"Freefall\"").as_deref(), Ok("Hello there."));
    assert!(http::transcribe(&store::Store::default(), b"RIFF", "en", "").unwrap_err().contains("Groq or OpenAI key"));
}

#[test]
fn nothing_to_answer_and_odd_models_are_refused() {
    assert_eq!(all(listen(question("f", "claude", "haiku", &[("assistant", "hi"), ("user", "  ")]), "")).1, "There was nothing to answer");
    assert_eq!(all(listen(question("g", "opencode", "--auto", &[("user", "hi")]), "")).1, "That model name does not look right");
}

#[test]
fn a_conversation_becomes_one_prompt() {
    let t = |l: &[(&str, &str)]| flatten(&question("", "", "", l).turns);
    assert_eq!(t(&[("user", "a"), ("user", "b")]), "a\n\nb");
    let s = t(&[("user", "a"), ("assistant", "b"), ("user", "c")]);
    assert!(s.contains("User: a\nYou: b\n") && s.ends_with("answer now:\nc"));
}

#[test]
fn listing_the_ways_is_quick_and_shows_no_key() {
    let mut keys = store::Store::default();
    keys.keys.insert("groq".into(), "secret-key-1".into());
    let t = Instant::now();
    let all = providers(&keys);
    let took = t.elapsed();
    assert!(took < Duration::from_millis(300), "{took:?}");
    assert_eq!(all.iter().map(|p| p.id).collect::<Vec<_>>(), ["claude", "codex", "opencode", "gemini", "ollama", "lmstudio", "openrouter", "anthropic", "openai", "google", "groq", "custom"]);
    assert!(all.iter().find(|p| p.id == "groq").unwrap().ready);
    assert!(!serde_json::to_string(&all).unwrap().contains("secret-key-1"));
    println!("listed in {took:?}: {:?}", all.iter().filter(|p| p.ready).map(|p| p.id).collect::<Vec<_>>());
}

#[test]
fn a_local_server_is_noticed() {
    let at = server(1, |_, req, mut s| { assert!(req.starts_with("GET /api/tags")); let _ = s.write_all(b"HTTP/1.0 200 OK\r\n\r\n{\"models\":[{\"name\":\"qwen4:4b\"},{\"name\":\"nomic-embed-text\"}]}"); });
    let addr = at.trim_start_matches("http://").trim_end_matches("/v1");
    assert_eq!(http::probe(addr, "/api/tags"), Some(vec!["qwen4:4b".to_string()]));
    assert_eq!(http::probe("127.0.0.1:9", "/api/tags"), None);
}

#[test]
fn a_parent_session_does_not_leak_in() {
    for k in ["CLAUDECODE", "CLAUDE_CODE_SESSION_ID", "CLAUDE_CODE_OAUTH_TOKEN", "ANTHROPIC_BASE_URL", "AI_AGENT"] { assert!(!tools::keep_env(k, true), "{k}"); }
    for k in ["HOME", "CLAUDE_CONFIG_DIR", "HTTPS_PROXY"] { assert!(tools::keep_env(k, true), "{k}"); }
    assert!(tools::keep_env("ANTHROPIC_API_KEY", false));
}

/// Costs a little of the signed-in plan: `cargo test --lib brain::tests::live -- --ignored --nocapture --test-threads=1`
#[test]
#[ignore]
fn live_claude() {
    let _ = usage::clear();
    let time = |id: &str, model: &str, turns: &[(&str, &str)]| {
        let t = Instant::now();
        let rx = listen(question(id, "claude", model, turns), "");
        let (mut first, mut text) = (None, String::new());
        loop {
            let (at, e) = rx.recv_timeout(Duration::from_secs(60)).expect("no answer");
            match e { BrainEvent::Delta { text: x, .. } => { first.get_or_insert(at - t); text += &x } BrainEvent::Done { .. } => return (first.unwrap().as_millis(), (at - t).as_millis(), text), BrainEvent::Error { text, .. } => panic!("{text}") }
        }
    };
    let mid = |v: &[(u128, u128)]| { let m = |f: fn(&(u128, u128)) -> u128| { let mut x: Vec<_> = v.iter().map(f).collect(); x.sort(); x[x.len() / 2] }; (m(|a| a.0), m(|a| a.1)) };
    let model = std::env::var("MODEL").unwrap_or("haiku".into());
    let (mut cold, mut ready, mut greeted, mut next) = (vec![], vec![], vec![], vec![]);
    for i in 0..5 {
        let q = format!("Say in one short sentence what the number {} is known for.", 40 + i);
        let (f, t, _) = time("l", &model, &[("user", &q)]); // no process knows this conversation: a cold start
        cold.push((f, t));
        warm("claude", &model, "Be brief.", i % 2 == 0); // greeted or not, the answer must be the one to the question
        std::thread::sleep(Duration::from_millis(2600));
        assert!(claude::ready().contains(&0));
        let (f, t, a) = time("l", &model, &[("user", &q)]);
        assert!(a.len() > 8, "{a}");
        if i % 2 == 0 { greeted.push((f, t)) } else { ready.push((f, t)) }
        let (f, t, b) = time("l", &model, &[("user", &q), ("assistant", &a), ("user", "And one more fact, just as short.")]);
        next.push((f, t));
        assert!(claude::ready().contains(&4), "the same process went on"); // one that has just answered may be waiting beside it
        if i == 0 { println!("{a} | {b}"); }
    }
    println!("{model}, first text / whole answer in ms\ncold  {cold:?} median {:?}\nready {ready:?} median {:?}\ngreeted {greeted:?} median {:?}\nnext  {next:?} median {:?}", mid(&cold), mid(&ready), mid(&greeted), mid(&next));

    // It remembers, and a cancel in the middle leaves a fresh one ready.
    let (_, _, a) = time("l", &model, &[("user", "My cat is called Pixel."), ("assistant", "Nice name."), ("user", "What is my cat called? One word.")]);
    assert!(a.contains("Pixel"), "{a}");
    let rx = listen(question("stop", "claude", &model, &[("user", "Count from 1 to 300 in words.")]), "");
    rx.recv_timeout(Duration::from_secs(30)).unwrap();
    let t = Instant::now();
    cancel("stop");
    println!("cancel took {:?}", t.elapsed());
    std::thread::sleep(Duration::from_millis(300));
    assert!(claude::ready().contains(&0));
    std::thread::sleep(Duration::from_millis(300)); // the last line is written after the answer is out
    let used = usage::all(); println!("{used:?}"); assert!(used.days["2026-01-01"].iter().any(|r| r.provider == "claude" && r.answers >= 15 && r.about == 0 && r.output > 0));
}

#[test]
#[ignore]
fn live_opencode() {
    let _ = opencode_models();
    std::thread::sleep(Duration::from_secs(4));
    let models = opencode_models();
    println!("{models:?}");
    println!("{:?}", all(listen(question("o", "opencode", &std::env::var("MODEL").unwrap_or(models[0].clone()), &[("user", "What is the capital of France?")]), "")));
}
