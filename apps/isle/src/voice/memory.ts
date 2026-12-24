// What Isle was asked to remember: a plain list on this computer, readable and editable in Settings. An entry counts
// everywhere or in one app only, and then it goes to the model only while that app is in front. Nothing gets in here by
// itself, and nothing read off a screen does.
import { load, save } from "../shell/store";
import { norm } from "./names";

export interface Memo { text: string; /** Only in this app. */ app?: string }
const KEY = "voice.memory";
/** It is read with every request, so it has to stay small. */
export const MOST = 40, LONG = 240;

export const memos = (): Memo[] => { const l = load<Memo[]>(KEY, []); return Array.isArray(l) ? l.filter((m) => m && typeof m.text === "string" && m.text.trim()).slice(0, MOST) : []; };
const put = (l: Memo[]) => save(KEY, l.slice(0, MOST));
/** True when it is kept now. The same thing twice is kept once. */
export function keep(text: string, app = ""): boolean {
  const t = text.replace(/\s+/g, " ").trim().slice(0, LONG), a = app.trim().slice(0, 60), l = memos(); if (!t) return false;
  const rest = l.filter((m) => !(norm(m.text) === norm(t) && norm(m.app ?? "") === norm(a))); if (rest.length >= MOST) return false;
  put([...rest, a ? { text: t, app: a } : { text: t }]); return true;
}
export const drop = (at: number) => put(memos().filter((_, i) => i !== at));
/** Takes away what matches; how many that were. Vague words take nothing. */
export function forgetMemo(text: string): string[] {
  const want = norm(text).split(" ").filter((w) => w.length > 2 && !/^(?:the|that|about|and|for|you|remember|forget|like)$/.test(w)); if (!want.length) return [];
  const l = memos(), hit = l.filter((m) => { const has = norm(`${m.text} ${m.app ?? ""}`); return want.every((w) => has.includes(w)); }); if (!hit.length || hit.length > 3) return [];
  put(l.filter((m) => !hit.includes(m))); return hit.map((m) => m.text);
}
/** What counts now, as lines for the model. */
export function known(front: string | null): string {
  const f = norm(front ?? ""), here = memos().filter((m) => !m.app || (f && (f.includes(norm(m.app)) || norm(m.app).includes(f))));
  return here.length ? `what they asked you to remember:\n${here.map((m) => `- ${m.text}${m.app ? ` (in ${m.app})` : ""}`).join("\n")}` : "";
}
