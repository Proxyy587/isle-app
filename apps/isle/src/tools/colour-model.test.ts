import { expect, test } from "bun:test";
import { BLACK, WHITE, contrast, grade, hslToRgb, parseColour, pushRecent, shades, toHex, toHsl, toHslString, toRgbString } from "./colour-model";

test("parses the common forms", () => {
  expect(parseColour("#fff")).toEqual({ r: 255, g: 255, b: 255 });
  expect(parseColour("1A2b3C")).toEqual({ r: 26, g: 43, b: 60 });
  expect(parseColour("rgb(10, 20, 30)")).toEqual({ r: 10, g: 20, b: 30 });
  expect(parseColour("hsl(0, 100%, 50%)")).toEqual({ r: 255, g: 0, b: 0 });
  expect(parseColour("rgb(300, 0, 0)")).toBeNull();
  expect(parseColour("blue-ish")).toBeNull();
  expect(parseColour("")).toBeNull();
});
test("formats", () => {
  const c = { r: 255, g: 128, b: 0 };
  expect(toHex(c)).toBe("#ff8000");
  expect(toRgbString(c)).toBe("rgb(255, 128, 0)");
  expect(toHslString(c)).toBe("hsl(30, 100%, 50%)");
  expect(toHsl({ r: 128, g: 128, b: 128 })).toEqual({ h: 0, s: 0, l: 50 });
  expect(hslToRgb(240, 100, 50)).toEqual({ r: 0, g: 0, b: 255 });
});
test("contrast ratio matches WCAG", () => {
  expect(contrast(WHITE, BLACK)).toBeCloseTo(21, 5);
  expect(contrast(WHITE, WHITE)).toBeCloseTo(1, 5);
  expect(contrast({ r: 119, g: 119, b: 119 }, WHITE)).toBeCloseTo(4.48, 1);
  expect(grade(21)).toBe("AAA"); expect(grade(4.5)).toBe("AA"); expect(grade(3.2)).toBe("AA large"); expect(grade(2)).toBe("Fail");
});
test("recent list", () => {
  expect(pushRecent(["#111111", "#222222"], "#222222")).toEqual(["#222222", "#111111"]);
  expect(pushRecent(["a", "b", "c"], "D", 3)).toEqual(["d", "a", "b"]);
});
test("shades are six hex colours", () => {
  const s = shades({ r: 200, g: 60, b: 60 });
  expect(s).toHaveLength(6);
  expect(s.every((x) => /^#[0-9a-f]{6}$/.test(x))).toBe(true);
});
