// Pure pitch maths for the Tuner: find the fundamental of a short audio buffer, and name the nearest note.

/**
 * Fundamental frequency in Hz, or null when the sound is too quiet or not clearly pitched.
 * Normalised square-difference autocorrelation (McLeod style): picks the first strong peak, which avoids octave errors,
 * then refines it by parabolic interpolation. Range 40-1500 Hz covers bass guitar to a whistle.
 */
export function detectPitch(buf: ArrayLike<number>, sampleRate: number, opts: { minHz?: number; maxHz?: number; gate?: number; clarity?: number } = {}): number | null {
  const n = buf.length, minHz = opts.minHz ?? 40, maxHz = opts.maxHz ?? 1500, gate = opts.gate ?? 0.01, clarity = opts.clarity ?? 0.8;
  let sq = 0; for (let i = 0; i < n; i++) sq += buf[i]! * buf[i]!;
  if (Math.sqrt(sq / n) < gate) return null;
  const minLag = Math.max(2, Math.floor(sampleRate / maxHz)), maxLag = Math.min(Math.floor(n / 2), Math.ceil(sampleRate / minHz));
  if (maxLag <= minLag + 2) return null;
  const w = n - maxLag, nsdf = new Float64Array(maxLag + 1);
  for (let lag = 0; lag <= maxLag; lag++) {
    let r = 0, m = 0;
    for (let i = 0; i < w; i++) { const a = buf[i]!, b = buf[i + lag]!; r += a * b; m += a * a + b * b; }
    nsdf[lag] = m > 0 ? (2 * r) / m : 0;
  }
  // Skip the initial lobe around lag 0, then take the highest peak of each positive stretch.
  let lag = minLag; while (lag < maxLag && nsdf[lag]! > 0) lag++;
  const peaks: number[] = []; let best = 0;
  while (lag < maxLag) {
    while (lag < maxLag && nsdf[lag]! <= 0) lag++;
    let p = -1; while (lag < maxLag && nsdf[lag]! > 0) { if (p < 0 || nsdf[lag]! > nsdf[p]!) p = lag; lag++; }
    if (p >= minLag) { peaks.push(p); best = Math.max(best, nsdf[p]!); }
  }
  if (!peaks.length || best < clarity) return null;
  const pick = peaks.find((p) => nsdf[p]! >= 0.9 * best)!;
  const a = nsdf[pick - 1] ?? nsdf[pick]!, b = nsdf[pick]!, c = nsdf[pick + 1] ?? nsdf[pick]!, d = a - 2 * b + c;
  const shift = d === 0 ? 0 : (0.5 * (a - c)) / d;
  return sampleRate / (pick + Math.max(-1, Math.min(1, shift)));
}

const NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
export interface Note { name: string; octave: number; midi: number; cents: number; target: number }
/** Nearest note to a frequency, cents sharp (+) or flat (−) of it, and that note's exact frequency. */
export function noteOf(freq: number, a4 = 440): Note | null {
  if (!(freq > 0) || !Number.isFinite(freq)) return null;
  const exact = 69 + 12 * Math.log2(freq / a4), midi = Math.round(exact);
  return { name: NAMES[((midi % 12) + 12) % 12]!, octave: Math.floor(midi / 12) - 1, midi, cents: Math.round((exact - midi) * 100), target: a4 * 2 ** ((midi - 69) / 12) };
}

/** Median of recent readings, so one stray frame does not make the needle jump. Null readings are ignored. */
export function median(xs: (number | null)[]): number | null {
  const v = xs.filter((x): x is number => x != null).sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)]! : null;
}

/** "In tune" within ±5 cents. */
export const inTune = (cents: number): boolean => Math.abs(cents) <= 5;
