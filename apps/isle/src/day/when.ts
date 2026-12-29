// "Remind me to call mum on Thursday at half past five": what, and when. Pure: the clock always comes in from outside.
import { numberize, parseClock, parseDuration, words } from "../voice/spoken";

const WEEK = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const HOURS = "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve", LENGTH = "hours?|hrs?|minutes?|mins?|seconds?|secs?";
const NUMBER = `\\d+(?:\\.\\d+)?|${HOURS}|fifteen|twenty(?:[ -]five)?|thirty|forty(?:[ -]five)?|fifty|ninety`;
const CLOCK = `(?:noon|midnight|(?:half|quarter) (?:past|to) (?:\\d{1,2}|${HOURS})|(?:\\d{1,2}(?:[:.]\\d{2})?|(?:${HOURS})(?: (?:thirty|fifteen|forty[ -]five|twenty|ten))?))(?:\\s?(?:[ap]\\.?m\\b\\.?|o['’]?clock))?`;
const PART = "(?:in the |this |on the )?(?:early )?(morning|afternoon|evening)|at night|tonight";
const DAY = `today|tonight|tomorrow|(?:on |this |next )?(?:${WEEK.join("|")})|(?:on )?(?:the )?\\d{1,2}(?:st|nd|rd|th)?(?: of)? (?:${MONTHS.join("|")})|(?:on )?(?:${MONTHS.join("|")}) \\d{1,2}(?:st|nd|rd|th)?`;
/** One piece of time, as it stands at the end or the beginning of a sentence. */
const PIECES: [keyof Found, RegExp][] = [
  ["in", new RegExp(`(?:in|after) (?:(?:an?|half an?|${NUMBER}) (?:and a half )?(?:${LENGTH})(?: and a half)?(?: and (?:${NUMBER}) (?:${LENGTH}))?|(?:a )?quarter of an hour)`, "i")],
  ["clock", new RegExp(`(?:at|by|around) ${CLOCK}|\\d{1,2}(?:[:.]\\d{2})?\\s?[ap]\\.?m\\b\\.?`, "i")],
  ["day", new RegExp(`(?:by )?(?:${DAY})`, "i")],
  ["part", new RegExp(PART, "i")],
];
interface Found { in?: string; clock?: string; day?: string; part?: string }

const midnight = (now: Date, plus = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + plus);
function dayOf(said: string, now: Date): Date | null {
  const t = said.toLowerCase().replace(/^by /, ""); if (/today|tonight/.test(t)) return midnight(now); if (/tomorrow/.test(t)) return midnight(now, 1);
  const w = WEEK.findIndex((d) => t.includes(d)); if (w >= 0) return midnight(now, (w - now.getDay() + 7) % 7 || 7);
  const m = MONTHS.findIndex((x) => t.includes(x)), n = Number(t.match(/\d{1,2}/)?.[0]); if (m < 0 || !n) return null;
  const d = new Date(now.getFullYear(), m, n); if (d.getMonth() !== m) return null; if (d < midnight(now)) d.setFullYear(d.getFullYear() + 1); return d.getMonth() === m ? d : null;
}
const PARTS: Record<string, number> = { morning: 9, afternoon: 14, evening: 18, night: 20 };

/** The moment these pieces mean, or null when it is over or makes no sense. */
function moment(f: Found, now: Date): number | null {
  if (f.in) { const s = parseDuration(f.in) ?? (/quarter/.test(f.in) ? 900 : null); return s ? now.getTime() + s * 1000 : null; }
  const part = f.part ? /night/i.test(f.part) ? "night" : f.part.toLowerCase().match(/morning|afternoon|evening/)![0] : f.day && /tonight/i.test(f.day) ? "night" : null;
  const day = f.day ? dayOf(f.day, now) : null; if (f.day && !day) return null;
  if (!f.clock) {
    const d = day ?? midnight(now); d.setHours(part ? PARTS[part]! : 9);
    if (d.getTime() > now.getTime()) return d.getTime(); if (part && day) return null; if (part) return d.getTime() + 864e5;
    return now.getHours() < 17 ? midnight(now).setHours(18) : null; // "today", said after nine
  }
  // Before the day began, so that a bare "7" is seven in the morning; the rest is decided here.
  const c = parseClock(f.clock.replace(/^(?:at|by|around) /i, "").replace(/(\d)\.(\d)/, "$1:$2"), new Date(2026, 0, 1, 0, 0)); if (!c) return null;
  let h = Number(c.slice(0, 2)); const min = Number(c.slice(3)), sure = /[ap]\.?m\b|noon|midnight/i.test(f.clock) || h > 12;
  if (!sure) h = h === 12 || h === 0 ? (part === "night" ? 24 : 12) : part ? (part === "morning" ? h : h + 12) : h;
  const at = (d: Date, hour: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, min).getTime(), today = midnight(now);
  if (day) { if (!sure && !part && h < 7) h += 12; const t = at(day, h); return t > now.getTime() ? t : !sure && h < 12 && at(day, h + 12) > now.getTime() ? at(day, h + 12) : /midnight/i.test(f.clock) ? at(day, 24) : null; }
  for (const hour of sure || part ? [h] : [h, h + 12].filter((x) => x < 24)) if (at(today, hour) > now.getTime()) return at(today, hour);
  return at(midnight(now, 1), !sure && !part && h < 7 ? h + 12 : h);
}

