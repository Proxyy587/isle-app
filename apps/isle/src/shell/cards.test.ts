import { expect, test } from "bun:test";
import { sparkPath, statCard } from "./cards";

test("sparkPath needs two points and scales to the data range", () => {
  expect(sparkPath([]).line).toBe("");
  expect(sparkPath([5]).line).toBe("");
  const p = sparkPath([0, 10], 100, 24);
  expect(p.line).toBe("M0 22.5 L100 1.5");
  expect(p.area.endsWith("L100 24 L0 24 Z")).toBe(true);
});
test("a flat series draws a flat line and bad numbers are skipped", () => {
  const p = sparkPath([3, 3, NaN, 3], 100, 24);
  expect(p.line.split("L").length).toBe(3);
  expect(new Set(p.line.match(/ [0-9.]+/g)).size).toBe(1);
});
test("statCard escapes text and only draws a spark when given data", () => {
  const h = statCard({ label: "<CPU>", value: "14", unit: "%" });
  expect(h).toContain("&lt;CPU&gt;");
  expect(h).not.toContain("k-spark");
  expect(statCard({ label: "CPU", value: "14", spark: [1, 2, 3] })).toContain("k-spark");
});

import { ringSvg } from "./cards";
test("ringSvg clamps the fraction and marks a nearly full ring", () => {
  expect(ringSvg(0.5, "Context 50%")).toContain('stroke-dasharray="28.27 56.55"');
  expect(ringSvg(2, "x")).toContain("hot");
  expect(ringSvg(-1, "x")).toContain('stroke-dasharray="0 56.55"');
  expect(ringSvg(NaN, "x")).toContain('stroke-dasharray="0 ');
});
