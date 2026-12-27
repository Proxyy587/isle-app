import { expect, test } from "bun:test";
import { dots, fill, lit, memoryParts } from "./dial";

test("a little left still shows one tick, nothing left shows none", () => {
  expect(lit(1, 60)).toBe(60); expect(lit(0.5, 60)).toBe(30); expect(lit(0.001, 60)).toBe(1); expect(lit(0, 60)).toBe(0); expect(lit(NaN, 60)).toBe(0); expect(lit(3, 60)).toBe(60);
});
test("dots are shared out without losing or inventing any", () => {
  expect(fill([0.25, 0.25, 0.5], 100)).toEqual([25, 25, 50]);
  expect(fill([1 / 3, 1 / 3, 1 / 3], 100).reduce((a, b) => a + b)).toBe(100);
  expect(fill([0.9, 0.9], 10).reduce((a, b) => a + b)).toBe(10);
  expect(dots([0.1, 0.2], 10, 5).match(/<rect/g)!.length).toBe(50);
  expect(dots([0.1, 0.2], 10, 5).match(/class="o"/g)!.length).toBe(10);
});
test("apps never count for more than what is in use", () => {
  const g = 1024 ** 3, p = memoryParts(10, 20, [{ name: "A", bytes: 9 * g }, { name: "B", bytes: 9 * g }]);
  expect(p.reduce((a, x) => a + x.gb, 0)).toBeCloseTo(10); expect(p.at(-1)!.name).toBe("Everything else");
  expect(memoryParts(10, 20, [{ name: "A", bytes: 4 * g }]).map((x) => x.part)).toEqual([0.2, 0.3]);
  expect(memoryParts(10, 20, [])).toEqual([{ name: "In use", gb: 10, part: 0.5 }]); expect(memoryParts(1, 0, [])).toEqual([]);
});
