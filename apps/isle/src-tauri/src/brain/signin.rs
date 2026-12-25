//! Signing in to a connection in the person's own browser (OAuth 2.1, as the Model Context Protocol asks for it): find out
//! who does the signing in, introduce Isle there, open the browser, and wait for it to come back to this computer.
//! The password is only ever typed into that page. What Isle gets is a pass for this one connection, which it renews.
use super::links::{fetch, is_url};
use super::store::is_near;
use super::{http, tools};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::Url;

#[derive(Serialize, Deserialize, Default, Clone, PartialEq, Debug)]
#[serde(default)]
pub struct Auth { pub access: String, refresh: String, /** Seconds since 1970; 0 when it was not said. */ until: u64, client: String, secret: String, token_url: String, resource: String }

const WAIT: Duration = Duration::from_secs(180);
fn now() -> u64 { SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) }
fn url64(b: &[u8]) -> String { crate::platform::base64(b).replace('+', "-").replace('/', "_").trim_end_matches('=').to_string() }
fn random() -> Result<String, String> { let mut b = [0u8; 32]; ring::rand::SecureRandom::fill(&ring::rand::SystemRandom::new(), &mut b).map_err(|_| "Something went wrong. Try again")?; Ok(url64(&b)) }
fn form(l: &[(&str, &str)]) -> String { let mut u = Url::parse("http://x/").unwrap(); u.query_pairs_mut().extend_pairs(l.iter().filter(|(_, v)| !v.is_empty())); u.query().unwrap_or("").into() }
fn origin(u: &Url) -> String { u.origin().ascii_serialization() }
fn path(u: &Url) -> String { u.path().trim_end_matches('/').to_string() }

/// `near`: the connection itself is on this computer or network, so what it points to may be as well. A service out there
/// must not send Isle to addresses in here.
fn safe(a: &str, near: bool) -> Option<Url> {
    let u = Url::parse(a).ok().filter(|_| is_url(a) && a.len() < 2000 && !a.chars().any(char::is_control))?;
    let here = is_near(u.host_str()?);
    (u.username().is_empty() && u.password().is_none() && if near { here || u.scheme() == "https" } else { !here && u.scheme() == "https" }).then_some(u)
}
/// `resource_metadata="…"` out of a WWW-Authenticate header.
fn param(header: &str, name: &str) -> String { header.split_once(&format!("{name}=\"")).and_then(|(_, r)| r.split_once('"')).map(|(v, _)| v.to_string()).unwrap_or_default() }
fn get(u: &str) -> Option<Value> { fetch(&(http::opt("url", u) + &http::opt("header", "Accept: application/json")), 15).ok().filter(|(s, v)| *s == 200 && v.is_object()).map(|(_, v)| v) }
fn post(u: &str, kind: &str, body: &str) -> Result<(u16, Value), String> {
    let f = tools::Temp::new("form", body.as_bytes())?; // never in the process list
    fetch(&(http::opt("url", u) + &http::opt("header", &format!("Content-Type: {kind}")) + &http::opt("header", "Accept: application/json") + &http::opt("data-binary", &format!("@{}", f.name()))), 30)
}

