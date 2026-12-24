// The weather of one day as numbers the scene can draw: what each hour is like, the light at any moment, and its colours.
// Pure, so it is tested. Forecasts come from Open-Meteo; nothing here goes online.

export type Kind = "clear" | "partly" | "cloudy" | "fog" | "rain" | "heavy" | "snow" | "storm";
export interface Hour { temp: number; kind: Kind; /** 0 to 1 */ cloud: number; /** 0 to 1 */ wind: number; /** chance of rain or snow, 0 to 100 */ wet: number }
/** Today in one place, midnight to midnight in its own time. `zone`: seconds ahead of UTC. */
export interface Day { hours: Hour[]; rise: number; set: number; zone: number }
export interface Place { name: string; lat: number; lon: number }

/** How strong each part of the weather is, 0 to 1, so that two hours can be blended. */
export interface Mood { cloud: number; rain: number; snow: number; fog: number; storm: number; wind: number }
export type Colour = [number, number, number];
/** Dark to light. The whole scene is drawn in these four. */
export type Palette = [Colour, Colour, Colour, Colour];

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const ease = (a: number, b: number, v: number) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };

/** The numbers weather services use (WMO 4677), in the few kinds that look different. */
export function kindOf(code: number, cloud = 0): Kind {
  if (code >= 95) return "storm";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code === 65 || code === 67 || code === 82 || code === 63 || code === 81) return "heavy";
  if (code >= 51 && code <= 82) return "rain";
  if (code === 45 || code === 48) return "fog";
  if (code === 3 || cloud > 0.85) return "cloudy";
  return code === 2 || cloud > 0.35 ? "partly" : "clear";
}
const MOOD: Record<Kind, Partial<Mood>> = {
  clear: { cloud: 0.08 }, partly: { cloud: 0.45 }, cloudy: { cloud: 0.9 }, fog: { cloud: 0.6, fog: 1 },
  rain: { cloud: 0.85, rain: 0.4 }, heavy: { cloud: 1, rain: 1 }, snow: { cloud: 0.96, snow: 1 }, storm: { cloud: 1, rain: 0.9, storm: 1 },
};
const NAME: Record<Kind, [string, string]> = {
  clear: ["Sunny", "Clear night"], partly: ["Some clouds", "Some clouds"], cloudy: ["Cloudy", "Cloudy"], fog: ["Fog", "Fog"],
  rain: ["Light rain", "Light rain"], heavy: ["Heavy rain", "Heavy rain"], snow: ["Snow", "Snow"], storm: ["Thunderstorm", "Thunderstorm"],
};

export const hourAt = (d: Day, h: number): Hour => d.hours[Math.floor(clamp(h, 0, 23.999))] ?? d.hours[d.hours.length - 1]!;
export function moodAt(d: Day, h: number): Mood {
  const at = (i: number): Mood => { const x = d.hours[clamp(i, 0, d.hours.length - 1)]!; return { cloud: 0, rain: 0, snow: 0, fog: 0, storm: 0, wind: x.wind, ...MOOD[x.kind] }; };
  // An hour is itself for most of its length and slides into the next one near the end.
  const i = Math.floor(clamp(h, 0, 23.999)), k = ease(0.6, 1, h - i), a = at(i), b = at(i + 1);
  return { cloud: mix(a.cloud, b.cloud, k), rain: mix(a.rain, b.rain, k), snow: mix(a.snow, b.snow, k), fog: mix(a.fog, b.fog, k), storm: mix(a.storm, b.storm, k), wind: mix(a.wind, b.wind, k) };
}
export const isDay = (d: Day, h: number) => h >= d.rise && h < d.set;
const clock = (h: number, h12: boolean) => { const m = Math.round(h * 60), H = Math.floor(m / 60) % 24, M = String(m % 60).padStart(2, "0"); return h12 ? `${H % 12 || 12}:${M} ${H < 12 ? "am" : "pm"}` : `${String(H).padStart(2, "0")}:${M}`; };
/** The words under the place. Around sunrise and sunset that is the news, unless the weather is. */
export function words(d: Day, h: number, h12 = true): string {
  const x = hourAt(d, h), fine = x.kind === "clear" || x.kind === "partly", i = Math.floor(h);
  if (fine && Math.floor(d.rise) === i) return `Sunrise ${clock(d.rise, h12)}`;
  if (fine && Math.floor(d.set) === i) return `Sunset ${clock(d.set, h12)}`;
  return NAME[x.kind][isDay(d, h) ? 0 : 1];
}
export const hourName = (h: number, h12 = true) => { const i = Math.floor(clamp(h, 0, 23.999)); return h12 ? (i === 0 ? "12 am" : i === 12 ? "Noon" : `${i % 12} ${i < 12 ? "am" : "pm"}`) : `${String(i).padStart(2, "0")}:00`; };
/** What stands on the hour strip: the sun, the moon, a drop, a flake, a bolt or a cloud. */
export type Mark = "sun" | "moon" | "drop" | "flake" | "bolt" | "cloud";
export function markAt(d: Day, h: number): Mark {
  const k = hourAt(d, h).kind;
  return k === "storm" ? "bolt" : k === "snow" ? "flake" : k === "rain" || k === "heavy" ? "drop" : k === "cloudy" || k === "fog" ? "cloud" : isDay(d, h) ? "sun" : "moon";
}

