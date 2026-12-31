// What is done while somebody is still speaking, and what is not.
import { expect, test } from "bun:test";
import { defaultScreens } from "../shell/screens";
import { instant, type Known } from "./instant";
import { cut, lead, left, soon, type Early } from "./reflex";

const k: Known = { screens: defaultScreens(), current: "home", apps: ["Safari", "Google Chrome", "Notes", "Notion", "Spotify", "Visual Studio Code", "Calendar"], specs: [] };
const texts = (s: string) => cut(s).map((p) => p.text);
const early = (s: string, held = false) => { const n = soon(s, k, held); return n ? `${n.call.t} ${Object.values(n.call.a).join(" ")}${n.wait ? " later" : ""}` : null; };
const did = (text: string): Early => ({ text, call: instant(text, k)![0]! });

test("a request is cut where something new to do begins", () => {
  expect(texts("open youtube and search for cats")).toEqual(["open youtube", "search for cats"]);
  expect(texts("search for salt and pepper")).toEqual(["search for salt and pepper"]);
  expect(texts("Open Notes. Then scroll down, and turn it up")).toEqual(["Open Notes", "scroll down", "turn it up"]);
  expect(texts("open notes and")).toEqual(["open notes"]); expect(cut("open notes and")[0]!.shut).toBe("and");
  expect(texts("go to example.com and open notes")).toEqual(["go to example.com", "open notes"]); expect(texts("")).toEqual([]);
});
test("harmless things run as soon as the next one begins, or after a short silence", () => {
  expect(early("open notes and scroll")).toBe("app Notes"); expect(early("open calendar and")).toBe("app Calendar"); expect(early("open calendar")).toBe("app Calendar later");
  expect(early("turn it down and open notes")).toBe("volume.step -12"); expect(early("search for cats and open notes")).toBe("search cats google"); expect(early("scroll down")).toBe(null); expect(early("turn it up")).toBe(null); expect(early("search for cats")).toBe(null);
});
test("Isle's own things run as soon as the next one has begun, not before", () => {
  expect(early("set a timer for ten minutes and open notes")).toBe("timer.start 600"); expect(early("set a timer for ten minutes")).toBe(null); expect(early("set a timer for ten minutes and")).toBe(null); expect(early("next song and open notes")).toBe("music next");
  expect(early("dark mode and open notes")).toBe("computer dark"); expect(early("lock my mac and open notes")).toBe(null); expect(early("switch to normal mode and open notes")).toBe(null);
});
test("a name that often goes on gets more time", () => { expect(soon("open google", k, false)!.wait).toBeGreaterThan(soon("open calendar", k, false)!.wait); });
test("a site waits to hear whether something is to be searched there", () => {
  expect(early("open youtube and")).toBe(null); expect(early("open youtube and search for")).toBe(null); expect(early("open youtube and tell me a joke")).toBe("url https://www.youtube.com");
});
test("never early: what sends, types, closes, plays, asks or depends on something", () => {
  for (const s of ["type hello and open notes", "send it and open notes", "close the tab and open notes", "click send and open notes", "press enter and open notes", "quit notes and open safari", "play some jazz and open notes", "remind me to call mom and open notes", "add milk to my tasks and open notes",
    "don't open notes and", "open notes and don't", "open notes no wait", "open notes if it rains", "when it ends open notes and", "actually open notes and", "how do i open notes and", "open notes and stop"]) expect(early(s)).toBe(null);
  expect(early("new tab and open notes")).toBe("keys cmd+t 1"); expect(early("new tab and open notes", true)).toBe(null); // the held key would mix with it
});
test("only the first thing that is left is looked at, so the order stays", () => { expect(early("write a poem and open notes and scroll down")).toBe(null); });
test("what has been done is taken out, however it is written in the end", () => {
  const go = (t: string, ...d: string[]) => left(t, d.map(did), k);
  expect(go("open youtube and search for cats", "open youtube")).toEqual({ rest: "search for cats", kept: 1 }); expect(go("Open YouTube, please.", "open youtube")).toEqual({ rest: "", kept: 1 });
  expect(go("Um, open the Notes app and tell me a joke.", "open notes")).toEqual({ rest: "tell me a joke.", kept: 1 }); expect(go("open notes and open calendar and write a poem", "open notes", "open calendar")).toEqual({ rest: "write a poem", kept: 2 });
  expect(go("open google docs", "open google")).toEqual({ rest: "open google docs", kept: 0 }); // it went on: that was something else
  expect(go("open notes and actually open safari", "open notes")).toEqual({ rest: "open safari", kept: 1 }); expect(go("open notes", "open notes", "open calendar")).toEqual({ rest: "", kept: 1 });
});
test("a request that starts clearly only leaves its rest to the model", () => {
  const l = (s: string) => { const x = lead(s, k); return [x.first.map((f) => f.call.t).join(), x.rest]; };
  expect(l("open notes and write a shopping list")).toEqual(["app", "write a shopping list"]); expect(l("open notes and scroll down and tell me what it says")).toEqual(["app,scroll", "tell me what it says"]);
  for (const s of ["write a poem and open notes", "remind me to buy milk and tell sam", "type hello and tell sam", "open notes but don't write anything and tell me why", "tell me a joke"]) expect(l(s)).toEqual(["", s]);
});
test("searching right after opening a site is one page, not two", () => {
  expect(instant("open youtube and search for funny cats", k)).toEqual([{ t: "search", a: { q: "funny cats", on: "youtube" } }]); expect(instant("open spotify and play some jazz", k)).toEqual([{ t: "play", a: { q: "jazz", on: "spotify" } }]);
  expect(instant("search for red shoes", { ...k, prev: { t: "url", a: { url: "https://www.amazon.com" } } })).toEqual([{ t: "search", a: { q: "red shoes", on: "amazon" } }]);
  expect(instant("open notes and calendar", k)!.map((c) => c.a.name)).toEqual(["Notes", "Calendar"]); expect(instant("calendar", k)).toBe(null);
  expect(instant("open my notifications", { ...k, prev: { t: "url", a: { url: "https://github.com" } } })).toBe(null); expect(instant("click subscribe", { ...k, prev: { t: "url", a: { url: "https://www.youtube.com" } } })).toBe(null);
});
