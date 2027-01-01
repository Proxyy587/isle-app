// Rules: "when my battery drops to 25%, say it is charger time", "when my headphones connect, open Spotify", "every weekday at 9 open
// Slack". Said once, kept on this computer, done without a model. Pure: runner.ts watches and acts.
import type { Call } from "../voice/lines";
import type { SystemEvent } from "../platform/bridge";
import { parseClock } from "../voice/spoken";
import { digits } from "./when";

export type Trigger =
  | { on: "battery"; below: number }
  | { on: "charger"; in: boolean }
  | { on: "device"; name: string; in: boolean }
  /** `days`: 0 is Sunday. Empty: every day. */
  | { on: "time"; at: string; days: number[] };
export interface Rule { id: number; when: Trigger; /** What Isle says. */ say?: string; /** What it does. */ steps?: Call[]; /** The person's own words, for the list. */ words: string; off?: boolean }
export const MOST_RULES = 24;

/** What a rule may do while nobody is watching: nothing that types, clicks, sends, deletes or asks. */
export const SAFE = /^(?:app|url|play|music|open|theme|pack|stopwatch|shortcut\.run|deepwork|brief|volume\.\w+|timer\.(?:start|pause|reset))$/;
const WEEK = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"], THING = "airpods?(?: pro| max)?|headphones?|headset|earphones?|earbuds|speakers?|monitor|display|beats";
const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

export function trigger(said: string): Trigger | null {
  const s = digits(said).replace(/%/g, " percent").replace(/\s+/g, " ").trim(); let m: RegExpMatchArray | null;
  if ((m = s.match(/^(?:my |the )?(?:battery|charge)(?: (?:level|percentage))? (?:hits|reaches|is|gets|drops|falls|goes)(?: (?:to|at|below|under|down to|less than|lower than))* (\d{1,3})(?: ?percent)?$/)) || (m = s.match(/^(?:i m|i am) (?:at|below|under) (\d{1,3}) ?percent(?: battery)?$/))) { const n = Number(m[1]); return n >= 1 && n <= 99 ? { on: "battery", below: n } : null; }
  if (/^(?:my |the )?battery (?:is|gets) low$/.test(s)) return { on: "battery", below: 20 };
  if (/^(?:i (?:plug (?:it |my (?:mac|laptop|computer) )?in|connect the charger|start charging)|(?:my |the )?(?:charger|power)(?: is| gets)? (?:plugged in|connects|connected)|(?:my |the )?(?:mac|laptop|computer) (?:is|starts) charging)$/.test(s)) return { on: "charger", in: true };
  if (/^(?:i (?:unplug(?: it| my (?:mac|laptop|computer)| the charger)?|disconnect the charger)|(?:my |the )?(?:charger|power)(?: is| gets)? (?:unplugged|disconnects|disconnected))$/.test(s)) return { on: "charger", in: false };
  if ((m = s.match(new RegExp(`^(?:i )?(connect|disconnect|plug in|unplug) (?:my |the )?(${THING})$`)))) return { on: "device", name: m[2]!, in: /^(?:connect|plug in)$/.test(m[1]!) };
  if ((m = s.match(new RegExp(`^(?:my |the )?(${THING})(?: is| are| get| gets)? (connects?|connected|plugged in|disconnects?|disconnected|unplugged)$`)))) return { on: "device", name: m[1]!, in: !/^(?:dis|un)/.test(m[2]!) };
  return time(s);
}
/** "every weekday at 9 am", "every day at 18:30", "at 10 every monday", "every monday and friday at 10". */
function time(s: string): Trigger | null {
  const m = s.match(/^(?:every|each) (.+?) at (.+)$/) ?? s.match(/^at (?<c>.+?) (?:every|each) (?<d>.+)$/); if (!m) return null; const g = m.groups, who = g ? g.d! : m[1]!, c = g ? g.c! : m[2]!;
  if (!/^(?:noon|midnight|(?:half|quarter) (?:past|to) \d{1,2}|\d{1,2}(?:[: ]\d{2})?)(?: ?(?:a ?m|p ?m|o ?clock))?$/.test(c)) return null;
  // No am or pm: seven to eleven are in the morning, the rest after noon.
  let at = parseClock(c, new Date(2026, 0, 1, 0, 0)); if (!at) return null; const h = Number(at.slice(0, 2)); if (!/[ap] ?m|noon|midnight/.test(c) && (h < 7) && !/^0/.test(c)) at = `${String(h + 12).padStart(2, "0")}${at.slice(2)}`;
  const part = who.match(/^(morning|afternoon|evening|night)$/); if (part) { const hh = Number(at.slice(0, 2)); if (part[1] !== "morning" && hh < 12) at = `${String(hh + 12).padStart(2, "0")}${at.slice(2)}`; return { on: "time", at, days: [] }; }
  if (who === "day") return { on: "time", at, days: [] }; if (/^(?:weekday|work ?day)s?$/.test(who)) return { on: "time", at, days: [1, 2, 3, 4, 5] }; if (/^weekends?$/.test(who)) return { on: "time", at, days: [0, 6] };
  const days = who.split(/ and | /).filter(Boolean).map((d) => (/^(?:sun|mon|tues?|wednes|thurs?|fri|satur)days?$/.test(d) ? WEEK.indexOf(d.slice(0, 3)) : -1)); return days.length && days.every((d) => d >= 0) ? { on: "time", at, days: [...new Set(days)].sort() } : null;
}

