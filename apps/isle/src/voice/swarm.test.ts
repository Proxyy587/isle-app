// Several helpers with a pretend computer and a model that answers each of them by its task.
import { beforeEach, expect, test } from "bun:test";
import type { Ask, AssistLink, BrainEvent } from "../platform/assist";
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
const { Floor, named } = await import("./swarm");
const { screens } = await import("../shell/screenstore");
const { DEFAULTS } = await import("../shell/settings");

let link: ReturnType<typeof demoAssist>, voice: VoiceSession, asks: Ask[], answer: (a: Ask, n: number) => string | Promise<string>;
const settle = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, ms = 6000) => { for (let i = 0; i < ms / 10 && !f(); i++) await settle(10); expect(f()).toBe(true); };
const SPLIT = (tasks: object[], then = "") => `swarm ${JSON.stringify({ tasks, then })}\nThey are on it.`;
const SHOP = { name: "Shop", do: "find the price of the lamp", start: "https://shop.example" }, MAIL = { name: "Mail", do: "write the mail and send it", start: "Mail" };
const mine = (a: Ask) => a.turns[0]!.text.match(/you are the helper "([^"]+)"/)?.[1] ?? "";
/** What a helper has been asked so far, counted. */
const nth = new Map<string, number>();

beforeEach(() => {
  kept.clear(); nth.clear(); screens.start([], false); link = demoAssist(); asks = [];
  const heard: ((e: BrainEvent) => void)[] = [], dead = new Set<string>();
  link.onBrain = (f) => { heard.push(f); }; link.cancel = (id) => { dead.add(id); };
  link.ask = async (a) => { asks.push(a); const n = (nth.get(mine(a)) ?? 0) + 1; nth.set(mine(a), n); const t = await answer(a, n); if (dead.has(a.id)) return; heard.forEach((f) => f({ t: "delta", id: a.id, text: t })); heard.forEach((f) => f({ t: "done", id: a.id })); };
  const settings = { ...DEFAULTS, voiceBrain: "claude", voiceSpeak: false, voiceLinger: 2 };
  const stage = { settings, update: (p: object) => { Object.assign(settings, p); }, reveal() {}, close() {}, expand() {}, current: () => "home", edit() {}, screens: () => screens.all(), specs: () => [] } as unknown as Stage;
  voice = new Session(stage, link as AssistLink);
});

