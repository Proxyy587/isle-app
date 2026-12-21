import { expect, test } from "bun:test";
import { moveSel, rank, type Entry } from "./palette";

const E: Entry[] = [
  { id: "page:home", label: "Home", kind: "page" },
  { id: "page:clipboard", label: "Clipboard", kind: "page", keywords: ["copy", "paste"] },
  { id: "page:timer", label: "Timer", kind: "page", keywords: ["stopwatch", "alarm"] },
  { id: "tool:audio", label: "Audio widget", kind: "tool" },
  { id: "set:clip", label: "Items kept", kind: "setting", hint: "Clipboard" },
  { id: "set:glow", label: "Glow", kind: "setting" },
  { id: "set:glowcolor", label: "Glow colour", kind: "setting" },
  { id: "set:surface", label: "Surface", kind: "setting", keywords: ["glass", "black"] },
];

test("empty query lists pages first, keeping the given order", () => {
  expect(rank(E, "", 4).map((e) => e.id)).toEqual(["page:home", "page:clipboard", "page:timer", "tool:audio"]);
});
test("exact and prefix beat contains", () => {
  expect(rank(E, "glow")[0]!.id).toBe("set:glow");
  expect(rank(E, "glow").map((e) => e.id)).toEqual(["set:glow", "set:glowcolor"]);
  expect(rank(E, "clip")[0]!.id).toBe("page:clipboard");
});
test("word-start and keywords match, case and accents ignored", () => {
  expect(rank(E, "WIDGET").map((e) => e.id)).toContain("tool:audio");
  expect(rank(E, "stopw")[0]!.id).toBe("page:timer");
  expect(rank(E, "glass")[0]!.id).toBe("set:surface");
});
test("letters in order find a name, but nothing matches nonsense", () => {
  expect(rank(E, "tmr")[0]!.id).toBe("page:timer");
  expect(rank(E, "zzz")).toEqual([]);
});
test("words may come from the name and the group together", () => {
  const e: Entry[] = [{ id: "a", label: "Colour", kind: "setting", hint: "Glow" }, { id: "b", label: "Size", kind: "setting", hint: "Layout" }];
  expect(rank(e, "glow col").map((x) => x.id)).toEqual(["a"]);
  expect(rank(e, "glow").map((x) => x.id)).toEqual(["a"]);
  expect(rank(e, "layout glow")).toEqual([]);
});
test("limit is respected and selection wraps", () => {
  expect(rank(E, "o", 2).length).toBeLessThanOrEqual(2);
  expect(moveSel(0, -1, 3)).toBe(2);
  expect(moveSel(2, 1, 3)).toBe(0);
  expect(moveSel(0, 1, 0)).toBe(0);
});
