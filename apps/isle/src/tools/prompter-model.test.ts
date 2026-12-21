import { expect, test } from "bun:test";
import { addScript, clamp, formatDuration, pxPerSecond, readingSeconds, removeScript, scriptSummary, titleOf, updateScript, wordCount } from "./prompter-model";

test("word count ignores extra whitespace", () => {
  expect(wordCount("")).toBe(0);
  expect(wordCount("  hello   big\nworld ")).toBe(3);
});
test("reading time", () => {
  expect(readingSeconds(0)).toBe(0);
  expect(readingSeconds(150)).toBe(60);
  expect(readingSeconds(75)).toBe(30);
  expect(formatDuration(45)).toBe("45s");
  expect(formatDuration(60)).toBe("1m");
  expect(formatDuration(125)).toBe("2m 5s");
  expect(scriptSummary("one")).toBe("1 word · 0s");
  expect(scriptSummary(Array(150).fill("a").join(" "))).toBe("150 words · 1m");
});
test("speed maps to pixels per second and clamps", () => {
  expect(pxPerSecond(1)).toBe(8);
  expect(pxPerSecond(10)).toBe(98);
  expect(pxPerSecond(99)).toBe(98);
  expect(pxPerSecond(NaN)).toBe(8);
  expect(clamp(5, 1, 3)).toBe(3);
});
test("script list edits", () => {
  expect(titleOf("\n  Hello there\nmore")).toBe("Hello there");
  expect(titleOf("")).toBe("Untitled");
  expect(titleOf("x".repeat(40))).toHaveLength(32);
  let l = addScript([], "a", "First");
  l = addScript(l, "b", "Second");
  expect(l.map((s) => s.id)).toEqual(["b", "a"]);
  l = updateScript(l, "a", "Renamed\nbody");
  expect(l[1]!.title).toBe("Renamed");
  expect(removeScript(l, "b").map((s) => s.id)).toEqual(["a"]);
});
