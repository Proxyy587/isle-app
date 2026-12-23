// A screen as a page: its widgets on a grid, in one area that scrolls as a whole. Every tab is one of these.
import { entry } from "../widgets/catalog";
import { glyph } from "../shell/glyphs";
import { grid } from "../shell/grid";
import { REMEASURE_EVENT } from "../shell/events";
import { defaultScreens, type Item, type Screen } from "../shell/screens";
import { screens } from "../shell/screenstore";
import type { Page, PageCtx } from "./types";

const auto = (i: Item) => !!entry(i.w)?.auto;
/** The normal view of a "peek" screen: what needs you now, and the first widget. */
const peeked = (s: Screen): Item[] => { const first = s.items.find((i) => !auto(i)); return s.items.filter((i) => auto(i) || i === first); };
/** One widget filling the whole screen: it keeps its own inner list instead of the screen scrolling. */
const isSolo = (items: Item[]) => { const l = items.filter((i) => !auto(i)); return l.length === 1 && l[0]!.s === "f" && !!entry(l[0]!.w)?.page; };

function mountScreen(el: HTMLElement, ctx: PageCtx, get: () => Screen | undefined, live: boolean): () => void {
  el.innerHTML = `<div class="shost"><div class="sscroll" data-sc></div></div>`;
  const host = el.querySelector<HTMLElement>(".shost")!, sc = el.querySelector<HTMLElement>("[data-sc]")!, g = grid(ctx);
  sc.append(g.el);
  const draw = () => {
    const s = get(); if (!s) return;
    const x = ctx.expanded(), items = s.peek && !x ? peeked(s) : s.items;
    host.classList.toggle("solo", isSolo(items)); host.classList.toggle("peek", !!s.peek && !x); host.classList.toggle("x3", x);
    g.set(items);
    host.querySelector(".sempty")?.remove();
    if (!s.items.length) {
      const e = document.createElement("div"); e.className = "sempty";
      e.innerHTML = `${glyph(s.icon)}<b>${screens.all().length > 1 ? "Nothing on this screen yet" : "A clean slate"}</b><span>Right-click anywhere on the island to add widgets.</span><div class="chips"><button class="chip pri" data-add>Add widgets</button>${live ? `<button class="chip" data-restore>Restore default layout</button>` : ""}</div>`;
      sc.append(e);
    }
    ctx.expandable(s.items.length > 0);
    edge();
  };
  /** A soft fade at the foot while there is more below. */
  const edge = () => sc.classList.toggle("more", sc.scrollHeight - sc.clientHeight - sc.scrollTop > 6);
  sc.addEventListener("scroll", edge, { passive: true });
  const ro = new ResizeObserver(edge); ro.observe(sc); ro.observe(g.el);
  sc.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t.closest("[data-add]")) ctx.edit(get()?.id);
    else if (t.closest("[data-restore]")) { const was = screens.all(); screens.set(defaultScreens()); if (was.length) ctx.toast("Default layout restored"); }
  });
  const offX = ctx.onExpand(() => { sc.scrollTop = 0; draw(); });
  const offS = live ? screens.subscribe(() => { draw(); dispatchEvent(new Event(REMEASURE_EVENT)); }) : () => {};
  draw();
  return () => { offX(); offS(); ro.disconnect(); g.dispose(); };
}

const widthOf = (s?: Screen) => Math.max(380, ...(s?.items ?? []).filter((i) => i.s === "f").map((i) => entry(i.w)?.width ?? 0));

export function screenPage(id: string): Page {
  const get = () => screens.get(id);
  return {
    id, get name() { return get()?.name ?? ""; }, get icon() { return get()?.icon ?? "layout"; }, get width() { return widthOf(get()); }, xl: 680,
    mount: (el, ctx) => mountScreen(el, ctx, get, true),
  };
}
/** A widget opened on its own, when it is on none of your screens (from search, or an agent that needs you). */
export function widgetPage(w: string): Page {
  const c = entry(w)!, s: Screen = { id: `w:${w}`, name: c.name, icon: c.glyph, items: [{ w, s: (["f", "l", "m", "s"] as const).find((z) => c.sizes.includes(z))! }] };
  return { id: s.id, name: c.name, icon: c.glyph, width: widthOf(s), xl: 680, mount: (el, ctx) => mountScreen(el, ctx, () => s, false) };
}
