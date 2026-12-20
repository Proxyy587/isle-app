import { expect, test } from "bun:test";
import { PACKS, packById, packChanges } from "./packs";
import { PAGE_IDS, PRESETS, normalize } from "./settings";
import { normalizeLayout } from "./boardmodel";

const widgets = new Set(["system", "time", "focus", "audio", "camera", "notifications", "clock", "notes", "tasks", "agents"]);

test("every pack uses only real tabs, themes and widgets", () => {
  for (const p of PACKS) {
    expect(p.pages.length).toBeGreaterThan(0);
    expect(new Set(p.pages).size).toBe(p.pages.length);
    for (const id of p.pages) expect(PAGE_IDS).toContain(id);
    expect(PRESETS[p.theme]).toBeDefined();
    expect(p.accent).toMatch(/^#[0-9A-Fa-f]{6}$/);
    for (const row of [...p.home, ...p.tools]) for (const id of row) if (id) expect(widgets.has(id)).toBe(true);
  }
});

test("a pack's layouts survive normalising unchanged", () => {
  for (const p of PACKS) {
    expect(normalizeLayout(p.home, true, [], (id) => widgets.has(id))).toEqual(p.home.map((r, i) => (i === 0 ? r.slice(0, 1) : r)));
    expect(normalizeLayout(p.tools, false, [], (id) => widgets.has(id))).toEqual(p.tools);
  }
});

test("choosing a pack changes tabs, look and accent, and survives normalize", () => {
  const c = packChanges(packById("builder")!);
  const s = normalize({ ...c.patch });
  expect(s.pages).toEqual(["agents", "home", "clipboard", "timer", "tools"]);
  expect(s.theme).toBe("graphite");
  expect(s.accent).toBe("#30D158");
  expect(s.pack).toBe("builder");
});

test("pack ids are unique", () => { expect(new Set(PACKS.map((p) => p.id)).size).toBe(PACKS.length); });
