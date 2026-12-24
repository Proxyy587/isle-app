//! What the speech and control files of every OS share.
use serde::Serialize;

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct SpeechSupport {
    /// The system can turn speech into text by itself, with no key.
    pub available: bool,
    /// The sound never leaves this computer.
    pub on_device: bool,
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
    Partial { text: String, #[serde(skip_serializing_if = "String::is_empty")] firm: String },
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

/// How different two small grey pictures are: the number of places that changed clearly.
pub fn differ(a: &[u8], b: &[u8]) -> usize { if a.len() != b.len() { a.len().max(b.len()) } else { a.iter().zip(b).filter(|(x, y)| x.abs_diff(**y) > 9).count() } }
