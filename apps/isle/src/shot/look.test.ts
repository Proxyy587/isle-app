import { expect, test } from "bun:test";
import { frame, meant, ownColours, PLAIN, sound, styledName } from "./look";
test("room, corners and shape follow the size of the picture", () => {
  const f = frame(1000, 500, { ...PLAIN, pad: 10 }); expect([f.W, f.H, f.x, f.y]).toEqual([1200, 700, 100, 100]); expect(frame(2000, 1000, PLAIN).r).toBe(2 * frame(1000, 500, PLAIN).r);
  for (const [s, r] of [["1:1", 1], ["16:9", 16 / 9], ["9:16", 9 / 16]] as const) { const g = frame(1000, 500, { ...PLAIN, shape: s }); expect(g.W / g.H).toBeCloseTo(r, 2); expect(g.x).toBeGreaterThanOrEqual(80); expect(g.y).toBeGreaterThanOrEqual(80); }
  expect(frame(100, 100, { ...PLAIN, shadow: 0 }).dark).toBe(0);
});
test("a picture lends its strongest hue, and a grey one stays calm", () => {
  const px = (r: number, g: number, b: number) => Array.from({ length: 64 }, () => [r, g, b, 255]).flat();
  expect(ownColours(px(20, 90, 220))[0]).toMatch(/^hsl\(2[12]\d /); expect(ownColours(px(250, 250, 250))[0]).toBe("#dfe5ee"); expect(ownColours(px(12, 12, 12))[0]).toBe("#5a647c"); expect(ownColours([])).toHaveLength(3);
});
test("an old or broken look falls back, and small slips are not marks", () => {
  expect(sound(null)).toEqual(PLAIN); expect(sound({ back: "gone", pad: 999, round: 20 })).toEqual({ ...PLAIN, round: 20 });
  expect(meant({ t: "box", c: "", p: [[0.1, 0.1], [0.101, 0.1]] })).toBe(false); expect(meant({ t: "arrow", c: "", p: [[0.1, 0.1], [0.4, 0.1]] })).toBe(true); expect(meant({ t: "text", c: "", p: [[0, 0]], s: " " })).toBe(false);
  expect(styledName("Screenshot at 9.41.02 AM.png")).toBe("Screenshot at 9.41.02 AM styled.png"); expect(styledName("a styled 2.png")).toBe("a styled.png");
});
