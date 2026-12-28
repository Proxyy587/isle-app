// Work on files. What Isle does itself runs one after another, so the computer stays quick. What Flick does is over there:
// here it only says so, until a result is saved and comes back. Either way it lands on the shelf, ready to be dragged on.
import { bridge } from "../platform/bridge";
import { nameOf, type Move } from "./moves";

/** `away`: Flick has it. */
export interface Job { id: number; label: string; state: "wait" | "run" | "away" | "done" | "bad"; note: string; paths: string[]; why: string }
let jobs: Job[] = [], last = 0, line: Promise<unknown> = Promise.resolve(), made: (paths: string[], away: boolean) => void = () => {}, missing: (m: Send) => void = () => {};
const subs = new Set<() => void>(), dropped = new Map<Job, () => void>(), rounds = new Map<number, Job>(), tell = () => subs.forEach((f) => f());
export const onJobs = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const allJobs = (): readonly Job[] => jobs;
/** Where finished files go besides the disk (the shelf). */
export const onMade = (f: (paths: string[], away: boolean) => void) => { made = f; };
const add = (label: string, state: Job["state"]): Job => { const j: Job = { id: ++last, label, state, note: "", paths: [], why: "" }; jobs = [j, ...jobs.filter((x) => x.state !== "bad")]; tell(); return j; };
const end = (j: Job) => { jobs = jobs.filter((x) => x !== j); tell(); };
export function dropJob(id: number) { const j = jobs.find((x) => x.id === id); if (!j) return; dropped.get(j)?.(); for (const [r, x] of rounds) if (x === j) { rounds.delete(r); bridge.shelf.flickStop(r); } end(j); }

/** In Isle. Resolves with the job as it ended. */
export function make(m: Move, paths: string[]): Promise<Job> {
  const j = add(m.busy, "wait"); let gone = false;
  // Closing it also lets go of a file the system is still holding back, so the next job can begin.
  const halt = new Promise<never>((_, no) => dropped.set(j, () => { gone = true; no(new Error("Stopped")); })); halt.catch(() => {});
  const work = async () => {
    if (gone) throw new Error("Stopped"); j.state = "run"; tell(); const slow = setTimeout(() => { j.note = "If your computer asks, press Allow"; tell(); }, 4000);
    try { return await Promise.race([bridge.shelf.make(m.id, paths), halt]); } finally { clearTimeout(slow); j.note = ""; }
  };
  const run = line.then(work).then((l) => { j.state = "done"; j.paths = l; end(j); made(l, false); }, (e: Error) => { j.state = "bad"; j.why = gone ? "Stopped" : plain(e); tell(); }).finally(() => dropped.delete(j));
  line = run; return run.then(() => j);
}
const plain = (e: unknown) => ((e as Error)?.message || String(e) || "That did not work").replace(/\s*\.$/, "").slice(0, 220);

// ---- Flick
export interface Send { action: string; paths: string[]; label: string }
/** Called when Flick is not on this computer, with what was wanted (the page that helps to get it). */
export const onMissing = (f: (s: Send) => void) => { missing = f; };
export type Sent = "sent" | "missing" | "bad";
export async function send(s: Send): Promise<{ how: Sent; why: string }> {
  let r: number | null; try { r = await bridge.shelf.flickSend(s.action, s.paths); } catch (e) { const j = add(s.label, "bad"); j.why = plain(e); tell(); return { how: "bad", why: j.why }; }
  if (r === null) { missing(s); return { how: "missing", why: "" }; }
  const n = s.paths.length, j = add(`In Flick: ${n === 1 ? nameOf(s.paths[0]!) : `${n} files`}`, "away"); j.note = "Save it next to the original there, and it lands here"; rounds.set(r, j); tell(); return { how: "sent", why: "" };
}
export function startFlick() {
  bridge.shelf.onFlick(({ id, paths, over }) => { const j = rounds.get(id); if (paths.length) { if (j) { j.state = "done"; end(j); } made(paths, true); } if (over) { rounds.delete(id); if (j && j.state === "away") end(j); } });
}
export const doMove = (m: Move, paths: string[]) => { if (m.flick) void send({ action: m.flick, paths, label: m.label }); else void make(m, paths); };
