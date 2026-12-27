// Draws a list of widgets on a grid. The screens, the editor's canvas and its gallery all use this, so what you see while
// arranging is the real thing. Cells are kept between redraws: a widget is only rebuilt when it is new or its size changed.
import type { PageCtx } from "../pages/types";
import { widget } from "../widgets/registry";
import { dress } from "../widgets/harbour/dress";
import { WHOLE_EVENT } from "./events";
import { fitRows, type Fitted, type Item } from "./screens";

export interface Grid {
  el: HTMLElement;
  set(items: Item[]): void;
  cell(w: string): HTMLElement | undefined;
  dispose(): void;
}
interface Cell { el: HTMLElement; size: string; off: () => void }

/** A widget only hears about the extended view when it is a full page; smaller ones look the same in both views. */
const cellCtx = (ctx: PageCtx, full: boolean): PageCtx => ({
  ...ctx, expandable: () => {}, expanded: () => full && ctx.expanded(), onExpand: (cb) => (full ? ctx.onExpand(cb) : () => {}),
});
/** For pictures of widgets (gallery, editor): they show live data but can change nothing. */
export const previewCtx = (ctx: PageCtx): PageCtx => ({
  ...ctx, preview: true, update: () => {}, hold: () => () => {}, live: () => {}, haptic: () => {}, toast: () => {}, alert: () => {}, goto: () => {}, expandable: () => {}, expanded: () => false, onExpand: () => () => {},
});

export function mountCell(i: Item, ctx: PageCtx): { el: HTMLElement; off: () => void } {
  const w = widget(i.w), el = document.createElement("div"), full = i.s === "f";
  const flush = !!w && ((w.entry.page && full) || (w.entry.bare && i.s !== "s"));
  el.className = `scell sz-${i.s} ${flush ? "flush" : "bslot"}`; el.dataset.w = i.w;
  let off = () => {};
  try { if (w) off = w.mount(el, cellCtx(ctx, full), i.s); } catch (e) { console.error(`widget ${i.w}`, e); el.innerHTML = `<div class="w-empty">This widget could not start</div>`; }
  const bare = dress(el, i.w, i.s, ctx), stop = off; off = () => { stop(); bare(); };
  return { el, off };
}

export function grid(ctx: PageCtx, decorate?: (cell: HTMLElement, i: Item) => void, columns?: () => number): Grid {
  const el = document.createElement("div"); el.className = "sgrid";
  const cells = new Map<string, Cell>(); let last: Item[] = [];
  const whole = (w: string) => !!cells.get(w)?.el.classList.contains("haslyr");
  const self: Grid = {
    el, cell: (w) => cells.get(w)?.el,
    set(chosen) {
      last = chosen; const fitted: Fitted[] | null = columns && ctx.settings.fillRows ? fitRows(chosen, columns(), whole) : null, items: Item[] = fitted ?? chosen;
      for (const [id, c] of cells) if (!items.some((i) => i.w === id && i.s === c.size)) { c.off(); c.el.remove(); cells.delete(id); }
      items.forEach((i, n) => {
        let c = cells.get(i.w);
        if (!c) { c = { ...mountCell(i, ctx), size: i.s }; cells.set(i.w, c); decorate?.(c.el, i); }
        const f = fitted?.[n]; c.el.style.gridColumn = f && f.s !== "f" ? `span ${f.span}` : ""; c.el.style.gridRow = f && f.rows > 1 ? "span 2" : ""; c.el.style.height = f && f.rows > 1 && f.s !== "l" ? "auto" : "";
        if (el.children[n] !== c.el) el.insertBefore(c.el, el.children[n] ?? null);
      });
    },
    dispose() { cells.forEach((c) => c.off()); cells.clear(); el.remove(); },
  };
  el.addEventListener(WHOLE_EVENT, () => self.set(last));
  return self;
}
