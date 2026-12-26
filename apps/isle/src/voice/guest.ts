// Other agents that use Isle as a tool (src-tauri/src/guest.rs is their way in): Claude Code, Codex, Cursor. Each session
// is let in by the person once; after that every call borrows Isle's eyes and hands through the session, where the same
// questions and the same Escape apply as for Isle's own work. Nothing an agent says ever counts as the person's word.
import type { Call } from "./lines";

export interface Visit { id: string; session: string; agent: string; tool: string; args: Record<string, unknown> | null }
export interface Reply { text: string; /** The name of a picture; the native side puts the picture there. */ image?: string; error?: boolean }
/** What one call may do while it has the word (session.ts, `lend`). */
export interface Loan {
  /** The person's answer; `instead`: what they said when it was neither yes nor no. */
  confirm(q: string, yes: string, no: string, open?: boolean): Promise<{ yes: boolean; instead: string }>;
  look(o: { app: string; picture: boolean; all: boolean; at: unknown }): Promise<Reply>;
  act(steps: Call[], picture: boolean, granted: Set<string>): Promise<Reply>;
  errand(task: string): Promise<Reply>;
  show(marks: unknown[]): Promise<Reply>;
  tell(text: string): void;
}
export interface Lender {
  /** Waits until Isle is free, then nobody else has it until `f` is done. `key`: the session, a colon, the call. */
  lend<T>(key: string, by: string, wanted: () => boolean, f: (l: Loan) => Promise<T>): Promise<T>;
  /** Takes it back, if that one has it. */
  takeBack(key: string): void;
}
/** Thrown by `lend` when the person stopped it, or began something of their own. */
export class Stopped extends Error { constructor() { super("The person stopped this. Do not go on with it, or try it another way, unless they tell you to"); } }

