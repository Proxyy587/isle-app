import { allJobs, doMove, dropJob, GET, onJobs, onMade, startFlick } from "../flick/jobs";
import { extOf, kindOf, movesFor, nameOf, WHEEL, type Move } from "../flick/moves";
import { bridge, type Look } from "../platform/bridge";
import { glyph } from "../shell/glyphs";
import { icons } from "../shell/icons";
import { esc } from "../shell/ui";
import { load, save } from "../shell/store";
import { openShot } from "../shot/store";
import { register } from "../widgets/registry";
import { send, share } from "../widgets/share/store";
import type { Page, PageCtx } from "./types";
import "./shelf.css";

// Files set aside. Every one shows what is in it, can be carried off into any other app, and can be turned into
// something else: the result lands beside the original on the disk and here on the shelf.
interface Entry { path: string; name: string; at: number }
let entries: Entry[] = load<Entry[]>("shelf", []);
const subs = new Set<() => void>(), redraw = () => subs.forEach((f) => f());
const stem = (n: string) => { const e = extOf(n); return e ? n.slice(0, -e.length - 1) : n; };

let over = false, carrying = false;
/** True while files of the shelf itself are being carried: the island is not a place to drop those. */
export const shelfCarrying = () => carrying;
export function setShelfDrag(on: boolean) { on &&= !carrying; if (on === over) return; over = on; document.querySelectorAll(".shelfwrap, .shelfmini").forEach((x) => x.classList.toggle("over", on)); }

export const shelfCount = () => entries.length;
export const shelfPaths = () => entries.map((e) => e.path);
let told: (n: number) => void = () => {};
export function startShelf(onDropped: (n: number) => void) {
  told = onDropped;
  onMade((paths, away) => { put(paths); chosen = new Set(paths); redraw(); if (away) told(paths.length); }); startFlick();
  bridge.shelf.onCarried(() => { carrying = false; document.documentElement.classList.remove("carrying"); });
}
function put(paths: string[]): number {
  const fresh = paths.filter((p) => !entries.some((e) => e.path === p)).map((p) => ({ path: p, name: nameOf(p), at: Date.now() })); if (!fresh.length) return 0;
  entries = [...fresh, ...entries].slice(0, 60); save("shelf", entries); return fresh.length;
}
export function toShelf(paths: string[]) { const n = put(paths); if (!n) return; chosen.clear(); redraw(); told(n); }
const without = (gone: Set<string>) => { entries = entries.filter((x) => !gone.has(x.path)); gone.forEach((p) => chosen.delete(p)); save("shelf", entries); redraw(); };

/** What is picked, by path. Nothing picked means: all of them. */
let chosen = new Set<string>();
/** What the shelf works on when somebody says "this": the picked ones, else the newest file. */
export const shelfThis = (): string[] => { const l = entries.filter((e) => chosen.has(e.path)).map((e) => e.path); return l.length ? l : entries.slice(0, 1).map((e) => e.path); };

/** Only what was picked by hand (or has just been made). */
export const shelfPicked = (): string[] => entries.filter((e) => chosen.has(e.path)).map((e) => e.path);
/** Straight to the one device that is connected; otherwise Share opens with the files ready. */
function sendOn(paths: string[], ctx: PageCtx) {
  const on = share.online().length === 1 ? share.online() : share.to(); if (on.length === 1) { void send(on[0]!.id, paths); ctx.toast(on[0]!.online ? `Sending to ${on[0]!.name}` : `Goes when ${on[0]!.name} is near`); } else { share.setReady(paths); ctx.goto("w:share"); }
}

