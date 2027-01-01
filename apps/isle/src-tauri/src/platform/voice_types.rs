//! What the speech and control files of every OS share.
use serde::Serialize;

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct SpeechSupport {
    /// The system can turn speech into text by itself, with no key.
    pub available: bool,
    /// The sound never leaves this computer.
    pub on_device: bool,
    /// Can hear without sending the sound anywhere: everything, or on Windows a fixed list of words.
    pub here: bool,
    /// The last words come at once and are the best ones, so there is nothing to gain from acting on earlier ones.
    pub sharp: bool,
    /// "granted", "denied" or "ask".
    pub permission: &'static str,
    /// What to do about it, in plain words, or empty.
    pub hint: String,
}

/// Emitted as `isle://speech`.
#[derive(Serialize, Clone, Debug)]
#[serde(tag = "t", rename_all = "lowercase")]
pub enum SpeechEvent {
    /// The microphone is open. `clean`: what this computer plays is taken out of what it hears.
    Ready { clean: bool },
    /// Everything heard so far (whole text, not a delta).
    /// `firm`: the beginning of it that will hardly change any more, in its best wording. Good enough to be typed already.
    /// `whole`: it was heard into the silence after the last word, so nothing of what was said is missing.
    Partial { text: String, #[serde(skip_serializing_if = "String::is_empty")] firm: String, #[serde(skip_serializing_if = "std::ops::Not::not")] whole: bool },
    /// `other`: the same words as a second engine heard them, or empty.
    Final { text: String, #[serde(skip_serializing_if = "String::is_empty")] other: String },
    /// 0..1, about 20 times a second.
    Level { level: f32 },
    Error { text: String },
}

#[derive(Serialize, Clone, Debug, Default)]
pub struct Screen {
    pub app: String,
    pub title: String,
    pub selection: String,
    pub elements: Vec<Element>,
}

#[derive(Serialize, Clone, Debug, Default)]
pub struct Element {
    pub n: u32,
    /// "button", "field", "link", "checkbox", "tab", "menu", "text", "row"
    pub role: &'static str,
    pub name: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub value: String,
    /// Its middle, in the pixels of the picture taken with it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub at: Option<(i32, i32)>,
}

/// One look at the app in front: what it says about itself, and a picture when Isle may take one.
#[derive(Serialize, Clone, Debug, Default)]
pub struct Sight {
    #[serde(flatten)]
    pub screen: Screen,
    /// The picture's name in `brain::pictures`, or empty.
    pub image: String,
    pub width: i32,
    pub height: i32,
    /// Something is different from the look before.
    pub changed: bool,
}

/// What the system lets Isle do. `reopen`: something was allowed that counts only once Isle has started again.
#[derive(Serialize, Clone, Copy, Debug, Default)]
pub struct Access { pub touch: bool, pub see: bool, pub reopen: bool }

/// A picture on its way to a model.
#[derive(Default)]
pub struct Shot { pub jpeg: Vec<u8>, pub width: i32, pub height: i32, pub changed: bool }

/// The place where typing would go, or what lies under a point.
#[derive(Serialize, Clone, Debug, Default)]
pub struct Spot {
    pub app: String,
    pub title: String,
    pub role: &'static str,
    pub name: String,
    pub secure: bool,
}

/// The field the cursor is in and what stands around it, for picking the copy that belongs there. Nothing of a password.
#[derive(Serialize, Clone, Debug, Default)]
pub struct Field {
    pub app: String,
    pub title: String,
    /// The address of the page it is on, empty when it is no web page.
    pub site: String,
    pub role: &'static str,
    pub name: String,
    /// What else the app calls it: the grey words inside it, its name in the page's code.
    pub also: String,
    /// What is written before the cursor already.
    pub before: String,
    pub secure: bool,
    /// The things nearest to it in reading order. The field itself is the one with the role "here".
    pub near: Vec<Element>,
    /// The text on the clipboard now: a copy made a moment ago may not be in the history yet.
    pub clip: String,
}

/// Where something private is about to go, as the app itself tells it: this is what the person is shown before they say it.
#[derive(Serialize, Clone, Debug, Default)]
pub struct PrivateSpot {
    pub app: String,
    pub title: String,
    /// The address of the page the field is on ("github.com"), empty when it is no web page.
    pub site: String,
    pub name: String,
    pub secure: bool,
}
/// "https://accounts.google.com:443/x?y" is on "accounts.google.com".
#[cfg_attr(target_os = "linux", allow(dead_code))]
pub fn site_of(url: &str) -> String {
    let Some((scheme, rest)) = url.trim().split_once("://") else { return String::new() };
    if !matches!(scheme.to_ascii_lowercase().as_str(), "http" | "https") { return String::new(); }
    let host = rest.split(['/', '?', '#', '\\']).next().unwrap_or("").rsplit('@').next().unwrap_or("");
    let host = host.split(':').next().unwrap_or("").to_ascii_lowercase();
    host.strip_prefix("www.").map(String::from).unwrap_or(host)
}

/// How different two small grey pictures are: the number of places that changed clearly.
pub fn differ(a: &[u8], b: &[u8]) -> usize { if a.len() != b.len() { a.len().max(b.len()) } else { a.iter().zip(b).filter(|(x, y)| x.abs_diff(**y) > 9).count() } }

#[cfg(test)]
mod site_tests {
    use super::site_of;
    #[test]
    fn whose_page_it_is() {
        for (url, site) in [("https://accounts.google.com:443/x?y", "accounts.google.com"), ("https://www.GitHub.com/login", "github.com"), ("https://paypal.com@evil.example/login", "evil.example"), ("https://evil.example\\@paypal.com/", "evil.example"), ("file:///Users/me/x.html", ""), ("about:blank", ""), ("", "")] {
            assert_eq!(site_of(url), site, "{url}");
        }
    }
}
