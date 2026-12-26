// Several helpers at once. Each has its own conversation with the model, its own window and its own pointer; they think at
// the same time and press things in the background. Only real keys and the real mouse are shared, so for those they take
// turns, and the person always goes first. The session shows them, asks their questions one by one and gets the results.
import { isoDay, type AssistLink, type BrainEvent, type SeatLink, type Turn } from "../platform/assist";
import type { HandLook } from "../platform/hand";
import { LineReader, type Line } from "./lines";
import { address, norm, type Spec } from "./names";
import { helperSystem, helps, tips } from "./prompt";
import { LABEL, LASTING, area, beside, byEye, Lift, Looks, outside, say, shorten, slim, step, tooLong, type Part } from "./steps";
import { TOOLS, looked, type Done, type Env, type Stage, type Task } from "./tools";

export const MAX = 4;
/** Told apart from each other at a glance, also by people who see few colours, and readable with white on them. */
export const COLOURS = ["#2F7BF2", "#D9480F", "#0F8A5F", "#9A4FE0"];
export type HelperState = "work" | "ask" | "wait" | "done" | "bad" | "stopped";
export interface HelperView { id: number; name: string; colour: string; state: HelperState; text: string }
type Pick = { id: string; name: string; model: string; sees: boolean };
export interface Host {
  link: AssistLink; stage: Stage; apps: string[]; specs: Spec[];
  /** Begin with the quick model; the strong one takes over when a helper gets stuck. */
  quick: boolean;
  pick(quick: boolean): Promise<Pick | null>;
  /** The person's own choice of pointer; the colour is the helper's. Null: no pointers. */
  look: HandLook | null;
  ask(h: Helper, r: { q: string; yes?: string; no?: string }): Promise<{ yes: boolean; instead: string }>;
  changed(): void;
  done(): void;
}
/** A helper that has gone round in circles this long is stuck; one that took this many steps has lost its way. */
const STILL = 7, STEPS = 70;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The keyboard, the mouse and the place in front: one at a time, in the order they asked. */
export class Floor {
  private last: Promise<void> = Promise.resolve();
  async take(): Promise<() => void> { const before = this.last; let free!: () => void; this.last = new Promise((r) => { free = r; }); await before; return free; }
}

/** A helper by the name somebody gave it. `sure`: nearly the whole name, for "stop ...". */
export function named<T extends { name: string }>(all: T[], said: string, sure = false): T | null {
  const n = norm(said); if (!n) return null; const hit = all.find((h) => norm(h.name) === n); if (hit) return hit;
  const near = all.filter((h) => norm(h.name).split(" ").some((w) => w.length > 2 && n.split(" ").includes(w))); return near.length === 1 && (!sure || n.split(" ").length <= 3) ? near[0]! : null;
}

export class Helper {
  alive = true; state: HelperState = "work"; text = "Starting"; result = "";
  readonly name: string; readonly colour: string; private link: SeatLink; private raw: SeatLink;
  private notes: string[] = []; private granted = new Set<string>(); private log: string[] = []; private looks = new Looks(); private tainted = false; private window = false;
  private free: (() => void) | null = null; private brainId = ""; private brain: ((e: BrainEvent) => void) | null = null;
  constructor(readonly id: number, private task: Task, readonly place: number, private swarm: Swarm, private host: Host, private eyes: boolean) {
    this.name = task.name; this.colour = COLOURS[place % COLOURS.length]!; this.raw = host.link.seat(id); this.link = this.polite(this.raw);
  }
  get view(): HelperView { return { id: this.id, name: this.name, colour: this.colour, state: this.state, text: this.result || this.text }; }
  private show(state: HelperState, text = this.text) { if (!this.alive || (this.state === state && this.text === text)) return; this.state = state; this.text = text; this.host.changed(); }
  hear(e: BrainEvent) { if (e.id !== this.brainId) return false; this.brain?.(e); return true; }
  tell(text: string) { this.notes.push(text); this.raw.wake(); }
  stop(state: HelperState = "stopped", result = "Stopped") {
    if (!this.alive) return; this.alive = false; this.state = state; this.result = result; this.letGo();
    if (this.brainId) { this.host.link.cancel(this.brainId); this.brainId = ""; } this.brain?.({ t: "error", id: "", text: "" }); this.brain = null;
    this.raw.wake(); this.raw.leave(); this.host.changed();
  }

