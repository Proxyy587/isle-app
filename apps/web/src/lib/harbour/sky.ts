// The light and colours of the app's Harbour theme, for the website: taken over from apps/isle/src/widgets/weather/sky.ts
// and shell/harbour.ts. The page wears the colours of the hour it is for the visitor, as the island itself does.
export type Colour = [number, number, number];
/** Dark to light. The whole scene is drawn in these four. */
export type Palette = [Colour, Colour, Colour, Colour];
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const ease = (a: number, b: number, v: number) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };

/** The day of the app's sample weather: when the sun comes up and goes down. */
export const SUN = { rise: 6.3, set: 19.6 };
/** Shares of the four lights at this hour; they add up to 1. */
export interface Light { night: number; dawn: number; day: number; dusk: number }
export function lightAt(d: { rise: number; set: number }, h: number): Light {
  const up = ease(d.rise - 1.2, d.rise + 0.1, h) * (1 - ease(d.set - 0.1, d.set + 1.2, h));
  const dawn = up * (1 - ease(d.rise + 0.9, d.rise + 2.6, h)), dusk = up * ease(d.set - 2.4, d.set - 0.8, h) * (h > (d.rise + d.set) / 2 ? 1 : 0);
  const m = h < (d.rise + d.set) / 2 ? dawn : 0;
  return { night: 1 - up, dawn: m, dusk, day: Math.max(0, up - m - dusk) };
}
const hex = (s: string): Colour => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)) as Colour;
const pal = (...c: [string, string, string, string]) => c.map(hex) as Palette;
const PALETTES = {
  night: pal("#090c2b", "#24397c", "#6f92cf", "#fff0c2"), dawn: pal("#2a2350", "#a94f8b", "#ff9c86", "#ffeacb"),
  day: pal("#143459", "#2f7fcb", "#93d2ee", "#fffaec"), dusk: pal("#2c1238", "#b2375e", "#fb8a45", "#ffdf9a"),
};
const blend = (l: [Palette, number][]): Palette => { const sum = l.reduce((n, [, w]) => n + w, 0) || 1; return [0, 1, 2, 3].map((i) => [0, 1, 2].map((c) => l.reduce((n, [p, w]) => n + p[i as 0][c as 0] * w, 0) / sum)) as unknown as Palette; };
export const paletteAt = (l: Light): Palette => blend([[PALETTES.night, l.night], [PALETTES.dawn, l.dawn], [PALETTES.day, l.day], [PALETTES.dusk, l.dusk]]);
const css = (c: Colour) => `rgb(${c.map(Math.round).join(" ")})`, dark = (c: Colour): Colour => c.map((v) => v * 0.66) as Colour, between = (a: Colour, b: Colour, k: number) => a.map((v, i) => mix(v, b[i], k)) as Colour, fade = (c: Colour, a: number) => `rgb(${c.map(Math.round).join(" ")} / ${a})`;
/** The page's own colours for a palette: the same ones the island takes. */
export const wear = (p: Palette): Record<string, string> => { const bg = dark(p[0]); return { "--paper": css(bg), "--ink": css(p[3]), "--ink2": fade(p[3], 0.76), "--ink3": fade(p[3], 0.6), "--card": css(between(bg, p[1], 0.24)), "--line": css(between(bg, p[1], 0.48)), "--sea": css(p[2]), "--deep": css(p[1]) }; };
/** Between two palettes. */
export const blendTo = (a: Palette, b: Palette, k: number) => a.map((c, i) => between(c, b[i]!, k)) as Palette;
const put = (p: Palette) => { for (const [k, v] of Object.entries(wear(p))) document.documentElement.style.setProperty(k, v); };
let held = false;
/** Dresses the page: in the colours of the hour, or in these for as long as something on the page holds them. */
export function dress(p: Palette | null = null) { held = !!p; put(p ?? paletteAt(lightAt(SUN, hourNow()))); }
/** The hour has moved on. */
export const tick = () => { if (!held) dress(); };
export const hourNow = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60; };
/** Snow and lights, from the first of December to Epiphany. */
export const festive = (d = new Date()) => d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() < 7);
