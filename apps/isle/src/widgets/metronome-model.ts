// Pure logic for the Metronome: tempo limits, tap tempo, and which beats to schedule next.
export const MIN_BPM = 30, MAX_BPM = 300;
export const clampBpm = (n: number): number => (Number.isFinite(n) ? Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(n))) : 120);

const TAP_RESET_MS = 2000, TAP_KEEP = 6;
/** Add a tap (ms timestamp). A pause longer than 2 s starts a fresh count; only the last few taps matter. */
export function pushTap(taps: number[], now: number): number[] {
  const kept = taps.length && now - taps[taps.length - 1]! > TAP_RESET_MS ? [] : taps;
  return [...kept, now].slice(-TAP_KEEP);
}
/** Tempo from the average gap between taps; needs at least two. */
export function tapBpm(taps: number[]): number | null {
  if (taps.length < 2) return null;
  const gaps = (taps[taps.length - 1]! - taps[0]!) / (taps.length - 1);
  return gaps > 0 ? clampBpm(60000 / gaps) : null;
}

export interface Beat { at: number; index: number; accent: boolean }
/**
 * Beats that start before `horizon` (audio-clock seconds), beginning at `next` (the time of beat number `index`).
 * Returns them plus where the scheduler stands afterwards. Beat 1 of each bar (index % perBar === 0) is accented.
 */
export function dueBeats(next: number, index: number, horizon: number, bpm: number, perBar: number): { beats: Beat[]; next: number; index: number } {
  const step = 60 / clampBpm(bpm), bar = Math.max(1, Math.floor(perBar)), beats: Beat[] = [];
  while (next < horizon) { beats.push({ at: next, index, accent: index % bar === 0 }); next += step; index = (index + 1) % bar; }
  return { beats, next, index };
}

/** Italian tempo word for a BPM, a small label under the number. */
export function tempoWord(bpm: number): string {
  const b = clampBpm(bpm);
  return b < 60 ? "Largo" : b < 76 ? "Adagio" : b < 108 ? "Andante" : b < 120 ? "Moderato" : b < 156 ? "Allegro" : b < 176 ? "Vivace" : "Presto";
}
