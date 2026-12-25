import { expect, test } from "bun:test";
import type { CalEvent } from "../platform/bridge";
import { agenda, clock, colourOf, joinOf, moments, span, tidy, when } from "./calendar-model";

const at = (h: number, m = 0, day = 14) => new Date(2027, 2, day, h, m).getTime(), MIN = 6e4;
const ev = (title: string, start: number, mins = 30, more: Partial<CalEvent> = {}): CalEvent => ({ id: title, title, start, end: start + mins * MIN, allDay: false, place: null, calendar: "Work", colour: "#0A84FF", join: null, ...more });
const whole = (title: string, day = 14) => ev(title, at(0, 0, day), 1440, { allDay: true });
const names = (l: CalEvent[]) => l.map((e) => e.title);

test("the one that matters now", () => {
  const a = ev("a", at(9), 60), b = ev("b", at(9, 30), 60), c = ev("c", at(11)), t = ev("t", at(8, 0, 15)), l = [t, c, b, a, whole("Holiday")];
  expect(agenda(l, at(8)).main).toBe(a); expect(names(agenda(l, at(8)).rest)).toEqual(["b", "c", "t"]);
  expect(agenda(l, at(9, 5)).main).toBe(a); // just begun: you may still be joining
  expect(agenda(l, at(9, 15)).main).toBe(b); // overlaps the one going on
  expect(agenda(l, at(9, 31)).main).toBe(b);
  expect(agenda(l, at(9, 45)).main).toBe(c); expect(names(agenda(l, at(9, 45)).today)).toEqual(["a", "b", "c"]);
  expect(agenda([a], at(9, 30)).main).toBe(a); // nothing else left: the one going on
  expect(agenda(l, at(12)).main).toBe(t); expect(agenda(l, at(12)).today).toEqual([]);
  expect(agenda([whole("Holiday")], at(12)).main).toBeNull(); expect(agenda([], at(12)).main).toBeNull();
});

test("all day events stay quiet and on their own day", () => {
  const l = [whole("Today only"), whole("Tomorrow only", 15), ev("Trip", at(10, 0, 13), 3 * 1440), whole("Later", 16)], a = agenda(l, at(12));
  expect(names(a.quietToday)).toEqual(["Trip", "Today only"]); expect(names(a.quietTomorrow)).toEqual(["Trip", "Tomorrow only"]);
  expect(names(agenda(l, at(1, 0, 15)).quietToday)).toEqual(["Trip", "Tomorrow only"]); // the day changed under the same list
});

test("one meeting in two calendars is shown once, with its call", () => {
  const plain = ev("Standup", at(9)), call = { ...plain, id: "2", title: "standup ", join: "https://zoom.us/j/1" };
  expect(tidy([plain, call])).toEqual([call]); expect(tidy([plain, ev("Standup", at(10))]).length).toBe(2);
});

test("times", () => {
  expect([clock(at(0, 5), true), clock(at(12), true), clock(at(0, 5), false), clock(at(15, 30), false)]).toEqual(["12:05 AM", "12:00 PM", "00:05", "15:30"]);
  expect(span(ev("", at(10, 30), 45), true)).toBe("10:30 to 11:15 AM"); expect(span(ev("", at(11, 30), 60), true)).toBe("11:30 AM to 12:30 PM");
  expect(span(ev("", at(10, 30), 45), false)).toBe("10:30 to 11:15"); expect(span(ev("", at(10), 0), false)).toBe("10:00");
  const e = ev("", at(10), 90);
  expect([at(9, 48), at(7, 55), at(8), at(10), at(10, 30), at(20, 0, 13)].map((n) => when(e, n))).toEqual(["in 12 min", "in 2 h 5 min", "in 2 h", "now", "1 h left", "tomorrow"]);
});

test("nothing from the calendar reaches a style or a link unchecked", () => {
  expect(colourOf(ev("", 0, 1, { colour: "#12abEF" }))).toBe("#12abEF"); expect(colourOf(ev("", 0, 1, { colour: "red;background:url(x)" }))).toBe("#8e8e93");
  expect(joinOf(ev("", 0, 1, { join: "file:///x" }))).toBeNull(); expect(joinOf(ev("", 0, 1, { join: "https://zoom.us/j/1" }))).toBe("https://zoom.us/j/1");
});

test("says it before and at the start, each once", () => {
  const l = [ev("Standup", at(10))], told = new Set<string>();
  expect(moments(l, at(9), 10, told)).toEqual({ say: null, next: at(9, 50) });
  const soon = moments(l, at(9, 50), 10, told); expect([soon.say?.text, soon.next]).toEqual(["10 min · Standup", at(10)]); expect([soon.say?.what, soon.say?.when]).toEqual(["Standup", "in 10 min"]); soon.say!.keys.forEach((k) => told.add(k));
  expect(moments(l, at(9, 51), 10, told)).toEqual({ say: null, next: at(10) }); expect(moments(l, at(9, 51), 30, told).say).toBeNull(); // a longer lead does not repeat it
  const now = moments(l, at(10), 10, told); expect([now.say?.text, now.say?.kind, now.next]).toEqual(["Now · Standup", "start", null]); now.say!.keys.forEach((k) => told.add(k));
  expect(moments(l, at(10) + 1000, 10, told)).toEqual({ say: null, next: null });
  expect(moments([ev("Standup", at(10, 30))], at(10, 20), 10, told).say?.text).toBe("10 min · Standup"); // moved: a new moment
});

test("late is told with the time that is left, too late not at all", () => {
  const l = [ev("Standup", at(10))], none = new Set<string>();
  expect(moments(l, at(9, 56), 10, none).say?.text).toBe("4 min · Standup"); expect(moments(l, at(10) - 5000, 10, none).say?.text).toBe("1 min · Standup");
  expect(moments(l, at(10, 1), 10, none).say?.text).toBe("Now · Standup"); expect(moments(l, at(10, 2), 10, none)).toEqual({ say: null, next: null });
});

test("all day events are never told", () => {
  expect(moments([whole("Holiday"), whole("Next", 15), ev("Trip", at(10), 2000)], at(9, 55), 10, new Set())).toEqual({ say: null, next: null });
});

test("events that share a moment are told together, others one after the other", () => {
  const a = ev("a", at(10)), b = ev("b", at(10), 60), c = ev("c", at(10, 10)), told = new Set<string>();
  const one = moments([c, b, a], at(10), 10, told); expect([one.say?.text, one.say?.events.length, one.next]).toEqual(["Now · 2 events", 2, at(10)]); one.say!.keys.forEach((k) => told.add(k));
  const two = moments([c, b, a], at(10), 10, told); expect([two.say?.text, two.next]).toEqual(["10 min · c", at(10, 10)]);
});

test("a day change: tomorrow's first event is told on time", () => {
  const l = [ev("Early", at(0, 5, 15))]; expect(moments(l, at(20), 10, new Set())).toEqual({ say: null, next: at(23, 55) });
  expect(moments(l, at(23, 55), 10, new Set()).say?.text).toBe("10 min · Early");
});
