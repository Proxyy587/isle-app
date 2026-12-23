import "./tools.css";
import type { PageCtx } from "../pages/types";
import { OPEN_TOOL_EVENT, REMEASURE_EVENT } from "../shell/events";
import { glyph } from "../shell/glyphs";
import { icons } from "../shell/icons";
import { holdWhileTyping } from "../shell/ui";
import { entry } from "../widgets/catalog";
import { register } from "../widgets/registry";

// Shared shell for the bigger tools. At Small a tool is a tile: click it and the tool takes the whole screen, with Back.
// At Large or Full the tool itself sits on the screen, ready to use. Either way its body is the one part that scrolls.

export interface Panel { body: HTMLElement; close(): void; ctx: PageCtx }
export interface ToolDef {
  id: string;
  /** Build the tool. May return a cleanup that runs when it goes away. */
  open(p: Panel): void | (() => void);
}

/** Keep the filled part of every slider under its thumb. */
function sliders(body: HTMLElement) {
  const fill = (r: HTMLInputElement) => { const a = Number(r.min || 0), b = Number(r.max || 100); r.style.setProperty("--v", `${((Number(r.value) - a) / (b - a || 1)) * 100}%`); };
  body.querySelectorAll<HTMLInputElement>("input[type=range]").forEach(fill);
  body.addEventListener("input", (e) => { const r = e.target as HTMLInputElement; if (r.type === "range") fill(r); });
}

export function defineTool(d: ToolDef) {
  const c = entry(d.id)!;
  register({
    id: d.id,
    mount(el, ctx, size) {
      if (size === "l" || size === "f") {
        el.classList.add("tool");
        el.innerHTML = `<div class="w-head">${c.name}</div><div class="tp-body"></div>`;
        const body = el.querySelector<HTMLElement>(".tp-body")!, rels: (() => void)[] = [];
        const off = d.open({ body, close: () => {}, ctx }); sliders(body);
        body.addEventListener("focusin", (e) => { const f = e.target as HTMLElement; if (f.matches("textarea, input:not([type=range]):not([type=checkbox])") && !f.dataset.held) { f.dataset.held = "1"; rels.push(holdWhileTyping(f, ctx.hold)); } });
        return () => { off?.(); rels.forEach((r) => r()); };
      }
      el.classList.add("ttile"); el.setAttribute("role", "button"); el.tabIndex = 0; el.setAttribute("aria-label", `Open ${c.name}`);
      el.innerHTML = `<span class="wico" style="--tint:${c.tint}">${glyph(c.glyph)}</span><div><div class="w-head">${c.name}</div><div class="w-sub">${c.about}</div></div>`;
      let panel: HTMLElement | null = null, cleanup: void | (() => void) = undefined, under: HTMLElement | null = null, rel: (() => void) | null = null;
      const close = () => {
        if (!panel) return;
        cleanup?.(); cleanup = undefined; panel.remove(); panel = null; rel?.(); rel = null;
        if (under) under.hidden = false; under = null;
        dispatchEvent(new Event(REMEASURE_EVENT));
      };
      const open = () => {
        const host = el.closest<HTMLElement>(".shost"); if (!host || panel) return;
        under = host.querySelector<HTMLElement>(".sscroll"); if (under) under.hidden = true;
        panel = document.createElement("div"); panel.className = "tpanel";
        panel.innerHTML = `<div class="tp-head"><button class="ibtn" data-back aria-label="Back" title="Back">${icons.left}</button><b>${c.name}</b></div><div class="tp-body"></div>`;
        host.append(panel); rel = ctx.hold();
        panel.querySelector("[data-back]")!.addEventListener("click", close);
        const body = panel.querySelector<HTMLElement>(".tp-body")!;
        cleanup = d.open({ body, close, ctx }); sliders(body);
        dispatchEvent(new Event(REMEASURE_EVENT));
      };
      const key = (e: KeyboardEvent) => { if ((e.key === "Enter" || e.key === " ") && e.target === el) { e.preventDefault(); open(); } };
      const ask = (e: Event) => { if ((e as CustomEvent<string>).detail === d.id) open(); };
      el.addEventListener("click", open); el.addEventListener("keydown", key); window.addEventListener(OPEN_TOOL_EVENT, ask);
      return () => { window.removeEventListener(OPEN_TOOL_EVENT, ask); close(); };
    },
  });
}

/** Copy text and say so in the header. */
export function copyText(ctx: PageCtx, text: string, what = "Copied") {
  import("../platform/bridge").then(({ bridge }) => { bridge.copy(text); ctx.toast(what); });
}
