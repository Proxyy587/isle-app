import { describe, expect, test } from "bun:test";
import { Ring, sparkPath, rate, gb, diskShares, healthLabel } from "./series";

describe("Ring", () => {
  test("keeps only the latest samples", () => { const r = new Ring(3); [1, 2, 3, 4, 5].forEach((v) => r.push(v)); expect(r.values).toEqual([3, 4, 5]); expect(r.last).toBe(5); });
  test("ignores NaN and Infinity", () => { const r = new Ring(3); r.push(1); r.push(NaN); r.push(Infinity); expect(r.values).toEqual([1]); });
  test("values is a copy", () => { const r = new Ring(2); r.push(1); r.values.push(9); expect(r.size).toBe(1); });
});

describe("sparkPath", () => {
  test("needs two samples", () => { expect(sparkPath([], 10, 10)).toBe(""); expect(sparkPath([5], 10, 10)).toBe(""); });
  test("fixed max: 0 at the bottom, max at the top", () => { expect(sparkPath([0, 100], 10, 12, { max: 100, pad: 1 })).toBe("M0.0 11.0L10.0 1.0"); });
  test("clamps values above the max", () => { expect(sparkPath([0, 500], 10, 12, { max: 100, pad: 1 })).toBe("M0.0 11.0L10.0 1.0"); });
  test("a short history is right-aligned to the full width", () => { expect(sparkPath([1, 1], 10, 10, { max: 2, cap: 6 })).toMatch(/^M8\.0 /); expect(sparkPath([1, 1], 10, 10, { max: 2, cap: 6 })).toMatch(/L10\.0 /); });
  test("auto scale uses the data's own peak", () => { expect(sparkPath([0, 10], 10, 12, { pad: 1 })).toBe("M0.0 11.0L10.0 1.0"); });
  test("all zeros does not produce NaN", () => { expect(sparkPath([0, 0, 0], 10, 10)).not.toContain("NaN"); });
});

describe("formatting", () => {
  test("rate", () => { expect(rate(0)).toBe("0 KB/s"); expect(rate(2400)).toBe("2 KB/s"); expect(rate(2.5e6)).toBe("2.5 MB/s"); expect(rate(1.2e9)).toBe("1.2 GB/s"); });
  test("gb", () => { expect(gb(0.44)).toBe("0.4 GB"); expect(gb(12.3)).toBe("12 GB"); expect(gb(1800)).toBe("1.8 TB"); });
  test("diskShares", () => { expect(diskShares({ total: 200, free: 50 })).toEqual({ used: 0.75, free: 0.25 }); expect(diskShares({ total: 0, free: 0 })).toEqual({ used: 0, free: 0 }); expect(diskShares({ total: 100, free: 400 }).used).toBe(0); });
  test("healthLabel", () => { expect(healthLabel(0.874)).toBe("87%"); expect(healthLabel(null)).toBeNull(); expect(healthLabel(0)).toBeNull(); expect(healthLabel(1.1)).toBe("100%"); });
});
