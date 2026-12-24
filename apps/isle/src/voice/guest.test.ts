// Another agent using Isle: what it may do, what the person is asked, and that nothing it says counts as their word.
import { clearDiary, diary } from "./diary";
import { beforeEach, expect, test } from "bun:test";
import type { AssistLink } from "../platform/assist";
import type { Stage } from "./tools";
import type { VoiceSession } from "./session";
import type { Guests as All, Reply } from "./guest";

const g = globalThis as unknown as Record<string, unknown>, kept = new Map<string, string>();
g.location ??= { search: "" };
const own = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } };
g.localStorage ??= own;
g.window ??= Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener() {} }) });
g.document ??= { documentElement: { dataset: {}, style: { setProperty() {} } }, querySelectorAll: () => [], createElement: () => ({ style: {}, dataset: {}, classList: { add() {}, toggle() {} } }), addEventListener() {} };
g.addEventListener ??= () => {};
g.matchMedia ??= () => ({ matches: false, addEventListener() {} });

const { demoAssist } = await import("../platform/assist");
const { VoiceSession: Session } = await import("./session");
const { Guests, OFF, nameOf } = await import("./guest");
const { toolSetup } = await import("../pages/agents");
const { screens } = await import("../shell/screenstore");
const { DEFAULTS } = await import("../shell/settings");

let link: ReturnType<typeof demoAssist>, voice: VoiceSession, stage: Stage, guests: All, asked: string[], n = 0;
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean) => { for (let i = 0; i < 300 && !f(); i++) await settle(10); expect(f()).toBe(true); };
const call = (tool: string, args: Record<string, unknown> = {}, session = "a", agent = "claude-code") => guests.call({ id: `g:${++n}`, session, agent, tool, args });
/** Answers every question that comes up, and keeps them. */
const say = (...l: ("yes" | "no")[]) => { let i = 0, up = false; voice.onView((v) => { if (v.k !== "confirm" || !v.ask) { up = false; return; } if (up) return; up = true; const a = l[Math.min(i++, l.length - 1)]!; asked.push(v.ask.text); setTimeout(() => voice.press(a), 5); }); };
const did = () => link.did.filter((x) => x !== "see");

beforeEach(() => {
  kept.clear(); screens.start([], false); link = demoAssist(); asked = [];
  const settings = { ...DEFAULTS, voiceBrain: "claude", agentTools: true };
  stage = { settings, update: (p) => { Object.assign(settings, p); }, reveal() {}, close() {}, expand() {}, current: () => "home", edit() {}, screens: () => screens.all(), specs: () => [{ k: "accent", label: "Accent", kind: "color" }] };
  voice = new Session(stage, link as AssistLink); guests = new Guests(voice, () => stage.settings.agentTools, 1500);
});

