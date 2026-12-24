// The customise window: right-click anywhere on the island. Two panels that never look alike: on the left the shelf of widgets,
// sorted by kind, each named above its picture; on the right your screens and the one you are arranging, drawn with the same
// grid it will use. Everything happens on a draft with its own undo. Done or a click outside saves it, Cancel and Escape do not.
import { GROUPS, SIZE_NAME, entry, type CatalogEntry, type Size } from "../widgets/catalog";
import { allWidgets } from "../widgets/registry";
import { SCREEN_GLYPHS, glyph, type GlyphName } from "../shell/glyphs";
import { grid, mountCell, previewCtx } from "../shell/grid";
import { MAX_SCREENS, addItem, addScreen, blankScreens, defaultScreens, moveItem, moveScreen, patchScreen, removeItem, removeScreen, resizeItem, type Item, type Screen } from "../shell/screens";
import { screens } from "../shell/screenstore";
import { bridge } from "../platform/bridge";
import { esc } from "../shell/ui";
import type { Page } from "./types";

/** Native width of the canvas grid (the extended view) and of one column, before scaling. */
const CANVAS_W = 680, GAP = 12, COL = (CANVAS_W - 2 * GAP) / 3;
let openOn: string | null = null;
export const editScreen = (id: string | null) => { openOn = id; };