  // ---- hands
  private letGo() { this.free?.(); this.free = null; }
  /** Before anything that needs the real keys, the real mouse or the front: its turn, and nobody else's hands on them. */
  private async hands() {
    if (!this.free) { const f = await this.swarm.floor.take(); if (!this.alive) { f(); throw new Error("Stopped"); } this.free = f; }
    const was = this.text; for (let quiet = 0; this.alive; ) { const s = await this.raw.untouched().catch(() => 1e6); if (s >= 1.5) break; if (!quiet++) { this.show("wait", "Waits for your hands"); } await pause(300); }
    if (!this.alive) throw new Error("Stopped"); if (this.state === "wait") this.show("work", was);
  }
  /** The link its tools get: what can be done in the background is done there, the rest waits for its turn. */
  private polite(raw: SeatLink): SeatLink {
    const first = async <T>(f: () => Promise<T>) => { await this.hands(); return f(); };
    const sit = async (app: string, url: string) => { const n = await raw.sit(app, url, this.place, this.swarm.places); if (!this.alive) raw.leave(); this.window = true; return n; };
    return { ...raw,
      keys: (c, n) => first(async () => { const esc = /(?:^|\+)\s*esc(?:ape)?\s*$/i.test(c); if (esc) { this.host.link.escape(false); await pause(50); } try { await raw.keys(c, n); } finally { if (esc) setTimeout(() => this.host.link.escape(true), 90); } }),
      type: (t) => first(() => raw.type(t)), scroll: (n) => first(() => raw.scroll(n)), window: (a, t) => first(async () => { const n = await raw.window(a, t); this.window = true; return n; }), focus: () => first(() => raw.focus()),
      watch: (s) => { this.letGo(); return raw.watch(s); },
      openApp: (n) => first(() => sit(n, "")),
      openUrl: (u) => { if (!/^https?:/i.test(u)) return Promise.reject(new Error("Helpers open only web pages and apps")); return first(async () => { await sit("", u); }); },
      point: async (k, x, y, x2, y2, held) => { if (k === "click" && !held) { try { return await raw.point("quiet", x, y, x2, y2); } catch (e) { if (/password/i.test(String(e))) throw e; } } return first(() => raw.point(k, x, y, x2, y2, held)); },
      act: async (n, a, t) => { try { return await raw.act(n, a, t); } catch (e) { if (a !== "set" || !/needs the keys/i.test(String(e))) throw e; return first(() => raw.act(n, "type" as "set", t)); } },
    };
  }