struct Desk { issuer: String, authorize: Url, token: String, register: String, resource: String, scope: String }
/// Who does the signing in for this address, and where.
fn find(url: &str, header: &str) -> Result<Desk, String> {
    let no = || "It wants you to sign in, but does not say where".to_string();
    let u = Url::parse(url).map_err(|_| no())?;
    let near = u.host_str().is_some_and(is_near);
    let told = safe(&param(header, "resource_metadata"), near).map(|x| x.to_string());
    let at = [told, Some(format!("{}/.well-known/oauth-protected-resource{}", origin(&u), path(&u))), Some(format!("{}/.well-known/oauth-protected-resource", origin(&u)))];
    let meta = at.iter().flatten().find_map(|a| get(a)).unwrap_or(Value::Null);
    let issuer = meta["authorization_servers"][0].as_str().map(String::from).unwrap_or_else(|| origin(&u));
    let i = safe(&issuer, near).ok_or_else(no)?;
    let (o, p) = (origin(&i), path(&i));
    let all = [format!("{o}/.well-known/oauth-authorization-server{p}"), format!("{o}/.well-known/openid-configuration{p}"), format!("{o}{p}/.well-known/openid-configuration")];
    let s = all.iter().find_map(|a| get(a).filter(|v| v["issuer"].as_str().is_some_and(|x| x.trim_end_matches('/') == issuer.trim_end_matches('/')))).ok_or_else(no)?;
    if !s["code_challenge_methods_supported"].as_array().is_some_and(|l| l.iter().any(|x| x == "S256")) { return Err("Its way of signing in is not safe enough".into()); }
    let one = |k: &str| s[k].as_str().and_then(|a| safe(a, near));
    let scope = Some(param(header, "scope")).filter(|s| !s.is_empty()).unwrap_or_else(|| meta["scopes_supported"].as_array().map(|l| l.iter().filter_map(Value::as_str).collect::<Vec<_>>().join(" ")).unwrap_or_default());
    let resource = meta["resource"].as_str().filter(|r| Url::parse(r).is_ok_and(|r| r.origin() == u.origin())).unwrap_or(url).to_string();
    Ok(Desk { issuer, authorize: one("authorization_endpoint").ok_or_else(no)?, token: one("token_endpoint").ok_or_else(no)?.into(), register: one("registration_endpoint").map(String::from).unwrap_or_default(), resource, scope })
}

/// The browser comes back to this computer, with a code for whoever asked with `state`.
fn wait(l: &std::net::TcpListener, state: &str, issuer: &str) -> Result<String, String> {
    let end = Instant::now() + WAIT;
    l.set_nonblocking(true).map_err(|_| "Something went wrong. Try again")?;
    while Instant::now() < end {
        let Ok((mut s, _)) = l.accept() else { std::thread::sleep(Duration::from_millis(120)); continue };
        let _ = (s.set_nonblocking(false), s.set_read_timeout(Some(Duration::from_secs(3))));
        let mut b = [0u8; 8192];
        let n = s.read(&mut b).unwrap_or(0);
        let head = String::from_utf8_lossy(&b[..n]);
        let q = head.strip_prefix("GET ").and_then(|r| r.split(' ').next()).filter(|p| p.starts_with("/callback?")).and_then(|p| Url::parse(&format!("http://127.0.0.1{p}")).ok());
        let val = |k: &str| q.as_ref().and_then(|u| u.query_pairs().find(|(x, _)| x == k).map(|(_, v)| v.into_owned())).unwrap_or_default();
        let mine = q.is_some() && val("state") == state && (val("iss").is_empty() || val("iss").trim_end_matches('/') == issuer.trim_end_matches('/'));
        let (code, ok) = (val("code"), mine && !val("code").is_empty());
        let (status, words) = if ok { ("200 OK", "Signed in. You can close this page and go back to Isle.") } else if mine { ("200 OK", "Nothing was connected. You can close this page.") } else { ("404 Not Found", "There is nothing here.") };
        let page = format!("<!doctype html><meta charset=utf-8><title>Isle</title><body style=\"display:grid;place-items:center;height:90vh;margin:0;font:16px system-ui;background:#101418;color:#e8eaed\"><p>{words}</p>");
        let _ = s.write_all(format!("HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n\r\n{page}", page.len()).as_bytes());
        if ok { return Ok(code); }
        if mine { return Err("You did not allow it, so nothing was connected".into()); }
    }
    Err("Nobody signed in, so nothing was connected".into())
}

