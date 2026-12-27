// Screens: everything the island shows is a list of screens, and every screen is a list of widgets with a size. The
// layout Isle ships with and the packs are written in these same pieces, so anything they do a person can do by hand.
// Pure data rules, no DOM and no storage, so they are tested.
import { entry, fitSize, type Size } from "../widgets/catalog";
import { SCREEN_GLYPHS, type GlyphName } from "./glyphs";

export interface Item { w: string; s: Size }
export interface Screen {
  id: string;
  name: string;
  icon: GlyphName;
  items: Item[];
  /** Kept, but without a tab. */
  hidden?: boolean;
  /** Every row in the compact view too. Without it that shows one row, and extending shows the rest. */
  tall?: boolean;
}

export const MAX_SCREENS = 9, MAX_ITEMS = 24, MAX_NAME = 18;

/** Shorthand used by the default layout and the packs: "player:m time:s". */
export const items = (list: string): Item[] => list.split(/\s+/).filter(Boolean).map((x) => { const [w, s] = x.split(":"); return { w: w!, s: fitSize(w!, s) }; });
export const screen = (id: string, name: string, icon: GlyphName, list: string, more: Partial<Screen> = {}): Screen => ({ id, name, icon, items: items(list), ...more });

/** The assistant's own tab: a field to type in and a microphone. */
export const skipper = () => screen("skipper", "Skipper", "mic", "skipper:f");
/** What Isle ships with. */
export const defaultScreens = (): Screen[] => [
  screen("home", "Home", "home", "now:f player:m time:s tasks:m system:s agents:m notes:s"),
  skipper(),
  screen("clipboard", "Clipboard", "clipboard", "clipboard:f"),
  screen("shelf", "Shelf", "shelf", "shelf:f"),
  screen("timer", "Timer", "timer", "timer:f"),
  screen("agents", "Agents", "agents", "agents:f"),
  screen("tools", "Tools", "tools", "cleanup:m audio:s thismac:m awake:s notifications:m colour:s camera:s"),
];
/** Everything removed: one empty Home. */
export const blankScreens = (): Screen[] => [screen("home", "Home", "home", "")];

const cleanName = (v: unknown, fallback: string) => { const n = typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, MAX_NAME) : ""; return n || fallback; };
const cleanId = (v: unknown) => (typeof v === "string" && /^[a-z0-9-]{1,32}$/.test(v) ? v : null);

/** Whatever was stored, made safe: unknown widgets and doubles go, sizes fit, and there is always one visible screen. */
export function normalizeScreens(raw: unknown): Screen[] {
  if (!Array.isArray(raw)) return defaultScreens();
  const out: Screen[] = [], ids = new Set<string>();
  for (const r of raw.slice(0, MAX_SCREENS * 2) as Partial<Screen>[]) {
    const id = r && typeof r === "object" ? cleanId(r.id) : null;
    if (!id || ids.has(id)) continue;
    ids.add(id);
    const seen = new Set<string>(), list: Item[] = [];
    for (const i of Array.isArray(r.items) ? r.items : []) {
      const w = i && typeof i === "object" ? (i as Item).w : "";
      if (typeof w !== "string" || !entry(w) || seen.has(w) || list.length >= MAX_ITEMS) continue;
      seen.add(w); list.push({ w, s: fitSize(w, (i as Item).s) });
    }
    out.push({ id, name: cleanName(r.name, "Screen"), icon: SCREEN_GLYPHS.includes(r.icon as GlyphName) ? (r.icon as GlyphName) : "layout", items: list, ...(r.hidden ? { hidden: true } : {}), ...(r.tall ? { tall: true } : {}) });
  }
  if (!out.length) return blankScreens();
  if (out.every((s) => s.hidden)) delete out[0]!.hidden;
  return out;
}

export const visible = (l: Screen[]) => l.filter((s) => !s.hidden);

/** The player by itself, for people who only want the music. */
export const PLAYER_PAGE = "w:player";
/** The page the island goes to each time somebody opens it, or null to stay on the last one. A screen without a tab does not count. */
export const opensAt = (l: Screen[], want: string): string | null => (want === PLAYER_PAGE || visible(l).some((s) => s.id === want) ? want : null);

// ---- migration from the first layout system: a tab list plus two boards of rows (Home and Tools)

const OLD_HOME = [["system"], ["tasks", "notes"], ["time", "agents"]];
const OLD_TOOLS = [["thismac"], ["audio", "camera"], ["awake", "colour"], ["notifications", "agents"]];
const flat = (raw: unknown, fallback: string[][]): string[] => {
  const rows = Array.isArray(raw) && raw.length ? raw : fallback, out: string[] = [];
  for (const r of rows) for (const id of Array.isArray(r) ? r : []) if (typeof id === "string" && entry(id) && !out.includes(id)) out.push(id);
  return out;
};
/** On the old boards every widget took one slot. The ones that only come wider take that size here. */
const slot = (w: string): Item => ({ w, s: fitSize(w, entry(w)?.sizes.includes("s") ? "s" : "m") });

