// What the day is made of on this computer: reminders (tasks with a time), rules, rates of today, and quiet time.
import { bridge } from "../platform/bridge";
import { load, save } from "../shell/store";
import { clipItems } from "../pages/clipboard";
import type { Task } from "../widgets/tasks";
import { degrees, parseDay, words } from "../widgets/weather/sky";
import { unitNow, weather } from "../widgets/weather/today";
import { brief, recap, today } from "./brief";
import { convert, parseRates, type Ask, type Rates } from "./money";
import { MOST_RULES, type Rule } from "./rules";

export const DAY_EVENT = "isle:day";
const told = () => window.dispatchEvent(new Event(DAY_EVENT));

export const tasks = () => load<Task[]>("tasks", []);
export function setTasks(l: Task[]) { save("tasks", l); window.dispatchEvent(new Event("isle:tasks")); }
export function addReminder(text: string, at: number) { setTasks([{ id: Date.now(), text: text.slice(0, 200), done: false, at }, ...tasks()]); }

export const rules = (): Rule[] => { const l = load<Rule[]>("rules", []); return Array.isArray(l) ? l.filter((r) => r && r.when && (r.say || r.steps?.length)) : []; };
export function setRules(l: Rule[]) { save("rules", l.slice(0, MOST_RULES)); told(); }
export function addRule(r: Omit<Rule, "id">): boolean {
  const l = rules().filter((x) => x.words.toLowerCase() !== r.words.toLowerCase()); if (l.length >= MOST_RULES) return false; setRules([...l, { ...r, id: Date.now() }]); return true;
}

/** Until when only what cannot wait may speak up. */
let calm = load<number>("calm", 0);
export const calmUntil = () => (calm > Date.now() ? calm : 0);
export function setCalm(until: number) { calm = until; save("calm", until); told(); }
/** Meetings, reminders, rules and an empty battery still come through. */
export const speaks = (id: string, tone?: string) => !calmUntil() || tone === "warn" || /^(?:calendar|remind|rule|update)/.test(id);

/** The rates that were fetched last, if there were any. */
export const lastRates = (): Rates | null => load<{ r?: Rates } | null>("rates", null)?.r ?? null;
/** Those of today: fetched once a day, and the last ones while that does not work. */
export async function ratesToday(): Promise<Rates | null> {
  const day = new Date().toDateString(); if (load<{ got?: string } | null>("rates", null)?.got === day) return lastRates();
  const fresh = parseRates(await bridge.rates().catch(() => null)); if (fresh) save("rates", { got: day, r: fresh }); return fresh ?? lastRates();
}
export async function exchange(a: Ask): Promise<string | null> { const r = await ratesToday(); return r && convert(a, r); }

const sky = (h12: boolean): string | undefined => { if (weather.sample()) return undefined; const d = weather.day(), h = weather.now(); return `It is ${degrees(d.hours[Math.floor(h) % 24]!.temp, unitNow())}° outside. ${sentence(words(d, h, h12))}`; };
const sentence = (t: string) => { const s = t.trim(); return s ? `${s[0]!.toUpperCase()}${s.slice(1)}${/[.!?]$/.test(s) ? "" : "."}` : ""; };
/** The calendar is only read, never asked for: that is what the Allow button on its widget is for. */
export async function dayNow() { return today(await bridge.calendar(false).catch(() => null), tasks(), new Date()); }
export async function sayDay(kind: "day" | "recap", h12: boolean): Promise<string> {
  const d = await dayNow(), start = new Date().setHours(0, 0, 0, 0); return kind === "recap" ? recap(d, clipItems().filter((c) => c.at >= start).length) : brief(d, new Date(), h12, sky(h12));
}
export async function weatherIn(place: string, h12: boolean): Promise<string | null> {
  const p = (await bridge.places(place))[0]; if (!p) return null; const d = parseDay(await bridge.weather({ lat: p.lat, lon: p.lon })); if (!d) return null;
  const h = (((Date.now() / 1000 + d.zone) % 86400) + 86400) % 86400 / 3600, now = d.hours[Math.floor(h)]!; return `${p.name}: ${degrees(now.temp, unitNow())}°. ${sentence(words(d, h, h12))}`;
}
