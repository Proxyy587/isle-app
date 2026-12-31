// Acting while the person still speaks. A request is cut into the things it asks for; the ones that are clear are done as
// soon as they have been said, and a model only ever gets what is left. Pure functions: session.ts does the acting.
// Early is only what does no harm when it was not meant and is easy to put right. Everything else waits for the end.
import { instant, MORE, SEEK, siteOf, type Known } from "./instant";
import type { Call } from "./lines";
import { SITES, norm } from "./names";
import { FILLERS } from "./spoken";

/** Words that begin something new to do. */
const DO = "(?:open|launch|start|go|switch|bring|take|pull|head|visit|search|find|look|google|play|pause|resume|stop|skip|mute|unmute|turn|set|make|scroll|click|press|tap|hit|select|copy|paste|save|close|quit|add|remove|delete|create|write|type|send|reply|message|text|email|call|tell|show|read|summari[sz]e|explain|translate|book|buy|order|pick|choose|download|upload|sign|log|fill|post|share|give|check|watch|like|comment|follow|subscribe|move|put|rename|refresh|reload|zoom|undo|remind|draft|compare|use|run|ask|get|hide|draw|point|highlight|wait|let|see|try|change|clear|cancel|reset|new tab|new window|next (?:tab|song|track)|previous (?:tab|song|track)|volume)";
const DOES = new RegExp(`^(?:(?:please|can you|could you|just|i want you to|i want to|let s|let's)\\s+)*${DO}\\b`, "i");
const JOIN = /[,.;!?]+\s+(?:(?:and|then|also|after that)\b[\s,]*)*|\s+(?:and|then)\b[\s,]*(?:(?:then|also|now|after that)\b[\s,]*)*/gi;
/** Anything that takes something back or makes it depend on something: nothing is done early then. */
export const GUARD = /\b(?:don['’]?t|do not|not|never|no|nope|wait|hold on|actually|sorry|scratch|instead|unless|if|when|after|before|until|rather|i mean|i meant|stop|cancel)\b/i;
/** They put themselves right: what counts is what follows. */
const OOPS = /^(?:(?:no|nope|oh|wait|sorry|actually|i mean|hold on|oops|rather)\b[\s,.!…-]*)+/i;
const LEAD = /^[\s,.;!?…-]*(?:(?:and|then|also|after that)\b[\s,]*)*/i;
const COURTESY = /^(?:please|for me|right now|now|thanks|thank you|okay|ok|and|then|also|isle|[\s,.!?…])*$/i;

export interface Piece { text: string; /** Where the next one begins. */ end: number; /** What shows that it is over: the next thing to do, only an "and", or nothing yet. */ shut: "next" | "and" | "" }
/** The things a request asks for, in order. "Salt and pepper" stays together, because pepper is nothing to do. */
export function cut(text: string): Piece[] {
  const out: Piece[] = []; let from = 0; const add = (to: number, end: number, shut: Piece["shut"]) => { const t = text.slice(from, to).trim(); if (t.split(/\s+/).some((w) => bare(w) && !FILLERS.has(bare(w)))) out.push({ text: t, end, shut }); from = end; };
  for (const m of text.matchAll(JOIN)) {
    const end = m.index + m[0].length, rest = text.slice(end); if (m.index < from) continue;
    if (!/[\p{L}\p{N}]/u.test(rest)) { if (/[a-z]/i.test(m[0])) add(m.index, text.length, "and"); break; }
    if (DOES.test(rest) || /^[.!?]/.test(m[0])) add(m.index, end, "next");
  }
  if (from < text.length) add(text.length, text.length, ""); return out;
}

/** One thing that was done before the request was over. */
export interface Early { text: string; call: Call }
const same = (a: Call, b: Call) => a.t === b.t && JSON.stringify(a.a).toLowerCase() === JSON.stringify(b.a).toLowerCase();
const bare = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** `text` from behind `words`, or null when it does not begin with them. */
function past(text: string, words: string): string | null {
  const want = words.split(/\s+/).map(bare).filter((w) => w && !FILLERS.has(w)); let n = 0;
  for (const m of text.matchAll(/\S+/g)) { if (n >= want.length) return text.slice(m.index - 1); const w = bare(m[0]); if (!w || FILLERS.has(w)) continue; if (w !== want[n++]) return null; if (n === want.length) return text.slice(m.index + m[0].replace(/[,.;!?…]+$/, "").length); }
  return n >= want.length ? "" : null;
}
/** What is left of a request once the things already done are taken out. `kept`: how many of those really were asked for;
 *  the recogniser writes some words anew, and people change their mind in the middle of a name. */
export function left(text: string, done: Early[], k: Known): { rest: string; kept: number } {
  let t = text.replace(LEAD, ""), kept = 0, prev: Call | null = null;
  for (const d of done) {
    const r = past(t, d.text);
    if (r !== null && (!r.trim() || /^\s*[,.;!?…]/.test(r) || /^\s*(?:and|then|also)\b/i.test(r) || COURTESY.test(r) || DOES.test(r.trim()))) t = r;
    else { const p = cut(t)[0], c = p ? instant(p.text, { ...k, prev }) : null; if (!p || c?.length !== 1 || !same(c[0]!, d.call)) break; t = t.slice(p.end); }
    t = t.replace(LEAD, ""); prev = d.call; kept++;
  }
  if (done.length && OOPS.test(t)) t = t.replace(OOPS, "");
  return { rest: COURTESY.test(t) ? "" : t, kept };
}

/** After a pause as well as at an "and": opening something, and what can be set again. Doing these twice changes nothing. */
const CALM = new Set(["app", "url", "open", "volume.set", "volume.mute"]);
/** Only when it is clear that nothing more belongs to it. */
const ONCE = new Set(["scroll", "volume.step", "search"]);
/** Isle's own things, easy to put right: as soon as the next thing has begun, so nothing more can belong to them. */
const OWN = new Set(["timer.start", "timer.pause", "timer.add", "stopwatch", "theme", "set", "pack", "music", "file.open", "volume.step", "ask", "answer"]);
const LOOKS = new Set(["dark", "light", "bright", "brighter", "dimmer", "desktop", "windows", "win.left", "win.right", "win.top", "win.bottom", "win.max", "win.full", "win.center", "settings"]);
/** Keys that only look around. */
const KEYS = new Set(["cmd+t", "ctrl+tab", "ctrl+shift+tab", "cmd+=", "cmd+-", "cmd+shift+t"]);
/** Silence after which the last thing said counts as finished, and longer where a name often goes on ("Google" Docs). */
export const CLEAR_MS = 280, GROWS_MS = 620, SITE_MS = 420;
function wait(text: string, c: Call, k: Known): number {
  const n = norm(text), names = [...Object.keys(SITES), ...k.apps.map(norm)];
  if (names.some((x) => { const i = x.lastIndexOf(" "); return i > 0 && n.endsWith(` ${x.slice(0, i)}`); }) || names.some((x) => { const first = n.split(" ").pop()!; return x !== first && x.startsWith(first) && first.length > 2; })) return GROWS_MS;
  return siteOf(c) ? SITE_MS : CLEAR_MS;
}
/** The next thing that can be done while the person goes on, or null. `wait`: how long it has to have been quiet. `held`: a
 *  key is being held down, which would mix with the keys Isle presses. */
export function soon(rest: string, k: Known, held: boolean): { text: string; call: Call; wait: number } | null {
  if (!rest || GUARD.test(rest) || /^\W*mute\W*$/i.test(rest)) return null; const [a, b] = cut(rest); if (!a) return null; // "mute" may still become "mute yourself"
  const all = instant(a.text, k), c = all?.length === 1 ? all[0]! : null; if (!c) return null;
  const calm = CALM.has(c.t) || (c.t === "music" && c.a.cmd === "pause"), once = ONCE.has(c.t) || (c.t === "keys" && !held && KEYS.has(String(c.a.combo)));
  // The voice's own switches wait: they could end the very sentence that is being said.
  const own = (OWN.has(c.t) && !/^voice/.test(String(c.a.key ?? ""))) || (c.t === "computer" && LOOKS.has(String(c.a.do)));
  if (own && !calm && !once) return b && a.shut === "next" ? { text: a.text, call: c, wait: 0 } : null;
  if (!calm && !once) return null;
  // "Open YouTube and search for": that is one page, not two.
  if (siteOf(c) && a.shut && (!b || SEEK.test(b.text) || !/\s/.test(b.text))) return null;
  if (b) return c.t === "search" && !MORE.test(`and ${b.text}`) ? null : { text: a.text, call: c, wait: 0 };
  if (a.shut) return c.t === "search" ? null : { text: a.text, call: c, wait: 0 };
  return calm ? { text: a.text, call: c, wait: wait(a.text, c, k) } : null;
}

/** Those that take the words behind them along, so a cut could be in the wrong place. */
const TAKES = /^(?:type|ask|routine\..+|task\.add|note\.add|screen\.add)$/;
/** At the end: the clear things a request begins with, and the rest for a model. */
export function lead(text: string, k: Known): { first: Early[]; rest: string } {
  const first: Early[] = []; let t = text, prev = k.prev ?? null; if (GUARD.test(text)) return { first, rest: text };
  for (;;) {
    const p = cut(t), a = p[0]; if (p.length < 2) break; const c = instant(a!.text, { ...k, prev }); if (c?.length !== 1 || TAKES.test(c[0]!.t)) break;
    if (/^(?:search|play)$/.test(c[0]!.t) && !MORE.test(`and ${p[1]!.text}`)) break;
    first.push({ text: a!.text, call: c[0]! }); prev = c[0]!; t = t.slice(a!.end);
  }
  return { first, rest: t };
}
