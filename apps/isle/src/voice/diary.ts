// What Isle has done lately, for the person to look back on: what was asked, by whom, the steps, how it ended and what it
// took of the model. A short list on this computer, off with one switch and cleared with one button. What was typed or
// read is not in it, only what each step is called.
import { load, save } from "../shell/store";

export interface Took { model: string; input: number; cached: number; output: number; answers: number }
export interface Entry { at: number; said: string; /** An agent that used Isle, or nobody. */ by?: string; did: string[]; say: string; how: "run" | "ok" | "bad" | "stopped"; ms: number; took?: Took }
const KEY = "voice.diary", MOST = 60, STEPS = 16, JOIN_MS = 10 * 60_000;

export const diary = (): Entry[] => { const l = load<Entry[]>(KEY, []); return Array.isArray(l) ? l.filter((e) => e && typeof e.at === "number" && Array.isArray(e.did)) : []; };
export const clearDiary = () => save(KEY, []);
const cut = (s: string, n: number) => { const t = s.replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

/** Writes it down as it happens. Newest last. */
export class Diary {
  private now: Entry | null = null; private from = 0;
  constructor(private on: () => boolean) {}
  private put() { const e = this.now; if (!e || !this.on()) return; const l = diary(), i = l.findIndex((x) => x.at === e.at); if (i >= 0) l[i] = e; else l.push(e); save(KEY, l.slice(-MOST)); }
  /** A request begins. An agent's calls that follow each other are one visit, not a list of their own. */
  open(said: string, by = "") {
    if (this.now?.how === "run") this.close("stopped"); const last = this.now; this.from = performance.now();
    if (by && last?.by === by && !said && !last.said && Date.now() - last.at < JOIN_MS && diary().some((e) => e.at === last.at)) { last.how = "run"; return; }
    this.now = { at: Math.max(Date.now(), (last?.at ?? 0) + 1), said: cut(said.replace(/^(\s*(?:type|dictate)(?: (?:out|in))?)\b[\s\S]+$/i, "$1 …"), 200), ...(by ? { by } : {}), did: [], say: "", how: "run", ms: 0 };
  }
  step(text: string, ok: boolean) { const e = this.now; if (!e || e.how !== "run") return; const t = `${cut(text, 80)}${ok ? "" : " (did not work)"}`; if (e.did[e.did.length - 1] !== t) e.did = [...e.did, t].slice(-STEPS); }
  /** What an answer took. It may come a moment after the end. */
  took(t: Omit<Took, "answers">) { const e = this.now; if (!e) return; const w = e.took ?? { model: "", input: 0, cached: 0, output: 0, answers: 0 }; e.took = { model: t.model || w.model, input: w.input + t.input, cached: w.cached + t.cached, output: w.output + t.output, answers: w.answers + 1 }; if (e.how !== "run") this.put(); }
  /** Nothing came of it, such as words that were meant for somebody else. */
  drop() { if (this.now?.how === "run") this.now = null; }
  close(how: "ok" | "bad" | "stopped", say = "") {
    const e = this.now; if (!e || e.how !== "run") return; e.how = how; e.say = cut(say, 200); e.ms += Math.round(performance.now() - this.from);
    if (e.said || e.did.length) this.put(); // an agent that only looked in and was refused leaves nothing to tell
  }
}
