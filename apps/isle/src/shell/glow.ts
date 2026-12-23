// The light around the island. A ring of colour turns behind it and a soft-edged mask leaves only the part near its outline,
// so the colours travel round the notch. Only `transform` moves, which the graphics chip does alone; the mask is drawn
// again only when the island changes size.
import type { Settings } from "./settings";

export const PALETTES = {
  spectrum: { name: "Spectrum", c: ["#FF3D8B", "#8E5CFF", "#1E9BFF", "#19E0C0", "#FF9E3D"] },
  aurora: { name: "Aurora", c: ["#19E0A0", "#1EC8FF", "#6A5CFF", "#36F08A"] },
  sunset: { name: "Sunset", c: ["#FF5E3A", "#FF2D87", "#FFB13D", "#B44CFF"] },
  ocean: { name: "Ocean", c: ["#0A6CFF", "#19D3E0", "#4C8DFF", "#0FB5C9"] },
  candy: { name: "Candy", c: ["#FF7AC8", "#A98BFF", "#7AD7FF", "#FFC46B"] },
  ember: { name: "Ember", c: ["#FF3B1D", "#FF8A1E", "#FFC53D", "#FF5A2B"] },
  mono: { name: "White", c: ["#FFFFFF", "#8FA3B8", "#E6EDF5", "#6F8296"] },
} as const;
export type PaletteId = keyof typeof PALETTES | "accent" | "mix";
export const PALETTE_IDS = [...Object.keys(PALETTES), "accent", "mix"] as PaletteId[];
const HEX = /^#[0-9a-f]{6}$/i;
export const parseMix = (s: string) => s.split(",").map((x) => x.trim()).filter((x) => HEX.test(x)).slice(0, 6);

/** Lighter (k above 0) or darker, so one colour still has something to move. */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16), to = k > 0 ? 255 : 0, a = Math.abs(k);
  return "#" + [n >> 16 & 255, n >> 8 & 255, n & 255].map((v) => Math.round(v + (to - v) * a).toString(16).padStart(2, "0")).join("");
}
const alone = (c: string) => [c, shade(c, 0.4), shade(c, -0.3), c, shade(c, 0.2), shade(c, -0.4)];

type Look = Pick<Settings, "glowColor" | "glowPalette" | "glowMix" | "accent">;
/** The colours in the order they follow each other round. One chosen colour wins over a palette. */
export function glowColours(s: Look): string[] {
  if (HEX.test(s.glowColor)) return alone(s.glowColor);
  if (s.glowPalette === "accent") return alone(HEX.test(s.accent) ? s.accent : "#2F7BF2");
  if (s.glowPalette === "mix") { const m = parseMix(s.glowMix); if (m.length === 1) return alone(m[0]!); if (m.length) return m; }
  return [...(PALETTES[s.glowPalette as keyof typeof PALETTES] ?? PALETTES.spectrum).c];
}
export const ring = (c: string[]) => `conic-gradient(${[...c, c[0]].join(",")})`;

/** How the light fades with distance; `soft` 0 is a crisp rim, 1 a wide haze. */
function fade(from: number, reach: number, soft: number): string {
  const p = 1 + (1 - soft) * 1.6, at = [0, 0.18, 0.36, 0.55, 0.76, 1];
  return at.map((t) => `rgba(0,0,0,${(Math.pow(1 - t, p + 0.7) * (t === 0 ? 1 : 0.96)).toFixed(3)}) ${(from + reach * t).toFixed(1)}px`).join(",");
}
/** A mask for a box `w` by `h` (whole pixels, or seams show between its pieces) whose light reaches `r` past its left, right and
 *  lower edge, and past the upper one too when `all`. The box starts at (r, all ? r : 0); `c`: its corner radius. */
export function mask(w: number, h: number, r: number, c: number, soft: number, place: Settings["glowPlace"], all = false): string {
  const t = all ? r : 0; c = Math.max(0, Math.min(Math.round(c), h, Math.floor(w / 2), all ? Math.floor(h / 2) : h));
  if (place === "below") { const f = [1, 0.74, 0.44, 0.2, 0.06, 0], at = [0, 0.25, 0.45, 0.65, 0.84, 1]; return `radial-gradient(${(w / 2 + r * 0.4).toFixed(1)}px ${(r * 1.15).toFixed(1)}px at ${(r + w / 2).toFixed(1)}px ${Math.max(0, t + h - 1)}px,${f.map((a, i) => `rgba(0,0,0,${a}) ${at[i]! * 100}%`).join(",")}) no-repeat`; }
  const e = r + c, f = `#000 0,${fade(c, r, soft)}`, low = t + h - c, up = all ? r + c : 0, side = Math.max(0, low - up), mid = Math.max(0, w - 2 * c), far = r + w - c;
  const at = (g: string, x: number, y: number, bw: number, bh: number) => `${g} ${x}px ${y}px/${bw}px ${bh}px no-repeat`;
  return [
    at(`linear-gradient(to left,${f})`, 0, up, e, side), at(`linear-gradient(to right,${f})`, far, up, e, side), at(`linear-gradient(to bottom,${f})`, e, low, mid, e),
    at(`radial-gradient(circle at 100% 0,${f})`, 0, low, e, e), at(`radial-gradient(circle at 0 0,${f})`, far, low, e, e),
    ...(all ? [at(`linear-gradient(to top,${f})`, e, 0, mid, e), at(`radial-gradient(circle at 100% 100%,${f})`, 0, 0, e, e), at(`radial-gradient(circle at 0 100%,${f})`, far, 0, e, e)] : []),
  ].join(",");
}
/** The step that lands on whole screen pixels at this display scale (125%, 150% and 175% on Windows): the mask's pieces must meet exactly. */
export const snapUnit = (dpr: number) => [1, 2, 4].find((u) => Math.abs(u * dpr - Math.round(u * dpr)) < 0.01) ?? 1;
