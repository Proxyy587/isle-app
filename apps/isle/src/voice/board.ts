// Reads a chess board off the screen without a model. It never has to tell a knight from a bishop: the position before
// is known, so it is enough to see which squares are empty and whose piece stands on the others.
import { moves, play, type Move, type Position } from "./chess";

/** A square picture in shades of grey, `n` by `n`. */
export interface Grey { px: Uint8Array; n: number }
/** Where the 8 by 8 squares are in it. */
export interface Fit { x: number; y: number; size: number }
/** What tells the three kinds of squares apart on this board. */
export interface Eye { fit: Fit; flip: boolean; busy: number; light: number }
type Kind = "." | "w" | "b";

const kind = (c: string): Kind => (c === "." ? "." : c < "a" ? "w" : "b");
/** How uneven a square is (empty ones are flat) and how bright its middle. */
function feel(g: Grey, f: Fit, col: number, row: number): [number, number] {
  const c = f.size / 8, x0 = f.x + col * c, y0 = f.y + row * c, at = (u: number, v: number) => g.px[Math.min(g.n - 1, Math.max(0, Math.round(y0 + v * c))) * g.n + Math.min(g.n - 1, Math.max(0, Math.round(x0 + u * c)))]!;
  let sum = 0, sq = 0, n = 0, mid = 0, m = 0;
  for (let v = 0.24; v < 0.83; v += 0.06) for (let u = 0.24; u < 0.78; u += 0.06) { const p = at(u, v); sum += p; sq += p * p; n++; if (u > 0.36 && u < 0.64 && v > 0.42 && v < 0.8) { mid += p; m++; } }
  const a = sum / n; return [Math.sqrt(Math.max(0, sq / n - a * a)), mid / m];
}
/** How far the lines between empty squares are from where `f` says: an empty square is one colour right up to its edge. */
function crooked(g: Grey, b: string[], f: Fit, flip: boolean): number {
  const c = f.size / 8; let all = 0, k = 0;
  for (let s = 0; s < 64; s++) {
    if (b[s] !== ".") continue; const [col, row] = place(s, flip); let sum = 0, sq = 0, n = 0;
    // The corners are left out: that is where boards print the names of the squares.
    for (let i = 0; i < 32; i++) { const a = 0.25 + ((i >> 2) / 7) * 0.5, side = i & 3, e = 0.035, [u, v] = side === 0 ? [a, e] : side === 1 ? [a, 1 - e] : side === 2 ? [e, a] : [1 - e, a]; const p = g.px[Math.min(g.n - 1, Math.max(0, Math.round(f.y + (row + v) * c))) * g.n + Math.min(g.n - 1, Math.max(0, Math.round(f.x + (col + u) * c)))]!; sum += p; sq += p * p; n++; }
    all += Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2)); k++;
  }
  return k ? all / k : 1e9;
}
const place = (s: number, flip: boolean): [number, number] => (flip ? [7 - (s & 7), 7 - (s >> 3)] : [s & 7, s >> 3]);

/** Learns this board's looks from a position that is known. Null when the picture does not fit it: another board, a slanted one, a wrong place. */
export function learn(g: Grey, b: string[], fit: Fit, flip: boolean): Eye | null {
  const empty: number[] = [], full: number[] = [], white: number[] = [], black: number[] = [];
  for (let s = 0; s < 64; s++) { const [e, m] = feel(g, fit, ...place(s, flip)), k = kind(b[s]!); (k === "." ? empty : full).push(e); if (k === "w") white.push(m); else if (k === "b") black.push(m); }
  if (!empty.length || !white.length || !black.length) return null;
  const e = Math.max(...empty), f = Math.min(...full), w = Math.min(...white), k = Math.max(...black);
  const sure = Math.min((f - e) / 12, (w - k) / 40); return sure > 0.25 ? { fit, flip, busy: e + (f - e) * 0.45, light: (w + k) / 2 } : null;
}
/** The model's idea of where the board is can be a little off: tries around it for the place that fits best. */
export function find(g: Grey, b: string[], near: Fit, flip: boolean): Eye | null {
  let fit = near, off = Infinity; const c = near.size / 8;
  for (const reach of [0.3, 0.12, 0.04]) {
    const from = fit, d = [-1, -0.67, -0.33, 0, 0.33, 0.67, 1].map((x) => x * reach * c);
    for (const dx of d) for (const dy of d) for (const ds of d) { const t = { x: from.x + dx - ds / 2, y: from.y + dy - ds / 2, size: from.size + ds }, o = crooked(g, b, t, flip) + Math.abs(ds + from.size - near.size) * 0.002; if (o < off) { off = o; fit = t; } }
  }
  return learn(g, b, fit, flip);
}
export function squares(g: Grey, e: Eye): Kind[] { return Array.from({ length: 64 }, (_, s) => { const [u, m] = feel(g, e.fit, ...place(s, e.flip)); return u < e.busy ? "." : m > e.light ? "w" : "b"; }); }
const wrong = (seen: Kind[], b: string[]) => seen.reduce((n, k, i) => n + (k === kind(b[i]!) ? 0 : 1), 0);

/** What is on the board now: the position itself, the one after a move, or neither (a piece is still sliding, something covers it). */
export function reading(seen: Kind[], p: Position): { same: true } | { move: Move } | null {
  if (!wrong(seen, p.b)) return { same: true };
  // Which piece a pawn became cannot be seen: a queen, nearly always.
  const hits = moves(p).filter((m) => (!m.promo || /q/i.test(m.promo)) && !wrong(seen, play(p, m).b)); return hits.length === 1 ? { move: hits[0]! } : null;
}
