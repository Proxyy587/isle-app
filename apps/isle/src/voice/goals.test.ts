// "I have a physics exam": first the questions a good helper would ask, then everything at once. Never a timer.
import { clearDiary } from "./diary";
import { beforeEach, expect, test } from "bun:test";
import type { Ask, AssistLink } from "../platform/assist";
import type { Stage } from "./tools";
import type { VoiceSession } from "./session";
import { asking, big, goal, makes } from "./goals";

const g = globalThis as unknown as Record<string, unknown>, kept = new Map<string, string>();
g.location ??= { search: "" };
g.localStorage ??= { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } };
g.window ??= Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener() {} }) });
g.document ??= { documentElement: { dataset: {}, style: { setProperty() {} } }, querySelectorAll: () => [], createElement: () => ({ style: {}, dataset: {}, classList: { add() {}, toggle() {} } }), addEventListener() {} };
g.addEventListener ??= () => {};
g.matchMedia ??= () => ({ matches: false, addEventListener() {} });
const { demoAssist } = await import("../platform/assist"), { VoiceSession: Session } = await import("./session"), { screens } = await import("../shell/screenstore"), { DEFAULTS } = await import("../shell/settings"), { load, save } = await import("../shell/store");
const { byDay, dayWord } = await import("../widgets/tasks"), { sheets } = await import("./tools"), { early } = await import("./prompt");
type Todo = { text: string; day?: string; of?: string; done: boolean };

for (const t of ["I have a physics exam in 2 hours", "I've got a physics exam tomorrow at 9", "my physics exam is on Friday", "help me prepare for my physics exam in 3 hours with a timer", "help me study", "set a 3 hour study plan for my physics exam", "make a todo list for my physics exam", "plan my week", "we have a trip to Goa next month", "prepare me for my interview on Monday", "make me a study schedule", "help me plan the wedding", "I need to launch my startup next week"]) test(`a goal: ${t}`, () => { expect(goal(t)).toBe(true); expect(big(t)).toBe(true); });
for (const t of ["set a timer for 10 minutes", "open my exam notes", "what is the capital of France", "add lyrics", "when is my exam", "send Priya a message about the trip", "play study music", "make a note buy milk", "make the notch wider", "open the plan in Notes", "is there a test for this", "write a quick note"]) test(`no goal: ${t}`, () => { expect(goal(t)).toBe(false); expect(big(t)).toBe(false); });
test("documents get the thinking model", () => { for (const t of ["make me an excel sheet of my expenses", "turn this pdf into notes", "write a cover letter for this job", "create a one page resume as a PDF"]) expect(makes(t)).toBe(true); });
test("a question gives them the word", () => { expect(asking("When is it, and what is hardest for you?")).toBe(true); expect(asking("Your notes are ready.")).toBe(false); });
test("what a goal needs to know comes with it, and not with a timer", () => { expect(early("I have a physics exam tomorrow", [])).toContain("GETTING SOMEONE READY"); expect(early("I have a physics exam tomorrow", [])).toContain("file.pdf"); expect(early("set a timer for five minutes", [])).toBe(""); });

test("tasks with a day are in order, and say it in a word", () => {
  const t = (text: string, day?: string) => ({ id: 1, text, done: false, ...(day ? { day } : {}) }), now = new Date(2026, 0, 5);
  expect(byDay([t("c", "2026-01-09"), t("x"), t("a", "2026-01-05"), t("b", "2026-01-05")]).map((x) => x.text)).toEqual(["x", "a", "b", "c"]);
  expect(["2026-01-05", "2026-01-06", "2026-01-09", "2026-01-14", "2026-01-03"].map((d) => dayWord(d, now).text)).toEqual(["Today", "Tomorrow", "Fri", "14 Jan", "3 Jan"]); expect(dayWord("2026-01-03", now).late).toBe(true);
});
test("tables as models write them", () => {
  expect(sheets({ sheets: [{ name: "A", head: ["x", 2], as: ["date"], rows: [["2026-01-05", 3, null], "one"], total: true }] })).toEqual([{ name: "A", head: ["x", "2"], looks: ["date"], rows: [["2026-01-05", 3, ""], ["one"]], total: true }]);
  expect(sheets({ name: "B", rows: [[1]] })[0]!.name).toBe("B"); expect(sheets({ sheets: [{}] })).toEqual([]);
});

