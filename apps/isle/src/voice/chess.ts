// A small chess player. Language models lose track of the board and make moves that are not allowed; this one keeps the
// position, knows the rules and looks a few moves ahead, so the model only has to say what it sees and click.
// Squares are 0..63 from a8 to h1. Pieces are letters, capitals are White, "." is empty.

export interface Position { b: string[]; white: boolean; castle: string; ep: number; half: number; full: number }
export interface Move { from: number; to: number; promo?: string }

export const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const isWhite = (p: string) => p >= "A" && p <= "Z", rank = (s: number) => s >> 3, file = (s: number) => s & 7;
export const square = (s: number) => "abcdefgh"[file(s)]! + (8 - rank(s));
export const index = (s: string) => (/^[a-h][1-8]$/.test(s) ? "abcdefgh".indexOf(s[0]!) + (8 - Number(s[1])) * 8 : -1);
export const uci = (m: Move) => square(m.from) + square(m.to) + (m.promo?.toLowerCase() ?? "");

/** A position from its usual one-line form, or null. */
export function parse(fen: string): Position | null {
  const [rows, turn = "w", castle = "-", ep = "-", half = "0", full = "1"] = fen.trim().split(/\s+/); const b: string[] = [];
  for (const r of (rows ?? "").split("/")) { const n = b.length; for (const c of r) { if (/[1-8]/.test(c)) for (let i = 0; i < Number(c); i++) b.push("."); else if (/[pnbrqkPNBRQK]/.test(c)) b.push(c); else return null; } if (b.length !== n + 8) return null; }
  if (b.length !== 64 || b.filter((c) => c === "K").length !== 1 || b.filter((c) => c === "k").length !== 1) return null;
  // Rights that the board contradicts are dropped, so a position read off a screen cannot castle through thin air.
  const at = (s: string, p: string) => b[index(s)] === p, may = [...castle].filter((c) => (c === "K" ? at("e1", "K") && at("h1", "R") : c === "Q" ? at("e1", "K") && at("a1", "R") : c === "k" ? at("e8", "k") && at("h8", "r") : c === "q" ? at("e8", "k") && at("a8", "r") : false)).join("");
  return { b, white: turn !== "b", castle: may, ep: index(ep), half: Number(half) || 0, full: Number(full) || 1 };
}
export function fen(p: Position): string {
  const rows: string[] = []; for (let r = 0; r < 8; r++) rows.push(p.b.slice(r * 8, r * 8 + 8).join("").replace(/\.+/g, (d) => String(d.length)));
  return `${rows.join("/")} ${p.white ? "w" : "b"} ${p.castle || "-"} ${p.ep >= 0 ? square(p.ep) : "-"} ${p.half} ${p.full}`;
}
export const picture = (p: Position) => Array.from({ length: 8 }, (_, r) => `${8 - r} ${p.b.slice(r * 8, r * 8 + 8).join(" ")}`).join("\n") + "\n  a b c d e f g h";

const N = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]], B = [[1, 1], [1, -1], [-1, 1], [-1, -1]], R = [[1, 0], [-1, 0], [0, 1], [0, -1]], Q = [...B, ...R];
const STEPS: Record<string, number[][]> = { n: N, b: B, r: R, q: Q, k: Q };
/** For every square and direction, the squares on the way out: worked out once, so the search does no arithmetic on files and ranks. */
const RAYS: Record<string, number[][][]> = {};
for (const [k, dirs] of Object.entries(STEPS)) RAYS[k] = Array.from({ length: 64 }, (_, s) => dirs.map(([dr, df]) => { const out: number[] = []; for (let r = rank(s) + dr!, f = file(s) + df!; r >= 0 && r < 8 && f >= 0 && f < 8; r += dr!, f += df!) { out.push(r * 8 + f); if (k === "n" || k === "k") break; } return out; }).filter((x) => x.length));