// ---- what they look like: asked once per file, a few at a time, only for what is on screen
const pics = new Map<string, { url: string; shows: boolean } | null>(), wanted: string[] = [];
let asking = 0;
const looks = new Map<string, Look>();
function ask(path: string) { if (pics.has(path) || wanted.includes(path)) return; wanted.push(path); next(); }
function next() {
  while (asking < 3 && wanted.length) {
    const p = wanted.shift()!; asking++;
    void bridge.shelf.thumb(p, 256).then((t) => { if (pics.size > 120) pics.clear(); pics.set(p, t); if (t) document.querySelectorAll<HTMLElement>("[data-pic]").forEach((x) => { if (x.dataset.pic === p) paint(x, t); }); }).finally(() => { asking--; next(); });
  }
}
const paint = (x: HTMLElement, t: { url: string; shows: boolean }) => { x.innerHTML = `<img alt="" draggable="false" src="${esc(t.url)}">`; x.classList.toggle("icon", !t.shows); x.classList.add("on", "new"); };
const hue = (n: string) => (Array.from(extOf(n)).reduce((a, c) => a + c.charCodeAt(0), 0) * 47) % 360;
const pic = (e: Entry) => { const t = pics.get(e.path); return `<span class="sh-pic${t ? ` on${t.shows ? "" : " icon"}` : ""}" data-pic="${esc(e.path)}" style="--h:${hue(e.name)}">${t ? `<img alt="" draggable="false" src="${esc(t.url)}">` : `<i>${esc(extOf(e.name).toUpperCase().slice(0, 4) || "FILE")}</i>`}</span>`; };
const size = (n: number) => (n < 1000 ? `${n} B` : n < 1e6 ? `${Math.round(n / 1e3)} KB` : n < 1e9 ? `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB` : `${(n / 1e9).toFixed(1)} GB`);
const about = (e: Entry) => { const l = looks.get(e.path); return !l ? extOf(e.name).toUpperCase() : l.gone ? "Not there any more" : l.folder ? "Folder" : [extOf(e.name).toUpperCase(), size(l.bytes)].filter(Boolean).join(" · "); };
async function look(after: () => void) { const l = await bridge.shelf.look(entries.map((e) => e.path)); let changed = false; for (const x of l) { const was = looks.get(x.path); if (!was || was.bytes !== x.bytes || was.gone !== x.gone) { changed = true; if (was) pics.delete(x.path); } looks.set(x.path, x); } if (changed) after(); }

/** Files leave with the pointer once it has moved a little. `pick` says which ones when the drag starts on this tile. */
function carries(el: HTMLElement, ctx: PageCtx, pick: (e: Entry) => Entry[]) {
  let from: { x: number; y: number; e: Entry; id: number } | null = null, moved = false;
  const down = (ev: PointerEvent) => { moved = false; const t = ev.target as HTMLElement; if (ev.button || ctx.preview || t.closest(".ibtn")) return; const e = entries.find((x) => x.path === t.closest<HTMLElement>("[data-file]")?.dataset.file); from = e ? { x: ev.clientX, y: ev.clientY, e, id: ev.pointerId } : null; };
  const move = (ev: PointerEvent) => {
    if (!from || ev.pointerId !== from.id || carrying || Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 5) return;
    const l = pick(from.e).filter((e) => !looks.get(e.path)?.gone).map((e) => e.path); from = null; moved = true; if (!l.length) return;
    carrying = true; document.documentElement.classList.add("carrying"); ctx.haptic("tick");
    void bridge.shelf.carry(l).catch((e) => { carrying = false; document.documentElement.classList.remove("carrying"); ctx.toast(String(e)); });
    if (!bridge.native) { carrying = false; document.documentElement.classList.remove("carrying"); }
  };
  const up = () => { from = null; };
  // The click that ends a drag is not a click.
  const click = (ev: MouseEvent) => { if (moved) { moved = false; ev.stopImmediatePropagation(); ev.preventDefault(); } };
  const native = (ev: Event) => ev.preventDefault();
  el.addEventListener("pointerdown", down); el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("click", click, true); el.addEventListener("dragstart", native);
  return () => { el.removeEventListener("pointerdown", down); el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("click", click, true); el.removeEventListener("dragstart", native); };
}

const jobRow = () => allJobs().map((j) => {
  const on = j.state === "run" || j.state === "wait", x = on ? "Stop" : "Close", act = j.state === "bad" ? esc(j.why) : j.state === "wait" ? "Waiting" : esc(j.note);
  return `<div class="sh-job" data-s="${j.state}" data-job="${j.id}" role="status"><b>${esc(j.state === "bad" ? "That did not work" : j.label)}</b><span>${act}</span>${j.site ? `<button class="wlink" data-get title="With the app, results come back to this shelf">Get the app</button>` : ""}<button class="ibtn" data-stop title="${x}" aria-label="${x}">${icons.x}</button>${j.state === "run" ? "<i></i>" : ""}</div>`;
}).join("");

