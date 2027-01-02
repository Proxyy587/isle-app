// Everything Isle can do when asked, in one table: the notch itself, and the computer around it. The instant router and
// the model use the same names, and every call is checked here before it runs, whoever made it. Changes to the notch can
// always be undone; anything that cannot be taken back asks first (`risk`).
import { parseDuration } from "./spoken";
import { kindOf } from "../flick/moves";
import { convert, lookFor, use, type Said as FileSaid } from "../flick/spoken";
import { shelfPicked } from "../pages/shelf";
import { bridge } from "../platform/bridge";
import type { AssistLink, Sheet, Spot } from "../platform/assist";
import { applyPack } from "../pages/packs";
import { clearClipboard, clipItems, lastCopied } from "../pages/clipboard";
import { SCREEN_GLYPHS, type GlyphName } from "../shell/glyphs";
import { PACKS } from "../shell/packs";
import { addItem, addScreen, items, moveItem, moveScreen, patchScreen, removeItem, removeScreen, resizeItem, type Screen } from "../shell/screens";
import { screens } from "../shell/screenstore";
import { normalize, type Settings } from "../shell/settings";
import { load, save } from "../shell/store";
import { entry } from "../widgets/catalog";
import { amount, chosen, cleaner, question, sum } from "../widgets/cleanup/store";
import { addSaid, dropSaid, saySubs, setSubs, subs } from "../widgets/subs/store";
import { curOf, dayText, dayOf as isoDay, everyText, money as priced, readDay, UNITS, type Unit } from "../widgets/subs/model";
import { addPlan, byDay, type Task as Todo } from "../widgets/tasks";
import { runIntent, type Stage as Basic } from "./actions";
import { ruleOf } from "../day/make";
import { money, type Ask } from "../day/money";
import { addReminder, addRule, exchange, rules, sayDay, setCalm, setRules, weatherIn } from "../day/store";
import { sayWhen } from "../day/when";
import { timerControl } from "../pages/timer";
import { slideOn } from "./slide";
import { chess, playOn, wordle, type Said } from "./games";
import { forgetMemo, keep, memos, MOST } from "./memory";
import { describe, dropRoutine, gather, keepRoutine, named as routineNamed, routines, type Did } from "./routines";
import type { InkKind } from "../hand/ink";
import type { Call } from "./lines";
import { SITES, SIZE_WORDS, address, findScreenNamed, findSpec, findWidget, norm, num, settingValue, stepSize, str, type Spec } from "./names";
import { topic, topics } from "./prompt";
import { carries, linkNamed, linked, plain, reads, refreshLinks, said as spoken, summary, toolNamed } from "./links";
import { validateIntent } from "./router";

export interface Stage extends Basic {
  /** The screen in front (or the last one that was). */
  current(): string;
  edit(id?: string): void;
  screens(): Screen[];
  specs(): Spec[];
}
/** What one helper is to do. `start`: the app or the page it begins with. */
export interface Task { name: string; do: string; start: string }
export interface Env {
  stage: Stage; link: AssistLink; apps: string[];
  /** The person's own words for this request, to tell what they asked for from what a page suggests. */
  said?: string;
  /** A job is on: whether Isle may go on by itself (it waits while the person uses the computer), and a word on how it goes. */
  /** Helpers that work side by side, where the system can do that. */
  swarm?: { start(tasks: Task[], then: string): Promise<Done>; tell(name: string, text: string): Done; stop(name: string): Done };
  /** What was asked and done in this conversation, oldest first, to be kept as a routine. */
  trail?: Did[];
  job?: { fast: boolean; mine(): Promise<boolean>; note(text: string): void };
}
/** A question before something that cannot be taken back. With `once`, one yes counts for the rest of the job. */
export type Risk = string | { q: string; /** Yes to one is yes to all of these in a job. */ once?: string; /** What the button says. */ yes?: string; no?: string } | null;
export interface Done {
  ok: boolean;
  /** Short, for the list of what was done. */
  text: string;
  /** Something the person asked to know. */
  say?: string;
  /** For the model only. Text from other apps is marked as such when it is passed on. */
  data?: string;
  outside?: boolean;
  /** A screen that changed: worth showing. */
  show?: string;
}
interface Tool {
  args: string; about: string;
  /** Changes the notch, so a snapshot is kept for undo. */
  edits?: boolean;
  /** Only makes sense with a thinking model behind it. */
  deep?: boolean;
  /** Acts in the app in front, so the next thing the model needs is a look at what became of it. */
  acts?: boolean;
  /** A shortcut that opens a finished draft. Not offered when Isle should write in the app itself. */
  draft?: boolean;
  /** Only for what was understood without a model; no model is told of it. */
  own?: boolean;
  /** A question to put to the person first, or null. */
  risk?(a: Args, env: Env, tainted: boolean): Risk | Promise<Risk>;
  run(a: Args, env: Env): Done | Promise<Done>;
}
type Args = Record<string, unknown>;

const ok = (text: string, more: Partial<Done> = {}): Done => ({ ok: true, text, ...more });
const no = (text: string): Done => ({ ok: false, text });
const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
const short = (s: string, n = 44) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const fail = (e: unknown, or: string) => no(short(String(e instanceof Error ? e.message : e) || or, 140));

/** Buttons that send, pay, delete or agree. Pressing one always asks. */
const FINAL = /\b(?:send|reply all|delete|remove|erase|trash|discard|pay|buy|purchase|order|check ?out|subscribe|unsubscribe|donate|transfer|submit|post|publish|tweet|share|confirm|accept|agree|allow|approve|authori[sz]e|grant|install|sign (?:out|up)|log ?out|deactivate|reset|format|block|report|book|apply|merge|deploy|call)\b/i;
/** What was last seen and typed, for every one who works: Isle itself and each helper look at different windows. */
const minds = new WeakMap<AssistLink, { read: Map<number, string>; at: Map<number, [number, number]>; typed: string; view: [number, number]; /** When the person last put a password in. */ signed: number; /** The numbers that are on the screen now: which element each one is, and where. */ marks: Map<number, { n: number; name: string; at?: [number, number] }>; marked: number }>();
const mind = (l: AssistLink) => { let m = minds.get(l); if (!m) minds.set(l, (m = { read: new Map(), at: new Map(), typed: "", view: [0, 0], signed: 0, marks: new Map(), marked: 0 })); return m; };
/** They asked for it, so Enter in a password field is no surprise. */
const SIGNS_IN = /\b(?:sign|log)(?:ging|ing)? ?(?:me )?(?:back )?in\b|\blog ?in\b|\bunlock\b/i;
export const signed = (l: AssistLink) => { mind(l).signed = Date.now(); };
/** Numbers are on the screen, and still fresh enough to go by. */
export const numbered = (l: AssistLink): boolean => { const m = mind(l); return m.marks.size > 0 && Date.now() - m.marked < 90_000; };
/** The list from the last look, so that `press` knows the name behind a number. */
export const looked = (link: AssistLink, l: { n: number; name: string; at?: [number, number] }[], see?: { width: number; height: number } | null) => { const m = mind(link); m.view = [see?.width ?? 0, see?.height ?? 0]; m.read = new Map(l.map((e) => [e.n, e.name])); m.at = new Map(l.flatMap((e) => (e.at ? [[e.n, e.at] as [number, [number, number]]] : []))); };
/** A place in the last picture, given as pixels or as the number of a thing in the list. */
/** A plain click on an element Isle knows only by name, because that look had no picture: it is pressed instead. */
const byName = (link: AssistLink, a: Args) => !spotOf(link, a) && num(a.n) !== null && !a.with && !/^(?:double|triple|right)$/.test(str(a.kind));
const spotOf = (link: AssistLink, a: Args): [number, number] | null => { const n = num(a.n), at = n === null ? undefined : mind(link).at.get(n); if (at) return at; const x = num(a.x), y = num(a.y); return x === null || y === null ? null : [x, y]; };
/** What Isle is about to touch, for the words beside its cursor. */
export const named = (link: AssistLink, n: unknown) => short(mind(link).read.get(num(n) ?? -1) ?? "", 26);
/** Commands that a yes from earlier in the job does not cover. */
const HARSH = /\b(?:rm|sudo|dd|mkfs|shutdown|reboot|killall|kill|chmod|chown|diskutil|launchctl|defaults)\b|\bgit\s+(?:push|reset|clean)|\b(?:drop|truncate)\s+table|\|\s*(?:ba|z)?sh\b|--force|>\s*\//i;
export const TERMINAL = /terminal|iterm|warp|ghostty|alacritty|kitty|wezterm|hyper|console|powershell|cmd\.exe|konsole/i;
/** Apps and pages where Enter in a text box sends it to somebody. */
const CHATS = /messages|whatsapp|telegram|signal|slack|discord|teams|messenger|instagram|skype|zoom|linkedin|gmail|outlook|\bmail\b|\bx\.com|twitter|\/ x$|reddit|facebook|threads|bluesky/i;
const HELPERS = /\b(?:claude|chatgpt|codex|cursor|gemini|copilot)\b/i;
const MESSAGE = /messag|\brepl(?:y|ies)\b|compos|\bcomment|\bpost\b|\bchat\b|what.s happening/i, LOOKUP = /search|find|filter|address|\burl\b|go to|look ?up/i;
/** Asking before the click that counts, with the button's own word on ours. */
const ready = (name: string): Risk => { const n = short(name.trim(), 50); return { q: `Should I press “${n}”?`, yes: n.length < 15 ? n : "Go ahead", no: "Not yet" }; };
/** What Enter would do where the cursor is: run something, send something, or nothing that matters. */
export function enterRisk(f: Spot | null, typed = "", trusted = false): Risk {
  if (!f) return null;
  if (TERMINAL.test(f.app) && HARSH.test(typed)) return `Run “${short(typed.replace(/\s+/g, " "), 60)}”?`;
  if (TERMINAL.test(f.app)) return { q: `Let Isle press Enter in ${f.app} for this? It runs what is written there`, once: `enter:${f.app}` };
  if (f.secure) return trusted ? null : "Press Enter to sign in?";
  if (LOOKUP.test(f.name)) return null;
  const typing = f.role === "field"; if (HELPERS.test(f.app) || (typing && HELPERS.test(f.title) && !CHATS.test(f.app))) return { q: `Let Isle send prompts in ${short(HELPERS.test(f.app) ? f.app : f.title, 30)} for this?`, once: `enter:${f.app}` };
  return (typing && MESSAGE.test(f.name)) || (CHATS.test(f.app) && f.role !== "button") || (typing && CHATS.test(f.title)) ? `Send it${f.name && f.name.length < 40 ? ` (“${short(f.name, 34)}”)` : ""}?` : null;
}
/** Going somewhere because of something read on the screen could carry what is on it away. Fine where the person said so, or where the address is too plain to hold anything. */
const goes = (u: string, env: Env, tainted: boolean): Risk => {
  if (!tainted) return null; let host = u, rest = ""; try { const x = new URL(u); host = x.hostname.replace(/^www\./, ""); rest = x.pathname + x.search; } catch { return `Open ${short(u, 90)}?`; }
  const known = Object.values(SITES).some((s) => { try { return new URL(s.url).hostname.replace(/^www\./, "") === host; } catch { return false; } }), label = host.split(".").slice(-2)[0]!, asked = label.length > 3 && norm(env.said ?? "").replace(/ /g, "").includes(label);
  return (known || asked) && rest.length < 90 ? null : `Open ${short(u, 90)}?`;
};