export const editorPage: Page = {
  id: "edit", name: "Customise", icon: "layout", width: 760, alone: true,
  mount(el, ctx) {
    const start = screens.all(), pctx = previewCtx(ctx), release = ctx.hold();
    let draft: Screen[] = start, cur = (start.find((s) => s.id === openOn) ?? screens.visible()[0] ?? start[0]!).id;
    let sel: string | null = null, picking = false, dragged = false, stopDrag: (() => void) | null = null;
    const back = cur, past: { list: Screen[]; cur: string }[] = [];
    el.innerHTML = `<div class="ed">
      <div class="ed-top"><b class="ed-title">${glyph("layout")}Customise</b><span class="ed-tip">Click outside to save and close</span>
        <span class="ed-over"><button class="wlink" data-over aria-expanded="false" aria-haspopup="true">Start over</button><span class="ed-pop" data-pop hidden><button data-restore><b>Default layout</b><small>Isle's own screens again</small></button><button data-wipe><b>Remove everything</b><small>One empty screen</small></button></span></span>
        <button class="ibtn" data-undo aria-label="Undo" title="Undo">${glyph("undo")}</button><button class="chip" data-cancel title="Close without saving (Esc)">Cancel</button><button class="chip pri" data-done>Done</button></div>
      <div class="ed-body">
        <aside class="ed-side" aria-label="Widgets to add"><header class="ed-hd"><b>Widgets</b><span>Click to add, or drag across</span></header>
          <nav class="ed-kinds" data-chips aria-label="Kinds of widget"></nav><div class="ed-gal" data-gal></div></aside>
        <section class="ed-main" aria-label="Your screens"><header class="ed-hd"><b>Your screens</b><span data-count></span></header>
          <div class="ed-tabs" data-tabs role="tablist" aria-label="Screens"></div>
          <div class="ed-screen"><div class="ed-name"><button class="ed-ico" data-pick aria-label="Change the icon" title="Change the icon"></button><input data-name maxlength="18" spellcheck="false" autocomplete="off" aria-label="Screen name" title="Rename this screen"><button class="ibtn" data-delscreen aria-label="Delete this screen" title="Delete this screen">${glyph("trash")}</button></div>
          <div class="ed-canvas" data-canvas><div class="ed-zoom" data-zoom></div><div class="ed-empty" data-empty hidden>${glyph("layout")}<b>Nothing here yet</b><span>Pick a widget on the left</span></div></div>
          <div class="ed-icons" data-icons hidden></div></div>
          <div class="ed-foot"><label><button class="sw" role="switch" data-tab-on aria-label="Show a tab for this screen"></button><span>Show in the dock</span></label><label title="The normal view shows only the first widget. Expanding shows the rest"><button class="sw" role="switch" data-peek aria-label="Start small"></button><span>Start with the first widget only</span></label></div></section>
      </div></div>`;
    const $ = <T extends HTMLElement>(s: string) => el.querySelector<T>(s)!;
    const tabs = $("[data-tabs]"), chips = $("[data-chips]"), gal = $("[data-gal]"), canvas = $("[data-canvas]"), zoom = $("[data-zoom]"), nameIn = $<HTMLInputElement>("[data-name]"), icons = $("[data-icons]");
    const now = (l = draft) => l.find((s) => s.id === cur)!;
    const reduce = () => ctx.settings.reduceMotion === "on" || (ctx.settings.reduceMotion === "system" && matchMedia("(prefers-reduced-motion: reduce)").matches);

    // ---- draft and undo
    const commit = (next: Screen[], on = cur) => {
      if (next === draft) return;
      past.push({ list: draft, cur }); if (past.length > 60) past.shift();
      draft = next; cur = draft.some((s) => s.id === on) ? on : draft[0]!.id; paint();
    };
    const undo = () => { const p = past.pop(); if (!p) return; draft = p.list; cur = draft.some((s) => s.id === p.cur) ? p.cur : draft[0]!.id; sel = null; paint(); };
    const leave = (keep: boolean) => {
      nameIn.blur(); // a name still being typed counts
      if (keep && draft !== start) { screens.set(draft); ctx.toast("Saved"); }
      const id = keep ? cur : back, s = screens.get(id);
      ctx.goto(s && !s.hidden ? id : screens.ids()[0]!);
    };

    // ---- the canvas: the real grid, drawn smaller, with handles
    const g = grid(pctx, (cell, i) => {
      cell.tabIndex = 0; cell.setAttribute("role", "group");
      const c = entry(i.w)!; cell.setAttribute("aria-label", `${c.name}, ${SIZE_NAME[i.s]}`);
      for (const k of [...cell.children]) (k as HTMLElement).inert = true;
      const h = document.createElement("div"); h.className = "ed-h";
      h.innerHTML = `<span class="ed-tag">${glyph(c.glyph)}${esc(c.name)}</span><button class="ed-x" data-rm aria-label="Remove ${esc(c.name)}">${glyph("x")}</button>${c.sizes.length > 1 ? `<span class="ed-sizes">${c.sizes.map((s) => `<button data-size="${s}" aria-pressed="${s === i.s}" title="${SIZE_NAME[s]}">${s === "f" ? "Full" : s.toUpperCase()}</button>`).join("")}</span>` : ""}`;
      cell.append(h);
    });
    g.el.classList.add("cols3"); g.el.style.width = `${CANVAS_W}px`; zoom.append(g.el);
    const fit = () => { const k = Math.min(1, (canvas.clientWidth - 4) / CANVAS_W); g.el.style.transform = `scale(${k})`; g.el.style.setProperty("--inv", String(1 / k)); zoom.style.height = `${Math.ceil(g.el.offsetHeight * k)}px`; };
    const ro = new ResizeObserver(fit); ro.observe(canvas); ro.observe(g.el);
    const paintCanvas = (list = draft, hold: string | null = null) => {
      const s = now(list), was = new Map([...g.el.children].map((c) => [(c as HTMLElement).dataset.w!, [(c as HTMLElement).offsetLeft, (c as HTMLElement).offsetTop] as const]));
      g.set(s.items);
      for (const c of [...g.el.children] as HTMLElement[]) {
        const id = c.dataset.w!, p = was.get(id);
        c.classList.toggle("sel", id === sel); c.classList.toggle("lift", id === hold);
        if (reduce()) continue;
        c.getAnimations().forEach((a) => a.cancel());
        const dx = p ? p[0] - c.offsetLeft : 0, dy = p ? p[1] - c.offsetTop : 0;
        if (dx || dy) c.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }], { duration: 240, easing: "cubic-bezier(.3,.7,.3,1)" });
        else if (!p && was.size) c.animate([{ opacity: 0, transform: "scale(.92)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: "ease-out" });
      }
      $("[data-empty]").hidden = s.items.length > 0; fit();
    };

    /** Where a widget has to stand in the list to end up under the pointer: every place is tried on the real grid, so rows, gaps and
     *  sizes are what they will be. It stays where it is while the pointer is still over it, or two widgets would trade places forever. */
    const spot = (w: string, list: Item[], x: number, y: number): number => {
      const r = g.el.getBoundingClientRect(), k = r.width / CANVAS_W || 1, px = (x - r.left) / k, py = (y - r.top) / k, me = g.cell(w); if (!me) return -1;
      const gap = () => { const l = me.offsetLeft, t = me.offsetTop, w2 = me.offsetWidth, h = me.offsetHeight; return Math.hypot(Math.max(l - px, 0, px - l - w2), 4 * Math.max(t - py, 0, py - t - h)) * 1000 + Math.hypot(l + w2 / 2 - px, t + h / 2 - py); };
      const mine = list.findIndex((i) => i.w === w), rest = list.filter((i) => i.w !== w); let best = mine, low = gap(); if (low < 1000) return mine;
      for (let n = 0; n <= rest.length; n++) {
        if (n === mine) continue; [...rest.slice(0, n), { w }, ...rest.slice(n)].forEach((i, o) => { const c = g.cell(i.w); if (c) c.style.order = String(o); });
        const d = gap(); if (d < low - 1) { low = d; best = n; }
      }
      for (const i of list) { const c = g.cell(i.w); if (c) c.style.order = ""; } return best;
    };
    /** What follows the pointer: the widget itself, a little smaller. */
    const lifted = (w: string, from: HTMLElement | undefined): HTMLElement => {
      const c = entry(w)!, box = document.createElement("div"); box.className = "ed-ghost";
      if (!from) { box.innerHTML = `<i class="wico" style="--tint:${c.tint}">${glyph(c.glyph)}</i>${esc(c.name)}`; return box; }
      const r = from.getBoundingClientRect(), k = r.width / from.offsetWidth || 1, copy = from.cloneNode(true) as HTMLElement, to = copy.querySelectorAll("canvas");
      from.querySelectorAll("canvas").forEach((a, i) => { try { to[i]!.getContext("2d")!.drawImage(a, 0, 0); } catch { /* an empty picture */ } });
      copy.querySelector(".ed-h")?.remove(); copy.classList.remove("sel", "lift"); Object.assign(copy.style, { width: `${from.offsetWidth}px`, height: `${from.offsetHeight}px`, transform: `scale(${k})`, transformOrigin: "0 0", position: "absolute", left: "0", top: "0" });
      box.className = "ed-ghost pic"; Object.assign(box.style, { width: `${r.width}px`, height: `${r.height}px` }); box.append(copy); return box;
    };

    // ---- everything around it
    const paintTabs = () => {
      tabs.innerHTML = draft.map((s) => `<button class="ed-tab${s.hidden ? " off" : ""}" role="tab" data-tab="${s.id}" aria-selected="${s.id === cur}" title="${s.hidden ? "Not in the dock" : "Drag to reorder"}">${glyph(s.icon)}<span>${esc(s.name)}</span></button>`).join("") + (draft.length < MAX_SCREENS ? `<button class="ed-tab add" data-addscreen aria-label="Add a screen" title="Add a screen">${glyph("plus")}</button>` : "");
      const show = () => tabs.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
      show(); requestAnimationFrame(show); // again once the page has its width
    };
    const paint = () => {
      const s = now(); paintTabs(); paintCanvas();
      $("[data-pick]").innerHTML = glyph(s.icon);
      if (document.activeElement !== nameIn) nameIn.value = s.name;
      $("[data-count]").textContent = s.items.length ? `${s.items.length} ${s.items.length === 1 ? "widget" : "widgets"}` : "";
      $("[data-tab-on]").setAttribute("aria-checked", String(!s.hidden)); $("[data-peek]").setAttribute("aria-checked", String(!!s.peek));
      $<HTMLButtonElement>("[data-delscreen]").disabled = removeScreen(draft, cur) === draft;
      $<HTMLButtonElement>("[data-undo]").disabled = !past.length;
      icons.hidden = !picking;
      if (picking) icons.innerHTML = SCREEN_GLYPHS.map((n) => `<button data-icon="${n}" aria-label="${n}" aria-pressed="${n === s.icon}">${glyph(n)}</button>`).join("");
      const on = new Set(s.items.map((i) => i.w));
      gal.querySelectorAll<HTMLElement>("[data-add]").forEach((b) => { const u = on.has(b.dataset.add!); b.classList.toggle("used", u); b.setAttribute("aria-label", `${u ? "Already here" : "Add"}: ${entry(b.dataset.add!)!.name}`); });
    };

    // ---- the gallery: live widgets at the size they are added at, built only when scrolled into view
    const live = new Map<HTMLElement, () => void>();
    const io = new IntersectionObserver((list) => {
      for (const x of list) {
        const box = x.target as HTMLElement; if (!x.isIntersecting || live.has(box)) continue;
        const c = entry(box.dataset.prev!)!, size: Size = c.size === "f" || c.size === "l" ? "m" : c.size, m = mountCell({ w: c.id, s: c.sizes.includes(size) ? size : c.size }, pctx);
        const w = Math.min(1, box.clientWidth / (size === "s" ? COL : 2 * COL + GAP));
        m.el.style.width = `${size === "s" ? COL : 2 * COL + GAP}px`; m.el.style.transform = `scale(${w})`; m.el.inert = true;
        box.append(m.el); live.set(box, m.off);
      }
    }, { root: gal, rootMargin: "120px" });
    const dropLive = () => { io.disconnect(); live.forEach((off) => off()); live.clear(); };
    const card = (c: CatalogEntry) => `<button class="gw" data-add="${c.id}"><span class="gw-c"><i class="wico" style="--tint:${GROUPS.find((x) => x.id === c.group)!.tint}">${glyph(c.glyph)}</i><span><b>${esc(c.name)}</b><small>${esc(c.about)}</small></span><i class="gw-add" aria-hidden="true">${glyph("plus")}</i></span><span class="gw-p ${c.size === "s" ? "p-s" : ""}" data-prev="${c.id}"></span></button>`;
    const paintGallery = () => {
      chips.innerHTML = GROUPS.map((x) => `<button data-group="${x.id}"><i class="wico" style="--tint:${x.tint}">${glyph(x.glyph)}</i>${x.name}</button>`).join("");
      gal.innerHTML = GROUPS.map((x) => `<div class="gal-g" data-g="${x.id}"><h4 style="--tint:${x.tint}">${x.name}<span>${x.about}</span></h4>${allWidgets().filter((c) => c.group === x.id).map(card).join("")}</div>`).join("");
      gal.querySelectorAll("[data-prev]").forEach((b) => io.observe(b));
    };

    /** One long gallery; the names above it jump to a kind and follow along as you scroll. */
    const spy = () => { const at = [...gal.children].filter((g) => (g as HTMLElement).offsetTop <= gal.scrollTop + 40 || (g === gal.lastElementChild && gal.scrollTop + gal.clientHeight >= gal.scrollHeight - 4)).pop() as HTMLElement | undefined; chips.querySelectorAll<HTMLElement>("[data-group]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.group === at?.dataset.g))); };
    gal.addEventListener("scroll", spy, { passive: true });

    const over = (on: boolean) => { $("[data-pop]").hidden = !on; $("[data-over]").setAttribute("aria-expanded", String(on)); };
    // ---- a click outside: what was changed is kept, and the island is its normal self again
    const unwatch = bridge.onOutside(() => { if (!stopDrag) leave(true); });
    // ---- clicks
    el.addEventListener("click", (e) => {
      if (dragged) { dragged = false; return; }
      const t = e.target as HTMLElement, d = (a: string) => t.closest<HTMLElement>(`[data-${a}]`);
      const cell = t.closest<HTMLElement>("[data-canvas] .scell"), was = picking; if (!d("icons") && !d("pick")) picking = false; if (!d("over")) over(false);
      if (d("done")) leave(true);
      else if (d("cancel")) leave(false);
      else if (d("over")) over(!!$("[data-pop]").hidden);
      else if (d("undo")) undo();
      else if (d("addscreen")) { const r = addScreen(draft); if (r.id) { sel = null; commit(r.list, r.id); requestAnimationFrame(() => { nameIn.focus(); nameIn.select(); }); } }
      else if (d("tab")) { cur = d("tab")!.dataset.tab!; sel = null; paint(); canvas.scrollTop = 0; }
      else if (d("group")) { const to = gal.querySelector<HTMLElement>(`[data-g="${d("group")!.dataset.group}"]`)!; gal.scrollTo({ top: to.offsetTop, behavior: reduce() ? "auto" : "smooth" }); }
      else if (d("add")) {
        const w = d("add")!.dataset.add!;
        if (now().items.some((i) => i.w === w)) { sel = w; paintCanvas(); } else { sel = w; commit(addItem(draft, cur, w)); }
        g.cell(w)?.scrollIntoView({ block: "nearest", behavior: reduce() ? "auto" : "smooth" });
      }
      else if (d("rm") && cell) { sel = null; commit(removeItem(draft, cur, cell.dataset.w!)); }
      else if (d("size") && cell) { sel = cell.dataset.w!; commit(resizeItem(draft, cur, sel, d("size")!.dataset.size as Size)); }
      else if (cell) { sel = sel === cell.dataset.w ? null : cell.dataset.w!; paintCanvas(); }
      else if (d("pick")) { picking = !picking; paint(); }
      else if (d("icon")) { picking = false; commit(patchScreen(draft, cur, { icon: d("icon")!.dataset.icon as GlyphName })); paint(); }
      else if (d("delscreen")) { sel = null; commit(removeScreen(draft, cur)); }
      else if (d("tab-on")) { const next = patchScreen(draft, cur, { hidden: !now().hidden }); if (next === draft) ctx.toast("Keep at least one tab"); commit(next); }
      else if (d("peek")) commit(patchScreen(draft, cur, { peek: !now().peek }));
      else if (d("restore")) { sel = null; commit(defaultScreens()); ctx.toast("Default layout. Undo brings yours back"); }
      else if (d("wipe")) { sel = null; commit(blankScreens()); ctx.toast("Everything removed. Undo brings it back"); }
      else if (was) paint();
    });
    nameIn.addEventListener("change", () => commit(patchScreen(draft, cur, { name: nameIn.value })));
    nameIn.addEventListener("keydown", (e) => { if (e.key === "Enter") nameIn.blur(); });

    // ---- keys: arrows move the focused widget, Delete removes it; Escape closes without saving
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); if (stopDrag) stopDrag(); else if (picking) { picking = false; paint(); } else if (!$("[data-pop]").hidden) over(false); else leave(false); return; }
      if (e.target === nameIn) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); return; }
      const cell = (e.target as HTMLElement).closest?.<HTMLElement>("[data-canvas] .scell"); if (!cell || e.target !== cell) return;
      const w = cell.dataset.w!, at = now().items.findIndex((i) => i.w === w), dir = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
      if (dir) { const to = at + dir; if (to >= 0 && to < now().items.length) commit(moveItem(draft, cur, w, cur, to)); g.cell(w)?.focus(); }
      else if (e.key === "Delete" || e.key === "Backspace") commit(removeItem(draft, cur, w));
      else if (e.key === "Enter") { sel = w; paintCanvas(); }
      else return;
      e.preventDefault(); e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);

    // ---- dragging (pointer events: the system's own file drop handling can swallow HTML drag and drop)
    el.addEventListener("pointerdown", (e) => {
      const t = e.target as HTMLElement; if (e.button || t.closest(".ed-h button")) return;
      const add = t.closest<HTMLElement>("[data-add]"), cell = t.closest<HTMLElement>("[data-canvas] .scell"), tab = t.closest<HTMLElement>("[data-tab]");
      const w = add?.dataset.add ?? cell?.dataset.w, tabId = tab?.dataset.tab; if (!w && !tabId) return;
      const base = draft, sx = e.clientX, sy = e.clientY; let temp = base, ghost: HTMLElement | null = null, hot: HTMLElement | null = null, lastAt = 0;
      const finish = (keep: boolean) => {
        removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", cancel); stopDrag = null;
        if (!ghost) return;
        ghost.remove(); hot?.classList.remove("hot"); canvas.classList.remove("into");
        const to = hot?.dataset.tab;
        if (keep && w && to && to !== cur) { const next = cell ? moveItem(base, cur, w, to) : addItem(base, to, w); if (next !== base) ctx.toast(`${cell ? "Moved to" : "Added to"} ${base.find((s) => s.id === to)!.name}`); else if (!cell) ctx.toast("Already on that screen"); commit(next); }
        else if (keep && temp !== base) { sel = w ?? null; commit(temp); }
        paint(); setTimeout(() => { dragged = false; }, 0);
      };
      const move = (ev: PointerEvent) => {
        if (!ghost) {
          if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
          dragged = true; const tabOf = tabId ? base.find((x) => x.id === tabId)! : null;
          if (w) ghost = lifted(w, cell ?? add?.querySelector<HTMLElement>(".scell") ?? undefined); else { ghost = document.createElement("div"); ghost.className = "ed-ghost"; ghost.innerHTML = `${glyph(tabOf!.icon)}${esc(tabOf!.name)}`; }
          if (cell) { sel = null; paintCanvas(temp, w!); }
          document.body.append(ghost); stopDrag = () => finish(false);
        }
        ghost.style.left = `${ev.clientX}px`; ghost.style.top = `${ev.clientY}px`;
        const at = document.elementFromPoint(ev.clientX, ev.clientY), over = at?.closest<HTMLElement>("[data-tab]") ?? null;
        if (tabId) { // reorder screens
          if (over && over.dataset.tab !== tabId && ev.timeStamp - lastAt > 160) { lastAt = ev.timeStamp; temp = moveScreen(temp, tabId, temp.findIndex((s) => s.id === over.dataset.tab)); const keep = draft; draft = temp; paintTabs(); draft = keep; }
          return;
        }
        if (over !== hot) { hot?.classList.remove("hot"); hot = over; hot?.classList.add("hot"); }
        const inside = !!at?.closest(".ed-screen"); canvas.classList.toggle("into", inside);
        if (!inside) { if (add && temp !== base) { temp = base; paintCanvas(base); } return; }
        const box = canvas.getBoundingClientRect(); if (ev.clientY > box.bottom - 28) canvas.scrollTop += 8; else if (ev.clientY < box.top + 28) canvas.scrollTop -= 8;
        if (ev.timeStamp - lastAt < 90) return;
        let next = temp; if (!now(temp).items.some((i) => i.w === w)) { next = addItem(temp, cur, w!); if (next === temp) return; paintCanvas(next, w); }
        const list = now(next).items, to = spot(w!, list, ev.clientX, ev.clientY); if (to >= 0 && to !== list.findIndex((i) => i.w === w)) next = moveItem(next, cur, w!, cur, to);
        if (next === temp) return;
        lastAt = ev.timeStamp; temp = next; paintCanvas(temp, w);
      };
      const up = () => finish(true), cancel = () => finish(false);
      addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", cancel);
    });

    paintGallery(); paint(); spy();
    return () => { stopDrag?.(); unwatch(); release(); window.removeEventListener("keydown", onKey, true); ro.disconnect(); dropLive(); g.dispose(); };
  },
};
