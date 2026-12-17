import { bridge } from "../platform/bridge";
import { icons } from "../shell/icons";
import { esc, seg } from "../shell/ui";
import { load, save } from "../shell/store";
import { add, addImage, ago, expire, remove, togglePin, view, type Filter, type Item } from "./clipboard-model";
import type { Page } from "./types";

// History lives at module level and starts listening at boot (startClipboard), so items copied while the island is
// closed are still there when it opens.
let items: Item[] = load<Item[]>("clipboard", []);
let max = 50;
const subs = new Set<() => void>();
let onCopied: ((t: string) => void) | null = null;
const persist = () => save("clipboard", items.filter((i) => i.pinned).concat(items.filter((i) => !i.pinned).slice(0, max)).slice(0, 600));

export function startClipboard(opts: { max: number; keepMs: number }, toast: (t: string) => void) {
  max = opts.max; onCopied = toast;
  items = expire(items, opts.keepMs);
  bridge.onClipboard((text) => { items = add(items, text, max); persist(); subs.forEach((f) => f()); });
  bridge.onClipboardImage((url) => { void shrink(url).then((img) => { items = addImage(items, img, max); persist(); subs.forEach((f) => f()); }); });
}
export function clearClipboard() { items = items.filter((i) => i.pinned); persist(); subs.forEach((f) => f()); }
export const clipCount = () => items.length;
export function configureClipboard(m: number) { max = m; items = add(items.slice(), "", m); }

/** Downscale a copied image to a 960 px JPEG, so history stays small. */
function shrink(url: string): Promise<string> {
  return new Promise((res) => {
    const im = new Image();
    im.onload = () => { const k = Math.min(1, 960 / Math.max(im.width, im.height)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k)); const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); res(c.toDataURL("image/jpeg", 0.82)); };
    im.onerror = () => res(url); im.src = url;
  });
}
async function copyImage(url: string): Promise<boolean> {
  try {
    const im = new Image(); im.src = url; await im.decode();
    const c = document.createElement("canvas"); c.width = im.width; c.height = im.height; c.getContext("2d")!.drawImage(im, 0, 0);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
    if (!blob) return false; await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]); return true;
  } catch { return false; }
}

const FILTERS: [Filter, string][] = [["all", "All"], ["pinned", "Pinned"], ["image", "Images"], ["link", "Links"], ["text", "Text"], ["code", "Code"], ["color", "Colors"]];

export const clipboard: Page = {
  id: "clipboard", name: "Clipboard", icon: "clipboard", width: 380, xl: 680,
  mount(el, ctx) {
    let filter: Filter = "all", q = "", sel: string | null = null;
    el.innerHTML = `<div class="clip"><div class="clip-top"><div data-f></div><div class="searchbox">${icons.search}<input class="search" placeholder="Search" aria-label="Search clipboard"></div></div>
      <div class="clip-body"><div class="clip-list" data-list></div><div class="preview xonly" data-prev></div></div></div>`;
    const list = el.querySelector<HTMLElement>("[data-list]")!, prev = el.querySelector<HTMLElement>("[data-prev]")!;
    const input = el.querySelector<HTMLInputElement>(".search")!;
    const fs = seg(FILTERS.map(([id, label]) => ({ id, label })), filter, (id) => { filter = id as Filter; fs.set(id); draw(); }, "sm");
    el.querySelector("[data-f]")!.replaceWith(fs.el);
    let release: (() => void) | null = null;
    input.addEventListener("focus", () => { release = ctx.hold(); });
    input.addEventListener("blur", () => { release?.(); release = null; });
    input.addEventListener("input", () => { q = input.value; draw(); });
    const drawPrev = (rows: Item[]) => {
      const it = rows.find((i) => i.id === sel) ?? rows[0];
      if (!it) { prev.innerHTML = `<div class="empty-state">${icons.clipboard}<span>Select an item to preview it</span></div>`; return; }
      prev.innerHTML = `<span class="label">${it.kind.toUpperCase()} · ${ago(it.at)}</span>${it.kind === "color" ? `<div class="big-sw" style="background:${esc(it.text.trim())}"></div>` : ""}${it.img ? `<img class="pimg" alt="Copied image" src="${it.img}">` : `<pre>${esc(it.text.slice(0, 1200))}</pre>`}
        <div class="chips"><button class="chip sm pri" data-copy="${it.id}">Copy</button><button class="chip sm" data-pinp="${it.id}">${it.pinned ? "Unpin" : "Pin"}</button><button class="chip sm warn" data-delp="${it.id}">Remove</button></div>`;
    };
    const draw = () => {
      const rows = view(items, filter, q);
      list.innerHTML = rows.length ? rows.map((i) => `<div class="crow${i.id === (sel ?? rows[0]?.id) && ctx.expanded() ? " sel" : ""}" data-id="${i.id}" role="button" tabindex="0" title="Click to copy again">
        ${i.img ? `<img class="cthumb2" alt="" src="${i.img}">` : i.kind === "color" ? `<i class="sw-c" style="background:${esc(i.text.trim())}"></i>` : `<span class="k k-${i.kind}">${i.kind === "link" ? "↗" : i.kind === "code" ? "{}" : "Aa"}</span>`}
        <span class="ct">${i.img ? "Image" : esc(i.text.split("\n")[0]!.slice(0, 120))}</span><span class="when tnum">${ago(i.at)}</span>
        <button class="ibtn pin" data-pin aria-label="${i.pinned ? "Unpin" : "Pin"}" aria-pressed="${i.pinned}">${icons.star}</button>
        <button class="ibtn" data-del aria-label="Remove">${icons.x}</button></div>`).join("")
        : `<div class="empty-state">${icons.clipboard}<b>${items.length ? "Nothing matches" : "Nothing copied yet"}</b><span>${items.length ? "Try another filter or search." : "Copy something and it lands here."}</span></div>`;
      drawPrev(rows);
    };
    const copyIt = (it: Item) => { if (it.img) { void copyImage(it.img).then((ok) => onCopied?.(ok ? "Copied" : "Could not copy the image")); items = addImage(items, it.img, max); persist(); draw(); return; } bridge.copy(it.text); items = add(items, it.text, max); persist(); onCopied?.("Copied"); draw(); };
    list.addEventListener("click", (e) => {
      const t = e.target as HTMLElement, row = t.closest<HTMLElement>("[data-id]"); if (!row) return;
      const id = row.dataset.id!;
      if (t.closest("[data-pin]")) { items = togglePin(items, id); persist(); ctx.haptic("tick"); draw(); }
      else if (t.closest("[data-del]")) { items = remove(items, id); persist(); draw(); }
      else if (ctx.expanded()) { sel = id; draw(); }
      else { const it = items.find((i) => i.id === id); if (it) copyIt(it); }
    });
    list.addEventListener("dblclick", (e) => { const row = (e.target as HTMLElement).closest<HTMLElement>("[data-id]"); const it = row && items.find((i) => i.id === row.dataset.id); if (it) copyIt(it); });
    prev.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>("button"); if (!b) return; const d = b.dataset;
      const it = items.find((i) => i.id === (d.copy ?? d.pinp ?? d.delp)); if (!it) return;
      if (d.copy) copyIt(it); else if (d.pinp) { items = togglePin(items, it.id); persist(); draw(); } else { items = remove(items, it.id); persist(); sel = null; draw(); }
    });
    const sub = () => draw(); subs.add(sub); draw();
    const off = ctx.onExpand(() => { draw(); fs.place(); });
    return () => { subs.delete(sub); off(); release?.(); };
  },
};
