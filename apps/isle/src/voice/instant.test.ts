import { expect, test } from "bun:test";
import { defaultScreens, screen } from "../shell/screens";
import { combo, instant, type Known } from "./instant";
import type { Spec } from "./names";

const specs: Spec[] = [{ k: "glow", label: "Glow", kind: "choice", opts: [["off", "Off"], ["subtle", "On"], ["full", "Bright"]] }, { k: "haptics", label: "Trackpad haptics", kind: "switch" }, { k: "accent", label: "Accent", kind: "color" }];
const k: Known = { screens: [...defaultScreens(), screen("screen-1", "Work", "layout", "tasks:m")], current: "home", apps: ["Safari", "Notes", "Spotify", "Google Chrome", "Visual Studio Code", "Calendar", "System Settings"], specs };
const now = new Date(2026, 0, 5, 9, 0);
const go = (t: string) => instant(t, k, now)?.map((c) => `${c.t} ${JSON.stringify(c.a)}`).join(" ; ") ?? null;

const SAID: [string, string][] = [
  ["Add the timer to Work.", 'widget.add {"widget":"timer","screen":"screen-1"}'],
  ["add lyrics", 'widget.add {"widget":"lyrics"}'],
  ["put a clock on this screen", 'widget.add {"widget":"clock","screen":"home"}'],
  ["remove the lyrics widget", 'widget.remove {"widget":"lyrics"}'],
  ["move the music player to the top", 'widget.move {"widget":"player","at":"top"}'],
  ["move tasks to work", 'widget.move {"widget":"tasks","to":"screen-1"}'],
  ["make the player bigger", 'widget.size {"widget":"player","size":"bigger"}'],
  ["make the timer small", 'widget.size {"widget":"timer","size":"s"}'],
  ["create a new screen called Study", 'screen.add {"name":"Study"}'],
  ["rename Work to Office", 'screen.rename {"screen":"work","name":"Office"}'],
  ["delete the work screen", 'screen.remove {"screen":"the work"}'],
  ["use the builder pack", 'pack {"id":"builder"}'],
  ["make the notch wider", 'set {"key":"widthPct","value":"up"}'],
  ["make the accent red", 'set {"key":"accent","value":"red"}'],
  ["accent orange", 'set {"key":"accent","value":"orange"}'],
  ["switch to normal mode", 'set {"key":"voiceMode","value":"normal"}'],
  ["glow on", 'set {"key":"glow","value":"on"}'],
  ["turn off the glow", 'set {"key":"glow","value":"off"}'],
  ["turn trackpad haptics on", 'set {"key":"haptics","value":"on"}'],
  ["undo that", "undo {}"],
  ["open Safari", 'app {"name":"Safari"}'],
  ["Open VS Code please", 'app {"name":"Visual Studio Code"}'],
  ["open notes", 'app {"name":"Notes"}'],
  ["open notepad", 'open {"page":"notes"}'],
  ["go to work", 'open {"page":"screen-1"}'],
  ["open YouTube", 'url {"url":"https://www.youtube.com"}'],
  ["open example dot com", 'url {"url":"https://example.com"}'],
  ["play lofi beats on YouTube", 'play {"q":"lofi beats","on":"youtube"}'],
  ["play the song Bohemian Rhapsody", 'play {"q":"Bohemian Rhapsody"}'],
  ["play Bohemian Rhapsody by Queen", 'play {"q":"Bohemian Rhapsody by Queen"}'],
  ["play the music", 'music {"cmd":"play"}'],
  ["search YouTube for rust tutorials", 'search {"q":"rust tutorials","on":"youtube"}'],
  ["search for flights to Goa on Google", 'search {"q":"flights to Goa","on":"google"}'],
  ["google best pizza in Kolkata", 'search {"q":"best pizza in Kolkata","on":"google"}'],
  ["new tab", 'keys {"combo":"cmd+t","times":1}'],
  ["press command shift t", 'keys {"combo":"cmd+shift+t","times":1}'],
  ["scroll down a lot", 'scroll {"lines":40}'],
  ["set a timer for 5 minutes", 'timer.start {"seconds":300}'],
  ["set volume to 30", 'volume.set {"level":30}'],
  ["type Hello there, how are you", 'type {"text":"Hello there, how are you"}'],
  ["add a task buy milk and eggs", 'task.add {"text":"Buy milk and eggs"}'],
  ["open Safari and set a timer for 10 minutes", 'app {"name":"Safari"} ; timer.start {"seconds":600}'],
  ["um, can you add the timer to work, then remove lyrics", 'widget.add {"widget":"timer","screen":"screen-1"} ; widget.remove {"widget":"lyrics"}'],
  ["convert this to pdf", 'convert {"to":"pdf","path":"this"}'], ["convert these files into a pdf please", 'convert {"to":"pdf","path":"this"}'], ["turn this document into a pdf", 'convert {"to":"pdf","path":"this"}'], ["convert the video to gif", 'convert {"to":"gif","path":"this"}'],
  ["merge these pdfs", 'convert {"to":"merge","path":"this"}'], ["compress this video", 'convert {"to":"small","path":"this"}'], ["zip these files", 'convert {"to":"zip","path":"this"}'], ["combine these files into one pdf", 'convert {"to":"merge","path":"this"}'],
];
for (const [t, want] of SAID) test(`at once: ${t}`, () => expect(go(t)).toBe(want));

