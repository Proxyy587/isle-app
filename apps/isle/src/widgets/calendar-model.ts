// What the Calendar widget shows and when the closed notch speaks up. Pure: the time always comes in from outside.
import type { CalEvent } from "../platform/bridge";

const MIN = 6e4, DAY = 864e5;
/** Quiet ones have no moment to wait for: all day, or a day and longer. */
export const quiet = (e: CalEvent) => e.allDay || e.end - e.start >= DAY;
export const colourOf = (e: CalEvent) => (/^#[0-9a-f]{6}$/i.test(e.colour) ? e.colour : "#8e8e93");
export const joinOf = (e: CalEvent) => (e.join && /^https:\/\//i.test(e.join) ? e.join : null);
export const titleOf = (e: CalEvent) => e.title.replace(/\s+/g, " ").trim() || "Untitled";
export const dayStart = (t: number, plus = 0) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + plus).getTime(); };

/** Sorted, and an event that is in two calendars only once: the one with a call wins. */
export function tidy(list: CalEvent[]): CalEvent[] {
  const by = new Map<string, CalEvent>();
  for (const e of list) { const k = `${e.start}/${e.end}/${e.allDay}/${titleOf(e).toLowerCase()}`, was = by.get(k); if (!was || (!joinOf(was) && joinOf(e))) by.set(k, e); }
  return [...by.values()].sort((a, b) => a.start - b.start || a.end - b.end || titleOf(a).localeCompare(titleOf(b)));
}

export interface Agenda { main: CalEvent | null; /** What comes with or after `main`, without it. */ rest: CalEvent[]; today: CalEvent[]; tomorrow: CalEvent[]; quietToday: CalEvent[]; quietTomorrow: CalEvent[] }
/** `main` is the one that matters now: just begun (you may still be joining), else the next today, else the one going on, else tomorrow's first. */
export function agenda(list: CalEvent[], now: number): Agenda {
  const mid = dayStart(now, 1), end = dayStart(now, 2), all = tidy(list).filter((e) => e.end > now || e.start >= now);
  const timed = all.filter((e) => !quiet(e) && e.start < end), hush = all.filter(quiet), today = timed.filter((e) => e.start < mid), tomorrow = timed.filter((e) => e.start >= mid);
  const main = today.findLast((e) => e.start <= now && now - e.start < 10 * MIN) ?? today.find((e) => e.start > now) ?? today[0] ?? tomorrow[0] ?? null;
  return { main, rest: timed.filter((e) => e !== main), today, tomorrow, quietToday: hush.filter((e) => e.start < mid), quietTomorrow: hush.filter((e) => e.start < end && e.end > mid) };
}

export function clock(t: number, h12: boolean): string {
  const d = new Date(t), h = d.getHours(), m = String(d.getMinutes()).padStart(2, "0");
  return h12 ? `${h % 12 || 12}:${m} ${h < 12 ? "AM" : "PM"}` : `${String(h).padStart(2, "0")}:${m}`;
}
/** "10:30 to 11:15 AM": the half of the day is said once when both ends share it. */
export function span(e: CalEvent, h12: boolean): string {
  const a = clock(e.start, h12), b = clock(e.end, h12);
  return e.end <= e.start ? a : `${h12 && a.slice(-2) === b.slice(-2) ? a.slice(0, -3) : a} to ${b}`;
}
const long = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`);
/** "in 12 min", "20 min left", "tomorrow". */
export function when(e: CalEvent, now: number): string {
  if (e.start > now) return e.start >= dayStart(now, 1) ? "tomorrow" : `in ${long(Math.ceil((e.start - now) / MIN))}`;
  return now - e.start < MIN ? "now" : `${long(Math.max(1, Math.ceil((e.end - now) / MIN)))} left`;
}

/** Waking up late still tells about a start this long after it. */
export const LATE = 2 * MIN;
export interface Moment { kind: "soon" | "start"; events: CalEvent[]; keys: string[]; text: string; /** The two halves of `text`, one for each side of the camera. */ what: string; when: string }
/** What to say now (events that share a moment are said together) and when to look again. `told` holds the keys of what was said. */
export function moments(list: CalEvent[], now: number, lead: number, told: { has(key: string): boolean }): { say: Moment | null; next: number | null } {
  const due: { kind: Moment["kind"]; e: CalEvent; key: string }[] = []; let next = Infinity;
  for (const e of tidy(list)) {
    if (quiet(e)) continue;
    for (const kind of ["soon", "start"] as const) {
      // The name and the time, not the id: the same meeting in a second calendar is not news.
      const key = `${kind}/${e.start}/${titleOf(e).toLowerCase()}`, at = kind === "soon" ? e.start - lead * MIN : e.start, until = kind === "soon" ? e.start : e.start + LATE;
      if (told.has(key) || now >= until) continue;
      if (at > now) next = Math.min(next, at); else due.push({ kind, e, key });
    }
  }
  due.sort((a, b) => (a.kind === b.kind ? a.e.start - b.e.start : a.kind === "start" ? -1 : 1));
  const first = due[0], when = Number.isFinite(next) ? next : null; if (!first) return { say: null, next: when };
  const same = due.filter((d) => d.kind === first.kind && d.e.start === first.e.start), more = same.length - 1;
  const lead1 = first.kind === "start" ? "Now" : `${Math.max(1, Math.round((first.e.start - now) / MIN))} min`;
  const what = more ? `${more + 1} events` : titleOf(first.e);
  return { say: { kind: first.kind, events: same.map((d) => d.e), keys: same.map((d) => d.key), text: `${lead1} · ${what}`, what, when: first.kind === "start" ? "Now" : `in ${lead1}` }, next: due.length > same.length ? now : when };
}
