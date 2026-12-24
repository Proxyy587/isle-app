import { expect, test } from "bun:test";
import { choose, draw, open, readGrid, slide, slideOn, top, type Grid } from "./slide";
import { FakeSlide } from "./slide.fake";

const g = (t: string) => readGrid(t)!;
const tray = (f: FakeSlide, more: Partial<Parameters<typeof slideOn>[0]> = {}) => ({ key: async (w: Parameters<FakeSlide["push"]>[0]) => f.push(w), see: async (x: number, y: number, s: number) => f.see(x, y, s), mine: async () => true, ...more });

test("the rules: two of a kind become one, each only once", () => {
  expect(draw(slide(g("2 2 2 2 / 4 0 4 8 / 0 0 0 2 / 2 4 8 16"), "left"))).toBe("4 4 0 0 / 8 8 0 0 / 2 0 0 0 / 2 4 8 16");
  expect(draw(slide(g("2 2 2 0 / 0 0 0 0 / 0 0 0 0 / 2 0 0 0"), "right"))).toBe("0 0 2 4 / 0 0 0 0 / 0 0 0 0 / 0 0 0 2");
  expect(draw(slide(g("2 0 0 0 / 2 0 0 0 / 4 0 0 0 / 0 0 0 0"), "up"))).toBe("4 0 0 0 / 4 0 0 0 / 0 0 0 0 / 0 0 0 0"); expect(draw(slide(g("2 0 0 0 / 2 0 0 0 / 4 0 0 0 / 0 0 0 0"), "down"))).toBe("0 0 0 0 / 0 0 0 0 / 4 0 0 0 / 4 0 0 0");
  expect(open(g("2 4 2 4 / 4 2 4 2 / 2 4 2 4 / 4 2 4 2"))).toEqual([]); expect(choose(g("2 4 2 4 / 4 2 4 2 / 2 4 2 4 / 4 2 4 2"))).toBeNull();
});
test("a board is read however it is written, and nonsense is refused", () => {
  expect(draw(readGrid([[2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 4, 0], [0, 0, 0, 0]])!)).toBe("2 0 0 0 / 0 0 0 0 / 0 0 4 0 / 0 0 0 0"); expect(readGrid("2 . . . | . . 4 . | . . . . | . . . .")![6]).toBe(2);
  for (const bad of ["2 0 0", "3 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0", "", Array(16).fill(0), null]) expect(readGrid(bad)).toBeNull();
});
test("it plays well by itself", () => {
  let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, add = (x: Grid) => { const f = x.flatMap((v, i) => (v ? [] : [i])); x[f[Math.floor(rnd() * f.length)]!] = rnd() < 0.9 ? 1 : 2; return x; };
  let x = add(add(Array(16).fill(0))); for (;;) { const w = choose(x); if (!w || top(x) >= 512) break; x = add(slide(x, w)); } expect(top(x)).toBe(512);
}, 20_000);
test.concurrent("it reads the board on the screen and plays on without anybody, also when its place was given roughly", async () => {
  const f = new FakeSlide(), r = await slideOn(tray(f), { board: [214, 108, 465], tiles: draw(f.grid), moves: 25 }); expect(r.ok).toBe(true); expect(f.moves).toBe(25); expect(r.data).toContain(draw(f.grid));
}, 20_000);
test.concurrent("it stops at the tile that was asked for, and when the person wants something", async () => {
  const f = new FakeSlide(3), r = await slideOn(tray(f), { board: [200, 120, 480], tiles: draw(f.grid), goal: 16 }); expect(r.text).toBe("Got to 16"); expect(top(f.grid)).toBe(16);
  let n = 0; const s = await slideOn(tray(f, { mine: async () => n++ < 3 }), { board: [200, 120, 480], tiles: draw(f.grid) }); expect(s.text).toBe("Stopped"); expect(s.data).toContain("Moves made: 3");
}, 20_000);
test.concurrent("wrong tiles, a wrong place, keys that do nothing and a message over the board are told, not played through", async () => {
  const f = new FakeSlide(9), said = draw(f.grid); expect((await slideOn(tray(f), { board: [200, 120, 480], tiles: "2 4 8 16 / 0 0 0 0 / 0 0 0 0 / 0 0 0 0" })).ok).toBe(false); expect((await slideOn(tray(f), { board: [700, 600, 480], tiles: said })).ok).toBe(false); expect(f.moves).toBe(0);
  f.deaf = true; expect((await slideOn(tray(f), { board: [200, 120, 480], tiles: said })).text).toBe("The tiles did not move"); f.deaf = false;
  let n = 0; const r = await slideOn(tray(f, { key: async (w) => { f.push(w); if (++n === 4) f.cover = true; } }), { board: [200, 120, 480], tiles: said }); expect(r.text).toBe("Something is in the way"); expect(r.data).toContain("Moves made: 3");
}, 30_000);
test.concurrent("a page that hangs for a moment in the middle of a move does not end the game", async () => {
  const f = new FakeSlide(11); let n = 0, until = 0;
  const r = await slideOn(tray(f, { key: async (w) => { f.push(w); if (++n === 3) until = performance.now() + 2500; }, see: async (x, y, s) => { const now = f.see(x, y, s); if (performance.now() < until) { const px = now.px.slice(); px.fill(120, 0, px.length >> 1); return { ...now, px }; } return now; } }), { board: [200, 120, 480], tiles: draw(f.grid), moves: 5 });
  expect(r.text).toBe("5 moves made"); expect(f.moves).toBe(5);
}, 30_000);
test.concurrent("a board that nearly touches the edge of the window is read too", async () => {
  const f = new FakeSlide(13, { x: 10, y: 12, size: 480 }), see = async (x: number, y: number, s: number) => { if (x < 0 || y < 0) throw new Error("That part is outside the picture"); return f.see(x, y, s); };
  expect((await slideOn(tray(f, { see }), { board: [10, 12, 480], tiles: draw(f.grid), moves: 3 })).text).toBe("3 moves made");
}, 30_000);
