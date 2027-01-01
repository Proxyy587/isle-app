import { expect, test } from "bun:test";
import { PACKS, packById, packPatch, packScreens } from "./packs";
import { normalize } from "./settings";
import { normalizeScreens, visible } from "./screens";

test("every pack is made of real screens and widgets, and nothing in it is dropped or resized", () => {
  for (const p of PACKS) {
    expect(visible(p.screens).length).toBeGreaterThan(1);
    expect(normalizeScreens(JSON.parse(JSON.stringify(p.screens)))).toEqual(p.screens);
    for (const s of p.screens) expect(s.items.length).toBeGreaterThan(0);
    expect(p.accent).toMatch(/^#[0-9A-Fa-f]{6}$/);
  }
});

test("the packs differ from each other, and ids are unique", () => {
  expect(new Set(PACKS.map((p) => p.id)).size).toBe(PACKS.length);
  expect(new Set(PACKS.map((p) => JSON.stringify(p.screens))).size).toBe(PACKS.length);
});

test("choosing a pack arranges the screens and leaves the look alone", () => {
  const s = normalize({ theme: "harbour", accent: "#FF375F", ...packPatch(packById("builder")!) });
  expect([s.theme, s.accent, s.pack]).toEqual(["harbour", "#FF375F", "builder"]);
});

test("a chosen pack is a copy: editing it never changes the pack", () => {
  const p = packById("studio")!, mine = packScreens(p); mine[0]!.items.pop(); mine[0]!.name = "Mine";
  expect(packScreens(p)[0]).not.toEqual(mine[0]);
});
