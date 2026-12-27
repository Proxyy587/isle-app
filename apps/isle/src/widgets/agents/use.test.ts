import { expect, test } from "bun:test";
import { again, lastDays, left, take, tightest, windowName } from "./use";
const now = new Date(2026, 0, 5, 12).getTime(), claude = (cost: number, session = "a", windows = [{ mins: 300, used: 28, resets: now / 1000 + 7800 }]) => ({ agent: "claude", session, cost, windows });
test("a day gets what a session cost since the last word, not the whole again", () => {
  let u = take(undefined, claude(1), now); u = take(u, claude(1.5), now); u = take(u, claude(2, "b"), now); expect(u.days["2026-01-05"]).toBeCloseTo(3.5);
  u = take(u, claude(1.75), now + 864e5); expect(u.days["2026-01-06"]).toBeCloseTo(0.25); expect(u.days["2026-01-05"]).toBeCloseTo(3.5);
  u = take(u, claude(0.5), now + 864e5); expect(u.days["2026-01-06"]).toBeCloseTo(0.75); // taken up again from zero
});
test("a session that knows no limits yet does not wipe them", () => { const u = take(take(undefined, claude(1), now), claude(1, "b", []), now); expect(u.limits).toHaveLength(1); expect(left(u.limits[0]!, now)).toBe(72); });
test("what is left, and when it is full again", () => {
  const u = take(undefined, { agent: "codex", windows: [{ mins: 10080, used: 52, resets: now + 3 * 864e5 }, { mins: 300, used: 84.4, resets: now / 1000 + 2400 }], days: { "2026-01-04": 900 } }, now);
  expect(u.limits.map((l) => windowName(l.mins))).toEqual(["5 hours", "Week"]); expect(left(tightest(u.limits, now)!, now)).toBe(16); expect(again(u.limits[0]!, now)).toBe("Resets in 40 min"); expect(again(u.limits[1]!, now)).toBe("Resets Thursday");
  expect(left(u.limits[0]!, now + 36e5)).toBe(100); expect(again({ mins: 300, used: 1, resets: now + 78e5 }, now)).toBe("Resets in 2 h 10 min"); expect(again({ mins: 300, used: 1, resets: now + 72e5 }, now)).toBe("Resets in 2 h");
  expect(lastDays(u, 3, new Date(now)).map((d) => d.value)).toEqual([0, 900, 0]);
});
