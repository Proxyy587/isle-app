// 2048 and games like it, played without a model: the rules, a player, and a reader for the board on the screen. The board
// before a move is known, and so is what the move does to it, so only the one new tile has to be read. What a tile looks
// like is learned as it turns up, which is why any colours and any letters will do.
import type { Fit, Grey } from "./board";
import type { Said } from "./games";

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
export const draw = (g: Grid) => [0, 1, 2, 3].map((r) => g.slice(r * 4, r * 4 + 4).map((v) => (v ? 2 ** v : 0)).join(" ")).join(" / ");
/** Reads "2 0 0 4 / 0 0 2 0 / …", or lists. Null when it is no such board. */
export function readGrid(v: unknown): Grid | null {
  const n = (Array.isArray(v) ? v.flat(2) : String(v ?? "").split(/[^\d.\-_]+/).filter(Boolean)).map((x) => (/^[._-]?$/.test(String(x)) ? 0 : Number(x)));
  if (n.length !== 16 || n.some((x) => !Number.isInteger(x) || x < 0 || (x > 0 && (x < 2 || !Number.isInteger(Math.log2(x)) || x > 65536)))) return null;
  const g = n.map((x) => (x ? Math.log2(x) : 0)); return g.some(Boolean) ? g : null;
}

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

// ---- the reader
type Patch = Float32Array;
const N = 10;
const dot = (g: Grey, x: number, y: number) => g.px[Math.min(g.n - 1, Math.max(0, Math.round(y))) * g.n + Math.min(g.n - 1, Math.max(0, Math.round(x)))]!;
/** The middle of a square, small and a little blurred, so that a hair's breadth to the side makes no difference. */
function patch(g: Grey, f: Fit, i: number): Patch {
  const c = f.size / 4, x0 = f.x + (i & 3) * c, y0 = f.y + (i >> 2) * c, out = new Float32Array(N * N), d = c * 0.025;
  for (let v = 0; v < N; v++) for (let u = 0; u < N; u++) { const x = x0 + c * (0.2 + (0.6 * (u + 0.5)) / N), y = y0 + c * (0.2 + (0.6 * (v + 0.5)) / N); let sum = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) sum += dot(g, x + a * d, y + b * d); out[v * N + u] = sum / 9; }
  return out;
}
const off = (a: Patch, b: Patch) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i]! - b[i]!); return s / a.length; };
const spread = (l: number[]) => { const m = l.reduce((a, b) => a + b, 0) / l.length; return { m, sd: Math.sqrt(l.reduce((a, b) => a + (b - m) ** 2, 0) / l.length) }; };
/** How well the board sits at `f`: the lines between the squares are all of one shade, the squares are another. */
function sits(g: Grey, f: Fit, grid: Grid | null): number {
  const c = f.size / 4, lines: number[] = [], sides: number[] = [], empty: number[] = []; let apart = 0;
  for (let l = 0; l <= 4; l++) for (let s = 0; s < 4; s++) for (const a of [0.3, 0.7]) for (const o of [-0.03, 0, 0.03]) { const at = (l + o) * c, on = (s + a) * c; (o ? sides : lines).push(dot(g, f.x + at, f.y + on), dot(g, f.x + on, f.y + at)); }
  const line = spread(lines), side = sides.reduce((n, v) => n + Math.min(20, Math.abs(v - line.m)), 0) / sides.length; // as wide on one side as on the other: that is the middle
  for (let i = 0; i < 16; i++) { const ring: number[] = []; for (const [u, v] of [[0.14, 0.3], [0.14, 0.7], [0.86, 0.3], [0.86, 0.7], [0.3, 0.14], [0.7, 0.14], [0.3, 0.86], [0.7, 0.86]] as const) ring.push(dot(g, f.x + ((i & 3) + u) * c, f.y + ((i >> 2) + v) * c)); const r = spread(ring); apart += (Math.min(60, Math.abs(r.m - line.m)) - r.sd) / 16; if (grid && !grid[i]) empty.push(r.m); }
  return apart - line.sd * 2 - side * 2 - (empty.length > 1 ? spread(empty).sd : 0);
}
/** The same place to a hair: goes from the lines between the squares to both sides until the shade changes, and takes the middle. */
function centred(g: Grey, f: Fit): Fit {
  const c = f.size / 4, mids = (across: boolean) => [1, 2, 3].map((l) => {
    const all: number[] = []; for (let s = 0; s < 4; s++) for (const a of [0.3, 0.4, 0.6, 0.7]) {
      const on = (s + a) * c, at = (d: number) => (across ? dot(g, f.x + l * c + d, f.y + on) : dot(g, f.x + on, f.y + l * c + d)), here = at(0), end = (dir: number) => { const far = at(dir * c * 0.16), half = Math.abs(far - here) / 2; if (half < 5) return NaN; for (let d = 0; d < c * 0.16; d += 0.25) if (Math.abs(at(dir * d) - here) > half) return d; return NaN; };
      const mid = (end(1) - end(-1)) / 2; if (Number.isFinite(mid)) all.push(mid);
    }
    all.sort((a, b) => a - b); return all.length > 3 ? all[all.length >> 1]! : NaN;
  });
  const [x, y] = [mids(true), mids(false)]; if ([...x, ...y].some((v) => !Number.isFinite(v))) return f;
  // A line through the three middles: how much wider, and how far to the side.
  const more = (x[2]! - x[0]! + y[2]! - y[0]!) / 4, side = (m: number[]) => (m[0]! + m[1]! + m[2]!) / 3 - 2 * more; return { x: f.x + side(x), y: f.y + side(y), size: f.size + 4 * more };
}
/** Where in a picture boards with these tiles could be, the likeliest first. Nobody has to say where it is. */
export function seek(g: Grey, grid: Grid | null): { fit: Fit; score: number }[] {
  const found: { fit: Fit; score: number }[] = [], px = g.px, n = g.n, a0 = grid ? grid.findIndex((v) => !v) : -1, a1 = grid ? grid.findIndex((v) => v) : -1;
  for (let size = n * 0.98; size > n * 0.17; size *= 0.98) {
    const c = size / 4, step = Math.max(1, c * 0.05);
    for (let y = 0; y + size <= n; y += step) for (let x = 0; x + size <= n; x += step) {
      // Quickly past everything that is no board: the crossings of its lines are of one shade, the squares are not.
      const at = (u: number, v: number) => px[((y + v * c) | 0) * n + ((x + u * c) | 0)]!, line = at(2, 2); let ok = true;
      for (let i = 1; ok && i < 4; i++) for (let j = 1; ok && j < 4; j++) ok = Math.abs(at(i, j) - line) < 12;
      for (let i = 0; ok && i < 16; i++) ok = Math.abs(at((i & 3) + 0.16, (i >> 2) + 0.3) - line) > 6;
      if (!ok || (a0 >= 0 && a1 >= 0 && Math.abs(at((a0 & 3) + 0.16, (a0 >> 2) + 0.3) - at((a1 & 3) + 0.16, (a1 >> 2) + 0.3)) < 5)) continue;
      const fit = { x, y, size }, score = sits(g, fit, grid); if (score < 2) continue;
      const near = found.findIndex((f) => Math.hypot(f.fit.x - x, f.fit.y - y) + Math.abs(f.fit.size - size) < c); if (near < 0) found.push({ fit, score }); else if (found[near]!.score < score) found[near] = { fit, score };
    }
  }
  return found.sort((a, b) => b.score - a.score).slice(0, 4);
}
export interface Eye { fit: Fit; empty: Patch; known: Map<number, Patch> }
/** The exact place of the board near `near`; without a grid by its lines alone. */
function place(g: Grey, grid: Grid | null, near: Fit): Fit | null {
  const c = near.size / 4; let fit = near, most = -Infinity;
  for (const reach of [0.42, 0.14, 0.05, 0.02, 0.01]) {
    const from = fit, d = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].map((x) => x * reach * c);
    for (const dx of d) for (const dy of d) for (const ds of d) { const t = { x: from.x + dx - ds / 2, y: from.y + dy - ds / 2, size: from.size + ds }, s = sits(g, t, grid); if (s > most) { most = s; fit = t; } }
  }
  return most < 4 ? null : centred(g, fit);
}
/** Which squares have a number on them: an empty one is plain. */
export function taken(g: Grey, near: Fit): boolean[] | null { const fit = place(g, null, near); return fit && Array.from({ length: 16 }, (_, i) => spread([...patch(g, fit, i)]).sd > 5); }
/** Finds the board near where it was said to be and learns its looks from the tiles that were said to be there. */
export function meet(g: Grey, grid: Grid, near: Fit): Eye | null {
  const fit = place(g, grid, near); if (!fit) return null;
  const all = grid.map((_, i) => patch(g, fit, i)), free = all.filter((_, i) => !grid[i]); if (!free.length) return null;
  const empty = free[free.length >> 1]!, known = new Map<number, Patch>(); if (free.some((p) => off(p, empty) > 6)) return null;
  for (let i = 0; i < 16; i++) { const v = grid[i]!, p = all[i]!; if (!v) continue; if (off(p, empty) < 8) return null; const k = known.get(v); if (k && off(k, p) > 6) return null; known.set(v, p); }
  // Two tiles that were said to be different have to look different.
  const l = [...known.values()]; for (let i = 0; i < l.length; i++) for (let j = 0; j < i; j++) if (off(l[i]!, l[j]!) < 2.5) return null;
  return { fit, empty, known };
}
export const looks = (g: Grey, e: Eye): Patch[] => Array.from({ length: 16 }, (_, i) => patch(g, e.fit, i));
const bare = (p: Patch, e: Eye) => off(p, e.empty) < 6;
/** Two looks further apart than this are two different things. */
const FAR = 6;
/** Which tile it is, by the ones that are known: the nearest, when it is near enough and no other is nearly as near. 0 when none is. */
function which(p: Patch, e: Eye): number { let v = 0, d = Infinity, next = Infinity; for (const [k, q] of e.known) { const o = off(p, q); if (o < d) { next = d; d = o; v = k; } else if (o < next) next = o; } return d < FAR && d < next * 0.7 ? v : 0; }
/** The board after a push that should have led to `want`: that, and one new tile. Null while something is still moving. */
export function after(seen: Patch[], e: Eye, want: Grid): Grid | null {
  const g = [...want], learn: [number, Patch][] = []; let fresh = -1;
  for (let i = 0; i < 16; i++) {
    const p = seen[i]!, empty = bare(p, e), v = want[i]!;
    if (!v) { if (empty) continue; if (fresh >= 0) return null; fresh = i; continue; }
    if (empty) return null; const is = which(p, e); if (e.known.has(v) ? is !== v : is !== 0) return null; if (!e.known.has(v)) learn.push([v, p]);
  }
  if (fresh < 0) return null;
  const is = which(seen[fresh]!, e), v = is || (!e.known.has(1) ? 1 : 2); if (v > 2 || (!is && e.known.has(v))) return null;
  g[fresh] = v; if (!is) learn.push([v, seen[fresh]!]);
  for (const [k, p] of learn) { const q = learn.find(([x, y]) => x === k && y !== p); if (q && off(q[1], p) > FAR) return null; }
  for (const [k, p] of learn) e.known.set(k, p); return g;
}
/** The whole board, when every tile on it is known. */
export function whole(seen: Patch[], e: Eye): Grid | null { const g = seen.map((p) => (bare(p, e) ? 0 : which(p, e) || -1)); return g.includes(-1) || !g.some(Boolean) ? null : g; }