/** The plain page behind an address that carries a finished email, post or event, or null when it carries none. */
export function unfilled(u: string): string | null {
  if (/^mailto:/i.test(u)) return "https://mail.google.com/";
  try { const x = new URL(u), q = x.searchParams; if (!["body", "su", "text", "subject", "selftext", "dates"].some((k) => q.has(k)) || !/(?:^|\.)(?:mail\.google|calendar\.google|outlook|x|twitter|threads|bsky|linkedin|reddit|web\.whatsapp|wa)\.(?:com|net|app|me|live\.com)$/.test(x.hostname)) return null; return `${x.origin}/`; } catch { return null; }
}

/** A moment as a model or the instant commands give it. */
const when = (v: unknown): number | null => { const t = typeof v === "number" ? v : new Date(str(v, 40)).getTime(); return Number.isFinite(t) && t > 0 ? t : null; };
const dayAt = (t: number) => new Date(t).toLocaleString("en", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });

// ---- helpers for the notch
const list = () => screens.all();
const set = (next: Screen[], text: string, show: string): Done => (next === list() ? no("That did not change anything") : (screens.set(next), ok(text, { show })));
function sizeOf(v: unknown) { const t = norm(str(v)); return SIZE_WORDS[t] ?? null; }
/** Where a widget is: the named screen, else the one in front, else anywhere. */
function holder(id: string, name: unknown, cur: string): Screen | null {
  if (str(name)) { const s = findScreenNamed(list(), str(name), cur); return s?.items.some((i) => i.w === id) ? s : null; }
  const has = (s: Screen) => s.items.some((i) => i.w === id);
  return list().find((s) => s.id === cur && has(s)) ?? list().find((s) => !s.hidden && has(s)) ?? list().find(has) ?? null;
}
function place(v: unknown, n: number): number | undefined {
  const t = norm(str(v)); if (!t) return undefined;
  if (/^(?:top|first|start|beginning|front|left)$/.test(t)) return 0; if (/^(?:bottom|last|end|right)$/.test(t)) return n;
  const k = num(v); return k === null ? undefined : Math.max(0, Math.round(k) - 1);
}
const icon = (v: unknown, name: string): GlyphName => { const g = str(v) as GlyphName; if (SCREEN_GLYPHS.includes(g)) return g; const n = norm(name), hit = SCREEN_GLYPHS.find((x) => n.includes(x)); return hit ?? (/work|office|desk/.test(n) ? "computer" : /study|read|school/.test(n) ? "book" : /game|fun/.test(n) ? "star" : /dev|code|build/.test(n) ? "code" : "layout"); };
const widgetsOf = (v: unknown): string => (Array.isArray(v) ? v.map(String).join(" ") : str(v, 1000)).replace(/,/g, " ").split(/\s+/).map((x) => { const [w, s] = x.split(":"), e = w ? findWidget(w) : null; return e ? `${e.id}:${sizeOf(s) ?? e.size}` : ""; }).filter(Boolean).join(" ");

// ---- undo
interface Snap { screens: Screen[]; settings: Partial<Settings>; tasks: unknown; note: unknown; subs: unknown }
const snaps: Snap[] = [];
const SKIP = new Set(["pages", "pagesSeen", "version"]);
export function snapshot(st: Stage) {
  snaps.push({ screens: list(), settings: Object.fromEntries(Object.entries(st.settings).filter(([k]) => !SKIP.has(k))) as Partial<Settings>, tasks: load("tasks", []), note: load("note", ""), subs: subs() });
  if (snaps.length > 12) snaps.shift();
}
export const canUndo = () => snaps.length > 0;
function undo(st: Stage): Done {
  const s = snaps.pop(); if (!s) return no("Nothing to undo");
  const cur = st.settings as unknown as Record<string, unknown>, back = Object.fromEntries(Object.entries(s.settings).filter(([k, v]) => cur[k] !== v));
  if (Object.keys(back).length) st.update(back as Partial<Settings>);
  if (JSON.stringify(s.screens) !== JSON.stringify(list())) screens.set(s.screens);
  if (JSON.stringify(s.tasks) !== JSON.stringify(load("tasks", []))) { save("tasks", s.tasks); window.dispatchEvent(new Event("isle:tasks")); }
  if (s.note !== load("note", "")) { save("note", s.note); window.dispatchEvent(new Event("isle:note")); }
  if (JSON.stringify(s.subs) !== JSON.stringify(subs())) setSubs(s.subs as ReturnType<typeof subs>);
  return ok("Put back", { show: st.current() });
}

const INTENTS: Record<string, [string, string]> = {
  "timer.start": ['{"seconds":300}', "start a countdown (no seconds: resume)"], "timer.pause": ["", ""], "timer.reset": ["", ""], "timer.add": ['{"seconds":60}', ""],
  stopwatch: ['{"cmd":"start|stop|reset"}', ""], "alarm.set": ['{"time":"07:30"}', "24-hour"], "alarm.off": ["", ""], music: ['{"cmd":"play|pause|next|prev"}', "the player that is running"],
  "volume.set": ['{"level":0-100}', ""], "volume.step": ['{"delta":-100..100}', ""], "volume.mute": ['{"muted":true}', ""], island: ['{"cmd":"open|close|expand|collapse"}', "the notch itself"],
  "task.add": ['{"text":""}', ""], "note.add": ['{"text":""}', "add a line to the notepad"], theme: ['{"id":"midnight|graphite|dusk|moss|smoke|soft|terminal|pixel|harbour"}', ""], ask: ['{"what":"nowplaying|time|timer"}', ""],
};
const EDITS = new Set(["theme", "task.add", "note.add"]);

