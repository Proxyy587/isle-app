import { icons } from "../shell/icons";
import { load, save } from "../shell/store";
import { allWidgets, DEFAULT_LAYOUT, widget } from "../widgets/registry";
import type { Page } from "./types";

// The widgets page: colored cards side by side. Customize mode (docs/isle/customization.md): drag cards to reorder
// (pointer-based, so it also works where the OS file-drop handler takes over HTML5 drag and drop), remove with the x,
// add from the tray, Cancel restores, Done saves.
const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';

export const widgets: Page = {
  id: "widgets", name: "Widgets", icon: "widgets", width: 520, xl: 680,
  mount(el, ctx) {
    let saved = load<string[]>("widgets.layout", DEFAULT_LAYOUT).filter((id) => widget(id));
    let draft = saved.slice(), editing = false, disposers: (() => void)[] = [];
    el.innerHTML = `<div class="wbar"><span class="dim" data-hint></span><span data-btns></span></div><div class="wrow" data-row></div><div class="tray" data-tray hidden></div>`;
    const row = el.querySelector<HTMLElement>("[data-row]")!, tray = el.querySelector<HTMLElement>("[data-tray]")!, btns = el.querySelector<HTMLElement>("[data-btns]")!, hint = el.querySelector<HTMLElement>("[data-hint]")!;

    const draw = () => {
      disposers.forEach((d) => d()); disposers = [];
      row.innerHTML = ""; row.classList.toggle("editing", editing);
      for (const id of draft) {
        const w = widget(id)!;
        const card = document.createElement("div");
        card.className = `wcard ${w.size}`; card.style.setProperty("--tint", w.tint); card.dataset.id = id;
        const body = document.createElement("div"); body.className = "wbody"; card.append(body);
        disposers.push(w.mount(body, ctx));
        if (editing) {
          const rm = document.createElement("button"); rm.className = "wrm"; rm.innerHTML = X; rm.setAttribute("aria-label", `Remove ${w.name}`);
          rm.addEventListener("click", () => { draft = draft.filter((x) => x !== id); draw(); });
          const shield = document.createElement("div"); shield.className = "wshield"; shield.title = "Drag to reorder";
          card.append(shield, rm);
          shield.addEventListener("pointerdown", (e) => drag(e, card, id));
        }
        row.append(card);
      }
      if (!draft.length) row.innerHTML = `<div class="empty-state"><b>No widgets</b><span>${editing ? "Add one below." : "Choose Customize to add some."}</span></div>`;
      const hidden = allWidgets().filter((w) => !draft.includes(w.id));
      tray.hidden = !editing; tray.innerHTML = editing ? `<span class="tray-l"><b>Customize</b><span class="dim">Drag to reorder, add below</span></span>${hidden.length ? hidden.map((w) => `<button class="chip" data-add="${w.id}">${icons.plus}${w.name}</button>`).join("") : `<span class="dim">Every widget is on the page</span>`}` : "";
      hint.textContent = editing ? "Drag to reorder" : "";
      btns.innerHTML = editing ? `<span class="chips"><button class="chip" data-cancel>Cancel</button><button class="chip pri" data-done>Done</button></span>` : `<button class="chip" data-edit>Customize</button>`;
    };

    function drag(e: PointerEvent, card: HTMLElement, id: string) {
      e.preventDefault();
      const rel = ctx.hold();
      const cards = [...row.children].filter((c) => c !== card) as HTMLElement[];
      const startX = e.clientX, rects = cards.map((c) => c.getBoundingClientRect()), own = card.getBoundingClientRect();
      card.classList.add("lift"); (e.target as HTMLElement).setPointerCapture(e.pointerId);
      let to = draft.indexOf(id);
      const move = (ev: PointerEvent) => {
        const dx = ev.clientX - startX; card.style.transform = `translateX(${dx}px) scale(1.03)`;
        const cx = own.left + own.width / 2 + dx;
        let idx = 0; rects.forEach((r) => { if (cx > r.left + r.width / 2) idx++; }); to = idx;
        cards.forEach((c, i) => { const shift = i >= to ? own.width + 12 : 0; c.style.transform = shift && i >= to ? `translateX(${shift}px)` : ""; });
      };
      const up = () => {
        removeEventListener("pointermove", move); removeEventListener("pointerup", up); rel();
        const rest = draft.filter((x) => x !== id); rest.splice(to, 0, id); draft = rest; draw();
      };
      addEventListener("pointermove", move); addEventListener("pointerup", up);
    }

    el.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      const add = t.closest<HTMLElement>("[data-add]");
      if (add) { draft = [...draft, add.dataset.add!]; draw(); }
      else if (t.closest("[data-edit]")) { editing = true; draft = saved.slice(); draw(); }
      else if (t.closest("[data-cancel]")) { editing = false; draft = saved.slice(); draw(); }
      else if (t.closest("[data-done]")) { editing = false; saved = draft.slice(); save("widgets.layout", saved); ctx.toast("Saved"); draw(); }
    });
    draw();
    return () => { disposers.forEach((d) => d()); };
  },
};
