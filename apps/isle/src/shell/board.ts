// The widget board: rows of two slots that any page can host (Home and Tools use it). Right-click opens a small menu with
// Customise; the editor is a rail of widgets you drag into slots. Compact view shows the first row only; the extended
// view shows every row in a fixed-height area that scrolls. Widgets in hidden rows are not mounted, so they cost nothing.

import { bridge } from "../platform/bridge";
import { allWidgets, widget } from "../widgets/registry";
import type { PageCtx } from "../pages/types";
import { addRow, clear, firstEmpty, normalizeLayout, place, removeRow, trim, MAX_ROWS, type Layout } from "./boardmodel";
import { icons } from "./icons";
import { music } from "./music";
import { load, save } from "./store";
import { esc } from "./ui";

export interface BoardOpts { id: string; defaults: Layout; /** A fixed element in the left of row 1 (the music player). */ lead?: HTMLElement; leadName?: string }
export interface Board {
  /** The first row, so a page can put something beside the lead when its slot is empty. */
  row0: HTMLElement;
  rightEmpty(): boolean;
  onChange(cb: () => void): void;
  /** True while the customise panel is open. */
  editing(): boolean;
  dispose(): void;
}

export function mountBoard(host: HTMLElement, ctx: PageCtx, o: BoardOpts): Board {
  const lead = !!o.lead, key = `board.${o.id}`;
  let layout = normalizeLayout(load<unknown>(key, null), lead, o.defaults, (id) => !!widget(id));
  let disposers: (() => void)[] = [], editing = false, menu: HTMLElement | null = null, ext = ctx.expanded();
  const subs: (() => void)[] = [];
  host.classList.add("bhost");
  host.innerHTML = `<div class="board"><div class="brow" data-r0></div><div class="bmore" data-more></div></div><div class="bedit" data-edit hidden></div>`;
  const root = host.querySelector<HTMLElement>(".board")!, row0 = host.querySelector<HTMLElement>("[data-r0]")!, more = host.querySelector<HTMLElement>("[data-more]")!, editEl = host.querySelector<HTMLElement>("[data-edit]")!;
  if (o.lead) o.lead.classList.add("blead");

  const cell = (id: string, r: number, c: number): HTMLElement => {
    const d = document.createElement("div"); d.className = "bslot"; d.dataset.r = String(r); d.dataset.c = String(c);
    const w = id ? widget(id) : undefined;
    if (w) { d.dataset.w = id; disposers.push(w.mount(d, ctx)); }
    else if (!(lead && r === 0)) { d.classList.add("bempty"); d.innerHTML = `<button class="badd" data-addw aria-label="Add a widget">${icons.plus}<span>Add widget</span></button>`; }
    else d.hidden = true;
    return d;
  };
  const draw = () => {
    disposers.forEach((d) => d()); disposers = [];
    row0.replaceChildren(); more.replaceChildren();
    if (o.lead) row0.append(o.lead);
    layout[0]!.forEach((id, c) => row0.append(cell(id, 0, c)));
    row0.classList.toggle("solo", lead && !layout[0]![0]);
    row0.classList.toggle("cmp", lead && !ext); // the normal view is just the player; its side widget joins in the extended view
    if (ext) layout.slice(1).forEach((row, i) => { const rowEl = document.createElement("div"); rowEl.className = "brow"; row.forEach((id, c) => rowEl.append(cell(id, i + 1, c))); more.append(rowEl); });
    more.hidden = !ext || layout.length < 2;
    ctx.expandable(true); // extended is always one tap away, even when no widget is placed yet
    subs.forEach((f) => f());
  };

  // ---- right-click menu
  const closeMenu = () => { menu?.remove(); menu = null; removeEventListener("pointerdown", away, true); removeEventListener("keydown", onKey, true); };
  const away = (e: Event) => { if (menu && !menu.contains(e.target as Node)) closeMenu(); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); closeMenu(); } };
  host.addEventListener("contextmenu", (e) => {
    const t = e.target as HTMLElement;
    if (!ctx.isOpen() || editing || t.closest("input, textarea")) return;
    e.preventDefault(); e.stopPropagation(); closeMenu();
    menu = document.createElement("div"); menu.className = "cmenu";
    menu.innerHTML = `<button data-m="edit">${icons.widgets}<span>Customise</span></button><button data-m="settings">${icons.gear}<span>Open settings</span></button><i></i><button class="danger" data-m="quit">${icons.power}<span>Quit Isle</span></button>`;
    host.append(menu);
    const hr = host.getBoundingClientRect(), k = hr.width / host.offsetWidth || 1;
    menu.style.left = `${Math.max(4, Math.min(host.offsetWidth - menu.offsetWidth - 4, (e.clientX - hr.left) / k))}px`;
    menu.style.top = `${Math.max(4, Math.min(host.offsetHeight - menu.offsetHeight - 4, (e.clientY - hr.top) / k))}px`;
    addEventListener("pointerdown", away, true); addEventListener("keydown", onKey, true);
    menu.addEventListener("click", (ev) => {
      const m = (ev.target as HTMLElement).closest<HTMLElement>("[data-m]")?.dataset.m; closeMenu();
      if (m === "edit") openEdit(); else if (m === "settings") ctx.goto("settings"); else if (m === "quit") bridge.quit();
    });
  });
  host.addEventListener("click", (e) => { if ((e.target as HTMLElement).closest("[data-addw]")) openEdit(); });

  // ---- the editor
  const openEdit = () => {
    if (editing) return; editing = true; closeMenu();
    const rel = ctx.hold(); let draft: Layout = layout.map((r) => [...r]), dragged = false;
    root.hidden = true; editEl.hidden = false; host.classList.add("editing"); subs.forEach((f) => f());
    const paint = () => {
      const used = new Set(draft.flat());
      const m = music.get(), art = music.art();
      const mini = `<div class="mp"><span class="mpart">${art ? `<img alt="" src="${esc(art)}">` : icons.music}</span><span class="mpt"><b>${esc(m?.title ?? "Nothing playing")}</b><small>${esc(m?.artist ?? "Your music appears here")}</small></span><span class="mpbars"><s></s><s></s><s></s><s></s></span></div><div class="mpbar"><i style="width:${m && m.duration ? Math.round((music.position() / m.duration) * 100) : 34}%"></i></div><div class="mpctl">${icons.prev}${icons.pause}${icons.next}</div>`;
      const ico = (id: string, sm = false) => { const w = widget(id); return w ? `<i class="wico${sm ? " sm" : ""}" style="--tint:${w.tint}">${w.icon ?? ""}</i>` : ""; };
      const rows = draft.map((row, r) => `<div class="erow"><span class="elab">${r === 0 ? "Row 1<small>always shown</small>" : `Row ${r + 1}<small>extended</small>`}${r > 0 ? `<button class="ex" data-rmrow="${r}" aria-label="Remove row ${r + 1}">${icons.x}</button>` : ""}</span>
        ${lead && r === 0 ? `<div class="eslot lock">${mini}</div>` : ""}
        ${row.map((id, c) => { const w = id ? widget(id) : undefined; return `<div class="eslot${w ? " full" : ""}" data-r="${r}" data-c="${c}">${w ? `${ico(id, true)}<b>${esc(w.name)}</b><button class="ex" data-clr aria-label="Remove ${esc(w.name)}">${icons.x}</button>` : `<small>${icons.plus}Drop a widget</small>`}</div>`; }).join("")}</div>`).join("");
      editEl.innerHTML = `<div class="erail"><span class="label">Widgets</span><div class="echips">${allWidgets().map((w) => `<button class="wtile${used.has(w.id) ? " used" : ""}" data-w="${w.id}">${ico(w.id)}<span>${esc(w.name)}</span></button>`).join("")}</div></div>
        <div class="egrid"><span class="label">Layout</span>${rows}${draft.length < MAX_ROWS ? `<button class="chip sm eadd" data-addrow>${icons.plus}<span>Add row</span></button>` : ""}</div>
        <div class="ebtns"><button class="chip" data-cancel>Cancel</button><button class="chip pri" data-done>Done</button></div>`;
    };
    const close = (apply: boolean) => {
      editing = false; rel(); editEl.hidden = true; root.hidden = false; host.classList.remove("editing"); editEl.onclick = null; editEl.onpointerdown = null;
      if (apply) { layout = normalizeLayout(trim(draft), lead, o.defaults, (id) => !!widget(id)); save(key, layout); ctx.toast("Saved"); }
      draw();
    };
    const put = (id: string, r: number, c: number) => { draft = place(draft, id, r, c); paint(); };
    paint();
    editEl.onclick = (e) => {
      if (dragged) { dragged = false; return; }
      const t = e.target as HTMLElement, w = t.closest<HTMLElement>("[data-w]");
      if (w) { // a plain click: first empty slot, or a new row
        let at = firstEmpty(draft); if (!at && draft.length < MAX_ROWS) { draft = addRow(draft); at = firstEmpty(draft); }
        if (at) put(w.dataset.w!, at[0], at[1]); else ctx.toast("Every slot is full");
      } else if (t.closest("[data-clr]")) { const s = t.closest<HTMLElement>("[data-r]")!; draft = clear(draft, Number(s.dataset.r), Number(s.dataset.c)); paint(); }
      else if (t.closest("[data-addrow]")) { draft = addRow(draft); paint(); }
      else if (t.closest("[data-rmrow]")) { draft = removeRow(draft, Number(t.closest<HTMLElement>("[data-rmrow]")!.dataset.rmrow)); paint(); }
      else if (t.closest("[data-cancel]")) close(false); else if (t.closest("[data-done]")) close(true);
    };
    // Pointer-based drag (OS file-drop handling can swallow HTML5 drag and drop): a widget chip, or a filled slot to move it.
    editEl.onpointerdown = (e) => {
      const tg = e.target as HTMLElement, src = tg.closest<HTMLElement>("[data-w], .eslot.full");
      if (!src || e.button || tg.closest("button.ex")) return;
      const id = src.dataset.w ?? draft[Number(src.dataset.r)]?.[Number(src.dataset.c)]; if (!id) return;
      const sx = e.clientX, sy = e.clientY; let ghost: HTMLElement | null = null, hot: HTMLElement | null = null;
      const under = (x: number, y: number) => document.elementFromPoint(x, y)?.closest<HTMLElement>(".eslot[data-r]") ?? null;
      const mv = (ev: PointerEvent) => {
        if (!ghost && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 5) { ghost = document.createElement("div"); ghost.className = "wchip ghost"; ghost.innerHTML = `<span class="wi">${widget(id)?.icon ?? ""}</span>${esc(widget(id)?.name ?? "")}`; document.body.append(ghost); dragged = true; }
        if (!ghost) return;
        ghost.style.left = `${ev.clientX}px`; ghost.style.top = `${ev.clientY}px`;
        const h = under(ev.clientX, ev.clientY); if (h !== hot) { hot?.classList.remove("hot"); hot = h; hot?.classList.add("hot"); }
      };
      const up = (ev: PointerEvent) => {
        removeEventListener("pointermove", mv); removeEventListener("pointerup", up);
        if (!ghost) return;
        ghost.remove(); const h = under(ev.clientX, ev.clientY); hot?.classList.remove("hot");
        if (h) put(id, Number(h.dataset.r), Number(h.dataset.c));
        setTimeout(() => { dragged = false; }, 0);
      };
      addEventListener("pointermove", mv); addEventListener("pointerup", up);
    };
  };

  const offX = ctx.onExpand((on) => { ext = on; if (!editing) draw(); });
  draw();
  return {
    row0, rightEmpty: () => lead && !layout[0]![0], onChange: (cb) => { subs.push(cb); }, editing: () => editing,
    dispose() { offX(); closeMenu(); disposers.forEach((d) => d()); },
  };
}