test("two helpers work at the same time, each in its own window, and the results come together", async () => {
  let open = 0, most = 0;
  answer = async (a, n) => { const me = mine(a); if (!me) return SPLIT([SHOP, { ...SHOP, name: "Other", do: "find the other price", start: "https://other.example" }]); open++; most = Math.max(most, open); await settle(60); open--; return n === 1 ? `press {"n":2}` : `${me} has it for 20 euros.`; };
  await voice.handle("compare the lamp in both shops"); await until(() => voice.view.k === "done" && voice.view.helpers.length === 2 && voice.view.helpers.every((h) => h.state === "done"));
  expect(most).toBe(2); expect(voice.view.helpers.map((h) => h.text)).toEqual(["Shop has it for 20 euros.", "Other has it for 20 euros."]);
  expect(new Set(voice.view.helpers.map((h) => h.colour)).size).toBe(2);
  const sat = link.did.filter((d) => /sit/.test(d)); expect(sat.map((d) => d.replace(/^\d+:/, "")).sort()).toEqual(["sit https://other.example 2/2", "sit https://shop.example 1/2"].sort());
  expect(link.did.filter((d) => /leave/.test(d)).length).toBeGreaterThanOrEqual(2);
  const seats = new Set(sat.map((d) => d[0])); expect(seats.size).toBe(2);
});
test("what has to be made of all results is done when the last one is in", async () => {
  answer = (a) => { const me = mine(a), last = a.turns.at(-1)!.text; if (me) return `${me}: 20 euros.`; return /The helpers have finished/.test(last) ? (expect(last).toContain("<outside>"), "note.add {\"text\":\"both 20\"}\nBoth cost 20 euros.") : SPLIT([SHOP, { ...SHOP, name: "Other" }], "note which one is cheaper"); };
  await voice.handle("which of the shops is cheaper"); await until(() => voice.view.say === "Both cost 20 euros."); expect(voice.view.helpers).toEqual([]);
});
test("a question names its helper, the other one goes on, and no means no", async () => {
  answer = (a, n) => { const me = mine(a); if (!me) return SPLIT([MAIL, SHOP]); if (me === "Shop") return n < 4 ? `press {"n":2}` : "It costs 20 euros."; return n === 1 ? `press {"n":1}` : "The mail is written but not sent."; };
  await voice.handle("send the mail and find the price"); await until(() => voice.view.k === "confirm"); expect(voice.view.ask!.text).toBe("Mail: Should I press “Send”?");
  await until(() => voice.view.helpers.find((h) => h.name === "Shop")!.state !== "work" && voice.view.k === "confirm"); expect(link.did.some((d) => /act press 1/.test(d))).toBe(false);
  voice.press("no"); await until(() => voice.view.k === "done"); expect(link.did.some((d) => /act press 1/.test(d))).toBe(false); expect(voice.view.helpers[0]!.text).toContain("not sent");
});
test("yes by voice reaches the helper that asked", async () => {
  answer = (a, n) => (!mine(a) ? SPLIT([MAIL]) : n === 1 ? `press {"n":1}` : "Sent.");
  await voice.handle("send it with a helper"); await until(() => voice.view.k === "confirm" && voice.view.open); link.hear({ t: "partial", text: "yes" }); link.hear({ t: "final", text: "yes" });
  await until(() => link.did.some((d) => /^\d+:act press 1/.test(d))); await until(() => voice.view.k === "done");
});
test("one helper can be stopped, stop ends all of them, and nobody answers for a stopped one", async () => {
  answer = async (a) => { if (!mine(a)) return SPLIT([SHOP, MAIL]); await settle(80); return `press {"n":2}`; };
  await voice.handle("go"); await until(() => voice.view.job && voice.view.helpers.length === 2);
  voice.press(`stop:${voice.view.helpers[0]!.id}`); await until(() => voice.view.helpers[0]!.state === "stopped"); expect(voice.view.helpers[1]!.state).toBe("work"); expect(voice.view.k).toBe("working");
  await until(() => voice.view.open); link.hear({ t: "partial", text: "stop" }); link.hear({ t: "final", text: "stop" }); await until(() => voice.view.k === "idle"); const n = asks.length; await settle(300); expect(asks.length).toBe(n); expect(voice.view.helpers).toEqual([]);
});
test("while helpers work the person can ask something else and tell one of them more", async () => {
  let told = "";
  answer = async (a) => { const me = mine(a), last = a.turns.at(-1)!.text; if (!me) return /find the lamp/.test(last) ? SPLIT([SHOP, MAIL]) : (expect(last).toContain("helpers at work: Shop"), `helper.tell {"name":"shop","text":"only the red one"}`); await settle(60); if (/only the red one/.test(last)) told = me; return told === me ? "The red one costs 20." : `press {"n":2}`; };
  await voice.handle("find the lamp and write"); await until(() => voice.view.job); await voice.handle("the shop one should look only for red");
  await until(() => told === "Shop"); await until(() => voice.view.helpers[0]!.state === "done"); expect(voice.view.helpers[1]!.state).toBe("work"); voice.cancel(); expect(voice.view.k).toBe("idle");
});
test("real keys wait for the person's hands, background presses do not", async () => {
  let still = 0; const seat = link.seat; link.seat = (n) => ({ ...seat(n), untouched: async () => still });
  answer = (a, n) => { const me = mine(a); return !me ? SPLIT([{ name: "Notes", do: "x", start: "" }]) : n === 1 ? `app {"name":"Notes"}` : n === 2 ? `press {"n":2}` : n === 3 ? `type {"text":"hello"}` : "Written."; };
  still = 9; await voice.handle("go"); await until(() => link.did.some((d) => /act press 2/.test(d))); still = 0; const typed = () => link.did.some((d) => /type hello/.test(d));
  if (!typed()) { await until(() => voice.view.helpers[0]!.state === "wait"); await settle(400); expect(typed()).toBe(false); } still = 9; await until(typed); await until(() => voice.view.k === "done");
});
test("at most four, and names stay apart", async () => {
  answer = async (a) => { if (!mine(a)) return SPLIT([1, 2, 3, 4, 5].map(() => SHOP)); await settle(3000); return "x"; };
  await voice.handle("go"); await until(() => voice.view.helpers.length > 0); expect(voice.view.helpers.map((h) => h.name)).toEqual(["Shop", "Shop 2", "Shop 3", "Shop 4"]); voice.cancel();
});
test("the floor goes round in order", async () => {
  const f = new Floor(), order: number[] = [], one = await f.take(); const two = f.take().then((x) => { order.push(2); x(); }), three = f.take().then((x) => { order.push(3); x(); }); order.push(1); one(); await two; await three; expect(order).toEqual([1, 2, 3]);
});
test("a helper is found by what people call it", () => {
  const l = [{ name: "Flights" }, { name: "Hotel Rome" }, { name: "Hotel Paris" }];
  expect(named(l, "flights")?.name).toBe("Flights"); expect(named(l, "the paris one")?.name).toBe("Hotel Paris"); expect(named(l, "hotel")).toBeNull(); expect(named(l, "playing music after flights", true)).toBeNull();
});

test("the windows that helpers opened can be closed by saying so, but only after there were helpers", async () => {
  answer = (a) => (mine(a) ? "Found." : /close both/.test(a.turns.at(-1)!.text) ? "Which ones?" : SPLIT([SHOP]));
  await voice.handle("close both of them"); expect(link.did).not.toContain("tidy");
  await voice.handle("look in the shop"); await until(() => voice.view.k === "done" && voice.view.helpers.length === 1); await voice.handle("Can you close both of them?"); expect(link.did).toContain("tidy"); expect(voice.view.ok).toBe(true);
});
