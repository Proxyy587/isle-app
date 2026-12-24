// The weather as every theme but Harbour shows it: the theme's own card, font and accent, a picture of the sky as a simple
// icon, and the day as one line of temperatures with the chance of rain under it.
import { degrees, type Day, type Kind } from "./sky";

const CLOUD = '<path class="c" d="M7.2 18.5h9.6a4 4 0 0 0 .5-7.97 5.6 5.6 0 0 0-10.7-1.1A4.6 4.6 0 0 0 7.2 18.5Z"/>', LOW = '<path class="c" d="M7.2 15h9.6a4 4 0 0 0 .5-7.97 5.6 5.6 0 0 0-10.7-1.1A4.6 4.6 0 0 0 7.2 15Z"/>';
const SUN = '<circle class="s" cx="12" cy="12" r="4.4"/><path class="s" d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.35 5.35l1.56 1.56M17.1 17.1l1.55 1.55M5.35 18.65l1.56-1.56M17.1 6.9l1.55-1.55"/>', MOON = '<path class="m" d="M19.6 14.4A8 8 0 0 1 9.6 4.4a8 8 0 1 0 10 10Z"/>';
const ICON: Record<Kind, (day: boolean) => string> = {
  clear: (d) => (d ? SUN : MOON),
  partly: (d) => (d ? '<path class="s" d="M8.2 3.2v1.5M3.3 5.2l1.1 1.1M1.8 10h1.5M13.1 5.2 12 6.3M5 11.6A3.4 3.4 0 1 1 11 8"/>' : '<path class="m" d="M11.6 7.2A4.6 4.6 0 0 1 6.4 2.6a4.7 4.7 0 0 0-2.1 7.8"/>') + '<path class="c" d="M8.6 20h8.6a3.6 3.6 0 0 0 .4-7.18 5 5 0 0 0-9.6-1A4.15 4.15 0 0 0 8.6 20Z"/>',
  cloudy: () => CLOUD, fog: () => LOW + '<path class="c" d="M5 18.4h14M8 21.4h8"/>',
  rain: () => LOW + '<path class="r" d="M9 18l-.8 2.4M14.6 18l-.8 2.4"/>', heavy: () => LOW + '<path class="r" d="M7.6 18l-1.3 3.6M12 18l-1.3 3.6M16.4 18l-1.3 3.6"/>',
  snow: () => LOW + '<path class="r" d="M8 19h.01M12 21h.01M16 19h.01" stroke-width="2.6"/>', storm: () => LOW + '<path class="s" d="m12.6 14.4-2.4 3.8h3.4l-2 3.6"/>',
};
export const icon = (k: Kind, day: boolean) => `<svg class="wi" viewBox="0 0 24 24" aria-hidden="true">${ICON[k](day)}</svg>`;

/** Where the line is at an hour: 0 is the top of the picture, 1 its foot. The middle of the hour carries its temperature. */
export function heights(d: Day): number[] { const t = d.hours.map((h) => h.temp), lo = Math.min(...t), hi = Math.max(...t), span = Math.max(5, hi - lo); return t.map((x) => 0.5 - ((x - (lo + hi) / 2) / span) * 0.8); }
export function heightAt(h: number[], hour: number): number {
  const at = Math.min(h.length - 1, Math.max(0, hour - 0.5)), i = Math.floor(at), k = at - i, p = (n: number) => h[Math.min(h.length - 1, Math.max(0, n))]!, a = p(i - 1), b = p(i), c = p(i + 1), e = p(i + 2);
  return 0.5 * (2 * b + (c - a) * k + (2 * a - 5 * b + 4 * c - e) * k * k + (3 * b - a - 3 * c + e) * k * k * k);
}
/** The day as a drawing 240 wide and 100 high, stretched to fit. */
export function line(d: Day): string {
  const h = heights(d), pts = Array.from({ length: 97 }, (_, i) => `${(i * 2.5).toFixed(1)} ${(heightAt(h, i / 4) * 100).toFixed(2)}`).join("L"), rain = d.hours.map((x, i) => (x.wet >= 15 ? `<rect x="${i * 10 + 2}" y="${(100 - x.wet * 0.3).toFixed(1)}" width="6" height="${(x.wet * 0.3).toFixed(1)}"/>` : "")).join("");
  return `<svg viewBox="0 0 240 100" preserveAspectRatio="none" aria-hidden="true"><g class="wn"><rect width="${(d.rise * 10).toFixed(1)}" height="100"/><rect x="${(d.set * 10).toFixed(1)}" width="${(240 - d.set * 10).toFixed(1)}" height="100"/></g><g class="wr">${rain}</g><path class="wf" d="M0 100L${pts}L240 100Z"/><path class="wl" d="M${pts}"/></svg>`;
}
export const range = (d: Day, unit: "c" | "f") => { const t = d.hours.map((x) => x.temp); return `High ${degrees(Math.max(...t), unit)}°, low ${degrees(Math.min(...t), unit)}°`; };