// ---- light and colour ----
/** Shares of the four lights at this hour; they add up to 1. */
export interface Light { night: number; dawn: number; day: number; dusk: number }
export function lightAt(d: Day, h: number): Light {
  const up = ease(d.rise - 1.2, d.rise + 0.1, h) * (1 - ease(d.set - 0.1, d.set + 1.2, h));
  const dawn = up * (1 - ease(d.rise + 0.9, d.rise + 2.6, h)), dusk = up * ease(d.set - 2.4, d.set - 0.8, h) * (h > (d.rise + d.set) / 2 ? 1 : 0);
  const m = h < (d.rise + d.set) / 2 ? dawn : 0;
  return { night: 1 - up, dawn: m, dusk, day: Math.max(0, up - m - dusk) };
}
const hex = (s: string): Colour => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)) as Colour;
const pal = (...c: [string, string, string, string]) => c.map(hex) as Palette;
export const PALETTES = {
  night: pal("#090c2b", "#24397c", "#6f92cf", "#fff0c2"), dawn: pal("#2a2350", "#a94f8b", "#ff9c86", "#ffeacb"),
  day: pal("#143459", "#2f7fcb", "#93d2ee", "#fffaec"), dusk: pal("#2c1238", "#b2375e", "#fb8a45", "#ffdf9a"),
  rain: pal("#14212d", "#40606f", "#8eaab0", "#ecf2e4"), storm: pal("#140f2c", "#403b70", "#8c88b8", "#f7f1ff"),
  snow: pal("#2a3d59", "#7193b8", "#bfd5e6", "#ffffff"), fog: pal("#313a45", "#73858f", "#b3c0c1", "#f5f1e6"),
};
const blend = (l: [Palette, number][]): Palette => { const sum = l.reduce((n, [, w]) => n + w, 0) || 1; return [0, 1, 2, 3].map((i) => [0, 1, 2].map((c) => l.reduce((n, [p, w]) => n + p[i as 0][c as 0] * w, 0) / sum)) as unknown as Palette; };
export function paletteAt(l: Light, m: Mood): Palette {
  const clear = blend([[PALETTES.night, l.night], [PALETTES.dawn, l.dawn], [PALETTES.day, l.day], [PALETTES.dusk, l.dusk]]);
  const bad = Math.max(m.rain, m.fog, m.snow, m.storm), grey = clamp(Math.max(bad, m.cloud > 0.7 ? (m.cloud - 0.7) * 2.4 : 0));
  if (grey <= 0) return clear;
  const dull = blend([[PALETTES.rain, Math.max(0.05, m.rain * (1 - m.storm), grey - m.fog - m.snow - m.storm)], [PALETTES.storm, m.storm], [PALETTES.snow, m.snow], [PALETTES.fog, m.fog]]);
  // Bad weather at night is the night with its colour washed out, never a grey day. A little of the light always stays.
  return blend([[clear, 1 - grey * mix(0.88, 0.5, l.night)], [dull, grey * mix(0.88, 0.5, l.night)]]);
}
export const css = (c: Colour) => `rgb(${c.map(Math.round).join(" ")})`;

// ---- forecasts ----
const num = (v: unknown, or: number) => (typeof v === "number" && Number.isFinite(v) ? v : or);
const inHours = (v: unknown): number | null => { const m = typeof v === "string" ? /T(\d\d):(\d\d)/.exec(v) : null; return m ? Number(m[1]) + Number(m[2]) / 60 : null; };
/** What Open-Meteo sends for one day, checked. Null when it is not a whole day. */
export function parseDay(raw: unknown): Day | null {
  const r = raw as { hourly?: Record<string, unknown[]>; daily?: Record<string, unknown[]>; utc_offset_seconds?: unknown } | null, h = r?.hourly;
  if (!h || !Array.isArray(h.temperature_2m) || h.temperature_2m.length < 24) return null;
  const col = (k: string, i: number, or: number) => num(Array.isArray(h[k]) ? h[k]![i] : undefined, or);
  if (h.temperature_2m.slice(0, 24).some((t) => typeof t !== "number")) return null;
  const hours = Array.from({ length: 24 }, (_, i): Hour => { const cloud = clamp(col("cloud_cover", i, 0) / 100); return { temp: col("temperature_2m", i, 0), kind: kindOf(col("weather_code", i, 0), cloud), cloud, wind: clamp(col("wind_speed_10m", i, 8) / 60), wet: clamp(col("precipitation_probability", i, 0), 0, 100) }; });
  // Far north the sun may not rise or set at all; then the hours below stand in and the light still changes a little.
  const rise = inHours(r?.daily?.sunrise?.[0]) ?? 6, set = inHours(r?.daily?.sunset?.[0]) ?? 18;
  return { hours, rise: set > rise ? rise : 6, set: set > rise ? set : 18, zone: num(r?.utc_offset_seconds, 0) };
}
/** The hour it is there now, with its minutes as a fraction. */
export const nowThere = (d: Day, ms = Date.now()) => { const s = (((ms / 1000 + d.zone) % 86400) + 86400) % 86400; return s / 3600; };
export const degrees = (c: number, unit: "c" | "f") => Math.round(unit === "f" ? c * 1.8 + 32 : c) || 0;

/** A day with everything in it, for the preview and the website: mist, sun, a storm, a fine evening, a clear night. */
export function sampleDay(zone = -new Date().getTimezoneOffset() * 60): Day {
  const t = [9, 8, 8, 7, 7, 6, 7, 8, 10, 13, 15, 17, 18, 18, 15, 14, 14, 16, 17, 16, 14, 12, 11, 10];
  const k: Kind[] = ["clear", "clear", "clear", "partly", "partly", "fog", "fog", "partly", "clear", "clear", "clear", "partly", "partly", "cloudy", "heavy", "storm", "rain", "partly", "clear", "partly", "clear", "clear", "clear", "clear"];
  return { hours: t.map((temp, i) => ({ temp, kind: k[i]!, cloud: 0, wind: k[i] === "storm" ? 0.8 : k[i] === "heavy" ? 0.6 : 0.2, wet: /rain|heavy|storm/.test(k[i]!) ? 80 : 0 })), rise: 6.3, set: 19.6, zone };
}