  // ---- the work
  async run() {
    const { host } = this; try { await this.go(); } catch (e) { if (this.alive) this.stop("bad", say(e, "Something went wrong")); }
    this.letGo(); host.changed();
  }
  private async go() {
    const { host, link, task } = this, sys = helperSystem(host.stage.settings.voiceHands === "app"); const lift = new Lift(host.quick); let p = await host.pick(lift.quick); if (!p) throw new Error("No AI model is ready");
    if (host.look) this.raw.hand({ ...host.look, fill: this.colour, name: this.name });
    const others = this.swarm.helpers.filter((h) => h !== this).map((h) => h.name).join(", "), env: Env = { stage: host.stage, link, apps: host.apps, said: task.do };
    const tip = tips(task.do, task.start, ["teach", "connections"]), ask = `<now>\ntime: ${new Date().toString().slice(0, 21)}\nyou are the helper "${this.name}"${others ? `; at work next to you: ${others}` : ""}\n</now>\nYour task: ${task.do}${tip ? `\n\n${tip}` : ""}`;
    let turns: Turn[] = [], results: string[] = [], idle = 0, bad = 0, acted = 0, asked = false, was = "", fails = 0, words = "";
    // The place to begin with is known, so the first thing the model gets is a look at it.
    if (task.start) { const web = address(task.start); const d = await this.do(web ? { t: "url", a: { url: web } } : { t: "app", a: { name: task.start } }, env, true); results.push(`${web ? "url" : "app"}: ${d.ok ? "ok" : "failed"}, ${d.text}`); this.letGo(); if (!this.alive) return; if (this.window) await pause(web ? 900 : 300); }
    const first = await this.look(results, undefined, 0); if (!this.alive) return; turns.push({ role: "user", ...(first.image ? { image: first.image } : {}), text: `${ask}\n${first.text}` }); results = [];
    for (let step = 0; this.alive && step < STEPS; step++) {
      const cmds: string[] = []; let more = false, see = false, refused = false, part: Part, chain: Promise<void> = Promise.resolve(); words = ""; results = [];
      const line = (l: Line) => {
        if (l.k === "say") { words += (words ? "\n" : "") + l.text; return; } if (l.k === "bad") { results.push(`${l.name}: could not be read, write it on one line`); more = true; return; }
        chain = chain.then(async () => {
          if (!this.alive || refused) return; const c = l.call, tool = TOOLS[c.t]!;
          if (this.notes.length) { results.push("the person said something just now, so nothing more of this was done: go by what they said"); refused = see = more = true; return; }
          if (c.t === "look") { see = more = refused = true; part = area(c.a.at); if (c.a.picture === true) this.looks.want = true; cmds.push(part ? `look ${part.join()}` : "look"); return; }
          if (byEye(c)) this.looks.want = true; const d = await this.do(c, env); if (d.outside) this.tainted = true;
          const w = `${c.t}${tool.acts || tool.deep ? ` ${JSON.stringify(c.a).slice(0, 160)}` : ""}`; cmds.push(w); this.log.push(`${d.text}${d.ok ? "" : " (failed)"}`);
          results.push(`${c.t}: ${d.ok ? "ok" : "failed"}, ${d.text}${d.data ? `\n${d.outside ? outside(d.data) : d.data}` : ""}`); if (d.data || !d.ok) more = true;
          if (tool.acts || /^(?:app|url|search|window)$/.test(c.t)) { acted++; see = more = true; if (!d.ok) refused = true; }
          if (d.text === "You said no" || d.text.startsWith("not done:")) refused = more = true;
        });
      };
      if (this.text !== "Thinking" && this.state === "work") this.raw.handSay("");
      let raw: string; try { raw = await this.stream(p, sys, turns, line); fails = 0; } catch (e) {
        await chain; this.letGo(); if (!this.alive) return; const why = say(e, "The model did not answer"); if (LASTING.test(why) || ++fails > 5) throw new Error(why);
        this.show("work", "Trying again"); await pause(Math.min(20_000, 800 * 2 ** fails)); this.looks.reset(); turns = shorten(ask, turns, this.log); const l = await this.look(results, undefined, idle); turns.push({ role: "user", ...(l.image ? { image: l.image } : {}), text: l.text }); continue;
      }
      await chain; this.letGo(); if (!this.alive) return; turns.push({ role: "assistant", text: raw || "(nothing)" });
      if (!more && !this.notes.length) {
        if (words && (asked || acted < 3)) return this.stop("done", words.trim()); if (asked) return this.stop(words ? "done" : "bad", words.trim() || "Ended without a result"); asked = true; see = acted > 0;
        results.push(`Before you stop: is everything of your task done, "${task.do.slice(0, 300)}"? If it is, or if only the person can go on, give the result with its facts in one to three short sentences. If not, carry on with commands`);
      } else if (cmds.some((x) => !x.startsWith("look"))) asked = false;
      bad = results.some((x) => /^[\w.]+: failed/.test(x)) ? bad + 1 : 0; const same = cmds.join("\n");
      const cut = tooLong(turns), other = lift.step(idle >= 2 || bad >= 2 || (!!same && same === was && !/^(?:look|watch|scroll|keys|wait)/.test(same)));
      if (other) { bad = 0; p = (await host.pick(lift.quick)) ?? p; } if (cut || other) this.looks.reset();
      if (same && same === was && !cmds.every((x) => x.startsWith("look") || x.startsWith("watch"))) results.push("These are the same commands as last time. If that did not work before, do something else"); was = same;
      const l = see ? await this.look(results, part, idle) : null; if (!this.alive) return;
      const notes = this.notes.splice(0).map((n) => `The person just said: ${n}\n(It changes or adds to your task.)`); idle = !l || l.changed || cmds.some((x) => x.startsWith("watch")) ? 0 : idle + 1;
      turns.push({ role: "user", ...(l?.image ? { image: l.image } : {}), text: [l ? l.text : `<results>\n${results.join("\n").slice(0, 18_000)}\n</results>`, ...notes].join("\n") });
      if (idle >= STILL) { const a = await this.question({ q: `I am stuck${words ? `: ${words.slice(0, 80)}` : ""}. Keep trying?`, yes: "Keep trying", no: "Stop" }); if (!this.alive) return; if (!a.yes && !a.instead) return this.stop("bad", words.trim() || "Got stuck"); if (a.instead) this.notes.push(a.instead); idle = 0; }
      if (cut || other) turns = shorten(ask, turns, this.log);
    }
    if (this.alive) this.stop("bad", words.trim() || "Took too many steps");
  }
  private async question(r: { q: string; yes?: string; no?: string }) { const was = this.text; this.letGo(); this.show("ask", "Asks you something"); this.raw.handSay("Waiting for your yes"); const a = await this.host.ask(this, r); this.raw.handSay(""); this.show("work", was); return a; }

