//! The transformer: reads the tokens, then writes one latent after another until it feels that the sentence is over.
use crate::maths::{add, dot, gelu, level, silu, softmax, Chance, Linear, Norm};
use crate::weights::{entry, floats, table, Weights};

const DIM: usize = 512;
const HEADS: usize = 8;
const LAYERS: usize = 8;
/// Numbers in a latent.
pub const LATENT: usize = 32;
const FLOW: usize = 192;
/// How freely it speaks: 0 is always the same and flat.
const TEMPERATURE: f32 = 0.3;

/// Keys and values of one layer, one row per moment.
#[derive(Clone, Default)]
pub struct Cache { k: Vec<f32>, v: Vec<f32> }

/// One layer. Both transformers in this model are built the same way.
pub struct Layer { norm1: Norm, norm2: Norm, qkv: Linear, out: Linear, up: Linear, down: Linear, scale: Option<(Vec<f32>, Vec<f32>)>, dim: usize, heads: usize }
#[derive(Default)]
pub struct Scratch { a: Vec<f32>, b: Vec<f32>, c: Vec<f32>, s: Vec<f32> }

impl Layer {
    pub fn new(w: &Weights, name: &str, dim: usize, heads: usize, ff: usize, scaled: bool) -> Result<Layer, String> {
        let n = |x: &str| format!("{name}.{x}");
        Ok(Layer {
            norm1: w.norm(&n("norm1"), dim, 1e-5)?, norm2: w.norm(&n("norm2"), dim, 1e-5)?,
            qkv: w.linear(&n("self_attn.in_proj"), dim, dim * 3, false)?, out: w.linear(&n("self_attn.out_proj"), dim, dim, false)?,
            up: w.linear(&n("linear1"), dim, ff, false)?, down: w.linear(&n("linear2"), ff, dim, false)?,
            scale: if scaled { Some((w.get(&n("layer_scale_1.scale"), &[dim])?, w.get(&n("layer_scale_2.scale"), &[dim])?)) } else { None }, dim, heads,
        })
    }
    /// One moment through this layer. `turn`: the rotation of this moment. `context`: how many moments it can look back.
    pub fn step(&self, x: &mut [f32], c: &mut Cache, turn: &[(f32, f32)], context: usize, t: &mut Scratch) {
        let (dim, d) = (self.dim, self.dim / self.heads);
        self.norm1.run(x, &mut t.a);
        self.qkv.run(&t.a, &mut t.b);
        for part in t.b[..2 * dim].chunks_exact_mut(d) { for (p, (cos, sin)) in part.chunks_exact_mut(2).zip(turn) { (p[0], p[1]) = (p[0] * cos - p[1] * sin, p[0] * sin + p[1] * cos); } }
        // Far more than can be looked back at: forget it.
        if context < usize::MAX && c.k.len() >= context * dim * 8 { let old = c.k.len() - (context - 1) * dim; c.k.drain(..old); c.v.drain(..old); }
        c.k.extend_from_slice(&t.b[dim..2 * dim]);
        c.v.extend_from_slice(&t.b[2 * dim..]);
        let from = (c.k.len() / dim).saturating_sub(context) * dim;
        t.c.clear();
        t.c.resize(dim, 0.0);
        let k = 1.0 / (d as f32).sqrt();
        for h in 0..self.heads {
            let at = h * d..(h + 1) * d;
            let q = &t.b[at.clone()];
            t.s.clear();
            t.s.extend(c.k[from..].chunks_exact(dim).map(|r| dot(q, &r[at.clone()]) * k));
            softmax(&mut t.s);
            for (s, r) in t.s.iter().zip(c.v[from..].chunks_exact(dim)) { add(&mut t.c[at.clone()], *s, &r[at.clone()]); }
        }
        self.out.run(&t.c, &mut t.a);
        put(x, &t.a, self.scale.as_ref().map(|s| &s.0));
        self.norm2.run(x, &mut t.a);
        self.up.run(&t.a, &mut t.b);
        gelu(&mut t.b);
        self.down.run(&t.b, &mut t.a);
        put(x, &t.a, self.scale.as_ref().map(|s| &s.1));
    }
}
fn put(x: &mut [f32], y: &[f32], scale: Option<&Vec<f32>>) {
    match scale { Some(s) => for ((x, y), s) in x.iter_mut().zip(y).zip(s) { *x += y * s; }, None => for (x, y) in x.iter_mut().zip(y) { *x += y; } }
}
/// The rotation that tells moment `t` from the others.
pub fn turn(t: usize, d: usize) -> Vec<(f32, f32)> {
    (0..d / 2).map(|i| { let a = (i as f32 * (-(10_000f32).ln() * 2.0 / d as f32)).exp() * t as f32; (a.cos(), a.sin()) }).collect()
}

/// What has been heard and said so far.
#[derive(Clone)]
pub struct Memory { layers: Vec<Cache>, t: usize }
impl Memory {
    pub fn read(b: &[u8]) -> Result<Memory, String> {
        let read = || {
            let (table, base) = table(b)?;
            let at = |from: usize, to: usize| b.get(from + base..to + base);
            let (mut layers, mut t) = (vec![], 0);
            for i in 0..LAYERS {
                let (s, x) = entry(&table, &format!("transformer.layers.{i}.self_attn/cache"), at)?;
                let (_, o) = entry(&table, &format!("transformer.layers.{i}.self_attn/offset"), at)?;
                let n = u64::from_le_bytes(o.get(..8)?.try_into().ok()?) as usize;
                if s.len() != 5 || s[0] != 2 || s[1] != 1 || s[3] != HEADS || s[3] * s[4] != DIM || n > s[2] || (i > 0 && n != t) { return None; }
                t = n;
                let x = floats(x);
                let half = s[2] * DIM;
                layers.push(Cache { k: x[..n * DIM].to_vec(), v: x[half..half + n * DIM].to_vec() });
            }
            Some(Memory { layers, t })
        };
        read().ok_or_else(|| "This voice cannot be read".into())
    }
}

