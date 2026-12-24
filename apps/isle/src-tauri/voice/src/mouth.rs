//! The decoder: every latent becomes 80 milliseconds of sound. It works on a stream, so each part keeps the little it
//! needs from the moment before. All rows are moments, so the inner loops run over memory in order.
use crate::maths::{add, dot, elu, Linear};
use crate::mind::{turn, Cache, Layer, Scratch, LATENT};
use crate::weights::Weights;

const DIM: usize = 128;
const HEADS: usize = 4;
/// How far the decoder's transformer looks back.
const CONTEXT: usize = 50;
/// Moments per latent inside the decoder.
const STEPS: usize = 16;

/// Looks back only: a moment never depends on what comes after it. Weights as [out][moment][in].
struct Conv { w: Vec<f32>, b: Vec<f32>, k: usize, from: usize }
impl Conv {
    fn new(w: &Weights, name: &str, from: usize, to: usize, k: usize) -> Result<Conv, String> {
        let (x, mut y) = (w.get(&format!("{name}.weight"), &[to, from, k])?, vec![0.0; to * from * k]);
        for o in 0..to { for i in 0..from { for j in 0..k { y[(o * k + j) * from + i] = x[(o * from + i) * k + j]; } } }
        Ok(Conv { w: y, b: w.get(&format!("{name}.bias"), &[to])?, k, from })
    }
    fn run(&self, x: &[f32], past: &mut Vec<f32>) -> Vec<f32> {
        let (n, keep) = (x.len() / self.from, (self.k - 1) * self.from);
        past.resize(keep, 0.0);
        past.extend_from_slice(x);
        let size = self.k * self.from;
        let mut y = Vec::with_capacity(n * self.b.len());
        for t in 0..n { let at = &past[t * self.from..][..size]; y.extend(self.w.chunks_exact(size).zip(&self.b).map(|(w, b)| dot(w, at) + b)); }
        past.drain(..n * self.from);
        y
    }
}
/// Makes `s` moments out of each. Weights as [moment][out][in].
struct Grow { w: Vec<f32>, b: Vec<f32>, k: usize, s: usize, from: usize }
impl Grow {
    fn new(w: &Weights, name: &str, from: usize, to: usize, s: usize) -> Result<Grow, String> {
        let k = 2 * s;
        let (x, mut y) = (w.get(&format!("{name}.weight"), &[from, to, k])?, vec![0.0; from * to * k]);
        for i in 0..from { for o in 0..to { for j in 0..k { y[(j * to + o) * from + i] = x[(i * to + o) * k + j]; } } }
        Ok(Grow { w: y, b: w.get(&format!("{name}.bias"), &[to])?, k, s, from })
    }
    fn run(&self, x: &[f32], past: &mut Vec<f32>) -> Vec<f32> {
        let (n, to) = (x.len() / self.from, self.b.len());
        past.resize((self.k - self.s) * to, 0.0);
        let mut y = std::mem::take(past);
        y.resize((n * self.s + self.k - self.s) * to, 0.0);
        for (t, x) in x.chunks_exact(self.from).enumerate() { for (y, w) in y[t * self.s * to..].iter_mut().zip(self.w.chunks_exact(self.from)) { *y += dot(w, x); } }
        *past = y.split_off(n * self.s * to);
        for r in y.chunks_exact_mut(to) { for (y, b) in r.iter_mut().zip(&self.b) { *y += b; } }
        y
    }
}
struct Stage { grow: Grow, a: Conv, b: Conv }

pub struct Mouth { input: Linear, spread: Vec<f32>, layers: Vec<Layer>, first: Conv, stages: Vec<Stage>, last: Conv }
/// What the decoder remembers between two latents.
#[derive(Default)]
pub struct State { spread: Vec<f32>, layers: Vec<Cache>, t: usize, first: Vec<f32>, stages: [[Vec<f32>; 3]; 3], last: Vec<f32>, scratch: Scratch }

impl Mouth {
    pub fn new(w: &Weights) -> Result<Mouth, String> {
        let d = |x: &str| format!("mimi.decoder.model.{x}");
        let stage = |i: usize, from: usize, s: usize| -> Result<Stage, String> {
            let to = from / 2;
            Ok(Stage { grow: Grow::new(w, &d(&format!("{i}.convtr")), from, to, s)?, a: Conv::new(w, &d(&format!("{}.block.1.conv", i + 1)), to, to / 2, 3)?, b: Conv::new(w, &d(&format!("{}.block.3.conv", i + 1)), to / 2, to, 1)? })
        };
        Ok(Mouth {
            input: Linear { w: w.get("mimi.quantizer.output_proj.weight", &[DIM, LATENT, 1])?, b: vec![], from: LATENT }, spread: w.get("mimi.upsample.convtr.convtr.weight", &[DIM, 1, 2 * STEPS])?,
            layers: (0..12).map(|i| Layer::new(w, &format!("mimi.decoder_transformer.transformer.layers.{i}"), DIM, HEADS, 384, true)).collect::<Result<_, _>>()?,
            first: Conv::new(w, &d("0.conv"), DIM, 256, 3)?, stages: vec![stage(2, 256, 6)?, stage(5, 128, 5)?, stage(8, 64, 4)?], last: Conv::new(w, &d("11.conv"), 32, 1, 3)?,
        })
    }
    pub fn start(&self) -> State { State { layers: vec![Cache::default(); self.layers.len()], ..State::default() } }
    /// 1920 samples.
    pub fn say(&self, s: &mut State, latent: &[f32]) -> Vec<f32> {
        let z = self.input.of(latent);
        s.spread.resize(STEPS * DIM, 0.0);
        let mut x = std::mem::take(&mut s.spread);
        x.resize(2 * STEPS * DIM, 0.0);
        for (j, r) in x.chunks_exact_mut(DIM).enumerate() { for c in 0..DIM { r[c] += z[c] * self.spread[c * 2 * STEPS + j]; } }
        s.spread = x.split_off(STEPS * DIM);
        for r in x.chunks_exact_mut(DIM) {
            let turn = turn(s.t, DIM / HEADS);
            for (l, c) in self.layers.iter().zip(&mut s.layers) { l.step(r, c, &turn, CONTEXT, &mut s.scratch); }
            s.t += 1;
        }
        let mut x = self.first.run(&x, &mut s.first);
        for (g, p) in self.stages.iter().zip(&mut s.stages) {
            elu(&mut x);
            x = g.grow.run(&x, &mut p[0]);
            let mut v = x.clone();
            elu(&mut v);
            v = g.a.run(&v, &mut p[1]);
            elu(&mut v);
            add(&mut x, 1.0, &g.b.run(&v, &mut p[2]));
        }
        elu(&mut x);
        self.last.run(&x, &mut s.last)
    }
}
