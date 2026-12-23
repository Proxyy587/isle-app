/** The landing page's day. Times are minutes after midnight. */
export const SKIES = ["dawn", "day", "gold", "dusk", "night"] as const;
export const SUNRISE = 385, SUNSET = 1155;
/** Which sky holds at which minute; between two marks the later one fades in over the earlier. */
const MARKS: [number, number][] = [[405, 0], [520, 1], [850, 1], [1010, 2], [1135, 3], [1255, 4]];
const clamp = (x: number) => Math.min(1, Math.max(0, x));

export type Look = { sky: number[]; sun: [number, number]; moon: [number, number]; stars: number; low: number; lamp: number; boat: number };
/** Everything the scene needs at one minute. Positions are parts of the stage: x from the left, y up from the horizon. */
export function look(t: number): Look {
  const sky = SKIES.map(() => 0);
  if (t <= MARKS[0][0]) sky[0] = 1;
  else if (t >= MARKS[MARKS.length - 1][0]) sky[4] = 1;
  else { const k = MARKS.findIndex((m) => m[0] > t), [t0, a] = MARKS[k - 1], [t1, b] = MARKS[k]; sky[a] = 1; if (a !== b) sky[b] = clamp((t - t0) / (t1 - t0)); }
  const d = (t - SUNRISE) / (SUNSET - SUNRISE), up = Math.sin(Math.PI * d) * 0.5;
  const n = (t - 1165) / 500;
  return { sky, sun: [0.14 + 0.72 * d, up], moon: [0.72 + 0.26 * n, Math.sin(Math.PI * clamp(n)) * 0.46 - 0.04], stars: clamp((t - 1165) / 90), low: clamp(1 - Math.abs(up) / 0.26), lamp: t > 1110 || t < 380 ? 1 : 0, boat: clamp((t - 402) / 960) };
}
export const clock = (t: number) => `${Math.floor(t / 60) % 24}:${String(Math.floor(t) % 60).padStart(2, "0")}`;
/** The minute for a scroll position, given where each part of the day begins. It lingers around each one. */
export function minuteAt(y: number, starts: number[], times: number[]): number {
  const k = Math.max(0, starts.findLastIndex((s) => s <= y));
  if (k >= starts.length - 1) return times[times.length - 1];
  const f = clamp((y - starts[k]) / (starts[k + 1] - starts[k]));
  return times[k] + (times[k + 1] - times[k]) * f * f * (3 - 2 * f);
}