export function attacked(b: string[], s: number, byWhite: boolean): boolean {
  const of = (c: string) => (byWhite ? c.toUpperCase() : c), d = byWhite ? 8 : -8, f = file(s);
  if ((f > 0 && b[s + d - 1] === of("p")) || (f < 7 && b[s + d + 1] === of("p"))) return true;
  for (const ray of RAYS.n![s]!) if (b[ray[0]!] === of("n")) return true;
  for (const ray of RAYS.k![s]!) if (b[ray[0]!] === of("k")) return true;
  for (const [k, q] of [["b", "q"], ["r", "q"]] as const) for (const ray of RAYS[k]![s]!) for (const t of ray) { const p = b[t]!; if (p === ".") continue; if (p === of(k) || p === of(q)) return true; break; }
  return false;
}
export const check = (p: Position, white = p.white) => attacked(p.b, p.b.indexOf(white ? "K" : "k"), !white);

function* pseudo(p: Position, takes = false): Generator<Move> {
  const { b, white } = p;
  for (let s = 0; s < 64; s++) {
    const c = b[s]!; if (c === "." || isWhite(c) !== white) continue; const k = c.toLowerCase();
    if (k === "p") {
      const d = white ? -8 : 8, last = white ? 0 : 7, home = white ? 6 : 1, put = function* (to: number): Generator<Move> { if (rank(to) === last) for (const x of takes ? "q" : "qrbn") yield { from: s, to, promo: white ? x.toUpperCase() : x }; else yield { from: s, to }; };
      if (b[s + d] === "." && (!takes || rank(s + d) === last)) { yield* put(s + d); if (!takes && rank(s) === home && b[s + 2 * d] === ".") yield { from: s, to: s + 2 * d }; }
      for (const df of [-1, 1]) { const f = file(s) + df; if (f < 0 || f > 7) continue; const to = s + d + df; if (to === p.ep || (b[to] !== "." && isWhite(b[to]!) !== white)) yield* put(to); }
      continue;
    }
    for (const ray of RAYS[k]![s]!) for (const to of ray) { const t = b[to]!; if (t === ".") { if (!takes) yield { from: s, to }; continue; } if (isWhite(t) !== white) yield { from: s, to }; break; }
    if (k === "k" && !takes && p.castle && !attacked(b, s, !white)) {
      const own = (c: string) => p.castle.includes(white ? c : c.toLowerCase());
      if (own("K") && b[s + 1] === "." && b[s + 2] === "." && !attacked(b, s + 1, !white)) yield { from: s, to: s + 2 };
      if (own("Q") && b[s - 1] === "." && b[s - 2] === "." && b[s - 3] === "." && !attacked(b, s - 1, !white)) yield { from: s, to: s - 2 };
    }
  }
}
const LOSES: Record<number, string> = { 60: "KQ", 63: "K", 56: "Q", 4: "kq", 7: "k", 0: "q" };
export function play(p: Position, m: Move): Position {
  const b = p.b.slice(), c = b[m.from]!, k = c.toLowerCase(), took = b[m.to] !== ".";
  b[m.to] = m.promo ?? c; b[m.from] = ".";
  if (k === "p" && m.to === p.ep) b[m.to + (p.white ? 8 : -8)] = ".";
  if (k === "k" && Math.abs(m.to - m.from) === 2) { const right = m.to > m.from; b[right ? m.to - 1 : m.to + 1] = b[right ? m.to + 1 : m.to - 2]!; b[right ? m.to + 1 : m.to - 2] = "."; }
  let castle = p.castle; if (castle) for (const s of [m.from, m.to]) { const x = LOSES[s]; if (x) for (const y of x) castle = castle.replace(y, ""); }
  return { b, white: !p.white, castle, ep: k === "p" && Math.abs(m.to - m.from) === 16 ? (m.from + m.to) / 2 : -1, half: k === "p" || took ? 0 : p.half + 1, full: p.full + (p.white ? 0 : 1) };
}
export const moves = (p: Position): Move[] => [...pseudo(p)].filter((m) => !check(play(p, m), p.white));

