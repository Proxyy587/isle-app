//! Covers for streamed Apple Music songs. Music tells other apps that such a song has a cover but refuses to hand it over,
//! so Apple's public catalogue is asked for it (title, artist and album go to Apple, nothing else; no key, no account).
//! A wrong cover is worse than none: the artist must match, and the title with the length, or the album.
use super::run;
use serde_json::Value;

pub struct Song<'a> { pub title: &'a str, pub artist: &'a str, pub album: &'a str, pub secs: f64 }

/// Lower case letters and digits, single spaces.
fn norm(s: &str) -> String {
    s.to_lowercase().split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).collect::<Vec<_>>().join(" ")
}
/// Without what stands in brackets ("(feat. …)", "[Film Edit]"), unless nothing would be left.
fn base(s: &str) -> String {
    let (mut out, mut deep) = (String::new(), 0);
    for c in s.chars() {
        match c { '(' | '[' => { deep += 1; out.push(' '); } ')' | ']' => deep = (deep - 1).max(0), _ if deep == 0 => out.push(c), _ => {} }
    }
    let b = norm(&out);
    if b.is_empty() { norm(s) } else { b }
}
fn album(s: &str) -> String { base(s.strip_suffix(" - EP").or_else(|| s.strip_suffix(" - Single")).unwrap_or(s)) }
fn artists(s: &str) -> Vec<String> { s.split([',', '&']).map(norm).filter(|a| !a.is_empty()).collect() }

/// The picture for `song` among these results, best match first: same title and album, same title, same album.
pub fn choose(song: &Song, results: &[Value]) -> Option<String> {
    let who = artists(song.artist);
    let text = |v: &Value, k: &str| v.get(k).and_then(Value::as_str).unwrap_or("").to_string();
    let score = |v: &Value| -> u8 {
        if !artists(&text(v, "artistName")).iter().any(|a| who.contains(a)) { return 0; }
        let same_album = !song.album.is_empty() && album(&text(v, "collectionName")) == album(song.album);
        let ms = v.get("trackTimeMillis").and_then(Value::as_f64).unwrap_or(0.0);
        let name = text(v, "trackName");
        let same_song = !name.is_empty() && base(&name) == base(song.title) && (ms / 1000.0 - song.secs).abs() < 4.0;
        match (same_song, same_album) { (true, true) => 3, (true, false) => 2, (false, true) => 1, _ => 0 }
    };
    let mut best: (u8, Option<String>) = (0, None);
    for v in results {
        let (n, url) = (score(v), text(v, "artworkUrl100"));
        if n > best.0 && url.starts_with("https://") && url.split('/').nth(2).is_some_and(|h| h.ends_with(".mzstatic.com")) { best = (n, Some(url.replace("/100x100bb.", "/256x256bb."))); }
    }
    best.1
}

fn ask(path: &str, fields: &[(&str, &str)]) -> Result<Vec<Value>, ()> {
    let url = format!("https://itunes.apple.com/{path}");
    let pairs: Vec<String> = fields.iter().map(|(k, v)| format!("{k}={v}")).collect();
    let mut args = vec!["-sf", "--proto", "=https", "--max-time", "6", "-G", url.as_str()];
    for p in &pairs { args.extend(["--data-urlencode", p.as_str()]); }
    let v: Value = serde_json::from_str(&run("curl", &args).ok_or(())?).map_err(|_| ())?;
    Ok(v.get("results").and_then(Value::as_array).cloned().unwrap_or_default())
}

/// The person's store, from the region of the system ("en_IN" -> "IN"): not every song is in every one.
fn country() -> &'static str {
    static C: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    C.get_or_init(|| {
        let l = run("defaults", &["read", "-g", "AppleLocale"]).unwrap_or_default();
        let c: String = l.split(['_', '-']).skip(1).find(|p| p.get(..2).is_some_and(|r| r.bytes().all(|b| b.is_ascii_uppercase())) && !p.as_bytes().get(2).is_some_and(|b| b.is_ascii_alphanumeric())).and_then(|p| p.get(..2)).unwrap_or("US").into();
        c
    })
}

