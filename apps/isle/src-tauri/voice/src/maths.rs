//! The few operations everything is made of. Written so that the compiler turns the loops into vector instructions.

#[inline(always)]
fn mul(acc: f32, x: f32, y: f32) -> f32 { if cfg!(target_arch = "aarch64") { x.mul_add(y, acc) } else { acc + x * y } }

#[inline]
pub fn dot(a: &[f32], b: &[f32]) -> f32 {
    let n = a.len().min(b.len());
    let (a, b) = (&a[..n], &b[..n]);
    let mut s = [0f32; 32];
    let (ca, cb) = (a.chunks_exact(32), b.chunks_exact(32));
    let rest: f32 = ca.remainder().iter().zip(cb.remainder()).map(|(x, y)| x * y).sum();
    for (x, y) in ca.zip(cb) { for i in 0..32 { s[i] = mul(s[i], x[i], y[i]); } }
    s.iter().sum::<f32>() + rest
}
/// `y += k * x`
#[inline]
pub fn add(y: &mut [f32], k: f32, x: &[f32]) { for (y, x) in y.iter_mut().zip(x) { *y = mul(*y, k, *x); } }

/// A matrix, and sometimes something to add.
pub struct Linear { pub w: Vec<f32>, pub b: Vec<f32>, pub from: usize }
impl Linear {
    pub fn run(&self, x: &[f32], y: &mut Vec<f32>) {
        y.clear();
        y.extend(self.w.chunks_exact(self.from).map(|w| dot(w, x)));
        for (y, b) in y.iter_mut().zip(&self.b) { *y += b; }
    }
    pub fn of(&self, x: &[f32]) -> Vec<f32> { let mut y = Vec::with_capacity(self.w.len() / self.from); self.run(x, &mut y); y }
}

pub struct Norm { pub w: Vec<f32>, pub b: Vec<f32>, pub eps: f32 }
impl Norm {
    pub fn run(&self, x: &[f32], y: &mut Vec<f32>) {
        level(x, self.eps, y);
        for ((y, w), b) in y.iter_mut().zip(&self.w).zip(&self.b) { *y = *y * w + b; }
    }
}
/// To mean 0 and spread 1.
pub fn level(x: &[f32], eps: f32, y: &mut Vec<f32>) {
    let n = x.len() as f32;
    let mean = x.iter().sum::<f32>() / n;
    let k = 1.0 / (x.iter().map(|v| (v - mean) * (v - mean)).sum::<f32>() / n + eps).sqrt();
    y.clear();
    y.extend(x.iter().map(|v| (v - mean) * k));
}

pub fn gelu(x: &mut [f32]) { for v in x { let a = *v; *v = 0.5 * a * (1.0 + (0.797_884_6 * (a + 0.044715 * a * a * a)).tanh()); } }
pub fn silu(x: &mut [f32]) { for v in x { *v /= 1.0 + (-*v).exp(); } }
pub fn elu(x: &mut [f32]) { for v in x { if *v < 0.0 { *v = v.exp_m1(); } } }
pub fn softmax(x: &mut [f32]) {
    let top = x.iter().copied().fold(f32::NEG_INFINITY, f32::max);
    let mut sum = 0.0;
    for v in x.iter_mut() { *v = (*v - top).exp(); sum += *v; }
    for v in x { *v /= sum; }
}

/// Bell-shaped noise. Nothing secret depends on it.
pub struct Chance(u64);
impl Chance {
    pub fn new(seed: u64) -> Self { Chance(seed ^ 0x9E37_79B9_7F4A_7C15) }
    fn flat(&mut self) -> f32 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        ((z ^ (z >> 31)) >> 40) as f32 / (1u64 << 24) as f32
    }
    pub fn bell(&mut self) -> f32 { (-2.0 * (1.0 - self.flat()).ln()).sqrt() * (std::f32::consts::TAU * self.flat()).cos() }
}