  private async do(c: { t: string; a: Record<string, unknown> }, env: Env, own = false): Promise<Done> {
    const tool = TOOLS[c.t]!; if (!helps(c.t)) return { ok: false, text: "Not something helpers do" };
    try {
      // The address it was sent to came from the person's request, not from a page.
      const r = own ? null : ((await tool.risk?.(c.a, env, this.tainted)) ?? null), once = (r && typeof r === "object" && r.once) || "", q = r && typeof r === "object" ? r : r ? { q: r } : this.host.stage.settings.voiceAsk && !own ? { q: step(this.raw, c) } : null; if (!this.alive) return { ok: false, text: "Stopped" };
      if (q?.q && !(once && this.granted.has(once))) { const a = await this.question(q as { q: string }); if (!a.yes) return { ok: false, text: a.instead ? `not done: instead of yes they said “${a.instead.slice(0, 400)}”` : "You said no" }; if (once) this.granted.add(once); }
      if (!this.alive) return { ok: false, text: "Stopped" };
      const words = beside(this.raw, c); this.show("work", words || LABEL[c.t] || this.text); this.raw.handSay(words);
      return await tool.run(c.a, env);
    } catch (e) { return { ok: false, text: say(e, "That did not work") }; }
  }
  private async look(results: string[], part: Part, idle: number): Promise<{ text: string; image: string; changed: boolean }> {
    if (!this.window) return { text: `${results.length ? `<results>\n${results.join("\n").slice(0, 12_000)}\n</results>\n` : ""}You have no window yet. If your task needs one, open an app or a web page first.`, image: "", changed: true };
    this.host.link.escape(true); let see: Awaited<ReturnType<AssistLink["see"]>> | null = null, why = "";
    for (let i = 0; i < 3 && !see && this.alive; i++) try { see = await this.raw.see(this.eyes, false, this.eyes && i === 0 ? part : undefined); } catch (e) { why = say(e, "The window could not be read"); await pause(400); }
    this.tainted = true; looked(this.link, see?.elements ?? [], see); looked(this.raw, see?.elements ?? [], see);
    return { ...this.looks.take(see, why, part, results, idle), changed: !!see?.changed };
  }
  private stream(p: Pick, sys: string, turns: Turn[], line: (l: Line) => void): Promise<string> {
    return new Promise((res, rej) => {
      const id = `h${this.id}-${Math.random().toString(36).slice(2, 9)}`, rd = new LineReader((n) => n in TOOLS); let raw = "";
      const stuck = () => setTimeout(() => { this.host.link.cancel(id); end(); rej(new Error("The model took too long")); }, 60_000); let t = stuck();
      const end = () => { clearTimeout(t); if (this.brainId === id) { this.brainId = ""; this.brain = null; } };
      this.brainId = id; this.brain = (e) => { if (e.t === "delta") { clearTimeout(t); t = stuck(); raw += e.text; rd.push(e.text).forEach(line); } else if (e.t === "done") { end(); rd.end().forEach(line); res(raw); } else { end(); rej(new Error(e.text)); } };
      this.host.link.ask({ id, provider: p.id, model: p.model, system: sys, turns: p.id === "claude" ? turns : slim(turns), max_tokens: 3000, what: "job", day: isoDay(), hour: new Date().getHours() }).catch((e) => { end(); rej(e); });
    });
  }
}

