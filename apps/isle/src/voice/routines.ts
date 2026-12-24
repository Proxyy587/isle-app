// Routines: things done together, kept under a name ("run my morning setup"). What can be done again step by step is
// kept as steps and needs no model; the rest is kept in the person's own words and done anew each time. Only on this computer.
import { load, save } from "../shell/store";
import type { Call } from "./lines";
import { norm } from "./names";

export interface Routine { name: string; /** The steps, when nobody has to think about them. */ steps?: Call[]; /** What to do, in words. */ words?: string }
/** One request of this conversation that was carried out. `job`: it took looking at the screen. */
export interface Did { said: string; calls: Call[]; job: boolean }
const KEY = "voice.routines";
export const MOST_ROUTINES = 24, LONG_NAME = 32, LONG_WORDS = 600;

export const routines = (): Routine[] => { const l = load<Routine[]>(KEY, []); return Array.isArray(l) ? l.filter((r) => r && typeof r.name === "string" && r.name && (Array.isArray(r.steps) ? r.steps.length : r.words)).slice(0, MOST_ROUTINES) : []; };
const put = (l: Routine[]) => save(KEY, l.slice(0, MOST_ROUTINES));
/** The name as it is compared: "my Morning Setup routine" is "morning setup". */
const plain = (s: string) => norm(s).replace(/^(?:(?:my|the|a|an) )+/, "").replace(/ routine$/, "").trim();
export const named = (l: Routine[], said: string) => { const n = plain(said); return n ? l.find((r) => plain(r.name) === n) : undefined; };
/** Keeps it under this name, in place of an older one. False when there is no room or nothing in it. */
export function keepRoutine(r: Routine): boolean {
  const name = r.name.replace(/\s+/g, " ").replace(/^(?:my|the|a|an)\s+/i, "").replace(/\s+routine$/i, "").replace(/[.!?]+$/, "").trim().slice(0, LONG_NAME); if (!plain(name) || (!r.steps?.length && !r.words?.trim())) return false;
  const l = routines(), at = l.findIndex((x) => plain(x.name) === plain(name)), one: Routine = { name: name[0]!.toUpperCase() + name.slice(1), ...(r.steps?.length ? { steps: r.steps.slice(0, 30) } : { words: r.words!.trim().slice(0, LONG_WORDS) }) };
  if (at < 0 && l.length >= MOST_ROUTINES) return false; put(at < 0 ? [...l, one] : l.map((x, i) => (i === at ? one : x))); return true;
}
export const dropRoutine = (name: string) => { const l = routines(), r = named(l, name); if (r) put(l.filter((x) => x !== r)); return r; };

/** These only looked or answered, so doing them again means nothing. */
const IDLE = /^(?:look|done|remember|ask|tasks\.read|note\.read|clipboard\.read|watch|draw|draw\.clear|show|edit|memory\.\w+|routine\.\w+|helper\.\w+)$/;
/** The same each time, whatever is on the screen. */
const SURE = /^(?:app|url|search|play|window|open|island|pack|set|theme|music|stopwatch|swarm|claude\.start|app\.quit|timer\.\w+|alarm\.\w+|volume\.\w+|widget\.\w+|screen\.\w+|task\.add|note\.add|file\.open|wait)$/;
/** Only where nobody had to look first: "press cmd+n" right after "open Notes". */
const BLIND = /^(?:keys|type|scroll|menu|tap)$/;
/** What a request did, as steps that can be done again; null when someone has to look, empty when there was nothing in it. */
export function again(d: Did): Call[] | null {
  const l = d.calls.filter((c) => !IDLE.test(c.t)); return l.every((c) => SURE.test(c.t) || (!d.job && BLIND.test(c.t))) ? l : null;
}
/** All of these requests as one routine. */
export function gather(name: string, l: Did[]): Routine | null {
  const real = l.filter((d) => d.calls.some((c) => !IDLE.test(c.t) && c.t !== "undo")); if (!real.length) return null; const all = real.map(again);
  if (all.every((x): x is Call[] => !!x)) return { name, steps: all.flat() };
  return { name, words: real.map((d) => d.said.replace(/[.!?\s]+$/, "")).join(". Then ") };
}
/** What is in it, for a person. */
const STEP: Record<string, (a: Record<string, unknown>) => string> = {
  app: (a) => `open ${a.name}`, "app.quit": (a) => `quit ${a.name}`, url: (a) => `open ${String(a.url).replace(/^https?:\/\/(?:www\.)?/, "").replace(/\/$/, "").slice(0, 40)}`, search: (a) => `search for ${a.q}`, play: (a) => `play ${a.q}`, window: (a) => `bring up ${a.app}`,
  "volume.set": (a) => `volume ${a.level}%`, "volume.step": (a) => (Number(a.delta) < 0 ? "volume down" : "volume up"), "volume.mute": (a) => (a.muted === false ? "sound on" : "mute"), "timer.start": (a) => (a.seconds ? `${Math.max(1, Math.round(Number(a.seconds) / 60))} min timer` : "start the timer"), "alarm.set": (a) => `alarm ${a.time}`,
  music: (a) => (a.cmd === "next" ? "next song" : a.cmd === "prev" ? "previous song" : `${a.cmd} music`), theme: (a) => `${a.id} theme`, pack: (a) => `${a.id} pack`, open: (a) => `show ${a.page}`, set: (a) => `set ${a.key} to ${a.value}`, keys: (a) => `press ${a.combo}`, type: (a) => `type “${String(a.text).slice(0, 24)}”`, "task.add": (a) => `add the task ${String(a.text).slice(0, 30)}`,
  "claude.start": (a) => `start ${a.agent ?? "claude"} in ${a.folder}`, menu: (a) => `choose ${Array.isArray(a.path) ? a.path[a.path.length - 1] : a.path}`,
};
export function describe(r: Routine): string {
  if (!r.steps?.length) return r.words ?? ""; const l = r.steps.filter((c) => c.t !== "wait").map((c) => STEP[c.t]?.(c.a) ?? c.t.replace(/\./g, " ")), t = l.join(", "); return t ? t[0]!.toUpperCase() + t.slice(1) : "";
}
