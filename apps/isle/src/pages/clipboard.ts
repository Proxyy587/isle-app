import { bridge } from "../platform/bridge";
import { glyph } from "../shell/glyphs";
import { icons } from "../shell/icons";
import { esc, holdWhileTyping, seg } from "../shell/ui";
import { load, save } from "../shell/store";
import { add, addImage, ago, expire, remove, togglePin, view, type Filter, type Item } from "./clipboard-model";
import { openShot } from "../shot/store";
import { register } from "../widgets/registry";
import type { Page, PageCtx } from "./types";

// History lives at module level and starts listening at boot (startClipboard), so items copied while the island is
// closed are still there when it opens.
let items: Item[] = load<Item[]>("clipboard", []);
let max = 50;
const subs = new Set<() => void>();
let ownImageAt = 0; // Isle itself just put a picture on the clipboard: do not record it a second time
let onCopied: ((t: string) => void) | null = null;
/** Saved pins come first. When storage is full, unpinned pictures give way (oldest first) so a pin is never what gets lost. */
function persist() {
  const keep = items.filter((i) => i.pinned).concat(items.filter((i) => !i.pinned).slice(0, max)).slice(0, 600);
  while (!save("clipboard", keep)) {
    const k = keep.findLastIndex((i) => !i.pinned && !!i.img);
    if (k < 0) { onCopied?.("Clipboard storage is full: unpin a picture"); return; }
    keep.splice(k, 1);
  }
}

export function startClipboard(opts: { max: number; keepMs: number }, toast: (t: string) => void, onShot?: (src: string, full: string) => void) {
  max = opts.max; onCopied = toast;
  items = expire(items, opts.keepMs);
  bridge.onClipboard((text) => { items = add(items, text, max); persist(); subs.forEach((f) => f()); });
  bridge.onClipboardImage((url, shot) => { if (Date.now() - ownImageAt < 2500) return; void shrink(url).then((img) => { full = { img, url }; if (shot) onShot?.(img, url); items = addImage(items, img, max); persist(); subs.forEach((f) => f()); }); });
}
/** The newest copied picture in its own size; older ones only as large as the history keeps them. */
let full: { img: string; url: string } | null = null;
export const fullOf = (img: string) => (full?.img === img ? full.url : img);
export function clearClipboard() { items = items.filter((i) => i.pinned); persist(); subs.forEach((f) => f()); }
/** The text copied last (voice). */
export const lastCopied = () => items.reduce<Item | null>((a, i) => (i.text && (!a || i.at > a.at) ? i : a), null)?.text ?? "";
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
async function toPng(url: string): Promise<Blob | null> {
  const im = new Image(); im.src = url; await im.decode();
  const c = document.createElement("canvas"); c.width = im.width; c.height = im.height; c.getContext("2d")!.drawImage(im, 0, 0);
  return new Promise((r) => c.toBlob(r, "image/png"));
}
/** For smart paste: what was copied, and a kept picture as PNG in base64. */
export const clipItems = (): readonly Item[] => items;
export async function pngOf(img: string): Promise<string> {
  const b = await toPng(img); if (!b) throw new Error("That picture could not be read");
  const url = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = no; r.readAsDataURL(b); });
  return url.slice(url.indexOf(",") + 1);
}
async function copyImage(url: string): Promise<boolean> {
  try {
    const blob = await toPng(url);
    if (!blob) return false; ownImageAt = Date.now(); await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]); return true;
  } catch { return false; }
}

/** A picture Isle made: it goes to the clipboard as it is, and to the history. The promise goes in as it is, or the press that asked would be over. */
export async function copyPicture(made: Promise<Blob>): Promise<boolean> {
  try {
    ownImageAt = Date.now(); await navigator.clipboard.write([new ClipboardItem({ "image/png": made })]); ownImageAt = Date.now();
    const b = await made, url = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = no; r.readAsDataURL(b); }), img = await shrink(url);
    full = { img, url }; items = addImage(items, img, max); persist(); subs.forEach((f) => f()); return true;
  } catch { return false; }
}

const FILTERS: [Filter, string][] = [["all", "All"], ["pinned", "Pinned"], ["image", "Images"], ["link", "Links"], ["text", "Text"], ["code", "Code"], ["color", "Colors"]];