let link: ReturnType<typeof demoAssist>, voice: VoiceSession, stage: Stage, asked: Ask[];
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms)), until = async (f: () => boolean) => { for (let i = 0; i < 300 && !f(); i++) await settle(10); expect(f()).toBe(true); };
beforeEach(() => {
  kept.clear(); clearDiary(); save("tasks", []); screens.start([], false); link = demoAssist(); asked = []; const ask = link.ask; link.ask = async (a) => { asked.push(a); return ask(a); };
  const settings = { ...DEFAULTS, voiceBrain: "claude" };
  stage = { settings, update: (p) => { Object.assign(settings, p); }, reveal() {}, close() {}, expand() {}, current: () => "home", edit() {}, screens: () => screens.all(), specs: () => [] };
  voice = new Session(stage, link as AssistLink);
});
test("the exam, from the first word to the finished plan", async () => {
  link.reply.push("What is in the syllabus, when is it, and what do you find hardest?");
  await voice.handle("I have a physics exam in 2 days help me prepare");
  expect(link.did.filter((d) => /timer|pdf/.test(d))).toEqual([]); expect(voice.view.say).toContain("syllabus"); expect(asked[0]!.model).toBe("sonnet"); expect(asked[0]!.max_tokens).toBeGreaterThan(8000);
  // The answer is short and names no goal, and still goes to the same model with everything that was said before.
  link.reply.push('file.pdf {"name":"Physics notes","in":"Documents","html":"<h1>Waves</h1><p>' + "A wave carries energy. ".repeat(20) + '</p>"}\ntasks.add {"about":"Physics exam","list":[{"text":"Waves","day":"2026-01-05"},{"text":"Optics","day":"2026-01-06"}]}\nYour notes are ready.', "Your notes are ready. Waves come first today.");
  const seen: string[] = []; voice.onView((v) => { for (const a of v.acts) if (a.draft && !seen.includes(a.text)) seen.push(a.text); });
  await voice.handle("waves and optics, on Friday"); expect(asked[1]!.model).toBe("sonnet"); expect(asked[1]!.turns.length).toBeGreaterThan(2);
  expect(link.did).toContain("pdf Documents/Physics notes"); expect(seen).toContain("Writing Physics notes"); expect(voice.view.acts.some((a) => a.draft)).toBe(false);
  expect(load<Todo[]>("tasks", []).map((t) => `${t.day} ${t.of} ${t.text}`)).toEqual(["2026-01-05 Physics exam Waves", "2026-01-06 Physics exam Optics"]);
  // It is made, so the next small thing is small again.
  link.reply.push("Paris."); await voice.handle("what is the capital of France"); expect(asked[asked.length - 1]!.model).toBe("haiku");
});
test("a question keeps the microphone open, even when it should close after an answer", async () => {
  stage.settings.voiceStay = "once"; link.reply.push("When is your exam?"); voice.key("down"); await settle(20); voice.key("up"); link.hear({ t: "ready" }); link.hear({ t: "partial", text: "help me study for my physics exam" });
  await until(() => voice.view.say === "When is your exam?" && voice.view.k === "listening"); expect(voice.view.rest).toBe(false); voice.cancel();
});
test("what is typed is answered in writing: no voice, no microphone", async () => {
  stage.settings.voiceStay = "always"; stage.settings.voiceSpeak = true; const said: string[] = [], say = link.say; link.say = (t, v) => { if (t) said.push(t); say(t, v); }; let opened = 0; const start = link.speechStart; link.speechStart = (...a) => { opened++; return start(...a); };
  link.reply.push("When is your exam?"); await voice.type("help me study for my physics exam"); await settle(400); expect(voice.view.say).toBe("When is your exam?"); expect(voice.view.k).toBe("done"); expect([said, opened]).toEqual([[], 0]);
  link.reply.push("Good luck."); await voice.type("on Friday"); expect(asked[1]!.turns.length).toBeGreaterThan(2); expect([said, opened]).toEqual([[], 0]);
});
test("cleaning up says what goes, and waits for a yes", async () => {
  let p = voice.handle("clean up my mac"); await until(() => voice.view.k === "confirm"); expect(voice.view.ask!.text).toStartWith("Clean up 6.1 GB?"); voice.press("no"); await p; expect(asked).toEqual([]);
  p = voice.handle("free up some space"); await until(() => voice.view.k === "confirm"); voice.press("yes"); await p; expect(voice.view.say).toContain("Freed 5.7 GB");
  await voice.handle("clean up my mac"); expect(voice.view.say).toContain("nothing left");
});
test("this image, with no model", async () => {
  await voice.handle("compress this image"); expect(link.did).toContain("image selected"); expect(voice.view.say).toContain("4.2 MB is now 610 KB");
  await voice.handle("compress this image to 200 kb"); expect(link.did).toContain("image selected 200"); await voice.handle("convert this photo to png"); expect(link.did).toContain("image selected png"); expect(asked).toEqual([]);
});
