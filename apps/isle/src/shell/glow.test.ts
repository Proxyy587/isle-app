import { expect, test } from "bun:test";
import { PALETTES, glowColours, mask, parseMix, ring, shade, snapUnit } from "./glow";
const s = (o: object) => ({ glowColor: "", glowPalette: "spectrum", glowMix: "", accent: "#2F7BF2", ...o }) as never;
test("one colour wins over a palette, and still has shades to move", () => {
  expect(glowColours(s({}))).toEqual([...PALETTES.spectrum.c]);
  const red = glowColours(s({ glowColor: "#FF0000" })); expect(red[0]).toBe("#FF0000"); expect(new Set(red).size).toBeGreaterThan(3);
  expect(glowColours(s({ glowPalette: "accent" }))[0]).toBe("#2F7BF2");
});
test("own mixes take what is a colour and fall back when nothing is", () => {
  expect(parseMix("#112233, nope,#abcdef")).toEqual(["#112233", "#abcdef"]);
  expect(glowColours(s({ glowPalette: "mix", glowMix: "#112233,#abcdef" }))).toEqual(["#112233", "#abcdef"]);
  expect(glowColours(s({ glowPalette: "mix", glowMix: "" }))).toEqual([...PALETTES.spectrum.c]);
});
test("the ring closes on itself, and shades stay colours", () => { expect(ring(["#1", "#2"])).toBe("conic-gradient(#1,#2,#1)"); expect(shade("#000000", 1)).toBe("#ffffff"); expect(shade("#804020", -1)).toBe("#000000"); });
test("the mask never asks for a negative size", () => { for (const [w, h, c] of [[0, 0, 24], [10, 4, 24], [320, 70, 24]] as const) for (const p of ["around", "below"] as const) for (const all of [false, true]) expect(mask(w, h, 40, c, 0.5, p, all)).not.toMatch(/\/-|px -|NaN/); });
test("pieces meet on whole pixels at every usual scale", () => { expect([1, 2, 1.5, 1.25, 1.75].map(snapUnit)).toEqual([1, 1, 2, 4, 4]); });
