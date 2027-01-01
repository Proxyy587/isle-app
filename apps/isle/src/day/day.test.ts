import { describe, expect, test } from "bun:test";
import { later, looked, waiting, words } from "./waiting";
import { eventOf, reminder, sayWhen, splitWhen } from "./when";
import { convert, money, parseRates } from "./money";
import { due, hits, low, parseRule, type Rule, type Seen } from "./rules";
import { brief, recap, short, today } from "./brief";

const now = new Date(2026, 11, 29, 14, 20); // a Tuesday
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
const r = (s: string, n = now) => reminder(s, n);

describe("reminders", () => {
  test("the time in every place people put it", () => {
    for (const s of ["remind me to call mum at 7", "remind me at 7 to call mum", "at 7 remind me to call mum", "remind me to call mum at 7 pm", "remind me to call mum at seven", "please remind me to call mum tonight at 7"]) expect([s, r(s)]).toEqual([s, { text: "Call mum", at: at(29, 19) }]);
    expect(r("remind me to stretch in 20 minutes")).toEqual({ text: "Stretch", at: at(29, 14, 40) });
    expect(r("in an hour remind me to stretch")).toEqual({ text: "Stretch", at: at(29, 15, 20) });
    expect(r("remind me in an hour and a half to leave")).toEqual({ text: "Leave", at: at(29, 15, 50) });
    for (const x of ["set reminder for after 10 seconds that i need to shave my head", "remind me in 10 seconds to shave my head", "remind me to shave my head in 10 secs", "create a reminder after ten seconds to shave my head", "reminder in 10 seconds shave my head"]) expect([x, r(x)]).toEqual([x, { text: "Shave my head", at: now.getTime() + 10_000 }]);
    expect(r("set a reminder for 7 pm to call mum")).toEqual({ text: "Call mum", at: at(29, 19) }); expect(r("add a reminder for tomorrow at 9 that I need to pay rent")).toEqual({ text: "Pay rent", at: at(30, 9) });
    expect(r("show the reminder")).toBeNull(); expect(r("reminder settings")).toBeNull();
    expect(r("remind me to pay rent tomorrow")).toEqual({ text: "Pay rent", at: at(30, 9) });
    expect(r("remind me tomorrow morning to pay rent")).toEqual({ text: "Pay rent", at: at(30, 9) });
    expect(r("remind me to call Sam on Thursday at half past five")).toEqual({ text: "Call Sam", at: at(31, 17, 30) });
    expect(r("remind me to call Sam tomorrow at 8")).toEqual({ text: "Call Sam", at: at(30, 8) });
    expect(r("remind me about the oven at 3:15")).toEqual({ text: "The oven", at: at(29, 15, 15) });
    expect(r("remind me to send the deck on 5 January at 10am")).toEqual({ text: "Send the deck", at: new Date(2027, 0, 5, 10).getTime() });
  });
  test("a time that is over is the next one, and never the past", () => {
    expect(r("remind me to run at 9")?.at).toBe(at(29, 21)); expect(r("remind me to run at 9 am")?.at).toBe(at(30, 9)); expect(r("remind me to run at 2pm")?.at).toBe(at(30, 14));
    expect(r("remind me to run today at 9 am")).toBeNull();
    expect(r("remind me to sleep at midnight")?.at).toBe(at(30, 0)); expect(r("remind me to sleep tonight at midnight")?.at).toBe(at(30, 0));
  });
  test("without a time it stays a plain to-do", () => { for (const s of ["remind me to buy milk", "remind me to look at the menu", "remind me to meet at the station", "what did you remind me of", "remind me at 7"]) expect([s, r(s)]).toEqual([s, null]); });
  test("words in the middle are left alone", () => expect(r("remind me to book the 9 am train tomorrow at 6 pm")).toEqual({ text: "Book the 9 am train", at: at(30, 18) }));
  test("said back", () => { expect(sayWhen(at(29, 19), now.getTime(), true)).toBe("7 PM"); expect(sayWhen(at(30, 9, 30), now.getTime(), true)).toBe("tomorrow at 9:30 AM"); expect(sayWhen(at(31, 13), now.getTime(), false)).toBe("Thursday at 13:00"); });
  test("odd input", () => { for (const s of ["", " ", "at", "in 5", "on 45 January", "at 99"]) expect(splitWhen(s, now)).toBeNull(); });
});
describe("events", () => {
  test("lunch and meetings", () => {
    expect(eventOf("put a haircut on Thursday at 3", now)).toEqual({ title: "Haircut", at: at(31, 15), minutes: 60 });
    expect(eventOf("add a dentist appointment to my calendar tomorrow at 4pm for 30 minutes", now)).toEqual({ title: "Dentist appointment", at: at(30, 16), minutes: 30 });
    expect(eventOf("schedule design review tomorrow at 10", now)).toEqual({ title: "Design review", at: at(30, 10), minutes: 60 });
  });
  test("everything else is left to others", () => { for (const s of ["add milk to my shopping list", "put the timer on home", "add a timer at the top", "make a note", "book a flight to Rome", "set up my morning routine", "add a task buy milk", "put it at 5"]) expect([s, eventOf(s, now)]).toEqual([s, null]); });
});
describe("money", () => {
  test("what is asked", () => {
    expect(money("100 usd to inr")).toEqual({ n: 100, from: "USD", to: "INR" }); expect(money("how much is $1,500 in euros?")).toEqual({ n: 1500, from: "USD", to: "EUR" });
    expect(money("50 pounds in dollars")).toEqual({ n: 50, from: "GBP", to: "USD" }); expect(money("convert 2.5 million yen to us dollars")).toEqual({ n: 2.5e6, from: "JPY", to: "USD" });
    for (const s of ["50 pounds in kilos", "10 km in miles", "translate 5 to french", "5 to 6", "usd", "10 dollars to dollars"]) expect([s, money(s)]).toEqual([s, null]);
  });
  test("the sum", () => { const x = parseRates({ base: "EUR", date: "2026-12-29", rates: { USD: 1.2, INR: 102, bad: "x" } })!; expect(convert({ n: 100, from: "USD", to: "INR" }, x)).toBe("100 USD is 8,500 INR"); expect(convert({ n: 12, from: "USD", to: "EUR" }, x)).toBe("12 USD is 10 EUR"); expect(convert({ n: 1, from: "GBP", to: "EUR" }, x)).toBeNull(); expect(parseRates({ message: "no" })).toBeNull(); expect(parseRates(null)).toBeNull(); });
});
describe("rules", () => {
  const p = (s: string) => { const x = parseRule(s); return x && [x.when, x.say ?? x.act]; };
  test("both halves, in either order, with and without a comma", () => {
    const b = [{ on: "battery", below: 25 }, "It is charger time"];
    for (const s of ["when my battery drops to 25%, say it is charger time", "when my battery hits twenty five percent tell me it is charger time", "tell me that it is charger time when my battery drops below 25%"]) expect([s, p(s)]).toEqual([s, b] as never);
    expect(p("when my AirPods connect, open Spotify")).toEqual([{ on: "device", name: "airpods", in: true }, "open Spotify"]);
    expect(p("play music when I connect my headphones")).toEqual([{ on: "device", name: "headphones", in: true }, "play music"]);
    expect(p("every weekday at 9 am open Slack")).toEqual([{ on: "time", at: "09:00", days: [1, 2, 3, 4, 5] }, "open Slack"]);
    expect(p("open Slack every weekday at 9")).toEqual([{ on: "time", at: "09:00", days: [1, 2, 3, 4, 5] }, "open Slack"]);
    expect(p("every day at 6 remind me to stand up")).toEqual([{ on: "time", at: "18:00", days: [] }, "Stand up"]);
    expect(p("every Monday and Friday at 10:30, open Figma")).toEqual([{ on: "time", at: "10:30", days: [1, 5] }, "open Figma"]);
    expect(p("when I unplug, turn the volume to 20")).toEqual([{ on: "charger", in: false }, "turn the volume to 20"]);
  });
  test("ordinary sentences are no rules", () => { for (const s of ["when is my meeting", "if you can, open Notes", "tell me when the build is done", "play every song at the party", "remind me to call mum at 7", "open notes", "every day at the beach is nice"]) expect([s, p(s)]).toEqual([s, null]); });
  const rule = (id: number, when: Rule["when"]): Rule => ({ id, when, say: "x", words: "" }), fresh = (): Seen => ({ battery: new Set(), days: new Map() });
  test("battery speaks once on the way down", () => { const l = [rule(1, { on: "battery", below: 30 })], s = fresh(), go = (n: number, c = false) => low(l, n, c, s).length; expect([go(40), go(30), go(29), go(31), go(30), go(28, true), go(29)]).toEqual([0, 1, 0, 0, 0, 0, 1]); });
  test("a time comes once a day, and not hours late", () => { const l = [rule(1, { on: "time", at: "14:15", days: [] }), rule(2, { on: "time", at: "14:15", days: [1] }), rule(3, { on: "time", at: "09:00", days: [] }), { ...rule(4, { on: "time", at: "14:15", days: [] }), off: true }], s = fresh(); expect(due(l, now, s).map((x) => x.id)).toEqual([1]); expect(due(l, now, s)).toEqual([]); });
  test("devices by name or kind", () => { const l = [rule(1, { on: "device", name: "airpods", in: true }), rule(2, { on: "device", name: "headphones", in: true }), rule(3, { on: "charger", in: true })]; expect(hits(l, { kind: "device", on: true, name: "Sam's AirPods Pro", type: "headphones", percent: 80 } as never).map((x) => x.id)).toEqual([1, 2]); expect(hits(l, { kind: "device", on: false, name: "AirPods", type: "headphones" } as never)).toEqual([]); expect(hits(l, { kind: "power", what: "plugged", percent: 50 } as never).map((x) => x.id)).toEqual([3]); });
});
describe("the day", () => {
  const ev = (title: string, a: number, b: number) => ({ id: title, title, start: a, end: b, allDay: false, calendar: "", colour: "#000000" }) as never;
  const tasks = [{ id: 1, text: "Call mum", done: false, at: at(29, 19) }, { id: 2, text: "Pay rent", done: false, day: "2026-12-29" }, { id: 3, text: "Old thing", done: false, day: "2026-12-20" }, { id: 4, text: "Laundry", done: true, doneAt: at(29, 10) }, { id: 5, text: "Someday", done: false }];
  test("in words", () => { const d = today([ev("Design sync", at(29, 15), at(29, 16)), ev("Past", at(29, 9), at(29, 10)), ev("Tomorrow", at(30, 9), at(30, 10))], tasks, now); expect(brief(d, now, true, "It is 9 degrees.")).toBe("Good afternoon. Design sync at 3 PM. Reminders: Call mum at 7 PM. To do today: Pay rent. Still open: Old thing. It is 9 degrees."); expect(short(d)).toBe("1 event"); expect(recap(d, 3)).toBe("You finished Laundry. 2 things are still open. Design sync is still to come. You copied 3 things."); });
  test("an empty day", () => { const d = today([], [], now); expect(brief(d, now, true)).toBe("Good afternoon. Nothing is planned today."); expect(brief(today(null, [], now), now, true)).toContain("cannot see your calendar"); expect(short(d)).toBeNull(); });
});

describe("a reminder waits until somebody looks", () => {
  const l = [{ id: 1, text: "Call Sam", done: false, at: 5, told: true }, { id: 2, text: "Later", done: false, at: 9e15 }, { id: 3, text: "Milk", done: false }];
  test("only what was said and not looked at or done", () => {
    expect(waiting(l).map((t) => t.id)).toEqual([1]); expect(words(waiting(l))).toBe("Call Sam");
    expect(waiting(looked(l))).toEqual([]); expect(waiting(l.map((t) => ({ ...t, done: true })))).toEqual([]);
    expect(looked(l)[1]!.seen).toBeUndefined(); // one still to come is not used up
  });
  test("ten minutes later it is new again", () => { const n = later(looked(l), 1, 1000)[0]!; expect(n.at).toBe(601_000); expect(n.told).toBeUndefined(); expect(waiting([{ ...n, told: true }]).length).toBe(1); });
});