const NAMES: [RegExp, string][] = [[/^claude[- ]?code/i, "Claude Code"], [/^codex/i, "Codex"], [/^cursor/i, "Cursor"], [/^open-?code/i, "OpenCode"], [/^gemini/i, "Gemini CLI"], [/visual studio code|^vs ?code/i, "VS Code"], [/^claude/i, "Claude"]];
/** The name an agent gives itself, short and as people know it. */
export const nameOf = (raw: string): string => NAMES.find(([re]) => re.test(raw))?.[1] ?? (raw.replace(/[^\p{L}\p{N} ._-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 28) || "An agent");
const words = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** An answer has to come within a minute, or some agents give up. What takes longer goes on and is asked for by name. */
const SOON = 45_000, KEPT_MS = 15 * 60_000, NO_MS = 60_000;
interface Session { name: string; yes: boolean; no: number; granted: Set<string>; at: number }
interface Task { id: string; call: string; session: string; end: Promise<Reply>; at: number; over: boolean; off: boolean }
export const OFF = "Isle is not open to other agents. The person can turn it on in Isle under Settings, Connections: Let agents use Isle";
const bad = (text: string): Reply => ({ text, error: true });

export class Guests {
  private sessions = new Map<string, Session>(); private tasks = new Map<string, Task>(); private n = 0;
  constructor(private isle: Lender, private open: () => boolean, private soon = SOON) {}

  async call(v: Visit): Promise<Reply> {
    if (v.tool === "bye") { this.leave(v.session); return { text: "" }; }
    if (!this.open()) return bad(OFF);
    const now = Date.now(); for (const [k, t] of this.tasks) if (t.over && now - t.at > KEPT_MS) this.tasks.delete(k);
    const a = v.args ?? {}, s = this.sessions.get(v.session) ?? { name: nameOf(v.agent), yes: false, no: 0, granted: new Set<string>(), at: now }; this.sessions.set(v.session, s);
    if (now - s.at > 10 * 60_000) s.granted.clear(); s.at = now;
    if (v.tool === "isle_wait") {
      const t = this.tasks.get(words(a.task, 20)); if (!t || t.session !== v.session) return bad("There is no such task. It may have ended a while ago");
      if (a.stop === true && !t.over) { this.stop(t); return { text: "Stopped" }; } t.call = ""; return this.soonOr(t);
    }
    const job = this.job(v.tool, a, s); if (typeof job === "string") return bad(job);
    const t: Task = { id: `t${++this.n}`, call: v.id, session: v.session, at: now, over: false, off: false, end: Promise.resolve({ text: "" }) };
    t.end = this.isle.lend(`${v.session}:${t.id}`, s.name, () => !t.off && this.open(), async (l) => ((job.free || (await this.letIn(l, s))) ? job.run(l) : bad(`The person did not allow ${s.name} to use Isle. Do not ask again unless they bring it up`)))
      .catch((e: unknown) => { if (e instanceof Stopped) { s.yes = false; s.granted.clear(); } return bad(e instanceof Error ? e.message : "That did not work"); })
      .then((r) => { t.over = true; t.at = Date.now(); return r; });
    this.tasks.set(t.id, t); return this.soonOr(t);
  }
  /** The agent took the call back. */
  gone(id: string) { for (const t of this.tasks.values()) if (t.call === id && !t.over) this.stop(t); }
  private leave(session: string) { this.sessions.delete(session); for (const [k, t] of this.tasks) if (t.session === session) { if (!t.over) this.stop(t); this.tasks.delete(k); } }
  private stop(t: Task) { t.off = true; this.isle.takeBack(`${t.session}:${t.id}`); }
  private async soonOr(t: Task): Promise<Reply> {
    let timer = 0; const late = new Promise<Reply>((r) => { timer = setTimeout(() => r({ text: `Still at it. Call isle_wait with {"task":"${t.id}"} for the result` }), this.soon) as unknown as number; });
    const r = await Promise.race([t.end, late]); clearTimeout(timer); if (t.over) this.tasks.delete(t.id); else t.call = ""; return r;
  }
  /** Once for each session, by the person, before it sees or touches anything. */
  private async letIn(l: Loan, s: Session): Promise<boolean> {
    if (s.yes) return true; if (Date.now() - s.no < NO_MS) return false;
    s.yes = (await l.confirm(`Let ${s.name} see your screen and work in your apps for this session? What it sees goes to its AI`, "Allow", "Not now")).yes; if (!s.yes) s.no = Date.now(); return s.yes;
  }
  /** What to do, or why not. `free`: needs no leave, because it only puts words in the notch. */
  private job(tool: string, a: Record<string, unknown>, s: Session): { free?: boolean; run(l: Loan): Promise<Reply> } | string {
    const picture = a.picture !== false;
    switch (tool) {
      case "isle_look": return { run: (l) => l.look({ app: words(a.app, 80), picture, all: a.all === true, at: a.at }) };
      case "isle_act": {
        const steps = (Array.isArray(a.steps) ? a.steps : []).slice(0, 20).flatMap((x) => { const { do: t, ...rest } = (x && typeof x === "object" ? x : {}) as Record<string, unknown>; return typeof t === "string" ? [{ t, a: rest }] : []; });
        return steps.length ? { run: (l) => l.act(steps, picture, s.granted) } : 'Give steps, for example [{"do":"click","n":4}]';
      }
      case "isle_do": { const task = typeof a.task === "string" ? a.task.trim().slice(0, 4000) : ""; return task ? { run: (l) => l.errand(task) } : "Say what to do"; }
      case "isle_show": return { run: (l) => l.show(Array.isArray(a.marks) ? a.marks : []) };
      case "isle_ask": {
        const q = words(a.question, 240); if (!q) return "Ask what?";
        return { free: true, run: async (l) => { const yes = words(a.yes, 24) || "Yes", no = words(a.no, 24) || "No", r = await l.confirm(`${s.name}: ${q}`, yes, no, true); return { text: r.instead ? `They answered in their own words: “${r.instead}”` : `They pressed “${r.yes ? yes : no}”` }; } };
      }
      case "isle_tell": { const text = words(a.text, 280); return text ? { free: true, run: async (l) => { l.tell(text); return { text: "Shown" }; } } : "Tell them what?"; }
      default: return `Isle has no tool called ${words(tool, 40)}`;
    }
  }
}