fn pass(v: &Value, was: Auth) -> Option<Auth> {
    let clean = |k: &str| v[k].as_str().filter(|t| !t.is_empty() && t.len() < 16_000 && t.chars().all(|c| c.is_ascii_graphic())).map(String::from);
    Some(Auth { access: clean("access_token")?, refresh: clean("refresh_token").unwrap_or(was.refresh), until: v["expires_in"].as_u64().map(|s| now() + s).unwrap_or(0), ..was })
}
/// Opens the browser and waits until the person has signed in there.
pub fn sign_in(url: &str, header: &str, open: &dyn Fn(&str) -> Result<(), String>) -> Result<Auth, String> {
    let d = find(url, header)?;
    if d.register.is_empty() { return Err("It does not let new apps sign in by themselves. Make a key on its website, and paste its JSON with that key instead".into()); }
    let l = std::net::TcpListener::bind("127.0.0.1:0").map_err(|_| "Something went wrong. Try again")?;
    let back = format!("http://127.0.0.1:{}/callback", l.local_addr().map_err(|_| "Something went wrong. Try again")?.port());
    let (s, me) = post(&d.register, "application/json", &json!({ "client_name": "Isle", "redirect_uris": [back], "grant_types": ["authorization_code", "refresh_token"], "response_types": ["code"], "token_endpoint_auth_method": "none", "application_type": "native" }).to_string())?;
    let client = me["client_id"].as_str().filter(|_| (200..300).contains(&s)).ok_or("It does not let Isle sign in")?.to_string();
    let secret = me["client_secret"].as_str().unwrap_or("").to_string();
    let (state, proof) = (random()?, random()?);
    let mut to = d.authorize.clone();
    to.query_pairs_mut().extend_pairs([("response_type", "code"), ("client_id", &client), ("redirect_uri", &back), ("state", &state), ("code_challenge", &url64(ring::digest::digest(&ring::digest::SHA256, proof.as_bytes()).as_ref())), ("code_challenge_method", "S256"), ("resource", &d.resource), ("scope", &d.scope)].into_iter().filter(|(_, v)| !v.is_empty()));
    open(to.as_str())?;
    let code = wait(&l, &state, &d.issuer)?;
    let (s, v) = post(&d.token, "application/x-www-form-urlencoded", &form(&[("grant_type", "authorization_code"), ("code", &code), ("redirect_uri", &back), ("client_id", &client), ("client_secret", &secret), ("code_verifier", &proof), ("resource", &d.resource)]))?;
    pass(&v, Auth { client, secret, token_url: d.token, resource: d.resource, ..Default::default() }).filter(|_| s == 200).ok_or_else(|| "It did not let Isle in. Try again".into())
}
/// A fresh pass for one that has run out, without the person. None when they have to sign in again.
pub fn renew(a: &Auth) -> Option<Auth> {
    if a.refresh.is_empty() { return None; }
    let (s, v) = post(&a.token_url, "application/x-www-form-urlencoded", &form(&[("grant_type", "refresh_token"), ("refresh_token", &a.refresh), ("client_id", &a.client), ("client_secret", &a.secret), ("resource", &a.resource)])).ok()?;
    if s == 200 { pass(&v, a.clone()) } else { None }
}
impl Auth { pub fn stale(&self) -> bool { self.until != 0 && now() + 30 > self.until } }

