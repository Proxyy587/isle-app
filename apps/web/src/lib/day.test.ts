import { expect, test } from "bun:test";
import { clock, look, minuteAt } from "./day";

test("one sky is always opaque, so the scene never shows through", () => { for (let t = 380; t < 1440; t += 7) expect(Math.max(...look(t).sky)).toBe(1); });
test("the sun rises on the left, stands high at noon and is down at night", () => {
  expect(look(402).sun[0]).toBeLessThan(0.2); expect(look(770).sun[1]).toBeGreaterThan(0.49); expect(look(1135).sun[0]).toBeGreaterThan(0.8); expect(look(1300).sun[1]).toBeLessThan(0);
});
test("the clock follows the scroll and stops at the last time", () => {
  const s = [0, 1000, 2000], t = [402, 440, 630];
  expect(minuteAt(-20, s, t)).toBe(402); expect(minuteAt(1000, s, t)).toBe(440); expect(minuteAt(9000, s, t)).toBe(630); expect(minuteAt(1500, s, t)).toBe(535);
  expect(clock(402)).toBe("6:42"); expect(clock(1290.6)).toBe("21:30");
});
