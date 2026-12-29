// Where the weather is for and what it is, shared by every weather widget and by the Harbour theme. Asked for again every
// half hour while the island is open, and never before the person has chosen a town.
import { bridge } from "../../platform/bridge";
import { load, save } from "../../shell/store";
import { nowThere, parseDay, sampleDay, type Day, type Place } from "./sky";

interface Kept { at: number; raw: unknown }
const FRESH = 30 * 60_000, AGAIN = 2 * 60_000;
const listeners = new Set<() => void>();
let where = load<Place | null>("weather.place", null), day: Day | null = null, at = 0, asked = 0, busy = false, failed = false;
const sample = sampleDay();
const dateThere = (d: Day, ms: number) => Math.floor((ms / 1000 + d.zone) / 86400);
{ const k = load<Kept | null>("weather.day", null), d = k && parseDay(k.raw); if (d && k) { day = d; at = k.at; } }
const tell = () => listeners.forEach((f) => f());

export type Unit = "c" | "f";
const FAHRENHEIT = /^(?:en-US|en-LR|my)/i;
export const unitNow = (): Unit => load<Unit | null>("weather.unit", null) ?? (FAHRENHEIT.test(navigator.language) ? "f" : "c");

export const weather = {
  place: () => where, /** Today there, or a sample day when no town is chosen yet or nothing has come in. */
  day(): Day { return where && day && dateThere(day, at) === dateThere(day, Date.now()) ? day : sample; },
  /** True while what is shown is only the sample. */
  sample: () => !where || weather.day() === sample,
  failed: () => failed && weather.day() === sample,
  now: () => nowThere(weather.day()),
  onChange(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; },
  choose(p: Place | null) { where = p; day = null; at = asked = 0; failed = false; save("weather.place", p); save("weather.day", null); tell(); void weather.refresh(); },
  async refresh() {
    const p = where, now = Date.now(); if (!p || busy) return; const old = !day || dateThere(day, at) !== dateThere(day, now); if ((!old && now - at < FRESH) || now - asked < AGAIN) return;
    busy = true; asked = now;
    try { const raw = await bridge.weather({ lat: p.lat, lon: p.lon }), d = parseDay(raw); if (where !== p) return; failed = !d; if (d) { day = d; at = now; save("weather.day", { at: now, raw } satisfies Kept); } }
    catch { if (where === p) failed = true; } finally { busy = false; tell(); if (where !== p) void weather.refresh(); }
  },
};
