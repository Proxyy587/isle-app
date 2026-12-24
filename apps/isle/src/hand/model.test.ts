import { expect, test } from "bun:test";
import { along, caps, side } from "./model";

test("the way starts and ends exactly where it should, bent or not", () => {
  const a = { x: 10, y: 20 }, b = { x: 900, y: 500 };
  for (const bend of [true, false]) { expect(along(a, b, 0, bend)).toEqual(a); const e = along(a, b, 1, bend); expect(e.x).toBeCloseTo(b.x, 6); expect(e.y).toBeCloseTo(b.y, 6); }
  const m = along(a, b, 0.5), s = along(a, b, 0.5, false); expect(Math.hypot(m.x - s.x, m.y - s.y)).toBeGreaterThan(20); expect(Math.hypot(m.x - s.x, m.y - s.y)).toBeLessThan(47);
  expect(along(a, b, 7)).toEqual(along(a, b, 1));
});
test("the label turns to the side where there is room", () => {
  expect(side({ x: 100, y: 100 }, 1400, 900)).toEqual({ left: false, up: false }); expect(side({ x: 1300, y: 880 }, 1400, 900)).toEqual({ left: true, up: true });
});
test("keys look like the keyboard's own", () => {
  expect(caps("cmd+shift+g", true)).toEqual(["⌘", "⇧", "G"]); expect(caps("cmd+t", false)).toEqual(["Ctrl", "T"]); expect(caps("enter", true)).toEqual(["↩"]); expect(caps("cmd++", true)).toEqual(["⌘", "+"]); expect(caps("f5", true)).toEqual(["F5"]);
});