export const shelf: Page = {
  id: "shelf", name: "Shelf", icon: "shelf", width: 460, xl: 700,
  mount(el, ctx) {
    const picked = () => { const l = entries.filter((e) => chosen.has(e.path)); return l.length ? l : entries; };
    /** One picture alone can be dressed up. */
    const lone = (l: Entry[]) => (l.length === 1 && ["image", "photo"].includes(kindOf(l[0]!.name, looks.get(l[0]!.path)?.folder)) && !looks.get(l[0]!.path)?.gone ? l[0]! : null);
    let more = false;
    const bar = () => {
      const l = picked(), some = chosen.size > 0, f = movesFor(l.map((e) => ({ name: e.name, folder: looks.get(e.path)?.folder }))), dirs = l.some((e) => looks.get(e.path)?.folder);
      // The likely ones in one line; the rest, and everything Flick has, one press away.
      const all = (["to", "does"] as const).flatMap((k) => f[k].map((m, i) => ({ m, i: `${k}.${i}` }))).sort((a, b) => Number(a.m.id === "zip") - Number(b.m.id === "zip")), dress = !!lone(l), n = dress ? 3 : 4;
      const btn = ({ m, i }: { m: Move; i: string }) => `<button class="chip sm" data-move="${i}"${m.flick ? ` title="${esc(m.label)}, in Flick"` : ""}>${esc(m.label)}</button>`, rest = all.slice(n).map(btn).join("") + (dirs ? "" : `<button class="chip sm" data-all title="Everything Flick can do with this">All tools</button>`);
      const acts = `<div class="sh-line">${dress ? `<button class="chip sm lead" data-dress>${glyph("wand")}Beautify</button>` : ""}${all.slice(0, n).map(btn).join("")}<button class="chip sm" data-send>Send</button>${rest ? `<button class="chip sm" data-more aria-pressed="${more}" aria-expanded="${more}">More</button>` : ""}</div>${more && rest ? `<div class="sh-line">${rest}</div>` : ""}`;
      return [`<b>${some ? `${l.length} of ${entries.length} selected` : `${entries.length} ${entries.length === 1 ? "file" : "files"}`}</b><button class="wlink" data-${some ? "none" : "clear"}>${some ? "Deselect" : "Clear"}</button>`, acts];
    };
    const tile = (e: Entry) => `<div class="tile sh-tile${chosen.has(e.path) ? " sel" : ""}${looks.get(e.path)?.gone ? " gone" : ""}" data-file="${esc(e.path)}" role="button" tabindex="0" aria-pressed="${chosen.has(e.path)}" title="${esc(e.name)}">${pic(e)}<span class="sh-name"><b>${esc(stem(e.name))}</b><small>${esc(about(e))}</small></span><span class="fact"><button class="ibtn" data-look title="Open" aria-label="Open ${esc(e.name)}">${glyph("expand")}</button><button class="ibtn" data-reveal title="Show in its folder" aria-label="Show ${esc(e.name)} in its folder">${glyph("folder")}</button><button class="ibtn" data-rm title="Take off the shelf" aria-label="Take ${esc(e.name)} off the shelf">${icons.x}</button></span></div>`;
    // Only what a click changes, so the second click of a double one still finds the same tile.
    const mark = () => {
      const [t, a] = bar(), x = el.querySelector(".sh-top"), y = el.querySelector(".sh-acts"); if (x) x.innerHTML = t!; if (y) y.innerHTML = a!;
      el.querySelectorAll<HTMLElement>(".sh-tile").forEach((n) => { const on = chosen.has(n.dataset.file!); n.classList.toggle("sel", on); n.setAttribute("aria-pressed", String(on)); });
    };
    let top = 0;
    const draw = () => {
      top = el.querySelector(".shelf")?.scrollTop ?? top;
      const body = entries.length ? `<div class="sh-top"></div><div class="shelf${entries.length === 1 ? " one" : ""}">${entries.map(tile).join("")}</div><div class="sh-jobs">${jobRow()}</div><div class="sh-acts"></div>`
        : `<div class="sh-jobs">${jobRow()}</div><div class="dropzone"><div class="sh-empty">${icons.shelf}<b>Drop files here</b><button class="wlink" data-share>Send to phone</button></div></div>`;
      el.innerHTML = `<div class="shelfwrap${over ? " over" : ""}">${body}${entries.length ? `<div class="dropveil">${icons.shelf}<b>Drop to add</b></div>` : ""}</div>`;
      const g = el.querySelector(".shelf"); if (g) { mark(); g.scrollTop = top; entries.forEach((e) => ask(e.path)); }
    };
    const jobs = () => { const j = el.querySelector(".sh-jobs"); if (j) j.innerHTML = jobRow(); };
    const go = (m: Move) => { const l = picked(); if (l.length < (m.min ?? 1)) return; ctx.haptic("tick"); doMove(m, l.map((e) => e.path)); };
    const choose = (e: Entry) => { if (chosen.has(e.path)) chosen.delete(e.path); else chosen.add(e.path); mark(); };
    const click = (ev: Event) => {
      const t = ev.target as HTMLElement, has = (s: string) => t.closest<HTMLElement>(s);
      if (has("[data-stop]")) return dropJob(Number(has("[data-job]")!.dataset.job));
      if (has("[data-clear]")) return without(new Set(entries.map((e) => e.path)));
      if (has("[data-none]")) { chosen.clear(); return mark(); }
      if (has("[data-share]")) return ctx.goto("w:share");
      if (has("[data-get]")) return bridge.open(GET);
      if (has("[data-more]")) { more = !more; return mark(); }
      if (has("[data-all]")) return go(WHEEL);
      if (has("[data-dress]")) { const e = lone(picked()); if (e) { void openShot({ path: e.path }).catch((x) => ctx.toast(String(x))); ctx.goto("w:shot"); } return; }
      if (has("[data-send]")) return sendOn(picked().map((x) => x.path), ctx);
      const mv = has("[data-move]"); if (mv) { const [k, i] = mv.dataset.move!.split("."), f = movesFor(picked().map((e) => ({ name: e.name, folder: looks.get(e.path)?.folder }))), m = f[k as "to" | "does"][Number(i)]; if (m) go(m); return; }
      const e = entries.find((x) => x.path === has("[data-file]")?.dataset.file); if (!e) return;
      if (has("[data-rm]")) without(new Set([e.path])); else if (has("[data-reveal]")) bridge.reveal(e.path); else if (has("[data-look]")) bridge.open(e.path); else choose(e);
    };
    const dbl = (ev: Event) => { const t = ev.target as HTMLElement, p = t.closest<HTMLElement>("[data-file]")?.dataset.file; if (p && !t.closest(".ibtn")) bridge.open(p); };
    const key = (ev: KeyboardEvent) => { const t = ev.target as HTMLElement, p = t.dataset.file; if (!p) return; if (ev.key === "Enter") { ev.preventDefault(); bridge.open(p); } else if (ev.key === " ") { ev.preventDefault(); const e = entries.find((x) => x.path === p); if (e) choose(e); } else if (ev.key === "Backspace" || ev.key === "Delete") without(new Set([p])); };
    const off = carries(el, ctx, (e) => (chosen.has(e.path) ? entries.filter((x) => chosen.has(x.path)) : [e]));
    el.addEventListener("click", click); el.addEventListener("dblclick", dbl); el.addEventListener("keydown", key);
    subs.add(draw); const offJobs = onJobs(jobs); draw(); void look(draw); const t = setInterval(() => { if (ctx.isOpen() && entries.length) void look(draw); }, 6000);
    return () => { clearInterval(t); off(); offJobs(); subs.delete(draw); el.removeEventListener("click", click); el.removeEventListener("dblclick", dbl); el.removeEventListener("keydown", key); };
  },
};