/** "Nf3", with the marks a scoresheet has. */
export function san(p: Position, m: Move): string {
  const c = p.b[m.from]!.toLowerCase(), next = play(p, m), end = check(next) ? (moves(next).length ? "+" : "#") : "", takes = p.b[m.to] !== "." || (c === "p" && m.to === p.ep);
  if (c === "k" && Math.abs(m.to - m.from) === 2) return (m.to > m.from ? "O-O" : "O-O-O") + end;
  if (c === "p") return (takes ? `${square(m.from)[0]}x` : "") + square(m.to) + (m.promo ? `=${m.promo.toUpperCase()}` : "") + end;
  const same = moves(p).filter((x) => x.to === m.to && x.from !== m.from && p.b[x.from] === p.b[m.from]), f = square(m.from);
  const which = !same.length ? "" : same.every((x) => file(x.from) !== file(m.from)) ? f[0] : same.every((x) => rank(x.from) !== rank(m.from)) ? f[1] : f;
  return c.toUpperCase() + which + (takes ? "x" : "") + square(m.to) + end;
}
/** A move as people and programs write it: "e2e4", "e2-e4", "Nf3", "O-O". Null when it is not allowed here. */
export function read(p: Position, text: string): Move | null {
  const t = text.trim().replace(/[+#!?]/g, ""), l = moves(p), u = t.toLowerCase().replace(/[-x=\s]/g, "");
  if (/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(u)) return l.find((m) => uci(m) === u) ?? l.find((m) => uci(m) === `${u}q`) ?? null;
  const z = t.replace(/0/g, "O").toUpperCase(); if (/^O-?O(-?O)?$/.test(z)) return l.find((m) => san(p, m).replace(/[+#]/, "").replace(/-/g, "") === z.replace(/-/g, "")) ?? null;
  const plain = (s: string) => s.replace(/[+#x=]/g, ""), hit = l.filter((m) => plain(san(p, m)) === plain(t)); return hit.length === 1 ? hit[0]! : null;
}
/** The one or two moves that turn this position into the board on the screen, for a board read off a picture. */
export function reached(p: Position, board: string[]): Move | null { const w = board.join(""); return moves(p).find((m) => play(p, m).b.join("") === w) ?? null; }

const drawn = (p: Position) => p.half >= 100 || !/[pqr]/i.test(p.b.join("")) && p.b.filter((c) => /[nb]/i.test(c)).length < 2;
export function over(p: Position): string { if (moves(p).length) return drawn(p) ? "draw" : ""; return check(p) ? `checkmate, ${p.white ? "Black" : "White"} wins` : "stalemate, a draw"; }

// ---- thinking
const VALUE: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
/** Where a piece likes to stand, seen from White. Written as rules, so there is no table to get wrong. */
function likes(k: string, s: number, late: boolean): number {
  const r = 7 - rank(s), f = file(s), mid = 3.5 - Math.max(Math.abs(rank(s) - 3.5), Math.abs(f - 3.5));
  switch (k) {
    case "p": return (late ? r * r * 3 : r * 4) + (f === 3 || f === 4 ? r * 5 : 0) - (r === 1 && (f === 3 || f === 4) ? 12 : 0);
    case "n": return mid * 16 - (r === 0 ? 18 : 0);
    case "b": return mid * 9 - (r === 0 ? 14 : 0);
    case "r": return (r === 6 ? 20 : 0) + (r === 0 && (f === 3 || f === 4) ? 10 : 0);
    case "q": return mid * 3 - (r === 0 ? 4 : 0);
    default: return late ? mid * 14 : (r === 0 ? (f > 5 || f === 2 || f === 1 ? 34 : f === 4 ? 6 : 0) : -26 * r);
  }
}
const PLACE: Record<string, Int16Array>[] = [false, true].map((late) => Object.fromEntries([..."pnbrqk"].flatMap((k) => [
  [k.toUpperCase(), Int16Array.from({ length: 64 }, (_, s) => VALUE[k]! + likes(k, s, late))],
  [k, Int16Array.from({ length: 64 }, (_, s) => -(VALUE[k]! + likes(k, s ^ 56, late)))],
])));
function worth(p: Position): number {
  let big = 0; for (const c of p.b) if (c === "q" || c === "Q" || c === "r" || c === "R") big++;
  const t = PLACE[big <= 3 ? 1 : 0]!; let v = 0; for (let s = 0; s < 64; s++) { const c = p.b[s]!; if (c !== ".") v += t[c]![s]!; }
  return p.white ? v : -v;
}
const MATE = 100_000;
class Enough extends Error {}
class Search {
  nodes = 0;
  constructor(private until: number, private seen: Set<string>) {}
  private order(p: Position, l: Move[], first?: Move) { const v = (m: Move) => (first && m.from === first.from && m.to === first.to ? 1e6 : (p.b[m.to] !== "." ? 10 * VALUE[p.b[m.to]!.toLowerCase()]! - VALUE[p.b[m.from]!.toLowerCase()]! + 1000 : 0) + (m.promo ? 800 : 0)); return l.map((m) => [v(m), m] as const).sort((a, b) => b[0] - a[0]).map((x) => x[1]); }
  /** Only takes, so it never stops in the middle of an exchange. */
  private calm(p: Position, a: number, b: number): number {
    if ((++this.nodes & 511) === 0 && performance.now() > this.until) throw new Enough();
    const still = worth(p); if (still >= b) return b; if (still > a) a = still;
    for (const m of this.order(p, [...pseudo(p, true)])) { const n = play(p, m); if (check(n, p.white)) continue; const v = -this.calm(n, -b, -a); if (v >= b) return b; if (v > a) a = v; }
    return a;
  }
  look(p: Position, depth: number, a: number, b: number, ply: number): number {
    const inCheck = check(p); if (inCheck) depth++; if (depth <= 0) return this.calm(p, a, b);
    if ((++this.nodes & 511) === 0 && performance.now() > this.until) throw new Enough(); if (p.half >= 100 || drawn(p)) return 0;
    let any = false;
    for (const m of this.order(p, [...pseudo(p)])) { const n = play(p, m); if (check(n, p.white)) continue; any = true; const v = -this.look(n, depth - 1, -b, -a, ply + 1); if (v >= b) return b; if (v > a) a = v; }
    return any ? a : inCheck ? -MATE + ply : 0;
  }
  root(p: Position, l: Move[], depth: number, best?: Move): { m: Move; v: number } {
    let a = -Infinity, pick = l[0]!;
    // A position that was there before is worth a draw at most: it keeps a won game from going round in circles.
    for (const m of this.order(p, l, best)) { const n = play(p, m); let v = -this.look(n, depth - 1, -Infinity, -a, 1); if (this.seen.has(key(n))) v = Math.min(v, 0); if (v > a) { a = v; pick = m; } }
    return { m: pick, v: a };
  }
}
export const key = (p: Position) => fen(p).split(" ").slice(0, 4).join(" ");
/** The best move it finds in about `ms`. Hands the page back between depths, so nothing stutters for long. */
export async function best(p: Position, ms = 700, seen: Set<string> = new Set()): Promise<Move | null> {
  const l = moves(p); if (l.length < 2) return l[0] ?? null;
  const s = new Search(performance.now() + ms, seen); let pick = l[0]!;
  for (let d = 1; d <= 30; d++) { try { const r = s.root(p, l, d, pick); pick = r.m; if (Math.abs(r.v) > MATE - 100) break; } catch (e) { if (e instanceof Enough) break; throw e; } await new Promise((r) => setTimeout(r, 0)); }
  return pick;
}
