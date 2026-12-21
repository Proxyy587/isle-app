import { expect, test } from "bun:test";
import { DAY_MS, pingDue } from "./ping-model";
import { DEFAULTS, normalize } from "./settings";

const NOW = 1_800_000_000_000;
test("sharing usage is off by default and stays a boolean", () => {
  expect(DEFAULTS.shareUsage).toBe(false);
  expect(normalize({}).shareUsage).toBe(false);
  expect(normalize({ shareUsage: "yes" }).shareUsage).toBe(false);
  expect(normalize({ shareUsage: true }).shareUsage).toBe(true);
});
test("nothing is ever due while the setting is off", () => {
  expect(pingDue(false, NOW, null)).toBe(false);
  expect(pingDue(false, NOW, NOW - 10 * DAY_MS)).toBe(false);
});
test("the first ping is due straight away, then once a day", () => {
  expect(pingDue(true, NOW, null)).toBe(true);
  expect(pingDue(true, NOW, NOW - 1000)).toBe(false);
  expect(pingDue(true, NOW, NOW - DAY_MS + 1)).toBe(false);
  expect(pingDue(true, NOW, NOW - DAY_MS)).toBe(true);
});
test("a failed try waits for the next launch, and a clock set back does not stall pings", () => {
  expect(pingDue(true, NOW, null, true)).toBe(false);
  expect(pingDue(true, NOW, NOW + 5 * DAY_MS)).toBe(true);
  expect(pingDue(true, NOW, Number.NaN)).toBe(true);
});