export const clipboard: Page = {
  id: "clipboard", name: "Clipboard", icon: "clipboard", width: 500, xl: 680,
  mount(el, ctx) {
    let filter: Filter = "all", q = "", sel: string | null = null;
    /** Images tab: tiles or the plain list (remembered). `viewing`: the picture open in the viewer. */
    let tiles = load<boolean>("clipboard.tiles", true), viewing: string | null = null;
    el.innerHTML = `<div class="clip"><div class="clip-top"><div data-f></div><div class="searchbox">${icons.search}<input class="search" placeholder="Search" aria-label="Search clipboard"></div><div data-v></div></div>
      <div class="clip-body"><div class="clip-list" data-list></div><div class="preview xonly" data-prev></div></div><div class="iview" data-iview hidden></div></div>`;
    const clipEl = el.querySelector<HTMLElement>(".clip")!, iview = el.querySelector<HTMLElement>("[data-iview]")!;
    const list = el.querySelector<HTMLElement>("[data-list]")!, prev = el.querySelector<HTMLElement>("[data-prev]")!;
    const input = el.querySelector<HTMLInputElement>(".search")!;
    const fs = seg(FILTERS.map(([id, label]) => ({ id, label })), filter, (id) => { filter = id as Filter; fs.set(id); list.scrollTop = 0; draw(); vs.place(); }, "sm");
    const vs = seg([{ id: "tiles", title: "Tiles", icon: icons.widgets }, { id: "list", title: "List", icon: icons.list }], tiles ? "tiles" : "list", (id) => { tiles = id === "tiles"; vs.set(id); save("clipboard.tiles", tiles); ctx.haptic("tick"); draw(); }, "sm vseg");
    el.querySelector("[data-v]")!.replaceWith(vs.el);
    el.querySelector("[data-f]")!.replaceWith(fs.el);
    const release = holdWhileTyping(input, ctx.hold);
    input.addEventListener("input", () => { q = input.value; draw(); });
    const drawPrev = (rows: Item[]) => {
      const it = rows.find((i) => i.id === sel) ?? rows[0];
      if (!it) { prev.innerHTML = `<div class="empty-state">${icons.clipboard}<span>Select an item to preview it</span></div>`; return; }
      prev.innerHTML = `<span class="label">${it.kind.toUpperCase()} · ${ago(it.at)}</span>${it.kind === "color" ? `<div class="big-sw" style="background:${esc(it.text.trim())}"></div>` : ""}${it.img ? `<img class="pimg" alt="Copied image" src="${it.img}">` : `<pre>${esc(it.text.slice(0, 1200))}</pre>`}
        <div class="chips"><button class="chip sm pri" data-copy="${it.id}">Copy</button><button class="chip sm" data-pinp="${it.id}">${it.pinned ? "Unpin" : "Pin"}</button><button class="chip sm warn" data-delp="${it.id}">Remove</button></div>`;
    };
    const pinBtn = (i: Item) => `<button class="ibtn pin" data-pin title="${i.pinned ? "Unpin" : "Pin"}" aria-label="${i.pinned ? "Unpin" : "Pin"}" aria-pressed="${i.pinned}">${icons.pin}</button>`;
    const wandBtn = `<button class="ibtn" data-wand title="Beautify" aria-label="Beautify">${glyph("wand")}</button>`, dress = (it: Item) => { void openShot({ url: fullOf(it.img!) }).catch((e) => ctx.toast(String(e))); ctx.goto("w:shot"); };
    const rowsNow = () => view(items, filter, filter === "image" ? "" : q); // pictures have no words to search
    const pictures = () => rowsNow().filter((i) => i.img);

    // ---- viewer: one picture as large as the page allows, with the ones before and after it
    const drawViewer = () => {
      const pics = pictures(), at = pics.findIndex((i) => i.id === viewing), it = pics[at];
      if (!it) viewing = null;
      clipEl.classList.toggle("viewing", !!it); iview.hidden = !it;
      if (!it) { iview.innerHTML = ""; return; }
      iview.innerHTML = `<div class="iv-bar"><button class="ibtn" data-close title="Back" aria-label="Back to the list">${icons.left}</button><span class="dim tnum">${at + 1} of ${pics.length} · ${ago(it.at)}</span>
        <span class="iv-acts">${wandBtn}<button class="ibtn" data-copy title="Copy" aria-label="Copy">${icons.copy}</button>${pinBtn(it)}<button class="ibtn" data-del title="Remove" aria-label="Remove">${icons.x}</button></span></div>
        <div class="iv-stage"><img alt="Copied image" src="${it.img}">${pics.length > 1 ? `<button class="iv-nav l" data-step="-1" aria-label="Previous image">${icons.left}</button><button class="iv-nav r" data-step="1" aria-label="Next image">${icons.right}</button>` : ""}</div>`;
    };
    const openViewer = (id: string | null) => { viewing = id; ctx.haptic("tick"); drawViewer(); if (!id) fs.place(); };
    const step = (d: number) => { const pics = pictures(), at = pics.findIndex((i) => i.id === viewing); if (at >= 0 && pics.length > 1) openViewer(pics[(at + d + pics.length) % pics.length]!.id); };
    iview.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>("button"), it = items.find((i) => i.id === viewing); if (!b || !it) return;
      if ("close" in b.dataset) openViewer(null);
      else if (b.dataset.step) step(Number(b.dataset.step));
      else if ("wand" in b.dataset) dress(it);
      else if ("copy" in b.dataset) copyIt(it);
      else if ("pin" in b.dataset) { items = togglePin(items, it.id); persist(); ctx.haptic("tick"); draw(); }
      else if ("del" in b.dataset) { const pics = pictures(), at = pics.findIndex((i) => i.id === it.id); viewing = (pics[at + 1] ?? pics[at - 1])?.id ?? null; items = remove(items, it.id); persist(); draw(); }
    });
    // Before the island's own keys: Escape goes back to the pictures first, not straight out of Isle.
    const onKey = (e: KeyboardEvent) => {
      if (!viewing || !ctx.isOpen()) return;
      if (e.key === "Escape") openViewer(null); else if (e.key === "ArrowLeft") step(-1); else if (e.key === "ArrowRight") step(1); else return;
      e.preventDefault(); e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);

    const draw = () => {
      const rows = rowsNow(), asTiles = filter === "image" && tiles;
      clipEl.classList.toggle("pics", filter === "image"); clipEl.classList.toggle("tiled", asTiles && rows.length > 0);
      drawViewer();
      if (asTiles && rows.length) {
        list.innerHTML = rows.map((i) => `<div class="ctile" data-id="${i.id}"><button class="ctile-img" data-view title="View" aria-label="View image from ${ago(i.at)} ago"><img alt="" src="${i.img}"></button>
          <span class="when tnum">${ago(i.at)}</span><span class="ctile-acts">${wandBtn}<button class="ibtn" data-copy title="Copy" aria-label="Copy">${icons.copy}</button>${pinBtn(i)}<button class="ibtn" data-del title="Remove" aria-label="Remove">${icons.x}</button></span></div>`).join("");
        return;
      }
      list.innerHTML = rows.length ? rows.map((i) => `<div class="crow${i.id === (sel ?? rows[0]?.id) && ctx.expanded() ? " sel" : ""}" data-id="${i.id}" role="button" tabindex="0" title="Click to copy again">
        ${i.img ? `<button class="cthumb-b" data-view title="View" aria-label="View image"><img class="cthumb2" alt="" src="${i.img}"></button>` : i.kind === "color" ? `<i class="sw-c" style="background:${esc(i.text.trim())}"></i>` : `<span class="k k-${i.kind}">${i.kind === "link" ? "↗" : i.kind === "code" ? "{}" : "Aa"}</span>`}
        <span class="ct">${i.img ? "Image" : esc(i.text.split("\n")[0]!.slice(0, 120))}</span><span class="when tnum">${ago(i.at)}</span>
        ${pinBtn(i)}
        <button class="ibtn" data-del title="Remove" aria-label="Remove">${icons.x}</button></div>`).join("")
        : `<div class="empty-state">${icons.clipboard}<b>${!items.length ? "Nothing copied yet" : filter === "pinned" && !q ? "Nothing pinned yet" : "Nothing matches"}</b><span>${!items.length ? "Copy something and it lands here." : filter === "pinned" && !q ? "Press the pin on any item to keep it here." : "Try another filter or search."}</span></div>`;
      drawPrev(rows);
    };
    const copyIt = (it: Item) => { if (it.img) { void copyImage(it.img).then((ok) => onCopied?.(ok ? "Copied" : "Could not copy the image")); items = addImage(items, it.img, max); persist(); draw(); return; } bridge.copy(it.text); items = add(items, it.text, max); persist(); onCopied?.("Copied"); draw(); };
    list.addEventListener("click", (e) => {
      const t = e.target as HTMLElement, row = t.closest<HTMLElement>("[data-id]"); if (!row) return;
      const id = row.dataset.id!;
      if (t.closest("[data-pin]")) { items = togglePin(items, id); persist(); ctx.haptic("tick"); draw(); }
      else if (t.closest("[data-del]")) { items = remove(items, id); persist(); draw(); }
      else if (t.closest("[data-view]")) openViewer(id);
      else if (t.closest(".ctile")) { const it = items.find((i) => i.id === id); if (it && t.closest("[data-wand]")) dress(it); else if (it && t.closest("[data-copy]")) copyIt(it); }
      else if (ctx.expanded()) { sel = id; draw(); }
      else { const it = items.find((i) => i.id === id); if (it) copyIt(it); }
    });
    list.addEventListener("dblclick", (e) => { if ((e.target as HTMLElement).closest("button")) return; const row = (e.target as HTMLElement).closest<HTMLElement>("[data-id]"); const it = row && items.find((i) => i.id === row.dataset.id); if (it) copyIt(it); });
    prev.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>("button"); if (!b) return; const d = b.dataset;
      const it = items.find((i) => i.id === (d.copy ?? d.pinp ?? d.delp)); if (!it) return;
      if (d.copy) copyIt(it); else if (d.pinp) { items = togglePin(items, it.id); persist(); draw(); } else { items = remove(items, it.id); persist(); sel = null; draw(); }
    });
    const sub = () => draw(); subs.add(sub); draw();
    const off = ctx.onExpand(() => { draw(); fs.place(); vs.place(); });
    return () => { subs.delete(sub); off(); window.removeEventListener("keydown", onKey, true); release(); };
  },
};

