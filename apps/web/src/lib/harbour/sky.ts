// The light and colours of the app's Harbour theme, for the website: taken over from apps/isle/src/widgets/weather/sky.ts
// The pictures of the harbour take the colours of the hour it is for the visitor.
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
  day: pal("#143459", "#2873bd", "#93d2ee", "#fffaec"), dusk: pal("#2c1238", "#b2375e", "#fb8a45", "#ffdf9a"),
};
const blend = (l: [Palette, number][]): Palette => { const sum = l.reduce((n, [, w]) => n + w, 0) || 1; return [0, 1, 2, 3].map((i) => [0, 1, 2].map((c) => l.reduce((n, [p, w]) => n + p[i as 0][c as 0] * w, 0) / sum)) as unknown as Palette; };
export const paletteAt = (l: Light): Palette => blend([[PALETTES.night, l.night], [PALETTES.dawn, l.dawn], [PALETTES.day, l.day], [PALETTES.dusk, l.dusk]]);
export const hourNow = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60; };