/** Splits a rule into its two halves, whichever comes first. Null when it is no rule. `act` is still to be understood. */
export function parseRule(said: string): { when: Trigger; say?: string; act?: string; words: string } | null {
  const t = said.trim().replace(/^(?:please|can you|could you|from now on,?)\s+/i, "").replace(/[\s.!?]+$/, "");
  const put = (cond: string, act: string) => { const when = trigger(cond.replace(/^(?:when(?:ever)?|if|once|as soon as)\s+/i, "")); if (!when || act.length < 2) return null; const a = act.trim().replace(/^(?:then|please)\s+/i, ""), words = cap(t).slice(0, 160);
    const m = a.match(/^(?:tell|remind|warn|notify|alert) me(?:\s+(?:to|that|about))?\s+(.+)$/i) ?? a.match(/^say\s+["“]?(.+?)["”]?$/i); return m ? { when, say: cap(m[1]!).slice(0, 120), words } : { when, act: a, words }; };
  let m = t.match(/^((?:when(?:ever)?|if|once|as soon as)\s.+?|(?:every|each)\s.+?|at\s.+?\s(?:every|each)\s\w+),\s*(.+)$/i); if (m) { const r = put(m[1]!, m[2]!); if (r) return r; }
  // Speech has no commas: try every place the first half could end.
  if (/^(?:when(?:ever)?|if|once|as soon as|every|each)\s/i.test(t)) { const w = t.split(/\s+/); for (let i = w.length - 1; i > 2; i--) { const r = put(w.slice(0, i).join(" "), w.slice(i).join(" ")); if (r) return r; } }
  m = t.match(/^(.+?)[\s,]+((?:when(?:ever)?|if|once|as soon as|every|each)\s.+)$/i) ?? t.match(/^(.+?)[\s,]+(at\s.+?\s(?:every|each)\s\w+)$/i); return m ? put(m[2]!, m[1]!) : null;
}

/** What has to be remembered between two looks, so that a rule speaks once and not on every percent. */
export interface Seen { battery: Set<number>; days: Map<number, string> }
const day = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
/** Rules this change of the computer sets off. */
export function hits(rules: Rule[], e: SystemEvent): Rule[] {
  return rules.filter((r) => { if (r.off) return false; const w = r.when;
    if (w.on === "charger") return e.kind === "power" && (w.in ? e.what === "plugged" : e.what === "unplugged");
    if (w.on !== "device" || e.kind !== "device" || e.on !== w.in) return false; const n = e.name.toLowerCase(), want = w.name.replace(/s$/, "");
    return n.includes(want) || (/^(?:headphone|headset|earphone|earbud)$/.test(want) && e.type === "headphones") || (/^(?:monitor|display)$/.test(want) && e.type === "display") || (want === "speaker" && e.type !== "headphones" && e.type !== "display"); });
}
/** Battery rules: once on the way down, and again only after it was charged above the mark. */
export function low(rules: Rule[], percent: number, charging: boolean, seen: Seen): Rule[] {
  return rules.filter((r) => { if (r.off || r.when.on !== "battery") return false; if (charging || percent > r.when.below + 2) { if (charging || percent > r.when.below) seen.battery.delete(r.id); return false; } if (percent > r.when.below || seen.battery.has(r.id)) return false; seen.battery.add(r.id); return true; });
}
/** Rules whose time has come. A computer that slept through it still does it within ten minutes, not hours later. */
export function due(rules: Rule[], now: Date, seen: Seen): Rule[] {
  return rules.filter((r) => { if (r.off || r.when.on !== "time" || (r.when.days.length && !r.when.days.includes(now.getDay()))) return false; const [h, m] = r.when.at.split(":").map(Number), late = now.getHours() * 60 + now.getMinutes() - (h! * 60 + m!);
    if (late < 0 || late > 10 || seen.days.get(r.id) === day(now)) return false; seen.days.set(r.id, day(now)); return true; });
}
