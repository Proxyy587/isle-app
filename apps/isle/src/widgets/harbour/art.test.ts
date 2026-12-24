import { expect, test } from "bun:test";
import { CATALOG } from "../catalog";
import { ART, SKY } from "./art";

// These four are pictures themselves, or follow the hour.
const OWN = ["player", "weather", "clock", "time", "now"];
test("every widget has its drawing, in the four colours, with room for its name beside it", () => {
  for (const c of CATALOG) if (!OWN.includes(c.id)) expect([c.id, !!ART[c.id]]).toEqual([c.id, true]);
  for (const [id, art] of [...Object.entries(ART), ...Object.values(SKY).map((a) => ["sky", [a]] as const)]) for (const a of art) {
    for (const r of a!) expect([id, /^[.#123]+$/.test(r)]).toEqual([id, true]);
    expect(Math.max(...a!.map((r) => r.length))).toBeLessThanOrEqual(24); expect(a!.length).toBeLessThanOrEqual(18);
  }
});