#[cfg(test)]
pub mod tests {
    use super::*;
    use std::io::{BufRead, BufReader};
    /// A small server that is both the connection and the place to sign in. Its first pass runs out at once.
    pub fn server(gives: impl Fn(&Value, &str) -> Option<String> + Send + 'static) -> String {
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let me = format!("http://{}", l.local_addr().unwrap());
        let at = me.clone();
        std::thread::spawn(move || for s in l.incoming().flatten() {
            let mut r = BufReader::new(s.try_clone().unwrap());
            let (mut first, mut n, mut auth) = (String::new(), 0usize, String::new());
            r.read_line(&mut first).unwrap();
            loop { let mut l = String::new(); if r.read_line(&mut l).unwrap_or(0) < 3 { break; } let low = l.to_lowercase(); if let Some(x) = low.strip_prefix("content-length:") { n = x.trim().parse().unwrap(); } if low.starts_with("authorization:") { auth = l[14..].trim().into(); } }
            let mut b = vec![0; n];
            r.read_exact(&mut b).unwrap();
            let body = String::from_utf8(b).unwrap();
            let (status, more, out) = match first.split(' ').nth(1).unwrap() {
                "/mcp" => match gives(&serde_json::from_str(&body).unwrap(), &auth) { Some(o) => ("200 OK", String::new(), o), None => ("401 Unauthorized", format!("WWW-Authenticate: Bearer resource_metadata=\"{at}/meta\", scope=\"read\"\r\n"), String::new()) },
                "/meta" => ("200 OK", String::new(), json!({ "resource": format!("{at}/mcp"), "authorization_servers": [format!("{at}/desk")] }).to_string()),
                "/.well-known/oauth-authorization-server/desk" => ("200 OK", String::new(), json!({ "issuer": format!("{at}/desk"), "authorization_endpoint": format!("{at}/ask"), "token_endpoint": format!("{at}/token"), "registration_endpoint": format!("{at}/new"), "code_challenge_methods_supported": ["S256"] }).to_string()),
                "/new" => ("201 Created", String::new(), json!({ "client_id": "c1" }).to_string()),
                "/token" if body.contains("grant_type=refresh_token") && body.contains("refresh_token=r1") => ("200 OK", String::new(), json!({ "access_token": "a2", "expires_in": 3600 }).to_string()),
                "/token" if body.contains("code=good") && body.contains("code_verifier=") && body.contains("resource=http") => ("200 OK", String::new(), json!({ "access_token": "a1", "refresh_token": "r1", "expires_in": 3600 }).to_string()),
                _ => ("404 Not Found", String::new(), String::new()),
            };
            let _ = (&s).write_all(format!("HTTP/1.1 {status}\r\nContent-Type: application/json\r\n{more}Content-Length: {}\r\nConnection: close\r\n\r\n{out}", out.len()).as_bytes());
        });
        me + "/mcp"
    }
    /// What the browser and the person in front of it do. A stray visit and a wrong state come first, and count for nothing.
    pub fn browser(answer: &'static str) -> impl Fn(&str) -> Result<(), String> {
        move |to| {
            let u = Url::parse(to).unwrap();
            let v = |k: &str| u.query_pairs().find(|(x, _)| x == k).unwrap().1.into_owned();
            assert_eq!((v("code_challenge_method").as_str(), v("scope").as_str(), v("client_id").as_str()), ("S256", "read", "c1"));
            let (back, state) = (Url::parse(&v("redirect_uri")).unwrap(), v("state"));
            std::thread::spawn(move || for p in ["/favicon.ico".into(), "/callback?code=bad&state=x".into(), format!("/callback?{answer}&state={state}")] {
                let mut s = std::net::TcpStream::connect((back.host_str().unwrap(), back.port().unwrap())).unwrap();
                s.write_all(format!("GET {p} HTTP/1.1\r\n\r\n").as_bytes()).unwrap();
                let _ = s.read(&mut [0; 512]);
            });
            Ok(())
        }
    }
    #[test]
    fn signing_in_and_renewing() {
        let url = server(|_, _| None);
        let head = format!("Bearer resource_metadata=\"{}\", scope=\"read\"", url.replace("/mcp", "/meta"));
        let a = sign_in(&url, &head, &browser("code=good")).unwrap();
        assert_eq!((a.access.as_str(), a.refresh.as_str(), a.stale()), ("a1", "r1", false));
        let b = renew(&a).unwrap();
        assert_eq!((b.access.as_str(), b.refresh.as_str()), ("a2", "r1"));
        assert!(renew(&Auth { refresh: "old".into(), ..a }).is_none());
        assert_eq!(sign_in(&url, &head, &browser("error=access_denied")).unwrap_err(), "You did not allow it, so nothing was connected");
    }
    #[test]
    fn a_service_out_there_cannot_point_in_here() {
        for bad in ["http://127.0.0.1:80/x", "https://localhost/x", "http://a.dev/x", "file:///etc/passwd", "https://u:p@a.dev", "javascript:alert(1)", ""] { assert!(safe(bad, false).is_none(), "{bad}"); }
        assert!(safe("https://a.dev/x", false).is_some() && safe("http://127.0.0.1:80/x", true).is_some());
    }
}
