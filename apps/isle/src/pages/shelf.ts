import { bridge } from "../platform/bridge";
import { icons } from "../shell/icons";
import { esc } from "../shell/ui";
import { load, save } from "../shell/store";
import type { Page } from "./types";
import { dropActive } from "./drop";

interface Entry { path: string; name: string; at: number }
let entries: Entry[] = load<Entry[]>("shelf", []);
const subs = new Set<() => void>();
const nameOf = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;

export const shelfCount = () => entries.length;
export function startShelf(onDropped: (n: number) => void) {
  bridge.onDrop((paths) => {
    if (dropActive) return; // the Drop page is open: those files are being sent, not shelved
    const fresh = paths.filter((p) => !entries.some((e) => e.path === p)).map((p) => ({ path: p, name: nameOf(p), at: Date.now() }));
    if (!fresh.length) return;
    entries = [...fresh, ...entries].slice(0, 60); save("shelf", entries); subs.forEach((f) => f()); onDropped(fresh.length);
  });
}

const ext = (n: string) => (n.includes(".") ? n.split(".").pop()!.slice(0, 4).toUpperCase() : "FILE");

export const shelf: Page = {
  id: "shelf", name: "Shelf", icon: "shelf", width: 520, xl: 680,
  mount(el) {
    const draw = () => {
      el.innerHTML = entries.length ? `<div class="shelf">${entries.map((e, i) => `<div class="tile" data-i="${i}" role="button" tabindex="0" title="${esc(e.path)}">
        <div class="ficon">${ext(e.name)}</div><div class="fname">${esc(e.name)}</div>
        <div class="fact"><button class="chip sm" data-reveal>Show</button><button class="chip sm" data-rm>Remove</button></div></div>`).join("")}</div>`
        : `<div class="dropzone"><div class="empty-state">${icons.shelf}<b>Drop files here</b><span>Drag anything toward the top of the screen. Click a file to open it.</span></div></div>`;
    };
    el.addEventListener("click", (e) => {
      const t = e.target as HTMLElement, tile = t.closest<HTMLElement>("[data-i]"); if (!tile) return;
      const en = entries[Number(tile.dataset.i)]; if (!en) return;
      if (t.closest("[data-rm]")) { entries = entries.filter((x) => x !== en); save("shelf", entries); draw(); }
      else if (t.closest("[data-reveal]")) bridge.reveal(en.path);
      else bridge.open(en.path);
    });
    const sub = () => draw(); subs.add(sub); draw();
    return () => { subs.delete(sub); };
  },
};