/**
 * Old saved state to screens. Nothing is lost: every widget on either board is kept in reading order, tabs keep their
 * order, and a tab that was switched off is kept as a hidden screen.
 */
export function migrateScreens(old: { pages?: unknown; home?: unknown; tools?: unknown }): Screen[] {
  const def = defaultScreens(), ids = def.map((s) => s.id);
  const saved = Array.isArray(old.pages) ? [...new Set(old.pages.filter((p): p is string => ids.includes(p as string)))] : [];
  const order = saved.length ? saved : ids;
  return [...order, ...ids.filter((id) => !order.includes(id))].map((id) => {
    const s = def.find((d) => d.id === id)!;
    // A board nobody changed becomes the shipped screen, sizes and all; an arranged one keeps its own widgets and order.
    if (id === "home" && flat(old.home, OLD_HOME).join() !== OLD_HOME.flat().join()) s.items = [{ w: "now", s: "f" }, { w: "player", s: "m" }, ...flat(old.home, OLD_HOME).filter((w) => w !== "player" && w !== "now").map(slot)];
    if (id === "tools" && flat(old.tools, OLD_TOOLS).join() !== OLD_TOOLS.flat().join()) s.items = flat(old.tools, OLD_TOOLS).map(slot);
    if (!order.includes(id)) s.hidden = true;
    return s;
  });
}

// ---- edits. Each returns a new list and leaves the old one alone, so undo is just keeping it.

const clone = (l: Screen[]): Screen[] => l.map((s) => ({ ...s, items: s.items.map((i) => ({ ...i })) }));
const clampIdx = (i: number, n: number) => Math.max(0, Math.min(n, i));

export function newId(l: Screen[]): string { let n = 1; while (l.some((s) => s.id === `screen-${n}`)) n++; return `screen-${n}`; }
/** Add a screen at the end. Returns the list and the new id, or the same list and null when there is no room. */
export function addScreen(l: Screen[], name?: string, icon: GlyphName = "layout"): { list: Screen[]; id: string | null } {
  if (l.length >= MAX_SCREENS) return { list: l, id: null };
  const id = newId(l);
  return { list: [...clone(l), { id, name: cleanName(name, `Screen ${l.length + 1}`), icon, items: [] }], id };
}
/** The last screen with a tab is never removed: the island always has somewhere to open. */
export function removeScreen(l: Screen[], id: string): Screen[] {
  const rest = clone(l).filter((s) => s.id !== id);
  return rest.length === l.length || !visible(rest).length ? l : rest;
}
export function moveScreen(l: Screen[], id: string, to: number): Screen[] {
  const out = clone(l), i = out.findIndex((s) => s.id === id); if (i < 0) return l;
  const [s] = out.splice(i, 1); out.splice(clampIdx(to, out.length), 0, s!); return out;
}
export function patchScreen(l: Screen[], id: string, p: Partial<Pick<Screen, "name" | "icon" | "hidden" | "tall">>): Screen[] {
  const out = clone(l), s = out.find((x) => x.id === id); if (!s) return l;
  if (p.name !== undefined) s.name = cleanName(p.name, s.name);
  if (p.icon) s.icon = p.icon;
  if (p.tall !== undefined) { if (p.tall) s.tall = true; else delete s.tall; }
  if (p.hidden !== undefined) { if (p.hidden) s.hidden = true; else delete s.hidden; }
  return visible(out).length ? out : l;
}
/** Put a widget on a screen (at the end, or at `at`). One of each per screen; the same widget may sit on several screens. */
export function addItem(l: Screen[], id: string, w: string, at?: number, size?: Size): Screen[] {
  const out = clone(l), s = out.find((x) => x.id === id);
  if (!s || !entry(w) || s.items.some((i) => i.w === w) || s.items.length >= MAX_ITEMS) return l;
  s.items.splice(clampIdx(at ?? s.items.length, s.items.length), 0, { w, s: fitSize(w, size) }); return out;
}
export function removeItem(l: Screen[], id: string, w: string): Screen[] { const out = clone(l), s = out.find((x) => x.id === id); if (!s) return l; s.items = s.items.filter((i) => i.w !== w); return out; }
export function resizeItem(l: Screen[], id: string, w: string, size: Size): Screen[] { const out = clone(l), i = out.find((x) => x.id === id)?.items.find((x) => x.w === w); if (!i) return l; i.s = fitSize(w, size); return out; }
/** Move within a screen, or to another one. If the other screen already has that widget, the two become one. */
export function moveItem(l: Screen[], from: string, w: string, to: string, at?: number): Screen[] {
  const out = clone(l), a = out.find((x) => x.id === from), b = out.find((x) => x.id === to), i = a?.items.findIndex((x) => x.w === w) ?? -1;
  if (!a || !b || i < 0) return l;
  if (a !== b && b.items.length >= MAX_ITEMS && !b.items.some((x) => x.w === w)) return l;
  const [it] = a.items.splice(i, 1);
  if (a !== b) b.items = b.items.filter((x) => x.w !== w);
  b.items.splice(clampIdx(at ?? b.items.length, b.items.length), 0, it!); return out;
}
/**
 * Set which screens have tabs, and their order, by id. A shipped screen that is missing comes back; one that is not in
 * the list is hidden, not deleted. The website and voice use this.
 */
