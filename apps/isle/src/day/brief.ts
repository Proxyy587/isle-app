// "Brief me" and "How was my day": the calendar, reminders, to-dos and weather in a few plain sentences. No model. Pure.
import type { CalEvent } from "../platform/bridge";
import type { Task } from "../widgets/tasks";
import { clock, quiet, tidy, titleOf } from "../widgets/calendar-model";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const list = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`);
export interface Today { events: CalEvent[]; allDay: CalEvent[]; reminders: Task[]; tasks: Task[]; late: Task[]; done: Task[]; /** The calendar could not be read. */ blind: boolean }
/** What today holds. `events` are those still to come or going on. Null for the calendar: not allowed or not there. */
export function today(cal: CalEvent[] | null, tasks: Task[], now: Date): Today {
  const t = now.getTime(), start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(), end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime(), day = iso(now), open = tasks.filter((x) => !x.done), all = tidy(cal ?? []).filter((e) => e.start < end && e.end > t);
  return { events: all.filter((e) => !quiet(e)), allDay: all.filter(quiet), reminders: open.filter((x) => x.at && x.at >= start && x.at < end).sort((a, b) => a.at! - b.at!), tasks: open.filter((x) => !x.at && x.day === day), late: open.filter((x) => !x.at && x.day && x.day < day), done: tasks.filter((x) => x.done && (x.doneAt ?? 0) >= start), blind: !cal };
}
const hello = (now: Date) => (now.getHours() < 12 ? "Good morning" : now.getHours() < 18 ? "Good afternoon" : "Good evening");

export function brief(d: Today, now: Date, h12: boolean, sky?: string): string {
  const out = [`${hello(now)}.`], at = (t: number) => clock(t, h12).replace(":00", h12 ? "" : ":00");
  if (d.allDay.length) out.push(`Today is ${list(d.allDay.slice(0, 2).map(titleOf))}.`);
  if (d.events.length) { const l = d.events.slice(0, 3).map((e) => `${titleOf(e)} ${e.start <= now.getTime() ? `until ${at(e.end)}` : `at ${at(e.start)}`}`), more = d.events.length - l.length; out.push(`${list(l)}${more ? `, and ${more} more` : ""}.`); }
  if (d.reminders.length) out.push(`Reminders: ${list(d.reminders.slice(0, 3).map((r) => `${r.text} at ${at(r.at!)}`))}.`);
  if (d.tasks.length) out.push(`To do today: ${list(d.tasks.slice(0, 3).map((t) => t.text))}${d.tasks.length > 3 ? `, and ${d.tasks.length - 3} more` : ""}.`);
  if (d.late.length) out.push(`${d.late.length === 1 ? `Still open: ${d.late[0]!.text}` : `${d.late.length} things are still open from before`}.`);
  if (out.length === 1) out.push(d.blind ? "There are no reminders or to-dos for today. I cannot see your calendar yet: allow it in the Calendar widget." : "Nothing is planned today."); if (sky) out.push(sky); return out.join(" ");
}
export function recap(d: Today, copied: number): string {
  const out = [d.done.length ? `You finished ${d.done.length === 1 ? d.done[0]!.text : `${d.done.length} things: ${list(d.done.slice(0, 3).map((t) => t.text))}${d.done.length > 3 ? ` and ${d.done.length - 3} more` : ""}`}.` : "Nothing was ticked off today."];
  const left = [...d.reminders, ...d.tasks]; if (left.length) out.push(`${left.length === 1 ? `${left[0]!.text} is` : `${left.length} things are`} still open.`);
  if (d.events.length) out.push(`${titleOf(d.events[0]!)} is still to come.`); if (copied) out.push(`You copied ${copied} thing${copied === 1 ? "" : "s"}.`); return out.join(" ");
}
/** For the closed notch in the morning, or null when there is nothing to say. */
export function short(d: Today): string | null { const n = d.events.length, k = d.reminders.length + d.tasks.length; return n ? `${n} event${n === 1 ? "" : "s"}` : k ? `${k} to do` : null; }