/// `Ok(None)`: Apple does not have it. `Err`: Apple could not be asked.
pub fn find(song: &Song) -> Result<Option<String>, ()> {
    let who = artists(song.artist);
    let Some(first) = who.first() else { return Ok(None) };
    let store = country();
    let songs = ask("search", &[("term", &format!("{} {first}", base(song.title))), ("entity", "song"), ("limit", "25"), ("country", store)])?;
    if let Some(u) = choose(song, &songs) { return Ok(Some(u)); }
    // Songs the search does not know are still on their artist's own list.
    for name in who.iter().rev().take(3) {
        let found = ask("search", &[("term", name), ("entity", "musicArtist"), ("limit", "5"), ("country", store)])?;
        let Some(id) = found.iter().find(|a| a.get("artistName").and_then(Value::as_str).is_some_and(|n| norm(n) == *name)).and_then(|a| a.get("artistId")).and_then(Value::as_u64) else { continue };
        let songs = ask("lookup", &[("id", &id.to_string()), ("entity", "song"), ("limit", "200"), ("country", store)])?;
        if let Some(u) = choose(song, &songs) { return Ok(Some(u)); }
    }
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const ART: &str = "https://is1-ssl.mzstatic.com/image/thumb/a/b.jpg/100x100bb.jpg";
    fn hit(track: &str, artist: &str, album: &str, ms: u32, art: &str) -> Value { json!({ "trackName": track, "artistName": artist, "collectionName": album, "trackTimeMillis": ms, "artworkUrl100": art }) }
    const SONG: Song = Song { title: "Good Life (feat. T-Pain)", artist: "Kanye West & Friend", album: "Graduation", secs: 207.0 };

    #[test]
    fn the_right_cover_or_none() {
        assert_eq!(choose(&SONG, &[hit("Good Life", "Someone Else", "Graduation", 207_000, ART)]), None);
        assert_eq!(choose(&SONG, &[hit("Good Life", "Kanye West", "Hits", 300_000, ART)]), None);
        assert_eq!(choose(&SONG, &[hit("Good Life", "Kanye West", "Hits", 207_400, ART)]).unwrap(), ART.replace("100x100", "256x256"));
    }
    #[test]
    fn the_album_it_plays_from_wins() {
        let other = ART.replace("/a/", "/other/");
        let got = choose(&SONG, &[hit("Good Life", "Kanye West", "Hits", 207_000, &other), hit("Good Life", "Kanye West", "Graduation", 207_000, ART)]);
        assert_eq!(got.unwrap(), ART.replace("100x100", "256x256"));
    }
    #[test]
    fn pictures_come_only_from_apple() {
        for bad in ["http://is1-ssl.mzstatic.com/x.jpg", "https://evil.example/mzstatic.com/x.jpg", "https://evilmzstatic.com/x.jpg"] { assert_eq!(choose(&SONG, &[hit("Good Life", "Kanye West", "Graduation", 207_000, bad)]), None); }
    }
    #[test]
    fn names_are_compared_loosely() {
        assert_eq!(base("Kiven Mukhre (feat. Maghar Ali) [Film Edit]"), "kiven mukhre");
        assert_eq!(base("(Everything)"), "everything");
        assert_eq!(album("MONTAGEM RITMADA - EP"), "montagem ritmada");
    }
    /// cargo test -- --ignored covers_for_the_song_playing --nocapture
    #[test]
    #[ignore]
    fn covers_for_the_song_playing() {
        let got = super::super::fetch_art("Music");
        println!("{} {:?}", country(), got.as_ref().map(|o| o.as_ref().map(|s| (s.len(), s[..30].to_string()))));
        assert!(matches!(got, Ok(Some(_))));
    }
}