export function setOrder(l: Screen[], ids: string[]): Screen[] {
  const have = clone(l), def = defaultScreens(), out: Screen[] = [];
  for (const id of new Set(ids)) { const s = have.find((x) => x.id === id) ?? def.find((x) => x.id === id); if (s) { delete s.hidden; out.push(s); } }
  if (!out.length) return l;
  for (const s of have) if (!out.some((x) => x.id === s.id)) out.push({ ...s, hidden: true });
  return out;
}

/** The compact view: exactly one full row, two columns wide. A widget that is two rows high is shown one row high, and a
 *  single small one gets the next small one beside it, or grows when there is none. What only speaks up now and then
 *  ("Needs you") is for the wide view: a question of an agent has its own line at the foot of the island anyway. */
export function firstRow(l: Item[]): Item[] {
  const rest = l.filter((i) => !entry(i.w)?.auto), a = rest[0]; if (!a) return l.filter((i) => entry(i.w)?.auto); const has = (i: Item, s: Size) => !!entry(i.w)?.sizes.includes(s);
  if (a.s !== "s") return [a.s === "l" && has(a, "m") ? { ...a, s: "m" } : a];
  const b = rest.slice(1).find((i) => i.s === "s") ?? rest.slice(1).find((i) => has(i, "s"));
  return b ? [a, { ...b, s: "s" }] : [has(a, "m") ? { ...a, s: "m" } : a];
}

/** An item with the room it takes: columns, rows, and the size it is drawn at. */
export interface Fitted extends Item { span: number; rows: number }
const asIs = (i: Item, cols: number, whole: (w: string) => boolean): Fitted => ({ ...i, span: i.s === "f" || whole(i.w) ? cols : Math.min(cols, i.s === "s" ? 1 : 2), rows: i.s === "l" ? 2 : 1 });
/** Puts them down the way the page's grid does (first place that is free), and counts what stays empty. */
function lay(l: Fitted[], cols: number): { rows: number; holes: number } {
  const used: boolean[][] = [], row = (y: number) => (used[y] ??= Array<boolean>(cols).fill(false));
  for (const i of l) for (let y = 0, done = false; !done; y++) for (let x = 0; x + i.span <= cols && !done; x++) {
    let free = true; for (let b = 0; b < i.rows; b++) for (let a = 0; a < i.span; a++) if (row(y + b)[x + a]) free = false;
    if (free) { for (let b = 0; b < i.rows; b++) for (let a = 0; a < i.span; a++) row(y + b)[x + a] = true; done = true; }
  }
  while (used.length && !used[used.length - 1]!.some(Boolean)) used.pop(); // rows that were only looked at
  return { rows: used.length, holes: used.reduce((n, r) => n + r.filter((v) => !v).length, 0) };
}
/**
 * No empty places: a widget beside one grows into it, to the right first and downwards if nothing else helps. One that has a
 * medium layout goes first and is drawn in it. Nothing moves to another row, and what was chosen is not changed: this is only how it is shown.
 */
export function fitRows(l: Item[], cols: number, whole: (w: string) => boolean = () => false): Fitted[] {
  const all = l.map((i) => asIs(i, cols, whole)), part = all.filter((i) => !entry(i.w)?.auto), wider = (i: Fitted) => i.s === "s" && !!entry(i.w)?.sizes.includes("m");
  for (let at = lay(part, cols); at.holes; ) {
    let best: { i: Fitted; way: "span" | "rows"; at: typeof at; score: number } | null = null;
    for (const way of ["span", "rows"] as const) {
      if (best) break;
      part.forEach((i, n) => {
        if (way === "span" ? i.span >= cols : i.rows > 1 || i.s === "f" || entry(i.w)?.bare) return;
        i[way]++; const to = lay(part, cols); i[way]--;
        if (to.rows > at.rows || to.holes >= at.holes) return;
        const score = (at.holes - to.holes) * 1000 + (wider(i) && i.span === 1 ? 500 : 0) - i.span * 100 + n;
        if (!best || score > best.score) best = { i, way, at: to, score };
      });
    }
    if (!best) break;
    const b = best as { i: Fitted; way: "span" | "rows"; at: typeof at }; b.i[b.way]++; at = b.at;
  }
  for (const i of part) if (i.span > 1 && wider(i)) i.s = "m";
  return all;
}

/** Where a page id or a widget id lives: its own screen if the widget is still there, else any screen that has it. */
export function findScreen(l: Screen[], id: string): Screen | null {
  const vis = visible(l), own = vis.find((s) => s.id === id);
  if (!entry(id)) return own ?? null;
  const has = (s: Screen) => s.items.some((i) => i.w === id);
  if (own && has(own)) return own;
  const full = vis.find((s) => s.items.some((i) => i.w === id && i.s === "f"));
  return full ?? vis.find(has) ?? null;
}