struct Block { norm: Norm, a: Linear, b: Linear, cond: Linear }
pub struct Mind {
    embed: Vec<f32>, start: Vec<f32>, mean: Vec<f32>, std: Vec<f32>, input: Linear, layers: Vec<Layer>, norm: Norm, z: Linear, eos: Linear,
    flow_in: Linear, flow_cond: Linear, blocks: Vec<Block>, flow_out: Linear, flow_last: Linear,
}

impl Mind {
    pub fn new(w: &Weights) -> Result<Mind, String> {
        let f = |x: &str| format!("flow_lm.{x}");
        Ok(Mind {
            embed: w.get(&f("conditioner.embed.weight"), &[4001, DIM])?, start: w.get(&f("bos_emb"), &[LATENT])?, mean: w.get(&f("emb_mean"), &[LATENT])?, std: w.get(&f("emb_std"), &[LATENT])?,
            input: w.linear(&f("input_linear"), LATENT, DIM, false)?, layers: (0..LAYERS).map(|i| Layer::new(w, &f(&format!("transformer.layers.{i}")), DIM, HEADS, DIM, false)).collect::<Result<_, _>>()?,
            norm: w.norm(&f("out_norm"), DIM, 1e-5)?, z: w.linear(&f("z_proj"), DIM, 64, false)?, eos: w.linear(&f("out_eos"), 64, 1, true)?,
            flow_in: w.linear(&f("flow_net.input_proj"), LATENT, FLOW, true)?, flow_cond: w.linear(&f("flow_net.cond_embed"), 64, FLOW, true)?,
            blocks: (0..4).map(|i| { let n = |x: &str| f(&format!("flow_net.res_blocks.{i}.{x}")); Ok(Block { norm: w.norm(&n("in_ln"), FLOW, 1e-6)?, a: w.linear(&n("mlp.0"), FLOW, FLOW, true)?, b: w.linear(&n("mlp.2"), FLOW, FLOW, true)?, cond: w.linear(&n("adaLN_modulation.1"), FLOW, FLOW * 3, true)? }) }).collect::<Result<_, String>>()?,
            flow_out: w.linear(&f("flow_net.final_layer.linear"), FLOW, LATENT, true)?, flow_last: w.linear(&f("flow_net.final_layer.adaLN_modulation.1"), FLOW, FLOW * 2, true)?,
        })
    }
    fn step(&self, m: &mut Memory, x: &mut [f32], t: &mut Scratch) {
        let r = turn(m.t, DIM / HEADS);
        for (l, c) in self.layers.iter().zip(&mut m.layers) { l.step(x, c, &r, usize::MAX, t); }
        m.t += 1;
    }
    /// From a thought and some noise to a latent, in one go.
    fn flow(&self, z: &[f32], noise: &[f32]) -> Vec<f32> {
        let (mut x, mut y, mut h) = (self.flow_in.of(noise), self.flow_cond.of(z), vec![]);
        silu(&mut y);
        for b in &self.blocks {
            let c = b.cond.of(&y);
            b.norm.run(&x, &mut h);
            for i in 0..FLOW { h[i] = h[i] * (1.0 + c[FLOW + i]) + c[i]; }
            let mut a = b.a.of(&h);
            silu(&mut a);
            b.b.run(&a, &mut h);
            for i in 0..FLOW { x[i] += c[2 * FLOW + i] * h[i]; }
        }
        let c = self.flow_last.of(&y);
        level(&x, 1e-6, &mut h);
        for i in 0..FLOW { h[i] = h[i] * (1.0 + c[FLOW + i]) + c[i]; }
        self.flow_out.of(&h)
    }
    /// Speaks one part of a text into `out`, latent by latent. False when `out` wanted it to stop.
    pub fn think(&self, m: &mut Memory, part: &crate::words::Part, chance: &mut Chance, out: &mut dyn FnMut(&[f32]) -> bool) -> bool {
        let mut t = Scratch::default();
        for id in &part.tokens { let mut x = self.embed[*id as usize * DIM..(*id as usize + 1) * DIM].to_vec(); self.step(m, &mut x, &mut t); }
        let longest = ((part.tokens.len() as f32 / 3.0 + 2.0) * 12.5).ceil() as usize;
        let (mut latent, mut x, mut y, mut end) = (self.start.clone(), vec![], vec![], None);
        for i in 0..longest {
            self.input.run(&latent, &mut x);
            self.step(m, &mut x, &mut t);
            self.norm.run(&x, &mut y);
            let z = self.z.of(&y);
            if end.is_none() && i >= 6 && self.eos.of(&z)[0] > -1.0 { end = Some(i); }
            if end.is_some_and(|e| i >= e + part.after) { break; }
            let noise: Vec<f32> = (0..LATENT).map(|_| chance.bell() * TEMPERATURE.sqrt()).collect();
            latent = self.flow(&z, &noise);
            let sound: Vec<f32> = latent.iter().zip(&self.std).zip(&self.mean).map(|((l, s), m)| l * s + m).collect();
            if !out(&sound) { return false; }
        }
        true
    }
}
