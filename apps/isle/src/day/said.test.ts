import { expect, test } from "bun:test";
import type { Known } from "../voice/instant";

const g = globalThis as unknown as Record<string, unknown>;
g.location ??= { search: "" }; const kept = new Map<string, string>(); g.localStorage ??= { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } }; // it stays for the test files after this one
g.window ??= Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener() {} }) });
g.document ??= { documentElement: { dataset: {}, style: { setProperty() {} } }, querySelectorAll: () => [], createElement: () => ({ style: {}, dataset: {}, classList: { add() {}, toggle() {} } }), addEventListener() {} };
const { instant } = await import("../voice/instant"), { TOOLS } = await import("../voice/tools"), { ruleOf } = await import("./make");

const now = new Date(2026, 11, 29, 14, 20), k: Known = { screens: [], current: "home", apps: ["Slack", "Notes", "Spotify", "Safari"], specs: [] };
const t = (s: string) => instant(s, k, now)?.map((c) => c.t) ?? null;
test("things about the day need no model", () => {
  for (const [s, want] of [
    ["remind me to call mum at 7", ["remind"]], ["Hey Isle, remind me to call mum and dad at 7", ["remind"]], ["at 5, remind me to leave", ["remind"]], ["remind me to buy milk", ["task.add"]],
    ["when my battery drops to 25%, say it is charger time", ["rule.add"]], ["when my headphones connect open Spotify", ["rule.add"]], ["every weekday at 9, open Slack and Notes", ["rule.add"]], ["delete the battery rule", ["rule.drop"]],
    ["brief me", ["brief"]], ["good morning", ["brief"]], ["what's my day", ["brief"]], ["recap my day", ["brief"]], ["start deep work", ["deepwork"]], ["focus session for 25 minutes", ["deepwork"]], ["stop deep work", ["deepwork"]],
    ["100 usd to inr", ["money"]], ["how much is fifty euros in dollars", ["money"]], ["$20 in pounds", ["money"]], ["5 miles in km", ["answer"]], ["weather in Mumbai", ["weather.in"]], ["what's the weather in New York", ["weather.in"]],
    ["put a haircut on Friday at 3", ["event.add"]], ["run my bedtime shortcut", ["shortcut.run"]], ["coffee shops near me", ["search"]], ["snap left and 100 usd to inr", null],
    // as before
    ["what is on today", null], ["what is today", ["answer"]], ["open notes", ["app"]], ["what's the weather", ["open"]], ["weather in Mumbai tomorrow", null], ["remind me to call mum and tell Sam", null], ["when is my meeting", null], ["set a timer for 5 minutes", ["timer.start"]],
  ] as [string, string[] | null][]) expect([s, t(s)]).toEqual([s, want]);
});
test("every command they lead to exists", () => { for (const n of ["remind", "rule.add", "rule.drop", "brief", "deepwork", "money", "weather.in", "event.add", "shortcut.run", "clipboard.list"]) expect([n, n in TOOLS]).toEqual([n, true]); });
test("a rule only keeps what may happen unseen", () => {
  const r = (s: string) => { const x = ruleOf(s, k.apps); return typeof x === "string" ? "no" : (x.steps?.map((c) => c.t) ?? x.say); };
  expect(r("every weekday at 9 open Slack and Notes")).toEqual(["app", "app"]); expect(r("when I connect my headphones set the volume to 30")).toEqual(["volume.set"]); expect(r("when I unplug, tell me to save")).toBe("Save");
  for (const s of ["when I unplug, empty the trash", "every day at 9 press enter", "when I unplug, quit Slack", "every day at 9 write to Sam", "hello"]) expect([s, r(s)]).toEqual([s, "no"]);
});
test("a routine of their own comes before Isle's word for it", () => expect(instant("start deep work", { ...k, routines: [{ name: "Deep work", steps: [{ t: "app", a: { name: "Notes" } }] }] }, now)?.[0]).toEqual({ t: "routine.run", a: { name: "Deep work" } }));