// These need thinking. Acting on half of one would be worse than waiting for the model.
for (const t of ["write an email to Priya saying I will be late", "open Safari and find me a good hotel in Rome", "what is the capital of France", "make my home screen good for studying", "reply to this and say thanks", "open the file I was working on", "add a screen called Focus with a timer and tasks", "remove that", "press it", "click the second one", "add milk", "play something that suits rain", "make this into a pdf about whales", "convert ten euros to dollars", "split the bill", "join the meeting", "play chess", "play Wordle", "play chess until it is over", "play a game of chess against the computer", "search for flights to Rome and book the cheapest", "delete everything", "summarise this page and add it to my notes", ""])
  test(`left to the model: ${t}`, () => expect(go(t)).toBeNull());

test("key names", () => { expect(combo("command s")).toBe("cmd+s"); expect(combo("the enter key")).toBe("enter"); expect(combo("send")).toBeNull(); expect(combo("command")).toBeNull(); expect(combo("a b")).toBeNull(); });
test("fast enough to run on every word", () => { const t = performance.now(); for (let i = 0; i < 500; i++) go(SAID[i % SAID.length]![0]); expect((performance.now() - t) / 500).toBeLessThan(2); });
const kept: Known = { ...k, routines: [{ name: "Morning setup", steps: [{ t: "app", a: { name: "Notes" } }] }, { name: "Deep work", words: "close everything" }], last: { t: "scroll", a: { lines: 14 } } };
const with2 = (t: string, more: Partial<Known> = {}) => instant(t, { ...kept, ...more }, now)?.map((c) => `${c.t} ${JSON.stringify(c.a)}`).join(" ; ") ?? null;
for (const [t, want] of [
  ["run my morning setup", 'routine.run {"name":"Morning setup"}'], ["Morning setup, please.", 'routine.run {"name":"Morning setup"}'], ["start deep work", 'routine.run {"name":"Deep work"}'], ["delete the deep work routine", 'routine.drop {"name":"the deep work"}'],
  ["save this as my evening wind-down", 'routine.save {"name":"evening wind-down","which":"all"}'], ["save that as morning setup", 'routine.save {"name":"morning setup","which":"last"}'], ["save this as a routine called ship it", 'routine.save {"name":"ship it","which":"all"}'],
  ["make a routine called Focus: open Notes and set the volume to 10", 'routine.save {"name":"Focus","do":"open Notes and set the volume to 10"}'],
  ["again", 'scroll {"lines":14}'], ["a little more", 'scroll {"lines":5}'], ["a lot more", 'scroll {"lines":42}'], ["back a bit", 'scroll {"lines":-5}'], ["keep going", 'scroll {"lines":14}'],
] as const) test(`kept things: ${t}`, () => expect(with2(t)).toBe(want));
test("what looks like a routine and is none", () => {
  for (const t of ["save this as a pdf", "save it as my draft", "save this as notes", "run the tests"]) expect(with2(t)?.startsWith("routine") ?? false).toBe(false);
  expect(with2("again", { last: null })).toBeNull(); expect(with2("again", { last: { t: "app", a: { name: "Notes" } } })).toBeNull(); expect(with2("again", { last: { t: "music", a: { cmd: "next" } } })).toBe('music {"cmd":"next"}'); expect(with2("again", { last: { t: "music", a: { cmd: "pause" } } })).toBeNull();
});
