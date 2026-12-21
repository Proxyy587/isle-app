// Colour picker: parsing, formats and contrast. Pure.
export interface RGB { r: number; g: number; b: number }
const clamp8 = (n: number) => Math.min(255, Math.max(0, Math.round(n)));
const hex2 = (n: number) => clamp8(n).toString(16).padStart(2, "0");

/** Accepts #rgb, #rrggbb (with or without #), rgb(r, g, b) and hsl(h, s%, l%). Null when it is not a colour. */
export function parseColour(input: string): RGB | null {
  const s = input.trim().toLowerCase();
  let m = /^#?([0-9a-f]{3})$/.exec(s);
  if (m) { const [a, b, c] = m[1]!.split(""); return { r: parseInt(a! + a!, 16), g: parseInt(b! + b!, 16), b: parseInt(c! + c!, 16) }; }
  m = /^#?([0-9a-f]{6})$/.exec(s);
  if (m) { const v = parseInt(m[1]!, 16); return { r: v >> 16, g: (v >> 8) & 255, b: v & 255 }; }
  m = /^rgb\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*\)$/.exec(s);
  if (m) { const [r, g, b] = [+m[1]!, +m[2]!, +m[3]!]; return r > 255 || g > 255 || b > 255 ? null : { r, g, b }; }
  m = /^hsl\(\s*(-?\d+(?:\.\d+)?)(?:deg)?[\s,]+(\d+(?:\.\d+)?)%[\s,]+(\d+(?:\.\d+)?)%\s*\)$/.exec(s);
  if (m) { const [h, sa, l] = [+m[1]!, +m[2]!, +m[3]!]; return sa > 100 || l > 100 ? null : hslToRgb(h, sa, l); }
  return null;
}
export const toHex = (c: RGB) => `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}`;
export const toRgbString = (c: RGB) => `rgb(${c.r}, ${c.g}, ${c.b})`;
export function toHsl(c: RGB): { h: number; s: number; l: number } {
  const r = c.r / 255, g = c.g / 255, b = c.b / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
  if (d === 0) return { h: 0, s: 0, l: Math.round(l * 100) };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: Math.round(((h * 60) + 360) % 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}
export const toHslString = (c: RGB) => { const x = toHsl(c); return `hsl(${x.h}, ${x.s}%, ${x.l}%)`; };
export function hslToRgb(h: number, s: number, l: number): RGB {
  const S = s / 100, L = l / 100, k = (n: number) => (n + h / 30) % 12, a = S * Math.min(L, 1 - L);
  const f = (n: number) => L - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return { r: clamp8(f(0) * 255), g: clamp8(f(8) * 255), b: clamp8(f(4) * 255) };
}
/** WCAG relative luminance. */
export function luminance(c: RGB): number {
  const f = (v: number) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
}
export function contrast(a: RGB, b: RGB): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}
export const WHITE: RGB = { r: 255, g: 255, b: 255 }, BLACK: RGB = { r: 0, g: 0, b: 0 };
/** "AAA" ≥ 7, "AA" ≥ 4.5, "AA large" ≥ 3, else "Fail" (normal text). */
export const grade = (ratio: number) => (ratio >= 7 ? "AAA" : ratio >= 4.5 ? "AA" : ratio >= 3 ? "AA large" : "Fail");
/** Newest first, no repeats, at most `max`. */
export function pushRecent(list: string[], hex: string, max = 12): string[] {
  const h = hex.toLowerCase();
  return [h, ...list.filter((x) => x !== h)].slice(0, max);
}
/** A tidy palette around a colour: lighter and darker steps of the same hue. */
export function shades(c: RGB): string[] {
  const { h, s } = toHsl(c);
  return [90, 75, 60, 45, 30, 15].map((l) => toHex(hslToRgb(h, s, l)));
}