/** Takes the time out of a sentence. `rest` keeps the person's own words. Null when no time was said. */
export function splitWhen(text: string, now: Date): { rest: string; at: number } | null {
  let rest = text.replace(/[\s,.!?]+$/, "").trim(); const found: Found = {};
  for (let again = true; again; ) {
    again = false;
    for (const [k, re] of PIECES) {
      if (found[k]) continue;
      const end = rest.match(new RegExp(`(?:^|[\\s,]+)(${re.source})$`, "i")), start = end ? null : rest.match(new RegExp(`^(${re.source})(?:[\\s,]+|$)`, "i")), m = end ?? start; if (!m) continue;
      found[k] = m[1]!; rest = (end ? rest.slice(0, m.index) : rest.slice(m[0].length)).replace(/[\s,]+$/, "").trim(); again = true; break;
    }
  }
  if (!Object.keys(found).length || (found.in && (found.clock || found.day))) return null;
  const at = moment(found, now); return at === null ? null : { rest, at };
}

const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
/** "Remind me to X at five", "remind me at five to X", "at five, remind me to X". Null without a time: then it is a plain to-do. */
export function reminder(said: string, now: Date): { text: string; at: number } | null {
  const t = said.trim().replace(/^(?:please|can you|could you)\s+/i, "").replace(/^(?:(?:set|create|add|make|give|put)(?: up)?(?: me)?\s+)?(?:(?:an?|the|new|another)\s+)*reminder\b/i, "remind me"), m = t.match(/^(.*?)\b(?:remind me|set (?:me )?a reminder)\b\s*(.*)$/i); if (!m || m[1]!.trim().split(/\s+/).filter(Boolean).length > 6) return null;
  const body = m[2]!.trim().replace(/^for\s+/i, ""), front = m[1]!.replace(/[\s,]+$/, "").trim();
  // "at five to call Sam": the time comes first, and "to" begins what it is about.
  const two = body.match(/^(.+?)\s+(?:to|that|about)\s+(.+)$/i), lead = two && !/^(?:to|that|about)\b/i.test(body) ? splitWhen(two[1]!, now) : null;
  const w = lead && !lead.rest ? { rest: two![2]!, at: lead.at } : front ? (() => { const f = splitWhen(front, now); return f && !f.rest ? { rest: body, at: f.at } : null; })() : splitWhen(body, now);
  if (!w) return null; const text = w.rest.replace(/^(?:to|that|about|for)\s+/i, "").replace(/^i (?:(?:need|have|want|ought) to|should|must|gotta)\s+/i, "").trim(); return text ? { text: cap(text).slice(0, 200), at: w.at } : null;
}

/** "Put lunch with Sam on Thursday at 1", "add a dentist appointment to my calendar tomorrow at 4pm". */
export function eventOf(said: string, now: Date): { title: string; at: number; minutes: number } | null {
  let t = said.trim().replace(/^(?:please|can you|could you)\s+/i, "").replace(/[\s.!?]+$/, "");
  const m = t.match(/^(put|add|schedule|book|create|make|set up)\s+(?:(?:an?|the|my)\s+)?(?:(?:new\s+)?(?:calendar\s+)?event\s+(?:for|called|named)?\s*)?(.+)$/i); if (!m) return null;
  const cal = /\s*\b(?:to|in|on|into) (?:my |the )?(?:calendar|agenda|schedule)\b/i, named = cal.test(m[2]!) || /\bevent\b/i.test(said) || /^schedule$/i.test(m[1]!); t = m[2]!.replace(cal, "").trim();
  let minutes = 60; const d = t.match(new RegExp(`\\s+for ((?:an?|half an?|${NUMBER}) (?:${LENGTH})(?: and a half)?)$`, "i")) ?? t.match(new RegExp(`\\s+for ((?:an?|half an?|${NUMBER}) (?:${LENGTH})(?: and a half)?)(?=\\s)`, "i"));
  if (d) { minutes = Math.round((parseDuration(d[1]!) ?? 3600) / 60); t = (t.slice(0, d.index) + t.slice(d.index! + d[0].length)).trim(); }
  const w = splitWhen(t, now); if (!w || !w.rest) return null;
  // Without the word calendar it has to sound like something people meet for, at a real time.
  if (!named && !(/^(?:put|add|book)$/i.test(m[1]!) && /\b(?:lunch|dinner|breakfast|brunch|coffee|drinks|meeting|call|appointment|interview|party|date|class|dentist|doctor|haircut|gym|flight|standup|sync|review)\b/i.test(w.rest) && new RegExp(`(?:at ${CLOCK}|\\d\\s?[ap]m)`, "i").test(t))) return null;
  return { title: cap(w.rest).slice(0, 200), at: w.at, minutes: Math.min(1440, Math.max(5, minutes)) };
}

const clock = (d: Date, h12: boolean) => { const h = d.getHours(), m = String(d.getMinutes()).padStart(2, "0"); return h12 ? `${h % 12 || 12}${m === "00" ? "" : `:${m}`} ${h < 12 ? "AM" : "PM"}` : `${String(h).padStart(2, "0")}:${m}`; };
/** "5 PM", "tomorrow at 9 AM", "Thursday at 1 PM", "14 January at 9 AM". */
export function sayWhen(at: number, now: number, h12: boolean): string {
  const d = new Date(at), n = Math.round((midnight(d).getTime() - midnight(new Date(now)).getTime()) / 864e5), c = clock(d, h12);
  return n === 0 ? c : n === 1 ? `tomorrow at ${c}` : n > 1 && n < 7 ? `${cap(WEEK[d.getDay()]!)} at ${c}` : `${d.getDate()} ${cap(MONTHS[d.getMonth()]!)} at ${c}`;
}
export const digits = (s: string) => numberize(words(s)).join(" ");