export interface Tray { key(w: Way): Promise<void>; see(x: number, y: number, size: number): Promise<Grey>; mine(): Promise<boolean>; note?(t: string): void }
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Plays on the screen until it is over, `moves` have been made or `goal` is there. */
export async function slideOn(t: Tray, a: { /** The size of the last picture: the board is looked for in all of it. */ view?: [number, number]; board?: number[]; tiles: unknown; moves?: number; goal?: number }): Promise<Said> {
  let grid = readGrid(a.tiles); if (!grid) return { ok: false, text: "Could not read the tiles", data: 'tiles are the 16 numbers row by row, 0 for empty: "0 0 0 2 / 0 0 0 0 / 0 2 0 0 / 0 0 0 0"' };
  let eye: Eye | null = null, area: [number, number, number] = [0, 0, 0], dark = "", seen: boolean[] | null = null;
  // With some room around it, for the place is only roughly known; with less when that would reach over the edge of the window.
  const near = async ([x, y, size]: number[], room = 0.12): Promise<Eye | null> => { area = [x! - size! * room, y! - size! * room, size! * (1 + 2 * room)]; let g: Grey; try { g = await t.see(...area); } catch (e) { if (room) return near([x!, y!, size!], room > 0.1 ? 0.03 : 0); dark = String(e); return null; } const k = g.n / area[2], at = { x: size! * room * k, y: size! * room * k, size: size! * k }, hit = meet(g, grid!, at); if (hit) return hit;
    // The right numbers, one of them a place off: they belong, in the same order, where the numbers are.
    const on = taken(g, at), all = grid!.filter(Boolean), n = on?.filter(Boolean).length ?? 0; if (!on || !n || n === 16) return null; if (n !== all.length) { seen = on; return null; } let i = 0; const put = on.map((x) => (x ? all[i++]! : 0)), eye2 = meet(g, put, at); if (eye2) grid = put; return eye2; };
  const [w, h] = a.view ?? [0, 0], side = Math.min(w, h); let spots: { at: number[]; score: number }[] = [];
  // What covered it may still be fading away, so it is looked for more than once.
  for (let go = 0; !eye && go < 3; go++) {
    if (go) await pause(600); spots = []; dark = "";
    if (side > 60) try {
      const steps = Math.ceil((Math.max(w, h) - side) / (side * 0.25)); for (let i = 0; i <= steps; i++) { const o = steps ? ((Math.max(w, h) - side) * i) / steps : 0, [x, y] = w > h ? [o, 0] : [0, o], g = await t.see(x!, y!, side), k = side / g.n; const hits = seek(g, grid); for (const f of hits.length ? hits : seek(g, null)) spots.push({ at: [x! + f.fit.x * k, y! + f.fit.y * k, f.fit.size * k], score: f.score }); }
    } catch (e) { dark = String(e); }
    spots.sort((p, q) => q.score - p.score); if (a.board && a.board.length > 2 && a.board[2]! > 40) spots.splice(3, 0, { at: a.board, score: 0 });
    for (const p of spots.slice(0, 8)) if ((eye = await near(p.at))) break;
  }
  if (!eye && dark && !spots.length) return { ok: false, text: "The board could not be read", data: `${dark}. Play it with keys, several moves in one line` };
  if (!eye) return { ok: false, text: "The board was not found", data: seen ? `There are numbers at x: ${[0, 4, 8, 12].map((i) => seen!.slice(i, i + 4).map((x) => (x ? "x" : "0")).join(" ")).join(" / ")}. Give the 16 numbers again so that they fit` : "No board with exactly those tiles is on the screen. Close what covers it, look again and give the 16 numbers exactly, row by row; if it fails twice, play with keys, several moves in one line" };
  const most = Math.max(1, a.moves || 1e6), goal = a.goal || 0; let count = 0, high = top(grid), stuck = 0;
  const back = (text: string, data: string): Said => ({ ok: true, text, data: `${data}\nMoves made: ${count}. Highest tile: ${top(grid!)}. The board: ${draw(grid!)}` });
  while (count < most) {
    if (goal && top(grid) >= goal) return back(`Got to ${goal}`, `${goal} is there`);
    const way = choose(grid); if (!way) return back(`Game over, highest tile ${top(grid)}`, "The game is over: nothing can be pushed any more");
    if (!(await t.mine())) return back("Stopped", "the person wants something or used the computer");
    const want = slide(grid, way); let next: Grid | null = null, last: Patch[] | null = null, still = false; await t.key(way);
    // A page can stop for a moment in the middle of a move: only a board that lies still as it was is given up on early.
    // On a slow computer a few looks can take longer than that, and one look alone says nothing.
    let seenTimes = 0; for (const from = performance.now(); !next && (seenTimes < 4 || performance.now() - from < (still ? 1600 : 6000)); seenTimes++) {
      await pause(45); const seen = looks(await t.see(...area), eye), calm: boolean = !!last && seen.every((p, i) => off(p, last![i]!) < 1.2); last = seen; if (!calm) continue;
      next = after(seen, eye, want); if (!next) still = seen.every((p, i) => (grid![i] ? which(p, eye!) === grid![i] : bare(p, eye!)));
    }
    if (!next && last) { // it did not take the key, or something else happened that can be read all the same
      const all = whole(last, eye); if (++stuck <= 2 && all && (still || !same(all, grid))) { if (!same(all, grid)) count++; grid = all; continue; }
      return back(still ? "The tiles did not move" : "Something is in the way", still ? "The keys do not reach the game: click an empty place of the page, then go on" : "The board looks different from what it should be. Look: a message may cover it, such as that the game is won or over");
    }
    if (!next) return back("The board is gone", "The board could not be read any more"); grid = next; count++; stuck = 0;
    if (top(grid) > high) { high = top(grid); if (high >= 64) t.note?.(`${high}`); }
  }
  return back(`${count} move${count === 1 ? "" : "s"} made`, "All the moves that were asked for are made");
}
