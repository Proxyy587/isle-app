//! The numbers of the model, in the "safetensors" format: a table of names, then plain data. Only the parts Isle needs
//! are downloaded, so the file comes in pieces, each with its place in the original.
use crate::maths::{Linear, Norm};
use serde_json::Value;

pub struct Weights { table: Value, base: usize, pieces: Vec<(usize, Vec<u8>)> }

/// The table at the start of a file, and where the data begins.
pub fn table(b: &[u8]) -> Option<(Value, usize)> {
    let n = u64::from_le_bytes(b.get(..8)?.try_into().ok()?) as usize;
    Some((serde_json::from_slice(b.get(8..n.checked_add(8)?)?).ok()?, 8 + n))
}
/// Shape and bytes of one entry.
pub fn entry<'a>(t: &Value, name: &str, at: impl Fn(usize, usize) -> Option<&'a [u8]>) -> Option<(Vec<usize>, &'a [u8])> {
    let e = &t[name];
    let nums = |v: &Value| v.as_array()?.iter().map(|x| x.as_u64().map(|x| x as usize)).collect::<Option<Vec<_>>>();
    let (shape, at_) = (nums(&e["shape"])?, nums(&e["data_offsets"])?);
    let (from, to) = (*at_.first()?, *at_.get(1)?);
    let size = match e["dtype"].as_str()? { "F32" => 4, "I64" => 8, _ => return None };
    if to.checked_sub(from)? != shape.iter().product::<usize>() * size { return None; }
    Some((shape, at(from, to)?))
}
pub fn floats(b: &[u8]) -> Vec<f32> { b.chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).collect() }

impl Weights {
    /// The pieces of the file with their places in it. The first starts at 0.
    pub fn new(pieces: Vec<(usize, Vec<u8>)>) -> Result<Weights, String> {
        let (table, base) = pieces.first().filter(|p| p.0 == 0).and_then(|p| table(&p.1)).ok_or("The voice file cannot be read")?;
        Ok(Weights { table, base, pieces })
    }
    /// The numbers called `name`, which have to have this shape.
    pub fn get(&self, name: &str, shape: &[usize]) -> Result<Vec<f32>, String> {
        let at = |from: usize, to: usize| { let (from, to) = (from + self.base, to + self.base); self.pieces.iter().find(|p| p.0 <= from && to <= p.0 + p.1.len()).map(|p| &p.1[from - p.0..to - p.0]) };
        match entry(&self.table, name, at) { Some((s, b)) if s == shape => Ok(floats(b)), _ => Err(format!("The voice file has no {name}")) }
    }
    pub fn linear(&self, name: &str, from: usize, to: usize, bias: bool) -> Result<Linear, String> {
        Ok(Linear { w: self.get(&format!("{name}.weight"), &[to, from])?, b: if bias { self.get(&format!("{name}.bias"), &[to])? } else { vec![] }, from })
    }
    pub fn norm(&self, name: &str, n: usize, eps: f32) -> Result<Norm, String> {
        Ok(Norm { w: self.get(&format!("{name}.weight"), &[n])?, b: self.get(&format!("{name}.bias"), &[n])?, eps })
    }
}
