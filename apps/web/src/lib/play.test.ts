import { expect, test } from "bun:test";
import { choose, fresh, gridOf, open, same, slide, step, top } from "./play";

test("the tiles on the site move by the same rules as the player's board, and it plays them well", () => {
  let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; let l = fresh(rnd), n = 0;
  for (;;) {
    const g = gridOf(l), w = choose(g); if (!w || top(g) >= 512) break; const next = step(l, w, rnd)!; n++;
    const without = next.filter((t) => !t.fresh); expect(same(gridOf(without), slide(g, w))).toBe(true); expect(new Set(next.map((t) => t.id)).size).toBe(next.length); l = next;
  }
  expect(top(gridOf(l))).toBe(512); expect(n).toBeGreaterThan(200);
  const g = gridOf(l); for (const w of ["left", "up", "right", "down"] as const) expect(step(l, w, rnd) !== null).toBe(open(g).includes(w));
}, 30_000);
