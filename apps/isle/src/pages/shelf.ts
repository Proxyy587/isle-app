import { bridge } from "../platform/bridge";
import { icons } from "../shell/icons";
import { esc } from "../shell/ui";
import { load, save } from "../shell/store";
import { register } from "../widgets/registry";
import type { Page } from "./types";

interface Entry { path: string; name: string; at: number }
let entries: Entry[] = load<Entry[]>("shelf", []);
const subs = new Set<() => void>();
let over = false;
export function setShelfDrag(on: boolean) { if (on === over) return; over = on; subs.forEach((f) => f()); }
const nameOf = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;

export const shelfCount = () => entries.length;
/** `ready` says whether a Shelf is on any screen: without one a drop has nowhere to go, so it is left alone. */
export function startShelf(onDropped: (n: number) => void, ready: () => boolean) {
  bridge.onDrop((paths) => {
    if (!ready()) return;
    const fresh = paths.filter((p) => !entries.some((e) => e.path === p)).map((p) => ({ path: p, name: nameOf(p), at: Date.now() }));
    if (!fresh.length) return;
    entries = [...fresh, ...entries].slice(0, 60); save("shelf", entries); subs.forEach((f) => f()); onDropped(fresh.length);
  });
}

const ext = (n: string) => (n.includes(".") ? n.split(".").pop()!.slice(0, 4).toUpperCase() : "FILE");

export const shelf: Page = {
  id: "shelf", name: "Shelf", icon: "shelf", width: 380, xl: 680,
  mount(el) {
    const draw = () => {
      const body = entries.length
        ? `<div class="shelfbar"><b>${entries.length} ${entries.length === 1 ? "file" : "files"}</b><button class="chip sm" data-clear>Clear all</button></div>
           <div class="shelf">${entries.map((e, i) => `<div class="tile" data-i="${i}" role="button" tabindex="0" title="${esc(e.path)}">
            <div class="ficon" style="--h:${(Array.from(ext(e.name)).reduce((a, c) => a + c.charCodeAt(0), 0) * 47) % 360}">${ext(e.name)}</div><div class="fname">${esc(e.name)}</div>
            <div class="fact"><button class="chip sm" data-reveal>Show</button><button class="chip sm" data-rm>Remove</button></div></div>`).join("")}</div>`
        : `<div class="dropzone"><div class="empty-state">${icons.shelf}<b>Drop files here</b><span>Drag anything toward the top of the screen. Click a file to open it.</span></div></div>`;
      el.innerHTML = `<div class="shelfwrap${over ? " over" : ""}">${body}<div class="dropveil"><b>Release to add to the shelf</b></div></div>`;
    };
    el.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      if (t.closest("[data-clear]")) { entries = []; save("shelf", entries); draw(); return; }
      const tile = t.closest<HTMLElement>("[data-i]"); if (!tile) return;
      const en = entries[Number(tile.dataset.i)]; if (!en) return;
      if (t.closest("[data-rm]")) { entries = entries.filter((x) => x !== en); save("shelf", entries); draw(); }
      else if (t.closest("[data-reveal]")) bridge.reveal(en.path);
      else bridge.open(en.path);
    });
    const sub = () => draw(); subs.add(sub); draw();
    return () => { subs.delete(sub); };
  },
};

const hueOf = (n: string) => (Array.from(ext(n)).reduce((a, c) => a + c.charCodeAt(0), 0) * 47) % 360;
/** The smaller sizes: a plain list of the files, click to open. */
function mini(el: HTMLElement): () => void {
  const draw = () => {
    el.classList.toggle("over", over);
    el.innerHTML = `<div class="w-top"><span class="w-head">Shelf</span><span class="wlink tnum">${entries.length || ""}</span></div><div class="w-body">${entries.length ? entries.slice(0, 20).map((e, i) => `<div class="mrow" data-i="${i}" role="button" tabindex="0" title="Open ${esc(e.name)}"><span class="k fk" style="--h:${hueOf(e.name)}">${esc(ext(e.name).slice(0, 3))}</span><span class="mt">${esc(e.name)}</span><button class="ibtn" data-rm aria-label="Remove">${icons.x}</button></div>`).join("") : `<div class="mdrop">${icons.shelf}<span>Drop files here</span></div>`}</div>`;
  };
  const click = (e: Event) => {
    const t = e.target as HTMLElement, en = entries[Number(t.closest<HTMLElement>("[data-i]")?.dataset.i ?? -1)]; if (!en) return;
    if (t.closest("[data-rm]")) { entries = entries.filter((x) => x !== en); save("shelf", entries); subs.forEach((f) => f()); } else bridge.open(en.path);
  };
  el.addEventListener("click", click); subs.add(draw); draw();
  return () => { subs.delete(draw); el.removeEventListener("click", click); };
}
register({ id: "shelf", mount: (el, ctx, size) => (size === "f" ? shelf.mount(el, ctx) : mini(el)) });
