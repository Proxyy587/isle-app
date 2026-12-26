import { expect, test } from "bun:test";
import { Swipe } from "./swipe";
const run = (s: Swipe, l: [number, number][], t = 0, step = 16) => l.map(([x, y], i) => s.move(x, y, t + i * step)).filter(Boolean);
test("one swipe skips once, however long the wheel runs on", () => {
  const s = new Swipe(), tail = Array.from({ length: 40 }, (_, i) => [60 * 0.9 ** i, 0] as [number, number]);
  expect(run(s, [[8, 0], [20, 1], [40, 0], ...tail])).toEqual([1]);
  expect(run(s, [[-20, 0], [-30, 0]], 2000)).toEqual([-1]);
});
test("up and down, or a twitch, do nothing", () => {
  expect(run(new Swipe(), [[4, 30], [10, 40], [12, 60], [9, 50], [20, 80]])).toEqual([]);
  expect(run(new Swipe(), [[6, 0], [9, 0], [4, 0]])).toEqual([]);
});
test("turning round starts again", () => { expect(run(new Swipe(), [[30, 0], [-30, 0], [-5, 0]])).toEqual([]); });