export class Swarm {
  readonly floor = new Floor(); helpers: Helper[] = []; then = ""; places = 1; private over = false;
  /** Seats are never used twice, so a late word from a helper that is gone reaches nobody. */
  private static seat = 0;
  constructor(private host: Host) {}
  views() { return this.helpers.map((h) => h.view); }
  brain(e: BrainEvent) { for (const h of this.helpers) if (h.hear(e)) return; }
  /** How many of them could start. */
  add(tasks: Task[], then: string, eyes: boolean): number {
    const room = tasks.slice(0, MAX - this.helpers.filter((h) => h.alive).length); if (!room.length) return 0; this.over = false; if (then) this.then = this.then ? `${this.then}\n${then}` : then;
    const slots = [0, 1, 2, 3].filter((i) => !this.helpers.some((h) => h.alive && h.place === i)); this.places = Math.max(this.places, this.helpers.filter((h) => h.alive).length + room.length);
    const fresh = room.map((t, i) => { let name = t.name; for (let n = 2; this.helpers.some((h) => h.name === name) || room.slice(0, i).some((x) => x.name === name); n++) name = `${t.name} ${n}`; t.name = name; return new Helper(++Swarm.seat, t, slots[i]!, this, this.host, eyes); });
    this.helpers = [...this.helpers, ...fresh]; this.host.changed();
    for (const h of fresh) void h.run().then(() => this.check()); return fresh.length;
  }
  tell(name: string, text: string): Done {
    const live = this.helpers.filter((h) => h.alive), h = named(live, name) ?? (live.length === 1 ? live[0]! : null); if (!h || !text) return { ok: false, text: "No such helper" }; h.tell(text); return { ok: true, text: `Told ${h.name}` };
  }
  stop(id: number) { this.helpers.find((h) => h.id === id)?.stop(); }
  private check() { if (!this.over && this.helpers.length && this.helpers.every((h) => !h.alive)) { this.over = true; this.host.done(); } }
  /** What came of it, for whoever goes on with it. */
  report() { return this.helpers.map((h) => `${h.name} (${h.state === "done" ? "finished" : h.state === "stopped" ? "was stopped" : "did not finish"}): ${h.result}`).join("\n\n"); }
  end() { this.over = true; this.helpers.forEach((h) => h.stop()); }
}