/** The smaller sizes: the latest things you copied, one click to copy again. */
function mini(el: HTMLElement, ctx: PageCtx): () => void {
  el.innerHTML = `<div class="w-top"><span class="w-head">Clipboard</span><button class="wlink tnum" data-all></button></div><div class="w-body mclip" data-l></div>`;
  const l = el.querySelector<HTMLElement>("[data-l]")!, all = el.querySelector<HTMLElement>("[data-all]")!;
  const draw = () => {
    const rows = view(items, "all", "").slice(0, 20); all.textContent = items.length ? String(items.length) : ""; all.title = "Open Clipboard";
    l.innerHTML = rows.length ? rows.map((i) => `<button class="mrow" data-id="${i.id}" title="Copy again">${i.img ? `<img alt="" src="${i.img}">` : i.kind === "color" ? `<i class="sw-c" style="background:${esc(i.text.trim())}"></i>` : `<span class="k k-${i.kind}">${i.kind === "link" ? "↗" : i.kind === "code" ? "{}" : "Aa"}</span>`}<span class="mt">${i.img ? "Image" : esc(i.text.trim().split("\n")[0]!.slice(0, 90))}</span></button>`).join("") : `<span class="w-empty">Copy something and it lands here</span>`;
  };
  l.addEventListener("click", (e) => {
    const it = items.find((i) => i.id === (e.target as HTMLElement).closest<HTMLElement>("[data-id]")?.dataset.id); if (!it) return;
    if (it.img) void copyImage(it.img).then((ok) => ctx.toast(ok ? "Copied" : "Could not copy the image")); else { bridge.copy(it.text); ctx.toast("Copied"); }
  });
  all.addEventListener("click", () => ctx.goto("clipboard"));
  subs.add(draw); draw(); return () => { subs.delete(draw); };
}
register({ id: "clipboard", mount: (el, ctx, size) => (size === "f" ? clipboard.mount(el, ctx) : mini(el, ctx)) });
