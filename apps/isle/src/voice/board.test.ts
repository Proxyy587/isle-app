import { draw } from "./board.fake";
import { afterEach, expect, test } from "bun:test";
import { find, reading, squares, type Fit, type Grey } from "./board";
import { START, best, moves, over, parse, play, san, type Move, type Position } from "./chess";
import { chess, forgetGames, playOn, type Table } from "./games";

const go = (p: Position, ...l: string[]) => l.reduce((q, t) => play(q, moves(q).find((m) => san(q, m).replace(/[+#]/g, "") === t)!), p), start = parse(START)!;
afterEach(forgetGames);

test("a board is found although its place was given roughly, and every square is read", () => {
  const real: Fit = { x: 11, y: 9, size: 154 };
  for (const flip of [false, true]) {
    const e = find(draw(start, real, 176, flip), start.b, { x: 14, y: 6, size: 151 }, flip)!; expect(e).not.toBeNull(); expect(Math.abs(e.fit.x - real.x)).toBeLessThan(4);
    const p = go(start, "e4", "d5", "exd5", "Qxd5", "Nf3"); expect(squares(draw(p, real, 176, flip, [45, 62]), e).join("")).toBe(p.b.map((c) => (c === "." ? "." : c < "a" ? "w" : "b")).join(""));
  }
});
test("what the other side did is told from the squares alone: moves, captures, castling, en passant", () => {
  const fit: Fit = { x: 10, y: 10, size: 156 }, e = find(draw(start, fit), start.b, fit, false)!, see = (p: Position, m: Move) => reading(squares(draw(play(p, m), fit, 176, false, [m.from, m.to]), e), p);
  for (const line of [[], ["e4", "d5"], ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5"], ["e4", "a6", "e5", "d5"]]) { const p = go(start, ...line); expect(reading(squares(draw(p, fit), e), p)).toEqual({ same: true }); for (const m of moves(p)) expect(see(p, m)).toEqual({ move: m }); }
});
test("a picture that is no such board is left to the model", () => {
  const fit: Fit = { x: 10, y: 10, size: 156 }, noise: Grey = { n: 176, px: Uint8Array.from({ length: 176 * 176 }, (_, i) => (i * 7919) % 251) }; expect(find(noise, start.b, fit, false)).toBeNull(); expect(find({ n: 176, px: new Uint8Array(176 * 176).fill(200) }, start.b, fit, false)).toBeNull();
});

/** A chess program with a board: `t.p` is the position it shows. */
function table(level: number, seed: number, stop = Infinity) {
  let from = -1, lit: number[] = [], busy = false, n = 0, r = seed; const size = 640, at = (x: number, y: number) => Math.floor((y - 100) / 80) * 8 + Math.floor((x - 300) / 80), next = () => (r = (r * 1103515245 + 12345) % 2147483648) / 2147483648;
  const t = { p: start, said: [] as string[], clicks: 0, table: null as unknown as Table };
  const put = (a: number, b: number) => { const m = moves(t.p).find((x) => x.from === a && x.to === b && (!x.promo || /q/i.test(x.promo))); if (!m || busy) return; t.p = play(t.p, m); lit = [a, b]; if (over(t.p)) return; busy = true; setTimeout(async () => { const l = moves(t.p), m2 = level ? (await best(t.p, level))! : l[Math.floor(next() * l.length)]!; t.p = play(t.p, m2); lit = [m2.from, m2.to]; busy = false; }, 40); };
  t.table = { ms: 25, played: (s) => t.said.push(s), mine: async () => ++n < stop, hand: async (a, b, drag) => { t.clicks++; if (drag) return; if (a === b) return; from = at(...a); put(from, at(...b)); },
    see: async (x, y, s) => { const n2 = 176, k = n2 / s; return draw(t.p, { x: (300 - x) * k, y: (100 - y) * k, size: size * k }, n2, false, lit); } };
  return t;
}
test("a whole game is played to its end without a model", async () => {
  const t = table(0, 7); await chess({ new: true, me: "white", board: [303, 98, 636] }, undefined, true); const r = (await playOn(t.table))!; expect(r.text).toContain("Game over"); expect(over(t.p)).toContain("White wins"); expect(t.said.length).toBeGreaterThan(8);
}, 45_000);
test("it stops at once when the person wants something, and tells the model how the board is", async () => {
  const t = table(0, 3, 12); await chess({ new: true, me: "white", board: [300, 100, 640] }, undefined, true); const r = (await playOn(t.table))!; expect(r.text).toBe("Stopped"); expect(r.data).toContain("fen:");
});
