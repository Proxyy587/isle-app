//! What the speech and control files of every OS share.
use serde::Serialize;

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct SpeechSupport {
    /// The system can turn speech into text by itself, with no key.
    pub available: bool,
    /// The sound never leaves this computer.
    pub on_device: bool,
    /// "granted", "denied" or "ask".
    pub permission: &'static str,
    /// What to do about it, in plain words, or empty.
    pub hint: String,
}

/// Emitted as `isle://speech`.
#[derive(Serialize, Clone, Debug)]
#[serde(tag = "t", rename_all = "lowercase")]
pub enum SpeechEvent {
    /// The microphone is open.
    Ready,
    /// Everything heard so far (whole text, not a delta).
    Partial { text: String },
    Final { text: String },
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
}
