// Isle's own player for 2048, for the website: taken over from apps/isle/src/voice/slide.ts, without the part that reads the
// board off the screen. Below it, a game to play it on, with tiles that remember where they came from.
/** 16 squares, row by row: 0 is empty, 1 is a 2, 2 is a 4, 3 is an 8 … */
export type Grid = number[];
export type Way = "left" | "up" | "right" | "down";
export const WAYS: Way[] = ["left", "up", "right", "down"];

// ---- the rules
/** One row pushed to the left. Two that are the same become one, each only once per move. */
function push(r: number[]): number[] {
  const out: number[] = []; let last = 0;
  for (const v of r) { if (!v) continue; if (v === last) { out[out.length - 1] = v + 1; last = 0; } else { out.push(v); last = v; } }
  while (out.length < 4) out.push(0); return out;
}
const LINE: Record<Way, (line: number, i: number) => number> = { left: (l, i) => l * 4 + i, right: (l, i) => l * 4 + 3 - i, up: (l, i) => i * 4 + l, down: (l, i) => (3 - i) * 4 + l };
export function slide(g: Grid, w: Way): Grid {
  const out = Array<number>(16).fill(0), at = LINE[w];
  for (let l = 0; l < 4; l++) push([0, 1, 2, 3].map((i) => g[at(l, i)]!)).forEach((v, i) => { out[at(l, i)] = v; });
  return out;
}
export const same = (a: Grid, b: Grid) => a.every((v, i) => v === b[i]);
export const open = (g: Grid): Way[] => WAYS.filter((w) => !same(slide(g, w), g));
export const top = (g: Grid) => 2 ** Math.max(...g);

// ---- the player: looks a few moves ahead over every place where a new tile can come up
// A row is one number, four bits a square; what a push makes of it and how good it is are worked out once.
let pushed: Uint16Array | null = null, worth: Float32Array;
const back = (r: number) => ((r & 15) << 12) | ((r & 240) << 4) | ((r >> 4) & 240) | (r >> 12);
/** How good a row is: room, pairs that can meet, and big tiles in order towards one side. */
function value(c: number[]): number {
  let free = 0, pairs = 0, up = 0, down = 0, rough = 0;
  for (let i = 0; i < 4; i++) { const v = c[i]!; if (!v) free++; if (!i) continue; const p = c[i - 1]!; if (v && v === p) pairs++; const a = p ** 3.2, b = v ** 3.2; if (p > v) down += a - b; else up += b - a; if (p && v) rough += Math.abs(p - v); }
  return 9000 + free * 300 + pairs * 480 - Math.min(up, down) * 1.6 - rough * 14;
}
function tables() {
  pushed = new Uint16Array(65536); worth = new Float32Array(65536);
  for (let r = 0; r < 65536; r++) { const c = [r >> 12, (r >> 8) & 15, (r >> 4) & 15, r & 15], p = push(c).map((v) => Math.min(15, v)); pushed[r] = (p[0]! << 12) | (p[1]! << 8) | (p[2]! << 4) | p[3]!; worth[r] = value(c); }
}
type Rows = [number, number, number, number];
const turn = ([a, b, c, d]: Rows): Rows => { const col = (s: number) => (((a >> s) & 15) << 12) | (((b >> s) & 15) << 8) | (((c >> s) & 15) << 4) | ((d >> s) & 15); return [col(12), col(8), col(4), col(0)]; };
const left = (r: Rows): Rows => [pushed![r[0]]!, pushed![r[1]]!, pushed![r[2]]!, pushed![r[3]]!];
const right = (r: Rows): Rows => [back(pushed![back(r[0])]!), back(pushed![back(r[1])]!), back(pushed![back(r[2])]!), back(pushed![back(r[3])]!)];
const go = (r: Rows, w: Way): Rows => (w === "left" ? left(r) : w === "right" ? right(r) : w === "up" ? turn(left(turn(r))) : turn(right(turn(r))));
const eq = (a: Rows, b: Rows) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
const rate = (r: Rows) => { const t = turn(r); return worth[r[0]]! + worth[r[1]]! + worth[r[2]]! + worth[r[3]]! + worth[t[0]]! + worth[t[1]]! + worth[t[2]]! + worth[t[3]]!; };
function mine(r: Rows, depth: number): number { let m = 0; for (const w of WAYS) { const n = go(r, w); if (!eq(n, r)) m = Math.max(m, theirs(n, depth)); } return m; }
function theirs(r: Rows, depth: number): number {
  if (depth <= 0) return rate(r); let sum = 0, n = 0;
  for (let y = 0; y < 4; y++) for (let s = 0; s < 16; s += 4) {
    if ((r[y]! >> s) & 15) continue; n++; const a = [...r] as Rows; a[y] = a[y]! | (1 << s);
    if (depth > 1) { const b = [...r] as Rows; b[y] = b[y]! | (2 << s); sum += 0.9 * mine(a, depth - 1) + 0.1 * mine(b, depth - 1); } else sum += mine(a, depth - 1);
  }
  return n ? sum / n : rate(r);
}
/** The best way to push, or null when the game is over. A few milliseconds. */
export function choose(g: Grid): Way | null {
  if (!pushed) tables(); const at = (y: number) => g.slice(y * 4, y * 4 + 4).reduce((n, v) => (n << 4) | Math.min(15, v), 0), r: Rows = [at(0), at(1), at(2), at(3)], free = g.filter((v) => !v).length;
  let way: Way | null = null, most = -Infinity; for (const w of WAYS) { const n = go(r, w); if (eq(n, r)) continue; const v = theirs(n, free > 4 ? 1 : 2); if (v > most) { most = v; way = w; } } return way;
}

// ---- a game to play it on
/** One tile on the board. `gone`: it went into another one and is only there until the next move. */
export interface Tile { id: number; at: number; v: number; gone?: boolean; fresh?: boolean; grew?: boolean }
let ids = 100;
export const gridOf = (l: Tile[]): Grid => { const g: Grid = Array(16).fill(0); for (const t of l) if (!t.gone) g[t.at] = t.v; return g; };
/** Tiles for a board. */
export const lay = (g: Grid): Tile[] => g.flatMap((v, at) => (v ? [{ id: at + 1, at, v }] : []));
/** A new tile somewhere: a 2, or one time in ten a 4. */
function add(l: Tile[], rnd: () => number): Tile[] { const g = gridOf(l), free = g.flatMap((v, i) => (v ? [] : [i])); return free.length ? [...l, { id: ++ids, at: free[Math.floor(rnd() * free.length)]!, v: rnd() < 0.9 ? 1 : 2, fresh: true }] : l; }
export const fresh = (rnd = Math.random) => add(add([], rnd), rnd);
/** The tiles after a push that way and the new tile, or null when nothing can be pushed that way. */
export function step(l: Tile[], w: Way, rnd = Math.random): Tile[] | null {
  const now = l.filter((t) => !t.gone), g = gridOf(now); if (same(slide(g, w), g)) return null; const at = LINE[w], out: Tile[] = [];
  for (let k = 0; k < 4; k++) {
    let n = 0, last: Tile | null = null;
    for (let i = 0; i < 4; i++) { const t = now.find((x) => x.at === at(k, i)); if (!t) continue; if (last && last.v === t.v && !last.grew) { out.push({ id: t.id, at: last.at, v: t.v, gone: true }); last.v++; last.grew = true; } else { last = { id: t.id, at: at(k, n++), v: t.v }; out.push(last); } }
  }
  return add(out, rnd);
}
