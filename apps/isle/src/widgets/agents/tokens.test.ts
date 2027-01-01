import { expect, test } from "bun:test";
import { shares, short, starts, streak, sum, type TokenRow } from "./tokens";
const row = (who: string, all: number, again = 0): TokenRow => ({ who, model: "m", all, again, answers: 1 }), t = (...n: number[]) => ({ days: n.map((x) => (x ? [row("claude", x)] : [])), last: {} });
test("every day begins at its own midnight, oldest first", () => {
  const s = starts(3, new Date(2027, 0, 1, 15)); expect(s).toEqual([new Date(2026, 11, 30).getTime(), new Date(2026, 11, 31).getTime(), new Date(2027, 0, 1).getTime()]);
});
test("who used how much, in whole percentages that add up", () => {
  const s = shares([row("codex", 1), row("claude", 1), row("gemini", 1), row("claude", 0)]); expect(s.map((x) => parseInt(x.percent)).reduce((a, b) => a + b)).toBe(100);
  expect(shares([row("codex", 2), row("claude", 1000)]).map((x) => [x.who, x.percent])).toEqual([["claude", "100%"], ["codex", "<1%"]]); expect(shares([])).toEqual([]);
  expect(sum([row("a", 5, 3), row("b", 2, 1)])).toEqual({ all: 7, again: 4, answers: 2 });
});
test("days in a row: a day that has only begun does not end them", () => {
  expect(streak(t(1, 0, 1, 1, 1))).toBe(3); expect(streak(t(1, 1, 1, 0))).toBe(3); expect(streak(t(1, 1, 0, 0))).toBe(0); expect(streak(t(0))).toBe(0); expect(streak(t(1, 1))).toBe(2);
});
test("short numbers", () => { expect([0, 999, 1200, 9960, 146_455_464, 1_640_000, 999_600, 4_709_588_074].map(short)).toEqual(["0", "999", "1.2k", "10k", "146M", "1.6M", "1M", "4.7B"]); });
