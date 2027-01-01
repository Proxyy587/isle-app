// The Harbour theme: the island wears the colours of the sky over the weather widget's harbour, in dotted shades, and
// moves with them through the day. Without a town it follows this computer's clock. Colours the person picked stay theirs.
import { css, lightAt, mix, moodAt, paletteAt, type Colour, type Palette } from "../widgets/weather/sky";
import { weather } from "../widgets/weather/today";
import { usePixelGlyphs } from "./glyphs";
import { PRESETS, type Settings } from "./settings";

const dark = (c: Colour, k: number): Colour => c.map((v) => v * (1 - k)) as Colour, between = (a: Colour, b: Colour, k: number): Colour => a.map((v, i) => mix(v, b[i]!, k)) as Colour, fade = (c: Colour, a: number) => `rgb(${c.map(Math.round).join(" ")} / ${a})`;
/** The colours of the island for a palette. The ground is darker than the picture's, so the black camera housing blends in. */
export function wear(p: Palette) {
  return { bg: css(dark(p[0], 0.34)), ink: css(p[3]), ink2: fade(p[3], 0.7), ink3: fade(p[3], 0.52), accent: css(p[2]), t1: css(between(dark(p[0], 0.34), p[1], 0.24)), t2: css(between(dark(p[0], 0.34), p[1], 0.48)), t3: css(between(dark(p[0], 0.34), p[1], 0.78)), dot: css(between(dark(p[0], 0.34), p[1], 0.55)), deep: css(dark(p[0], 0.34)) };
}
const palNow = (h: number) => { const d = weather.day(), m = weather.sample() ? { cloud: 0, rain: 0, snow: 0, fog: 0, storm: 0, wind: 0.2 } : moodAt(d, h); return paletteAt(lightAt(d, h), m); };

const RAMP = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** Dots that thin out upwards, as a small tile to repeat sideways: 4 dots wide, `rows` high, `z` points a dot. */
function dots(colour: string, rows: number, z: number): string {
  const c = document.createElement("canvas"), g = c.getContext("2d"); c.width = 4 * z * 2; c.height = rows * z * 2; if (!g) return "none"; g.fillStyle = colour;
  for (let y = 0; y < rows; y++) for (let x = 0; x < 4; x++) if ((RAMP[(y & 3) * 4 + x]! + 0.5) / 16 < (y / rows) ** 1.7 * 0.8) g.fillRect(x * z * 2, y * z * 2, z * 2, z * 2);
  return `url("${c.toDataURL()}")`;
}

const wearers = new Set<() => void>(); let worn: [Colour, Colour, Colour, Colour, Colour] | null = null;
/** The four colours of the sky now and a fifth, quiet one for the sea on a card. Null in every other theme. */
export const colours = () => worn;
/** Called when the colours change, and when the theme does. */
export const onWear = (f: () => void) => { wearers.add(f); return () => { wearers.delete(f); }; };
let settings: Settings | null = null, was = "", tick = 0, peek: number | null = null, last = "", at = 0;
const NAMES = ["--t1", "--t2", "--t3", "--dots", "--line"];
function paint() {
  const st = settings; if (!st || st.theme !== "harbour") return; const p = palNow(peek ?? weather.now()), w = wear(p); worn = [p[0], p[1], p[2], p[3], between(dark(p[0], 0.34), p[1], 0.5)]; const key = Object.values(w).join(); if (key === last) return; last = key;
  const d = document.documentElement.style, base = PRESETS.harbour, own = (k: "bgColor" | "ink" | "accent") => st[k].toLowerCase() !== base[k].toLowerCase();
  if (!own("bgColor")) d.setProperty("--bg", w.bg); if (!own("ink")) { d.setProperty("--ink", w.ink); d.setProperty("--ink2", w.ink2); d.setProperty("--ink3", w.ink3); } if (!own("accent")) d.setProperty("--accent", w.accent);
  d.setProperty("--t1", w.t1); d.setProperty("--t2", w.t2); d.setProperty("--t3", w.t3); d.setProperty("--line", w.t3); d.setProperty("--dots", own("bgColor") ? "none" : dots(w.dot, 44, 2));
  wearers.forEach((f) => f());
}
/** Called whenever the look is applied. */
export function wearSky(st: Settings) {
  const on = st.theme === "harbour", left = was !== st.theme; was = st.theme; settings = st; // the settings are changed in place, so the name is kept apart
  if (on || st.theme === "pixel") void usePixelGlyphs(); last = "";
  if (!on) { if (tick) { clearInterval(tick); tick = 0; for (const n of NAMES) document.documentElement.style.removeProperty(n); } worn = null; if (left) wearers.forEach((f) => f()); return; }
  paint(); if (!tick) tick = window.setInterval(paint, 60_000);
}
/** The hour being looked at in a weather widget, or null when it is over: the island goes along. */
export function peekSky(h: number | null) { if (settings?.theme !== "harbour") { peek = null; return; } const n = performance.now(); if (h !== null && peek !== null && n - at < 60) return; at = n; peek = h; paint(); }
weather.onChange(() => { last = ""; paint(); });