test("switched off, it does nothing and says where to turn it on", async () => {
  stage.settings.agentTools = false; expect(await call("isle_look")).toEqual({ text: OFF, error: true }); expect(link.did).toEqual([]);
});
test("a session is let in once, by the person, and then sees the screen", async () => {
  say("yes"); const r = await call("isle_look"); expect(asked.length).toBe(1); expect(asked[0]).toContain("Let Claude Code see your screen"); expect(r.text).toContain("#1 button Send"); expect(r.image).toStartWith("p");
  await call("isle_look", { picture: false }); expect(asked.length).toBe(1); await call("isle_look", {}, "b", "codex-mcp-client"); expect(asked[1]).toContain("Let Codex see"); expect(voice.view.k).toBe("idle");
});
test("a no is a no, without asking again and again", async () => {
  say("no"); expect((await call("isle_act", { steps: [{ do: "type", text: "hi" }] })).error).toBe(true); expect((await call("isle_look")).text).toContain("did not allow"); expect(asked.length).toBe(1); expect(link.did).toEqual([]);
});
test("steps run in order and end with a look", async () => {
  say("yes"); await call("isle_look"); link.did.length = 0; const r = await call("isle_act", { steps: [{ do: "fill", n: 2, text: "hello" }, { do: "keys", combo: "cmd+s" }] });
  expect(link.did).toEqual(["act set 2 hello", "keys cmd+s 1", "see"]); expect(r.error).toBe(false); expect(r.text).toContain("fill: ok"); expect(r.text).toContain("<look>");
});
test("sending still needs the person, whatever the agent was allowed", async () => {
  say("yes", "no"); await call("isle_look"); link.did.length = 0; const r = await call("isle_act", { steps: [{ do: "press", n: 1 }, { do: "type", text: "more" }] });
  expect(asked[1]).toContain("Send"); expect(did()).toEqual([]); expect(r.error).toBe(true); expect(r.text).toContain("You said no");
});
test("numbers from somebody else's look do not count", async () => {
  say("yes"); await call("isle_look"); await call("isle_look", {}, "b"); link.did.length = 0; expect((await call("isle_act", { steps: [{ do: "press", n: 2 }] })).text).toStartWith("Look first"); expect(did()).toEqual([]);
});
test("only screen work is lent out: no settings, files, notes or new agents", async () => {
  say("yes"); for (const s of ["set", "clipboard.read", "file.read", "memory.add", "claude.start", "swarm", "nonsense"]) { const r = await call("isle_act", { steps: [{ do: s, key: "voiceAsk", value: "off", path: "~/x", text: "x", folder: "isle" }] }); expect(r.error).toBe(true); }
  expect(did()).toEqual([]);
});
test("a page of its own machine opens at once, another address is asked about", async () => {
  say("yes", "no"); await call("isle_act", { steps: [{ do: "url", url: "http://localhost:3000/login" }] }); expect(did()).toEqual(["url http://localhost:3000/login"]); expect(asked.length).toBe(1);
  await call("isle_act", { steps: [{ do: "url", url: "http://localhost.evil.example/" }] }); expect(asked.length).toBe(2); expect(did().length).toBe(1);
});
test("an errand is done by Isle's own model, apart from the person's conversation", async () => {
  link.reply.push("You asked for the time."); await voice.handle("tell me a story about the sea"); voice.cancel(); say("yes");
  const seen: string[] = [], ask = link.ask; link.ask = async (a) => { seen.push(JSON.stringify(a.turns)); return ask(a); };
  link.reply.push('press {"n":2}', "The page is called Example."); const r = await call("isle_do", { task: "tell me what the page on my screen is called" }); expect(r).toEqual({ text: "The page is called Example.", error: false }); expect(seen.join()).not.toContain("sea");
  voice.cancel(); link.reply.push("The sea."); await voice.handle("and what was the story about again"); expect(seen[seen.length - 1]).toContain("sea"); expect(seen[seen.length - 1]).not.toContain("called Example");
});
test("plain orders in an errand do not count as the person's own words", async () => {
  say("yes", "no"); await call("isle_do", { task: "press send" }); expect(asked[1]).toContain("send"); expect(did()).toEqual([]);
});
test("a question comes back with the button, or with what they said instead", async () => {
  say("no"); expect(await call("isle_ask", { question: "Deploy now?", yes: "Deploy", no: "Later" })).toEqual({ text: "They pressed “Later”" }); expect(asked).toEqual(["Claude Code: Deploy now?"]);
});
test("own words as the answer", async () => {
  const p = call("isle_ask", { question: "Deploy now?" }); await until(() => voice.view.k === "confirm"); voice.key("down"); await settle(30); link.hear({ t: "ready" }); link.hear({ t: "partial", text: "only the staging one please" }); await settle(400); voice.key("up"); link.hear({ t: "final", text: "only the staging one please" });
  expect((await p).text).toBe("They answered in their own words: “only the staging one please”");
});
test("Escape ends it, and the agent has to be let in again", async () => {
  const p = call("isle_look"); await until(() => voice.view.k === "confirm"); voice.press("yes"); await p;
  link.untouched = async () => 0; const q = call("isle_act", { steps: [{ do: "type", text: "hi" }] }); await until(() => voice.view.say.includes("hands")); voice.cancel(); expect((await q).text).toStartWith("The person stopped this"); expect(did()).toEqual([]);
  link.untouched = async () => 1e6; const again = call("isle_look"); await until(() => voice.view.k === "confirm"); voice.press("no"); await again;
});
test("what takes long goes on, and is asked for by name", async () => {
  const p = call("isle_ask", { question: "Deploy now?" }), r = await p; expect(r.text).toContain('isle_wait with {"task":"t1"}'); expect((await call("isle_wait", { task: "t1" }, "b")).error).toBe(true);
  const w = call("isle_wait", { task: "t1" }); await settle(); voice.press("yes"); expect(await w).toEqual({ text: "They pressed “Yes”" });
});
test("when the agent takes it back or leaves, it is over", async () => {
  const p = call("isle_ask", { question: "Deploy now?" }); await until(() => voice.view.k === "confirm"); guests.gone(`g:${n}`); await p; expect(voice.view.k).toBe("idle");
  const q = call("isle_ask", { question: "Deploy now?" }); await until(() => voice.view.k === "confirm"); await call("bye"); await q; expect(voice.view.k).toBe("idle");
});
test("the person goes first: an answer they are reading is not taken away", async () => {
  stage.settings.voiceLinger = 2.4; link.reply.push("Hello."); await voice.handle("say hello to me in one word"); let r: Reply | null = null; void call("isle_tell", { text: "Build done" }).then((x) => { r = x; }); await settle(250); expect(voice.view.say).toBe("Hello."); expect(r).toBeNull();
  await until(() => voice.view.say === "Build done"); expect(voice.view.by).toBe("Claude Code");
});
test("a password manager in front is not shown", async () => {
  say("yes"); link.front = async () => "1Password"; const r = await call("isle_look"); expect(r.error).toBe(true); expect(link.did).toEqual([]);
});
test("names and setups", () => {
  expect([nameOf("claude-code"), nameOf("cursor-vscode"), nameOf(""), nameOf("My <b>Agent</b>!")]).toEqual(["Claude Code", "Cursor", "An agent", "My bAgentb"]);
  expect(toolSetup("/A B/isle", "codex")).toBe('codex mcp add isle -- "/A B/isle" --isle-mcp'); expect(JSON.parse(toolSetup("C:\\Isle\\isle.exe", "json")).mcpServers.isle.command).toBe("C:\\Isle\\isle.exe");
});
test("the person can look back at what an agent did, and it is no part of their own things", async () => {
  const was = g.localStorage; g.localStorage = own; clearDiary(); say("yes"); await call("isle_look"); await call("isle_act", { steps: [{ do: "type", text: "secret words" }] }); await call("isle_tell", { text: "Build done" });
  const l = diary(); expect(l.length).toBe(1); expect(l[0]!.by).toBe("Claude Code"); expect(l[0]!.did[0]).toBe("Looked at Safari"); expect(JSON.stringify(l)).not.toContain("secret"); expect(l[0]!.did.at(-1)).toBe("Told you: Build done");
  clearDiary(); await call("isle_look"); expect(diary().map((e) => e.did.length)).toEqual([1]);
  voice.cancel(); await voice.handle("save this as my morning setup"); expect(voice.view.ok).toBe(false); g.localStorage = was;
});
test("a click by number works after a look without a picture, and still asks before it sends", async () => {
  say("yes", "no"); await call("isle_look", { picture: false }); link.did.length = 0;
  expect((await call("isle_act", { picture: false, steps: [{ do: "click", n: 2 }] })).error).toBe(false); expect(did()).toEqual(["act press 2"]);
  const r = await call("isle_act", { picture: false, steps: [{ do: "click", n: 1 }] }); expect(r.error).toBe(true); expect(asked.length).toBe(2); expect(did()).toEqual(["act press 2"]);
});