/** What became of files, as an answer; "it" is the new one from then on. */
function filesSaid(r: FileSaid): Done { if (r.paths[0]) made = { asked: r.paths[0], path: r.paths[0] }; return r.ok ? ok(r.text, { outside: true, ...(r.paths.length ? { data: r.paths.join("\n") } : {}), ...(r.show ? { show: r.show } : {}) }) : no(r.text); }
export const TOOLS: Record<string, Tool> = {
  ...Object.fromEntries(Object.entries(INTENTS).map(([t, [args, about]]) => [t, {
    args, about, edits: EDITS.has(t),
    async run(a: Args, env: Env) { const i = validateIntent({ ...a, t }); if (!i) return no("Not something I can do"); const o = await runIntent(i, env.stage); return ok(o.text, o.say ? { say: o.text, data: o.text } : {}); },
  } satisfies Tool])),

  // ---- the notch
  open: { args: '{"page":""}', about: "show a screen, any widget, or settings in the notch", run(a, { stage }) {
    const n = str(a.page), s = findScreenNamed(list(), n, "\u0000") ?? null, w = findWidget(n);
    if (/^(?:isle )?settings$/.test(norm(n))) { stage.reveal("settings"); return ok("Settings"); }
    if (n && s && norm(n) !== "") { if (s.hidden) screens.set(patchScreen(list(), s.id, { hidden: false })); stage.reveal(s.id); return ok(s.name); }
    if (w) { stage.reveal(w.id); return ok(w.name); }
    return no(`No screen called ${short(n, 24)}`);
  } },
  "widget.add": { args: '{"widget":"","screen":"","size":"s|m|l|f","at":1}', about: "screen, size and at are optional", edits: true, run(a, { stage }) {
    const w = findWidget(str(a.widget)), s = findScreenNamed(list(), str(a.screen), stage.current());
    if (!w) return no(`No widget called ${short(str(a.widget), 24)}`); if (!s) return no(`No screen called ${short(str(a.screen), 24)}`);
    if (s.items.some((i) => i.w === w.id)) return ok(`${w.name} is already on ${s.name}`, { show: `${s.id}#${w.id}` });
    return set(addItem(list(), s.id, w.id, place(a.at, s.items.length), sizeOf(a.size) ?? w.size), `${w.name} on ${s.name}`, `${s.id}#${w.id}`);
  } },
  "widget.remove": { args: '{"widget":"","screen":""}', about: "", edits: true, run(a, { stage }) {
    const w = findWidget(str(a.widget)); if (!w) return no(`No widget called ${short(str(a.widget), 24)}`);
    const s = holder(w.id, a.screen, stage.current()); return s ? set(removeItem(list(), s.id, w.id), `Removed ${w.name}`, s.id) : no(`${w.name} is not on ${str(a.screen) || "any screen"}`);
  } },
  "widget.move": { args: '{"widget":"","from":"","to":"","at":1}', about: "to another screen, or to a place on the same one (at: 1 is first, or top/bottom)", edits: true, run(a, { stage }) {
    const w = findWidget(str(a.widget)); if (!w) return no(`No widget called ${short(str(a.widget), 24)}`);
    const from = holder(w.id, a.from, stage.current()); if (!from) return no(`${w.name} is not on any screen`);
    const to = str(a.to) ? findScreenNamed(list(), str(a.to), stage.current()) : from; if (!to) return no(`No screen called ${short(str(a.to), 24)}`);
    if (to === from && !str(a.at)) return no("Move it where?");
    return set(moveItem(list(), from.id, w.id, to.id, place(a.at, to.items.length)), to === from ? `Moved ${w.name}` : `${w.name} to ${to.name}`, `${to.id}#${w.id}`);
  } },
  "widget.size": { args: '{"widget":"","size":"s|m|l|f|bigger|smaller","screen":""}', about: "", edits: true, run(a, { stage }) {
    const w = findWidget(str(a.widget)); if (!w) return no(`No widget called ${short(str(a.widget), 24)}`);
    const s = holder(w.id, a.screen, stage.current()); if (!s) return no(`${w.name} is not on any screen`);
    const now = s.items.find((i) => i.w === w.id)!.s, t = norm(str(a.size)), up = /^(?:bigger|larger|up|wider)$/.test(t), dn = /^(?:smaller|down|narrower)$/.test(t);
    const z = up || dn ? stepSize(w.id, now, up) : sizeOf(a.size); if (!z || !w.sizes.includes(z)) return no(`${w.name} has no ${up ? "bigger" : dn ? "smaller" : "such"} size`);
    return z === now ? ok(`${w.name} is already that size`, { show: `${s.id}#${w.id}` }) : set(resizeItem(list(), s.id, w.id, z), `${w.name} resized`, `${s.id}#${w.id}`);
  } },
  "screen.add": { args: '{"name":"","icon":"","widgets":"player:m timer:s"}', about: `icon: ${SCREEN_GLYPHS.join(" ")}`, edits: true, run(a) {
    const name = cap(str(a.name, 18)) || "Screen", r = addScreen(list(), name, icon(a.icon, name)); if (!r.id) return no("Nine screens is the most");
    screens.set(r.list.map((s) => (s.id === r.id ? { ...s, items: items(widgetsOf(a.widgets)) } : s))); return ok(`New screen ${name}`, { show: `${r.id}#*` });
  } },
  "screen.set": { args: '{"screen":"","widgets":"player:m timer:s"}', about: "replace everything on a screen, in reading order", edits: true, run(a, { stage }) {
    const s = findScreenNamed(list(), str(a.screen), stage.current()), w = widgetsOf(a.widgets); if (!s) return no("No such screen"); if (!w) return no("No widgets I know in that list");
    return set(list().map((x) => (x.id === s.id ? { ...x, items: items(w) } : x)), `Arranged ${s.name}`, `${s.id}#*`);
  } },
  "screen.remove": { args: '{"screen":""}', about: "", edits: true, run(a, { stage }) {
    const s = findScreenNamed(list(), str(a.screen), stage.current()); if (!s) return no(`No screen called ${short(str(a.screen), 24)}`);
    const next = removeScreen(list(), s.id); if (next === list()) return no("The last screen has to stay"); screens.set(next); return ok(`Removed ${s.name}`, { show: screens.ids()[0] });
  } },
  "screen.rename": { args: '{"screen":"","name":"","icon":""}', about: "", edits: true, run(a, { stage }) {
    const s = findScreenNamed(list(), str(a.screen), stage.current()), name = cap(str(a.name, 18)); if (!s) return no(`No screen called ${short(str(a.screen), 24)}`); if (!name && !str(a.icon)) return no("What should it be called?");
    return set(patchScreen(list(), s.id, { ...(name ? { name } : {}), ...(str(a.icon) ? { icon: icon(a.icon, name || s.name) } : {}) }), `Renamed to ${name || s.name}`, s.id);
  } },
  "screen.move": { args: '{"screen":"","at":1}', about: "order of the tabs", edits: true, run(a, { stage }) {
    const s = findScreenNamed(list(), str(a.screen), stage.current()), at = place(a.at, list().length); if (!s || at === undefined) return no("Which screen, and where?");
    return set(moveScreen(list(), s.id, at), `Moved ${s.name}`, s.id);
  } },
  "screen.show": { args: '{"screen":"","on":true}', about: "show or hide a tab", edits: true, run(a, { stage }) {
    const s = findScreenNamed(list(), str(a.screen), stage.current()); if (!s) return no("No such screen"); const on = a.on !== false;
    const next = patchScreen(list(), s.id, { hidden: !on }); if (next === list()) return no("Keep at least one tab"); screens.set(next); return ok(`${s.name} ${on ? "shown" : "hidden"}`, { show: on ? s.id : screens.ids()[0] });
  } },
  pack: { args: `{"id":"${PACKS.map((p) => p.name.toLowerCase()).join("|")}"}`, about: "a whole ready-made setup", edits: true, run(a, { stage }) {
    const p = PACKS.find((x) => x.id === norm(str(a.id)) || norm(x.name) === norm(str(a.id))); if (!p) return no("No such pack");
    applyPack({ settings: stage.settings, update: (x: Partial<Settings>) => stage.update(x) } as Parameters<typeof applyPack>[0], p); return ok(`${p.name} pack`, { show: screens.ids()[0] });
  } },
  set: { args: '{"key":"","value":""}', about: "change one of the SETTINGS", edits: true, run(a, { stage }) {
    const s = findSpec(stage.specs(), str(a.key)); if (!s) return no(`No setting called ${short(str(a.key), 24)}`);
    const cur = (stage.settings as unknown as Record<string, unknown>)[s.k], v = settingValue(s, a.value, cur); if (v === null || v === undefined) return no(`${s.label} cannot be ${short(str(a.value), 20) || "that"}`);
    const patch: Record<string, unknown> = { [s.k]: v }; if (s.k === "hoverInMs") patch.hoverOutMs = v;
    const kept = normalize({ ...stage.settings, ...patch }) as unknown as Record<string, unknown>; if (kept[s.k] !== v) return no(`${s.label} cannot be that`);
    stage.update(patch as Partial<Settings>);
    const word = s.kind === "switch" ? (v ? "on" : "off") : s.kind === "choice" ? s.opts!.find(([id]) => id === v)![1].toLowerCase() : s.kind === "color" ? str(a.value) || "auto" : typeof v === "number" && s.max! <= 2 ? `${Math.round(v * 100)}%` : String(Math.round(v as number));
    return ok(`${s.label}: ${word}`);
  } },
  edit: { args: '{"screen":""}', about: "open the drag-and-drop editor", run(a, { stage }) { const s = findScreenNamed(list(), str(a.screen), stage.current()); stage.edit(s?.id); return ok("Editing"); } },
  undo: { args: "", about: "take back the last change to the notch", run: (_a, { stage }) => undo(stage) },
  "tasks.add": { args: '{"about":"Physics exam","list":[{"text":"Waves: notes and 10 problems","day":"2026-01-31"}]}', about: "a plan at once; the same about replaces it", edits: true, run(a) {
    const raw = Array.isArray(a.list) ? a.list : [], plan = raw.map((x) => (typeof x === "string" ? { text: x } : { text: str((x as Args)?.text, 200), day: str((x as Args)?.day, 10) })).filter((x) => x.text); if (!plan.length) return no("Nothing for the list");
    const n = addPlan(str(a.about, 40), plan); return ok(`${n} task${n === 1 ? "" : "s"}${str(a.about) ? ` for ${short(str(a.about, 40), 24)}` : ""}`, { show: "tasks" });
  } },
  // ---- the day
  remind: { args: '{"text":"Call mum","at":"2026-01-31T17:00"}', about: "say it at that time. For \"in\" or \"after\" some time give that instead of at, never work out the clock: \"in\":\"10 seconds\". Without a time it is task.add", edits: true, run(a, { stage }) {
    const t = str(a.text, 200), wait = a.in === undefined ? null : parseDuration(str(a.in, 60)), at = wait ? Date.now() + wait * 1000 : typeof a.at === "number" ? a.at : new Date(str(a.at, 40)).getTime(); if (!t || !Number.isFinite(at)) return no("Remind you of what, and when?"); if (at < Date.now()) return no("That time is over");
    addReminder(cap(t), at); if (at - Date.now() < 90_000) return ok(`In ${Math.round((at - Date.now()) / 1000)} seconds: ${short(cap(t), 40)}`); const w = sayWhen(at, Date.now(), stage.settings.hour12); return ok(`${/^\d/.test(w) ? "At " : cap(w).startsWith("Tomorrow") ? "" : "On "}${/^\d/.test(w) ? w : cap(w)}: ${short(cap(t), 40)}`);
  } },
  "rule.add": { args: '{"say":"when my battery drops to 25%, say it is charger time"}', about: "something to do each time from now on. When: battery at a percentage, charger in or out, headphones or a screen connect or disconnect, every day, weekday or named day at a time. Do: tell me something, open an app or page, play, volume, timer, dark mode, a routine", risk: (a, _e, tainted) => (tainted ? `Keep this rule: “${short(str(a.say, 200), 90)}”?` : null), run(a, { apps }) {
    const r = ruleOf(str(a.say, 300), apps); if (typeof r === "string") return no(r); return addRule(r) ? ok(`From now on: ${short(r.words, 80)}`, { show: "rules" }) : no("That is as many rules as fit. Remove one first");
  } },
  "rule.drop": { args: '{"say":"battery"}', about: "remove a rule that has these words in it", run(a) { const n = norm(str(a.say, 200)), l = rules(), r = n ? l.find((x) => norm(x.words).includes(n)) : null; if (!r) return no("No such rule"); setRules(l.filter((x) => x !== r)); return ok(`Removed: ${short(r.words, 60)}`, { show: "rules" }); } },
  brief: { args: '{"kind":"day|recap"}', about: "day: what is still to come today. recap: how the day went", async run(a, { stage }) { const t = await sayDay(a.kind === "recap" ? "recap" : "day", stage.settings.hour12); return ok(t, { say: t, data: t, outside: true }); } },
  deepwork: { args: '{"minutes":50,"on":true}', about: "a focus block: a timer, and the notch only speaks up for meetings, reminders and an empty battery", run(a) {
    if (a.on === false) { setCalm(0); timerControl.reset(); return ok("Quiet time is over"); } const n = Math.min(480, Math.max(5, Math.round(num(a.minutes) ?? 50))); timerControl.start(n * 60); setCalm(Date.now() + n * 60_000); return ok(`Quiet for ${n} minutes`);
  } },
  money: { args: '{"n":100,"from":"USD","to":"INR"}', about: "money, at today's rate", async run(a) { const q: Ask | null = money(`${num(a.n) ?? 1} ${str(a.from, 24)} in ${str(a.to, 24)}`); if (!q) return no("I have no rate for that currency"); const t = await exchange(q); return t ? ok(t, { say: t, data: t }) : no("Could not get today’s rates"); } },
  "subs.add": { args: '{"name":"Netflix","price":15,"currency":"USD","every":1,"unit":"month","next":"2026-01-31"}', about: "a subscription they pay for; the same name changes it. unit: day, week, month or year. next: when it renews, only if they said so", edits: true, run(a) {
    const name = cap(str(a.name, 60)), price = num(a.price), cur = str(a.currency, 12), code = cur ? curOf(cur) : null, unit = str(a.unit, 8) as Unit, every = num(a.every), t = isoDay(new Date()), day = str(a.next, 24) ? readDay(str(a.next, 24), t) : null;
    if (!name || price === null || price < 0) return no("Which subscription, and what does it cost?"); if (cur && !code) return no("I do not know that currency"); if (str(a.next, 24) && !day) return no("On which day does it renew?");
    const r = addSaid({ name, price, cur: code, day, ...(UNITS.includes(unit) ? { unit } : {}), ...(every && every > 0 ? { every } : {}) }); return r ? ok(`${short(r.s.name, 30)}, ${priced(r.s.price, r.s.cur)} ${everyText(r.s)}, next on ${dayText(r.s.from, t)}`, { show: "subs" }) : no("Could not keep that subscription");
  } },
  "subs.drop": { args: '{"name":"Netflix"}', about: "takes it off Isle's list; it does not cancel it with the company, so say that", edits: true, run(a) { const s = dropSaid(str(a.name, 60)); return s ? ok(`${short(s.name, 30)} is off the list. Cancelling it is still up to you`, { show: "subs" }) : no("No such subscription"); } },
  "subs.read": { args: "", about: "their subscriptions, when each renews, and what they cost a month and a year", async run() { const r = await saySubs(); return r ? ok("Looked at your subscriptions", { say: r.say, data: r.data }) : ok("No subscriptions yet", { say: "There are no subscriptions in Isle yet." }); } },
  "weather.in": { args: '{"place":"Mumbai"}', about: "the weather there now", async run(a, { stage }) { const p = str(a.place, 60); if (!p) return no("Where?"); try { const t = await weatherIn(p, stage.settings.hour12); return t ? ok(t, { say: t, data: t }) : no(`I do not know where ${short(p, 30)} is`); } catch (e) { return fail(e, "Could not get the weather"); } } },
  "event.add": { args: '{"title":"Haircut","start":"2026-01-31T15:00","minutes":60}', about: "put it into their calendar. It asks them first by itself", risk: (a) => { const t = when(a.start); return str(a.title) && t ? { q: `Add “${short(str(a.title, 200), 50)}” ${dayAt(t)} to your calendar?`, yes: "Add it", no: "No" } : null; }, async run(a, { link }) {
    const t = when(a.start), title = cap(str(a.title, 200)), mins = Math.min(1440, Math.max(5, num(a.minutes) ?? 60)); if (!t || !title) return no("When is it, and what is it called?");
    const r = await bridge.calendarAdd({ title, start: t, end: t + mins * 60_000 }); if (r === "ok") return ok(`${short(title, 40)} is in your calendar`); if (r === "no") return no("Isle may not use your calendar. Allow it in System Settings, Privacy, Calendars");
    const f = (x: number) => new Date(x).toISOString().replace(/[-:]|\.\d{3}/g, ""); try { await link.openUrl(`https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${f(t)}/${f(t + mins * 60_000)}`); return ok("Event ready to save"); } catch (e) { return fail(e, "Could not open the calendar"); }
  } },
  "shortcut.run": { args: '{"name":"Morning"}', about: "run one of their macOS Shortcuts", risk: (a, _e, tainted) => (tainted ? `Run your shortcut “${short(str(a.name, 80), 40)}”?` : null), async run(a) {
    const l = await bridge.shortcuts(), n = norm(str(a.name, 80)), hit = l.find((x) => norm(x) === n) ?? l.find((x) => n.length > 3 && norm(x).includes(n)); if (!hit) return no(l.length ? `No shortcut called ${short(str(a.name, 80), 30)}` : "There are no Shortcuts on this computer");
    try { await bridge.runShortcut(hit); return ok(`Started ${short(hit, 40)}`); } catch (e) { return fail(e, "Could not run it"); }
  } },
  "clipboard.list": { args: '{"q":""}', about: "what they copied and when, newest first. q: words in it", deep: true, run(a) { const q = norm(str(a.q, 80)), l = clipItems().filter((c) => c.text && (!q || norm(c.text).includes(q))).sort((x, y) => y.at - x.at).slice(0, 30); return ok("Looked through what you copied", { outside: true, data: l.map((c) => `${new Date(c.at).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" })}: ${short(c.text.replace(/\s+/g, " "), 160)}`).join("\n") || "nothing" }); } },
  "tasks.read": { args: "", about: "", deep: true, run() { const t = load<Todo[]>("tasks", []); return ok("Read your tasks", { data: t.length ? byDay(t).map((x) => `${x.done ? "[x]" : "[ ]"} ${x.at ? `(reminder ${new Date(x.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}) ` : x.day ? `${x.day} ` : ""}${x.of ? `(${x.of}) ` : ""}${x.text}`).join("\n") : "no tasks" }); } },
  "tasks.done": { args: '{"text":"","done":true}', about: "tick a task that contains the text", edits: true, run(a) {
    const l = load<{ id: number; text: string; done: boolean }[]>("tasks", []), n = norm(str(a.text)), t = n ? l.find((x) => norm(x.text) === n) ?? l.find((x) => norm(x.text).includes(n)) : null; if (!t) return no("No such task");
    save("tasks", l.map((x) => (x === t ? { ...x, done: a.done !== false, doneAt: a.done !== false ? Date.now() : undefined } : x))); window.dispatchEvent(new Event("isle:tasks")); return ok(`Done: ${short(t.text, 30)}`);
  } },
  "note.read": { args: "", about: "", deep: true, run() { return ok("Read your notepad", { data: load<string>("note", "").slice(-4000) || "empty" }); } },
  "clipboard.read": { args: "", about: "the text you copied last", deep: true, run() { const t = lastCopied(); return t ? ok("Read the clipboard", { data: t.slice(0, 6000), outside: true }) : no("No text on the clipboard"); } },
  "clipboard.write": { args: '{"text":""}', about: "", run(a) { const t = str(a.text, 20_000); if (!t) return no("Nothing to copy"); bridge.copy(t); return ok("Copied"); } },
  "clipboard.clear": { args: "", about: "", risk: () => "Clear your clipboard history?", run() { clearClipboard(); return ok("Clipboard cleared"); } },

  // ---- files. Always in the person's own folders; a taken name gets a number, so nothing is ever written over.
  "file.pdf": { args: '{"name":"Resume","in":"Downloads","html":"<h1>Priya Rao</h1><p class=quiet>…</p><h2>Experience</h2>…"}', about: "make a PDF. html is the whole document's body on one line; it is laid out well by itself, so use h1, h2, h3, p, ul, table, and small or class=quiet for dates and contact lines, and little style of your own", async run(a, { link }) {
    if (!str(a.html, 400_000)) return no("What should be in it?"); try { const name = str(a.name, 120) || "Document"; return wrote(await link.files.pdf(str(a.in, 300), name, str(a.html, 400_000)), "Made", `${name.replace(/\.pdf$/i, "")}.pdf`); } catch (e) { return fail(e, "Could not make the PDF"); }
  } },
  "file.write": { args: '{"name":"notes.md","in":"Documents","text":""}', about: "a new text file of any kind (md, csv, html, code)", async run(a, { link }) {
    if (typeof a.text !== "string") return no("What should be in it?"); try { return wrote(await link.files.write(str(a.in, 300), str(a.name, 120), a.text.slice(0, 400_000)), "Wrote", str(a.name, 120)); } catch (e) { return fail(e, "Could not write the file"); }
  } },
  "file.sheet": { args: '{"name":"Expenses","in":"Downloads","sheets":[{"name":"January","head":["Date","What","Cost"],"as":["date","","€"],"rows":[["2026-01-05","Rent",900]],"total":true}]}', about: "make a real Excel file. as: how a column looks (date, a currency sign, %, or nothing); total adds up the columns with a currency; a value beginning with = is a formula", async run(a, { link }) {
    const s = sheets(a); if (!s.length) return no("What should be in it?"); try { const name = str(a.name, 120) || s[0]!.name; return wrote(await link.files.sheet(str(a.in, 300), name, s), "Made", `${name.replace(/\.xlsx?$/i, "")}.xlsx`); } catch (e) { return fail(e, "Could not make the sheet"); }
  } },
  "file.image": { args: '{"path":"selected","do":"compress|convert|resize","to":"jpg|png|webp|heic","width":1600,"kb":500}', about: "a smaller or different copy of an image; the first one stays. path: a file, or selected for what they have selected in the file manager, copied or saved last. to, width and kb are optional", async run(a, { link }) {
    const how = { to: norm(str(a.to)).replace("jpeg", "jpg"), width: Math.round(num(a.width) ?? 0), kb: Math.round(num(a.kb) ?? 0) }; if (how.to && !/^(?:jpg|png|webp|heic)$/.test(how.to)) return no("An image can become a jpg, png, webp or heic");
    try { const from = str(a.path, 600) || "selected", picked = /^(?:selected|this)$/.test(from) ? shelfPicked().filter((p) => /^(?:image|photo)$/.test(kindOf(p))) : [], l = picked.length ? (await Promise.all(picked.map((p) => link.files.image(p, how)))).flat() : await link.files.image(from, how), was = l.reduce((n, x) => n + x.was, 0), now = l.reduce((n, x) => n + x.now, 0), one = l[0]!; made = { asked: one.path, path: one.path };
      const text = l.length === 1 ? `${tail(one.path)}: ${size(was)} to ${size(now)}` : `${l.length} images: ${size(was)} to ${size(now)}`; return ok(text, { say: `${l.length === 1 ? "Done" : `${l.length} images done`}: ${size(was)} is now ${size(now)}`, data: l.map((x) => `${x.path} (${size(x.was)} before, ${size(x.now)} now)`).join("\n") }); } catch (e) { return fail(e, "Could not change the image"); }
  } },
  convert: { args: '{"to":"pdf","path":"this"}', about: "turn files into another kind, or to: small, merge, split, zip, unzip, sign, remove background. path: a file, a list, or this for what is on the shelf or selected. Isle does images and zips itself; the rest opens in Flick, their toolbox app or its website, and they save it there", async run(a) {
    const to = str(a.to, 40); if (!to) return no("Into what?"); return filesSaid(await convert(to, a.path ?? "this"));
  } },
  "tool.find": { args: '{"for":"trim a video"}', about: "which tools of Flick, their toolbox app, fit", deep: true, async run(a) { const l = await lookFor(str(a.for, 120)); return ok(`Found ${l.length}`, { data: l.join("\n") || "none" }); } },
  "tool.run": { args: '{"tool":"video-trimmer","files":"this"}', about: "open one of them with files; look it up with tool.find first. They finish it there", deep: true, async run(a) { return filesSaid(await use(str(a.tool, 60), a.files)); } },
  "file.find": { args: '{"name":"resume"}', about: "find files and folders by words in their name", deep: true, async run(a, { link }) { const n = str(a.name, 120); if (!n) return no("Which file?"); const l = await link.files.find(n).catch(() => []); return l.length ? ok(`Found ${l.length}`, { data: l.map(item).join("\n"), outside: true }) : ok("Found nothing", { data: "no file with that in its name" }); } },
  "file.list": { args: '{"in":"Downloads"}', about: "what is in a folder, newest first", deep: true, async run(a, { link }) { try { const l = await link.files.list(str(a.in, 300) || "Downloads"); return ok("Looked in the folder", { data: l.map(item).join("\n") || "empty", outside: true }); } catch (e) { return fail(e, "Could not open the folder"); } } },
  "file.read": { args: '{"path":"~/Documents/a.pdf"}', about: "the text in a file, also of PDF and Word files", deep: true, async run(a, { link }) { try { const t = await link.files.read(str(a.path, 600)); return ok(`Read ${tail(str(a.path, 600))}`, { data: t || "empty", outside: true }); } catch (e) { return fail(e, "Could not read it"); } } },
  "file.move": { args: '{"path":"~/Downloads/a.pdf","to":"Documents/Work","copy":false}', about: "to a folder, or to a new name to rename it", risk: (a, _e, tainted) => (tainted && a.copy !== true ? { q: `Move ${tail(str(a.path, 600))} to ${short(str(a.to, 300), 40)}?`, once: "move" } : null), async run(a, { link }) { try { return wrote(await link.files.move(str(a.path, 600), str(a.to, 600), a.copy === true), a.copy === true ? "Copied to" : "Moved to"); } catch (e) { return fail(e, "Could not move it"); } } },
  "file.trash": { args: '{"path":""}', about: "", risk: (a) => `Put ${tail(str(a.path, 600))} in the Trash?`, async run(a, { link }) { try { return ok(`${short(await link.files.trash(str(a.path, 600)), 30)} is in the Trash`); } catch (e) { return fail(e, "Could not do that"); } } },
  "folder.make": { args: '{"path":"Documents/Trips"}', about: "", async run(a, { link }) { try { return wrote(await link.files.folder(str(a.path, 300)), "Made"); } catch (e) { return fail(e, "Could not make it"); } } },
  "file.open": { args: '{"path":"","show":true}', about: "open a file in its app; show: show it in its folder instead", async run(a, { link }) { try { const p = await link.files.open(made && same(str(a.path, 600), made.asked) ? made.path : str(a.path, 600), a.show === true); return ok(a.show === true ? `Here is ${tail(p)}` : `Opened ${tail(p)}`); } catch (e) { return fail(e, "Could not open it"); } } },

  // ---- room on the disk
  "clean.look": { args: "", about: "how full the disk is, what can safely go, the biggest files and the apps that take the most memory", deep: true, async run() {
    try { const r = await cleaner.scan(); return ok("Looked at the disk", { show: "cleanup", outside: true, data: [`free: ${amount(r.free)} of ${amount(r.total)}`, ...r.groups.map((g) => `can go: ${g.id} (${g.name}) ${amount(g.bytes)}`), ...r.big.map((f) => `big file: ${f.path} ${amount(f.bytes)}`), ...r.busy.map((a) => `memory: ${a.name} ${amount(a.bytes)}, ${Math.round(a.cpu)}% cpu`)].join("\n") }); } catch (e) { return fail(e, "Could not look at the disk"); }
  } },
  "clean.run": { args: '{"ids":["caches","dev","logs","installers"]}', about: "clears what can safely go and asks first; no ids: all of it. Never their own files", async risk(a) { const r = await cleaner.scan().catch(() => null), l = r ? chosen(r, a.ids) : []; return sum(l) ? { q: question(l), yes: "Clean up", no: "Not now" } : null; }, async run(a) {
    try { const r = await cleaner.scan(), l = chosen(r, a.ids); if (!sum(l)) return ok("Nothing to clean", { say: `There is nothing left that can safely go. ${amount(r.free)} is free.`, show: "cleanup" }); const f = await cleaner.run(l.map((g) => g.id)), now = cleaner.get()!; const t = [f.bytes ? `Freed ${amount(f.bytes)}` : "", f.trashed ? `${amount(f.trashed)} of old installers is in the Trash` : ""].filter(Boolean).join(". ") || "Nothing had to go"; return ok(t, { say: `${t}. ${amount(now.free)} is free now.`, show: "cleanup" }); } catch (e) { return fail(e, "Could not clean up"); }
  } },
  "clean.trash": { args: "", about: "empties the Trash for good", risk: () => ({ q: "Empty the Trash? What is in it cannot be brought back", yes: "Empty it", no: "No" }), async run() { try { await cleaner.trash(); return ok("The Trash is empty"); } catch (e) { return fail(e, "Could not empty the Trash"); } } },

  // ---- the computer
  app: { args: '{"name":""}', about: "open an app or bring it forward", async run(a, { link }) { try { return ok(`Opened ${await link.openApp(str(a.name, 80))}`); } catch (e) { return fail(e, "Could not open it"); } } },
  "app.quit": { args: '{"name":""}', about: "", risk: (a) => `Quit ${short(str(a.name, 60), 30)}?`, async run(a, { link }) { try { return ok(`Quit ${await link.quitApp(str(a.name, 80))}`); } catch (e) { return fail(e, "Could not quit it"); } } },
  url: { args: '{"url":"https://…"}', about: "open a web page. Only its address: text to send is never part of it", risk: (a, e, tainted) => goes(address(str(a.url, 2000)) ?? str(a.url, 2000), e, tainted), async run(a, { link, stage }) {
    const full = address(str(a.url, 2000)) ?? str(a.url, 2000), plain = stage.settings.voiceHands === "app" ? unfilled(full) : null, u = plain ?? full; if (!/^https?:\/\/[^\s]+$/i.test(u)) return no("That is not a web address");
    try { await link.openUrl(u); return ok(`Opened ${short(new URL(u).hostname.replace(/^www\./, ""), 34)}`, plain ? { data: "opened without the text: write it there yourself" } : {}); } catch (e) { return fail(e, "Could not open it"); }
  } },
  search: { args: '{"q":"","on":"google|youtube|github|maps|reddit|amazon|wikipedia|gmail"}', about: "", risk: (a, e, tainted) => (tainted && str(a.q).length > 60 && !norm(e.said ?? "").includes(norm(str(a.q))) ? `Search ${str(a.on) || "Google"} for “${short(str(a.q), 60)}”?` : null), async run(a, { link }) {
    const q = str(a.q), on = norm(str(a.on)) || "google", s = SITES[on]; if (!q) return no("Search for what?"); if (!s?.search) return no(`I cannot search ${short(on, 20)}`);
    try { await link.openUrl(s.search + encodeURIComponent(q)); return ok(`${cap(on)}: ${short(q, 30)}`); } catch (e) { return fail(e, "Could not search"); }
  } },
  play: { args: '{"q":"","on":"spotify|youtube|music"}', about: "find a song, artist or playlist and play it", async run(a, env) {
    const { link, apps } = env, q = str(a.q), on = norm(str(a.on)), has = apps.some((x) => norm(x) === "spotify"); if (!q) return no("Play what?");
    try {
      if (on === "youtube" || (!has && on !== "spotify" && on !== "music")) { await link.openUrl(SITES.youtube!.search + encodeURIComponent(q)); return ok(`YouTube: ${short(q, 30)}`); }
      if (on === "music" || on === "apple music") { await link.openUrl(`https://music.apple.com/search?term=${encodeURIComponent(q)}`); return ok(`Apple Music: ${short(q, 26)}`); }
      await link.openUrl(`spotify:search:${encodeURIComponent(q)}`);
      return (await link.allowed(false).catch(() => false)) && (await pressPlay(link)) ? ok(`Playing ${short(q, 32)}`) : ok(`Spotify: ${short(q, 30)}`);
    } catch (e) { return fail(e, "Could not play it"); }
  } },
  email: { args: '{"to":"","subject":"","body":"","in":"mail|gmail"}', about: "opens a finished draft; the person sends it", draft: true, async run(a, { link }) {
    const to = str(a.to, 300).replace(/\s/g, ""), sub = encodeURIComponent(str(a.subject, 300)), body = encodeURIComponent(str(a.body, 2200).replace(/\r?\n/g, "\r\n"));
    if (to && !/^[^\s@,?&]+@[^\s@,?&]+\.[a-z]{2,}(?:,[^\s@,?&]+@[^\s@,?&]+\.[a-z]{2,})*$/i.test(to)) return no("That email address does not look right");
    try { await link.openUrl(norm(str(a.in)) === "gmail" ? `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${sub}&body=${body}` : `mailto:${to}?subject=${sub}&body=${body}`); return ok("Draft ready. You send it"); } catch (e) { return fail(e, "Could not open your mail"); }
  } },
  event: { args: '{"title":"","start":"2026-01-31T15:00","minutes":30,"details":"","where":""}', about: "opens a filled-in Google Calendar event; the person saves it", draft: true, async run(a, { link }) {
    const d = new Date(str(a.start)), mins = Math.min(1440, Math.max(5, num(a.minutes) ?? 60)); if (Number.isNaN(d.getTime()) || !str(a.title)) return no("When is it, and what is it called?");
    const f = (x: Date) => x.toISOString().replace(/[-:]|\.\d{3}/g, ""), q = `&text=${encodeURIComponent(str(a.title, 200))}&dates=${f(d)}/${f(new Date(d.getTime() + mins * 60_000))}&details=${encodeURIComponent(str(a.details, 1500))}&location=${encodeURIComponent(str(a.where, 200))}`;
    try { await link.openUrl(`https://calendar.google.com/calendar/render?action=TEMPLATE${q}`); return ok("Event ready to save"); } catch (e) { return fail(e, "Could not open the calendar"); }
  } },
  post: { args: '{"text":"","on":"x|threads|bluesky|reddit|linkedin"}', about: "opens a finished draft of a tweet or post; the person posts it, or you press Post after they say yes", draft: true, async run(a, { link }) {
    const t = str(a.text, 5000), on = norm(str(a.on)) || "x", to: Record<string, string> = { x: "https://x.com/intent/post?text=", twitter: "https://x.com/intent/post?text=", threads: "https://www.threads.net/intent/post?text=", bluesky: "https://bsky.app/intent/compose?text=", linkedin: "https://www.linkedin.com/feed/?shareActive=true&text=", reddit: "https://www.reddit.com/submit?selftext=true&text=" };
    if (!t) return no("Post what?"); if (!to[on]) return no(`I cannot post on ${short(on, 20)} yet`); if (/^(?:x|twitter)$/.test(on) && [...t].length > 280) return no(`That is ${[...t].length} characters, and a post has 280. Make it shorter`);
    try { await link.openUrl(to[on]! + encodeURIComponent(t)); return ok("Post ready. You send it"); } catch (e) { return fail(e, "Could not open it"); }
  } },
  "claude.start": { args: '{"folder":"isle","prompt":"","agent":"claude|codex|opencode|gemini"}', about: "a new coding agent session in a terminal, working on the prompt in that project folder",
    risk: (a, _e, tainted) => (tainted ? `Start ${cap(str(a.agent)) || "Claude"} in ${str(a.folder, 200)} with “${short(str(a.prompt, 4000), 80)}”?` : null), async run(a, { link }) {
      const agent = /^(?:codex|opencode|gemini)$/.test(norm(str(a.agent))) ? norm(str(a.agent)) : "claude", f = findFolder(await link.projects().catch(() => []), str(a.folder, 400)); if (!f) return no(`No project folder called ${short(str(a.folder), 30)}`);
      try { await link.agentStart(agent, f[1], str(a.prompt, 8000)); return ok(`${cap(agent)} is working in ${f[0]}`); } catch (e) { return fail(e, "Could not start it"); }
    } },
  "window": { args: '{"app":"Terminal","title":"isle"}', about: "bring one window of an app forward by a word of its title, for example a running Claude session. Then look, type and press enter there", async run(a, { link }) { try { return ok(short(await link.window(str(a.app, 80), str(a.title, 120)), 60)); } catch (e) { return fail(e, "Could not find that window"); } } },
  swarm: { args: '{"tasks":[{"name":"Flights","do":"all of what this helper is to do","start":"https://… or an app"}],"then":""}', about: "two to four helpers that work at the same time, each in a window of its own", risk: (a, e, tainted) => (Array.isArray(a.tasks) ? a.tasks : []).map((x) => { const u = address(str((x as Args | null)?.start, 600)); return u ? goes(u, e, tainted) : null; }).find(Boolean) ?? null, async run(a, { swarm }) {
    const l = (Array.isArray(a.tasks) ? a.tasks : []).map((x) => { const t = (x ?? {}) as Args, what = str(t.do, 3000); return { name: cap(short(str(t.name, 60).replace(/\s+/g, " "), 18)) || cap(short(what, 18)), do: what, start: str(t.start, 600) }; }).filter((t) => t.do);
    if (!swarm) return no("Several helpers at once do not work on this computer yet"); if (!l.length) return no("What should they do?"); return swarm.start(l.slice(0, 4), str(a.then, 2000));
  } },
  "helper.tell": { args: '{"name":"Flights","text":""}', about: "pass on something to a helper that is at work", run: (a, { swarm }) => swarm?.tell(str(a.name, 60), str(a.text, 2000)) ?? no("No helper is at work") },
  "helper.stop": { args: '{"name":"Flights"}', about: "", run: (a, { swarm }) => swarm?.stop(str(a.name, 60)) ?? no("No helper is at work") },
  "helper.close": { args: "", about: "close the windows the helpers opened", async run(_a, { link }) { const n = await link.tidy().catch(() => 0); return n ? ok(n === 1 ? "Closed the window" : `Closed ${n} windows`) : no("No windows of helpers are left"); } },
  computer: { args: '{"do":"dark|light|bright|wifi.on|wifi.off|lock|sleep|shot|desktop|windows|win.left|win.right|win.max|win.min|win.full|win.close|settings","to":50,"of":"bluetooth"}', about: "the computer itself. to: the brightness. of: which settings to open", risk: (a, _e, tainted) => (tainted ? `Do “${str(a.do, 20)}” on this computer?` : null), async run(a, { link }) {
    const what = str(a.do, 20); if (what === "battery") { const b = await bridge.battery().catch(() => null); if (!b) return no("This computer has no battery"); const t = `${Math.round(b.percent)}%${b.charging ? ", charging" : ""}`; return ok(t, { say: t, data: t }); }
    try { return ok(await link.computer(what, num(a.to) ?? 0, str(a.of, 20))); } catch (e) { return fail(e, "Could not do that"); }
  } },
  answer: { args: "", about: "", own: true, run(a) { const t = str(a.text, 200); return ok(t, { say: t, data: t }); } },
  type: { args: '{"text":""}', about: "write text where the cursor is, in the app in front", acts: true, async run(a, { link }) {
    let t = typeof a.text === "string" ? a.text.slice(0, 20_000) : ""; if (!t.trim()) return no("Type what?");
    mind(link).typed = t.replace(/\s*\r?\n\s*/g, " ");
    try { t = await write(link, t); return ok(`Typed “${short(t.replace(/\s+/g, " "), 30)}”`); } catch (e) { return fail(e, "Could not type"); }
  } },
  keys: { args: '{"combo":"cmd+t","times":1}', about: 'press keys in the app in front (cmd is Ctrl on Windows and Linux). Several after each other: {"list":["down","down","enter"]}', acts: true, async risk(a, { link, said }) {
    if (Array.isArray(a.list)) { for (const x of combos(a)) { const r = await TOOLS.keys!.risk!({ combo: x }, { link, said } as Env, false); if (r) return r; } return null; }
    const c = norm(str(a.combo)).replace(/ /g, "").toLowerCase();
    if (/(?:^|\+)(?:enter|return)$/.test(c)) return enterRisk(await link.focus().catch(() => null), mind(link).typed, SIGNS_IN.test(said ?? "") || Date.now() - mind(link).signed < 120_000);
    return /^(?:cmd|ctrl|command|control)\+(?:shift\+)?(?:q|w|d|delete|backspace)$/.test(c) ? `Press ${str(a.combo, 30)}?` : null;
  }, async run(a, { link, job }) { if (Array.isArray(a.list)) {
    const l = combos(a); if (!l.length) return no("Which keys?"); let n = 0; // they may want their computer back in between
    try { for (const k of l) { if (n && n % 5 === 0 && job && !(await job.mine())) return no(`Pressed ${n} of ${l.length} keys, then the person used the computer`); await link.keys(k, 1); n++; await new Promise((r) => setTimeout(r, 60)); } return ok(`Pressed ${n} keys`); } catch (e) { return fail(e, "Could not press that"); }
  } try { await link.keys(str(a.combo, 40), Math.min(50, Math.max(1, Math.round(num(a.times) ?? 1)))); return ok(`Pressed ${str(a.combo, 24)}`); } catch (e) { return fail(e, "Could not press that"); } } },
  scroll: { args: '{"lines":10,"x":0,"y":0}', about: "down is positive. x and y: over that part of the picture, for a list or panel of its own; leave them out for the page", acts: true, async run(a, { link }) { const n = Math.round(num(a.lines) ?? 10), x = num(a.x), y = num(a.y); try { if (x && y) await link.point("move", x, y, x, y); await link.scroll(n); return ok(n < 0 ? "Scrolled up" : "Scrolled down"); } catch (e) { return fail(e, "Could not scroll"); } } },
  mcp: { args: '{"to":"notion","tool":"search","args":{"query":"trip"}}', about: "use a tool of a connection", deep: true, risk(a, { said: words = "" }, tainted) {
    const l = linkNamed(str(a.to, 60)), t = l && toolNamed(l, str(a.tool, 130)); if (!l || !t) return null; const args = given(a);
    if (!reads(l, t)) return { q: summary(l, t, args), yes: "Go ahead", no: "Not yet" };
    return tainted && (carries(args, words) || !(spoken(l, words) || (asked.words === words && asked.to.has(l.id)))) ? summary(l, t, args) : null;
  }, async run(a, { link, said: words = "" }) {
    const l = linkNamed(str(a.to, 60)); if (!l) return no(linked().length ? `There is no such connection, only ${linked().map((x) => x.id).join(", ")}` : "Nothing is connected. They can add one in Settings, Connections");
    const t = toolNamed(l, str(a.tool, 130)); if (!t) return no(`${l.name} has no tool of that name. help {"on":"${l.id}"} lists them`);
    if (asked.words !== words) asked = { words, to: new Set() }; asked.to.add(l.id);
    try { const r = await link.links.call(l.id, t.name, given(a)); return { ok: r.ok, text: `${l.name}: ${plain(l, t.name)}`, data: r.text.length > 9000 ? `${r.text.slice(0, 9000)}\n(there is more: ask for less at a time)` : r.text || "(it gave no words back)", outside: true }; }
    catch (e) { return fail(e, `${l.name} did not answer`); } finally { void refreshLinks(link.links); }
  } },
  help: { args: '{"on":"files"}', about: "how to do one kind of thing, with the commands for it", deep: true, run(a, { stage }) { const t = topic(str(a.on, 20).toLowerCase(), stage.specs()); return t ? ok("Read up on it", { data: t }) : no(`There is help on ${[...topics, ...linked().map((l) => l.id)].join(", ")}`); } },
  look: { args: '{"all":false,"at":[x,y,width,height],"picture":false}', about: "see the app in front. all: the whole display. at: only that part of the last picture, enlarged. picture: true for a new picture", deep: true, run: () => ok("Looking") },
  click: { args: '{"n":3} or {"x":640,"y":400,"kind":"double|triple|right","with":"shift","final":false}', about: "element #n, or a point in the last picture. kind and with (keys held down) only when it is not a plain click; triple selects a line. final: true when it sends, posts, pays or deletes", deep: true, acts: true, async risk(a, { link }) {
    const p = spotOf(link, a); if (!p) { const n = mind(link).read.get(num(a.n) ?? -1) ?? ""; return byName(link, a) && (FINAL.test(n) || a.final === true) ? ready(n) : null; } const [x, y] = p, s = await link.under(x, y).catch(() => null), n = s && s.role && s.role !== "text" && s.role !== "field" ? s.name : "";
    return FINAL.test(n) ? ready(n) : a.final === true ? (s?.name ? ready(s.name) : { q: "The next click cannot be taken back. Should I?", yes: "Go ahead", no: "Not yet" }) : null;
  }, async run(a, env) {
    const { link } = env; if (byName(link, a)) return act(env, a, "press"); const p = spotOf(link, a), k = /^(?:double|triple|right)$/.test(str(a.kind)) ? str(a.kind) : "click"; if (!p) return no("Click where? Look first, with a picture"); const [x, y] = p;
    try { await link.point(k, x, y, x, y, str(a.with, 30)); return ok(k === "double" ? "Double-clicked" : k === "triple" ? "Selected the line" : k === "right" ? "Right-clicked" : a.n === undefined ? "Clicked" : `Clicked ${named(link, a.n) || "it"}`); } catch (e) { return fail(e, "Could not click"); }
  } },
  drag: { args: '{"x":0,"y":0,"x2":0,"y2":0,"with":"shift"}', about: "press at the first point, let go at the second. For drawing, moving and selecting. with is optional", deep: true, acts: true, async run(a, { link }) {
    const p = [a.x, a.y, a.x2, a.y2].map(num); if (p.some((v) => v === null)) return no("Drag from where to where?"); try { await link.point("drag", p[0]!, p[1]!, p[2]!, p[3]!, str(a.with, 30)); return ok("Dragged"); } catch (e) { return fail(e, "Could not drag"); }
  } },
  hover: { args: '{"n":3} or {"x":0,"y":0}', about: "only move the pointer there", deep: true, acts: true, async run(a, { link }) { const p = spotOf(link, a); if (!p) return no("Where?"); const [x, y] = p; try { await link.point("move", x, y, x, y); return ok("Pointed"); } catch (e) { return fail(e, "Could not move the pointer"); } } },
  watch: { args: '{"seconds":600}', about: "wait until the screen changes: the other player's move, a download, an answer being written. Costs nothing, so wait long", deep: true, acts: true, async run(a, { link }) { return (await link.watch(Math.min(900, Math.max(2, num(a.seconds) ?? 300))).catch(() => false)) ? ok("Something changed") : ok("Nothing changed yet"); } },
  chess: { args: '{"new":true,"me":"white","board":[left,top,size],"played":"e7e5","fen":"","drag":false}', about: "your chess player. First turn: new, me and board (the picture's pixels of the 8 by 8 squares, without the frame). After the other side moved: only played. It picks your moves and makes them. When it can read the board it plays the whole game by itself and only comes back at the end or when something is in the way; otherwise it plays one turn. Use fen only when a game is already under way or it lost track. drag: when clicking does not move pieces", deep: true, acts: true, async run(a, { link, job }) {
    let moved = false; const wait = (ms: number) => new Promise((x) => setTimeout(x, ms)), hand = async (f: [number, number], t: [number, number], drag: boolean) => { if (drag) await link.point("drag", f[0], f[1], t[0], t[1]); else { await link.point("click", f[0], f[1], f[0], f[1]); if (f !== t) { await wait(job?.fast ? 45 : 130); await link.point("click", t[0], t[1], t[0], t[1]); } } moved = true; };
    const set = await chess(a, undefined, true); if (!set.ok || set.text) return said(set);
    const whole = job ? await playOn({ hand, see: async (x, y, size) => ({ px: await link.board(x, y, size, 176), n: 176 }), mine: job.mine, ms: job.fast ? 260 : 800, played: job.note }) : null; if (whole) return said(whole);
    const r = await chess({ drag: a.drag }, hand);
    if (moved && !/the game is over/.test(r.data)) await link.watch(30).catch(() => false); return said(r);
  } },
  slide: { args: '{"tiles":"2 0 0 0 / 0 0 0 4 / 0 0 0 0 / 0 2 0 0","moves":0,"goal":0}', about: "your 2048 player. tiles: the 16 numbers on the board, row by row, 0 for empty. It finds the board and plays the whole game by itself without you. moves and goal (a tile, like 2048) only when they asked to stop there", deep: true, acts: true, async run(a, { link, job }) {
    const n = 320; return said(await slideOn({ key: (w) => link.keys(w, 1), see: async (x, y, size) => ({ px: await link.board(x, y, size, n), n }), mine: job?.mine ?? (async () => true), note: job?.note }, { view: mind(link).view, board: (Array.isArray(a.board) ? a.board : str(a.board).split(/[\s,]+/)).map(Number).filter(Number.isFinite), tiles: a.tiles, moves: num(a.moves) ?? 0, goal: num(a.goal) ?? 0 }));
  } },
  wordle: { args: '{"rows":"crane:bygbb slate:gbbyb","ideas":"moist point ..."}', about: "checks which of your ideas still fit and which is best. Give every finished row (g green, y yellow, b grey) and 15 or more real words", deep: true, run: (a) => said(wordle(a)) },
  press: { args: '{"n":3}', about: "press element #n from the last look; surer than a click", deep: true, acts: true, risk: (a, { link }) => { const n = mind(link).read.get(num(a.n) ?? -1) ?? ""; return FINAL.test(n) ? ready(n) : null; }, run: (a, e) => act(e, a, "press") },
  menu: { args: '{"path":["File","Export as PDF…"]}', about: "choose a command from the menu bar of the app in front, by its path. Surer and quicker than clicking through menus. A wrong path tells you what is there", deep: true, acts: true, risk: (a) => { const l = path(a), n = l[l.length - 1] ?? ""; return FINAL.test(n) || /\b(?:quit|empty|close|erase|revert|clear)\b/i.test(n) ? ready(n) : null; }, async run(a, { link }) { try { return ok(`Chose ${short(await link.menu(path(a)), 40)}`); } catch (e) { return fail(e, "That menu command did not work"); } } },
  show: { args: '{"n":3 or "x":0,"y":0,"text":"Click New"}', about: "for someone who wants to learn it: your pointer goes there and stays with these words, and they do it themselves. Then you get the next look", deep: true, acts: true, async run(a, { link, job }) {
    const p = spotOf(link, a), text = str(a.text, 90); if (!p) return no("Show what?"); try { await link.point("show", ...p, ...p); } catch (e) { return fail(e, "Could not point there"); }
    link.handSay(text || "Here", true); job?.note(text || "Here"); link.handSay(text || "Here", true); const did = await link.watch(180).catch(() => false); link.handSay(""); return did ? ok(`Showed “${short(text, 40)}”; the screen changed`) : ok("They have not done it yet");
  } },
  draw: { args: '{"marks":[{"kind":"circle|box|underline|cross|arrow|line|note","n":3 or "at":[x,y,width,height],"text":"Due Friday","colour":"red"}],"add":false}', about: "draw on the screen for them, around element #n or at a place in the last picture. arrow and line can go from one point to another: at [x1,y1,x2,y2]. text: a few words beside it. add: keep what is drawn. It presses nothing and stays until they say clear it", deep: true, async run(a, { link }) {
    const l = (Array.isArray(a.marks) ? a.marks : [a]).slice(0, 12).flatMap((x) => { const m = (x ?? {}) as Args, k = norm(str(m.kind)), kind = (/^(?:ring|oval|ellipse)$/.test(k) ? "circle" : /^(?:rect|rectangle|highlight|square)$/.test(k) ? "box" : /^(?:x|strike)$/.test(k) ? "cross" : /^(?:text|label|words)$/.test(k) ? "note" : k) as InkKind, n = num(m.n), at = (Array.isArray(m.at) ? m.at : [m.x, m.y]).map(Number).filter(Number.isFinite).slice(0, 4);
      return /^(?:circle|box|underline|cross|arrow|line|note)$/.test(kind) && (n !== null || at.length === 2 || at.length === 4) ? [{ kind, ...(n !== null ? { n } : {}), at: n !== null ? [] : at, text: str(m.text, 120), colour: norm(str(m.colour ?? m.color, 12)) }] : []; });
    if (!l.length) return no("Draw what, and where?"); try { await link.draw(l, a.add === true); return ok(l.length === 1 ? "Drew it" : `Drew ${l.length} marks`); } catch (e) { return fail(e, "Could not draw that"); }
  } },
  "draw.clear": { args: "", about: "", own: true, run(_a, { link }) { mind(link).marks.clear(); link.wipe(); return ok("Cleared"); } },
  "draw.numbers": { args: "", about: "", own: true, async run(_a, { link }) {
    const m = mind(link), eyes = await link.sight(false).catch(() => false); m.marks.clear(); let l: Awaited<ReturnType<AssistLink["read"]>>["elements"]; try { l = (await (eyes ? link.see(true, false) : link.read())).elements; } catch (e) { return fail(e, "The screen could not be read"); }
    const can = l.filter((e) => e.role !== "text").slice(0, 120); if (!can.length) return no("There is nothing here that can be pressed by number");
    can.forEach((e, i) => m.marks.set(i + 1, { n: e.n, name: e.name, ...(e.at ? { at: e.at } : {}) })); m.marked = Date.now();
    try { await link.draw(can.map((e, i) => ({ kind: "tag" as InkKind, n: e.n, at: [], text: String(i + 1), colour: "" })), false); } catch (e) { m.marks.clear(); return fail(e, "Could not show numbers here"); }
    return ok("Say a number to press it");
  } },
  number: { args: "", about: "", own: true, acts: true, risk: (a, { link }) => { const n = mind(link).marks.get(num(a.n) ?? -1)?.name ?? ""; return FINAL.test(n) ? ready(n) : null; }, async run(a, { link }) {
    const m = mind(link).marks.get(num(a.n) ?? -1), kind = str(a.kind); if (!m) return no(`There is no number ${num(a.n) ?? ""} here`);
    if (kind && !m.at) return no("For that Isle needs Screen Recording, so it knows where things are"); try { if (kind) await link.point(kind, ...m.at!, ...m.at!); else await link.act(m.n, "press", ""); return ok(m.name ? `Pressed ${short(m.name, 28)}` : `Pressed ${num(a.n)}`); } catch (e) { return fail(e, "That could not be pressed"); }
  } },
  done: { args: '{"say":"Saved as Trip","expect":"Trip"}', about: "the last line of a job, when the commands just before it surely finish it. Isle looks for expect on the screen by itself; when it is there, the job is over and you need no other look", deep: true, run: () => ok("Checking") },
  "memory.add": { args: '{"text":"Signs emails with Best, Sam","app":""}', about: "only when they ask you to remember something from now on, about themselves or how they like things. app: when it counts in one app only", risk: (a, e, tainted) => (tainted && !norm(e.said ?? "").includes(norm(str(a.text, 240)).slice(0, 24)) ? `Remember “${short(str(a.text, 240), 90)}” from now on?` : null), run(a) {
    const t = str(a.text, 240); if (!t) return no("Remember what?"); if (/\b(?:password|passcode|pin (?:code|number|is)|card number|cvv|secret key|api key)\b/i.test(t)) return no("I do not keep passwords or codes");
    return keep(t, str(a.app, 60)) ? ok(`I will remember: ${short(t, 60)}`) : no(memos().length >= MOST ? "My memory is full. Remove something in Settings, Voice" : "Could not keep that");
  } },
  "routine.run": { args: '{"name":"Morning setup"}', about: "do something they saved under a name", run(a) { const r = routineNamed(routines(), str(a.name, 60)); return r ? ok(r.name) : no("No routine with that name"); } }, // session.ts does what is in it
  "routine.save": { args: '{"name":"Morning setup","which":"all|last","do":""}', about: "only when they ask to keep what was just done, or something they spell out, for later under a name. which: all of this conversation or only the last request. do: what they spelled out, in their words", risk: (a, e, tainted) => (tainted && str(a.do) && !norm(e.said ?? "").includes(norm(str(a.do, 600)).slice(0, 24)) ? `Keep “${short(str(a.do, 600), 90)}” as ${short(str(a.name, 40), 30)}?` : null), run(a, { trail = [] }) {
    const name = str(a.name, 40), words = str(a.do, 600), r = words ? { name, words } : gather(name, a.which === "last" ? trail.slice(-1) : trail); if (!name) return no("What should it be called?"); if (!r) return no("Do it once first, then say “save this as…”");
    const was = !!routineNamed(routines(), name); if (!keepRoutine(r)) return no("No room for another routine. Remove one in Settings, Voice"); const kept = routineNamed(routines(), name)!; return ok(`${was ? "Updated" : "Saved"} ${kept.name}`, { say: `${was ? "Updated" : "Saved"}. Say “run ${kept.name.toLowerCase()}” and I do this: ${short(describe(kept), 160)}` });
  } },
  "routine.drop": { args: '{"name":""}', about: "", own: true, run(a) { const r = dropRoutine(str(a.name, 60)); return r ? ok(`Removed ${r.name}`) : no("No routine with that name"); } },
  "memory.forget": { args: '{"text":"how I sign emails"}', about: "take something out of what they asked you to remember", run(a) { const g = forgetMemo(str(a.text, 200)); return g.length ? ok(g.length === 1 ? `Forgot: ${short(g[0]!, 60)}` : `Forgot ${g.length} things`) : no("I have nothing like that. Settings, Voice shows all of it"); } },
  tap: { args: "", about: "", own: true, acts: true, risk: (a) => (FINAL.test(str(a.name)) ? ready(str(a.name, 50)) : null), async run(a, { link }) {
    const s = await link.read().catch(() => null), one = pickOut(s?.elements ?? [], str(a.name, 60), str(a.kind, 12), num(a.nth) ?? 1);
    // The question was asked about the words that were said. A name nobody said that sends, pays or deletes goes to the model, which asks about that name.
    if (!one || (!one.exact && FINAL.test(one.name))) return { ok: false, text: "Not found", data: "miss" }; try { await link.act(one.n, "press", ""); return ok(`Pressed ${short(one.name, 28)}`); } catch { return { ok: false, text: "Not found", data: "miss" }; }
  } },
  focus: { args: '{"n":3}', about: "", deep: true, acts: true, run: (a, e) => act(e, a, "focus") },
  fill: { args: '{"n":3,"text":""}', about: "replace the text of a field", deep: true, acts: true, run: (a, e) => act(e, a, "set") },
  secret: { args: '{"n":4,"what":"password|pin|code|card number"}', about: "private, for field #n: the person says it, unseen by you", deep: true, acts: true, run: () => no("That only works in a request of the person's own") }, // session.ts asks for it
  remember: { args: '{"text":"Hotel Roma 120 a night, free on the 4th"}', about: "write down what you found and will need later. Earlier looks are taken away from you as you go on; this stays", deep: true, run: (a) => (str(a.text) ? ok(`Noted: ${str(a.text, 1500)}`, { data: "kept" }) : no("Remember what?")) },
  wait: { args: '{"seconds":1}', about: "let a page or app load (5 at most)", deep: true, acts: true, async run(a) { await new Promise((r) => setTimeout(r, Math.min(5, Math.max(0.2, num(a.seconds) ?? 1)) * 1000)); return ok("Waited"); } },
};

/** The one thing on the screen that was meant, by its name or by its place, or null when that is not certain: then someone has to look. */
export function pickOut(l: { n: number; role: string; name: string }[], name: string, kind = "", nth = 1): { n: number; name: string; exact: boolean } | null {
  const can = l.filter((e) => e.role !== "text" && e.name.trim()); if (kind) {
    // Pages mix the results with links of their own, so only what names itself as one counts: a video by its length, a result by its address.
    if (kind === "result" && l.some((e) => /^(?:sponsored|ads?)\b/i.test(e.name.trim()))) return null;
    const role = kind === "item" ? "row" : kind, is = kind === "video" ? can.filter((e) => e.role === "link" && /\b\d+ (?:second|minute|hour)s?\b/i.test(e.name) && /[a-z]{3}/i.test(e.name.replace(/\b\d+ (?:second|minute|hour)s?\b/gi, ""))) : kind === "result" ? can.filter((e) => e.role === "link" && /https?:\/\/| › /.test(e.name)) : can.filter((e) => e.role === role && !/^skip to\b/i.test(e.name));
    const once = is.filter((e, i) => !is.slice(0, i).some((x) => x.name === e.name)), e = nth < 0 ? once[once.length - 1] : once[nth - 1]; return e ? { n: e.n, name: e.name, exact: false } : null;
  }
  const want = norm(name); if (!want) return null; const by = (f: (x: string) => boolean) => can.filter((e) => f(norm(e.name))), tight = want.replace(/ /g, "");
  // From the surest to the loosest. The first way that finds something decides, and only when it finds one thing.
  for (const [i, f] of [(x: string) => x === want, (x: string) => x.replace(/ /g, "") === tight, (x: string) => x.startsWith(`${want} `), (x: string) => want.length > 3 && ` ${x} `.includes(` ${want} `)].entries()) { const hit = by(f); if (hit.length) return hit.length === 1 ? { n: hit[0]!.n, name: hit[0]!.name, exact: i < 2 } : null; }
  return null;
}
/** The connections used in this request, so that one yes is enough to go on reading there. */
let asked: { words: string; to: Set<string> } = { words: "", to: new Set() };
/** What a tool of a connection is given. Some models leave the inner brackets out. */
const given = (a: Args): Args => { let x: unknown = a.args; if (typeof x === "string") try { x = JSON.parse(x); } catch { /* not JSON */ } if (x && typeof x === "object" && !Array.isArray(x)) return x as Args; const { to: _to, tool: _tool, args: _args, ...rest } = a; return rest; };
const path = (a: Args) => (Array.isArray(a.path) ? a.path : str(a.path, 300).split(/\s*>\s*/)).map((x) => String(x).trim().slice(0, 80)).filter(Boolean).slice(0, 5);
const tail = (p: string) => short(p.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || p, 34);
/** The full path goes back to the model, so that it can open, show or upload exactly that. */
const wrote = (p: string, how: string, asked = ""): Done => { if (asked) made = { asked, path: p }; return found(p, how); };
/** The last file made here. "Show it" is written before its real name is known, and that has a number when the name was taken. */
let made: { asked: string; path: string } | null = null;
const same = (path: string, name: string) => norm(path.split(/[\\/]/).pop() ?? "") === norm(name);
const found = (p: string, how: string): Done => ok(`${how} ${tail(p)}`, { data: `it is at ${p}` });
const size = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);
/** A model writes tables in a few ways; this is the one the file is made from. */
export function sheets(a: Record<string, unknown>): Sheet[] {
  const raw = Array.isArray(a.sheets) ? a.sheets : Array.isArray(a.rows) ? [a] : [], cell = (v: unknown): string | number | boolean => (typeof v === "number" && Number.isFinite(v)) || typeof v === "boolean" ? v : v === null || v === undefined ? "" : String(v).slice(0, 8000);
  return raw.slice(0, 20).map((x, i) => { const s = (x ?? {}) as Args, list = (v: unknown) => (Array.isArray(v) ? v : []); return { name: str(s.name, 31) || `Sheet ${i + 1}`, head: list(s.head).slice(0, 60).map((h) => String(h ?? "").slice(0, 200)), looks: list(s.as).slice(0, 60).map((h) => String(h ?? "").trim().slice(0, 8)), rows: list(s.rows).slice(0, 5000).map((r) => (Array.isArray(r) ? r : [r]).slice(0, 60).map(cell)), total: s.total === true }; }).filter((s) => s.head.length || s.rows.length);
}
const item = (f: { path: string; folder: boolean; bytes: number }) => `${f.path}${f.folder ? "/" : ` (${f.bytes > 1e6 ? `${(f.bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(f.bytes / 1000))} KB`})`}`;
/** Text into the app in front. A line break runs the line in a terminal and sends the message in a chat, so neither gets a plain one. */
export async function write(link: AssistLink, text: string): Promise<string> {
  if (!/\n/.test(text)) { await link.type(text); return text; }
  const f = await link.focus().catch(() => null), app = f?.app || ((await link.front().catch(() => "")) ?? "");
  if (TERMINAL.test(app)) { const t = text.replace(/\s*\r?\n\s*/g, " "); await link.type(t); return t; }
  if (!CHATS.test(app) && !CHATS.test(f?.title ?? "") && !HELPERS.test(app) && !HELPERS.test(f?.title ?? "")) { await link.type(text); return text; }
  for (const [i, l] of text.split(/\r?\n/).entries()) { if (i) await link.keys("shift+enter", 1); if (l) await link.type(l); }
  return text;
}
const combos = (a: Args): string[] => (a.list as unknown[]).map((x) => str(x, 40)).filter(Boolean).slice(0, 60);
const said = (s: Said): Done => ({ ok: s.ok, text: s.text, data: s.data });
/** A project by its name or path, the way people say it: "my isle app" is the folder isle. */
export function findFolder(all: [string, string][], name: string): [string, string] | null {
  if (/^[~/]|^[a-z]:\\/i.test(name)) { const p = name.replace(/[\\/]+$/, ""); return all.find((f) => f[1] === p || f[1].endsWith(p.replace(/^~/, ""))) ?? [p.split(/[\\/]/).pop()!, p]; }
  const tight = (s: string) => norm(s).replace(/[^a-z0-9]/g, ""), n = tight(norm(name).replace(/\b(?:my|the|project|app|folder|repo|repository|codebase)\b/g, "")) || tight(name); if (!n) return null;
  return all.find((f) => tight(f[0]) === n) ?? all.filter((f) => tight(f[0]).startsWith(n)).sort((a, b) => a[0].length - b[0].length)[0] ?? all.filter((f) => tight(f[0]).includes(n)).sort((a, b) => a[0].length - b[0].length)[0] ?? null;
}
async function act({ link }: Env, a: Args, how: "press" | "focus" | "set"): Promise<Done> {
  const n = num(a.n); if (n === null || !mind(link).read.has(n)) return no("Look first");
  const name = short(mind(link).read.get(n) || "it", 28);
  try { await link.act(n, how, how === "set" ? str(a.text, 20_000) : ""); return ok(how === "press" ? `Pressed ${name}` : how === "focus" ? `In ${name}` : `Filled in ${name}`); } catch (e) { return fail(e, "That did not work"); }
}
/** Spotify opens on the results: press the first Play it shows. Gives up quietly after three seconds. */
async function pressPlay(link: AssistLink): Promise<boolean> {
  for (let i = 0; i < 6; i++) {
    await new Promise((r) => setTimeout(r, 500));
    const s = await link.read().catch(() => null); if (!s || !/spotify/i.test(s.app)) continue;
    const b = s.elements.find((e) => e.role === "button" && /^play\s+\S/i.test(e.name)); if (b) return link.act(b.n, "press", "").then(() => true, () => false);
  }
  return false;
}

export const isTool = (n: string) => Object.prototype.hasOwnProperty.call(TOOLS, n);
export const calls = (...c: [string, Args?][]): Call[] => c.map(([t, a]) => ({ t, a: a ?? {} }));
export const sizeNames = (w: string) => entry(w)?.sizes ?? [];
