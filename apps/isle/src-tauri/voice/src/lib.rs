//! Isle's natural voice. A small, own implementation that runs one model: Pocket TTS by Kyutai, the English one with 18
//! million numbers (weights CC BY 4.0, https://huggingface.co/kyutai/pocket-tts). A package of its own because it is built
//! for speed while the rest of Isle is built for size. It knows nothing about files, sound cards or the network.
//!
//! Text becomes tokens (`words`), a transformer turns them into 12.5 small "latents" a second (`mind`), and a decoder
//! turns each latent into 1920 samples of sound at 24 kHz (`mouth`).
mod maths;
mod mind;
mod mouth;
mod weights;
mod words;

pub use weights::Weights;

/// Samples per second, one channel.
pub const RATE: u32 = 24_000;

pub struct Model { words: words::Words, mind: mind::Mind, mouth: mouth::Mouth }
/// How somebody sounds: what the transformer remembers after having listened to them.
pub struct Voice(mind::Memory);

impl Model {
    pub fn new(weights: &Weights, tokenizer: &str) -> Result<Model, String> {
        Ok(Model { words: words::Words::new(tokenizer)?, mind: mind::Mind::new(weights)?, mouth: mouth::Mouth::new(weights)? })
    }
    pub fn voice(&self, file: &[u8]) -> Result<Voice, String> { mind::Memory::read(file).map(Voice) }

    /// Speaks `text`, handing over the sound as it is made. `out` gives false to stop.
    pub fn speak(&self, voice: &Voice, text: &str, seed: u64, out: &mut dyn FnMut(&[f32]) -> bool) {
        let mut chance = maths::Chance::new(seed);
        for part in self.words.parts(text) {
            let (mut memory, mut mouth) = (voice.0.clone(), self.mouth.start());
            let go = self.mind.think(&mut memory, &part, &mut chance, &mut |latent| out(&self.mouth.say(&mut mouth, latent)));
            if !go { return; }
        }
    }
    /// The tokens of a text, for checking against the original.
    pub fn tokens(&self, text: &str) -> Vec<u32> { self.words.tokens(text) }
}
