import { expect, test } from "bun:test";
import { from, ink, INKS, place, strokes, wrap, type InkMark } from "./ink";

const W = 1440, H = 900, nums = (d: string) => (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
const box = (ds: string[]) => { const n = ds.flatMap(nums), x = n.filter((_, i) => i % 2 === 0), y = n.filter((_, i) => i % 2); return { l: Math.min(...x), r: Math.max(...x), t: Math.min(...y), b: Math.max(...y) }; };
test("a ring goes all the way round what it is about, and stays near it", () => {
  for (const at of [[400, 300, 120, 30], [400, 300, 700, 24], [50, 50, 20, 20], [600, 200, 90, 400]] as InkMark["at"][]) {
    const b = box(strokes({ kind: "circle", at }, W, H)); expect(b.l).toBeLessThan(at[0]); expect(b.t).toBeLessThan(at[1]); expect(b.r).toBeGreaterThan(at[0] + at[2]); expect(b.b).toBeGreaterThan(at[1] + at[3]); expect(at[0] - b.l).toBeLessThan(48); expect(at[1] - b.t).toBeLessThan(40);
  }
});
test("an arrow ends where it points, and one with only a target comes from inside the screen", () => {
  const [line] = strokes({ kind: "arrow", at: [100, 100, 500, 400] }, W, H); expect(nums(line!).slice(-2)).toEqual([500, 400]);
  for (const b of [{ x: 5, y: 5, w: 60, h: 20 }, { x: 1380, y: 870, w: 50, h: 20 }, { x: 700, y: 440, w: 0, h: 0 }]) { const [x, y] = from(b, W, H); expect(x).toBeGreaterThan(0); expect(x).toBeLessThan(W); expect(y).toBeGreaterThan(0); expect(y).toBeLessThan(H); }
});
test("words stay on the screen and are kept short", () => {
  for (const at of [[1400, 880, 30, 15], [0, 0, 10, 10], [700, 400, 100, 20]] as InkMark["at"][]) for (const kind of ["circle", "note", "point", "underline"] as const) { const p = place({ kind, at }, W, H, 180, 50); expect(p.x).toBeGreaterThanOrEqual(12); expect(p.x + 180).toBeLessThanOrEqual(W - 12); expect(p.y).toBeGreaterThanOrEqual(12); expect(p.y + 50).toBeLessThanOrEqual(H - 12); }
  expect(wrap("the quick brown fox jumps over the lazy dog")).toEqual(["the quick brown fox jumps", "over the lazy dog"]); expect(wrap("  ")).toEqual([]);
});
test("colours by name, anything else is the usual one", () => { expect(ink("Blue", "#000")).toBe(INKS.blue!); expect(ink("url(x)", "#FF3B30")).toBe("#FF3B30"); expect(ink(undefined, "#FF3B30")).toBe("#FF3B30"); });