/** The smaller sizes: the newest files as pictures. Click to open, or drag into any app. */
function mini(el: HTMLElement, ctx: PageCtx, big: boolean): () => void {
  el.classList.add("shelfmini");
  const draw = () => {
    el.classList.toggle("over", over);
    el.innerHTML = `<div class="w-top"><span class="w-head">Shelf</span><span class="wlink tnum">${entries.length || ""}</span></div>${entries.length ? `<div class="sh-few">${entries.slice(0, big ? 24 : 12).map((e) => `<div class="sh-few-i" data-file="${esc(e.path)}" role="button" tabindex="0" title="${esc(e.name)}" aria-label="Open ${esc(e.name)}">${pic(e)}<small>${esc(stem(e.name))}</small></div>`).join("")}</div>` : `<div class="mdrop">${icons.shelf}<span>Drop files here</span></div>`}`;
    entries.slice(0, big ? 24 : 12).forEach((e) => ask(e.path));
  };
  const open = (t: EventTarget | null) => { const p = (t as HTMLElement).closest<HTMLElement>("[data-file]")?.dataset.file; if (p && !ctx.preview) bridge.open(p); };
  const click = (e: Event) => open(e.target), key = (e: KeyboardEvent) => { if (e.key === "Enter") open(e.target); };
  const off = carries(el, ctx, (e) => [e]);
  el.addEventListener("click", click); el.addEventListener("keydown", key); subs.add(draw); draw();
  return () => { off(); subs.delete(draw); el.removeEventListener("click", click); el.removeEventListener("keydown", key); };
}
register({ id: "shelf", mount: (el, ctx, s) => (s === "f" ? shelf.mount(el, ctx) : mini(el, ctx, s === "l")) });
