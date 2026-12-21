import "./tools.css";
import type { PageCtx } from "../pages/types";
import { REMEASURE_EVENT } from "../shell/board";
import { register } from "../widgets/registry";

// Shared shell for the bigger tools. On the Tools board each one is a small tile with an Open button; opening swaps the
// board for the tool's own panel (the island grows to fit) and Back puts the board back.
export const svg = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;

export interface Panel { body: HTMLElement; close(): void; ctx: PageCtx }
export interface ToolDef {
  id: string; name: string; tint: string; icon: string;
  /** One line under the name on the tile. */
  sub: string;
  /** Build the panel. May return a cleanup that runs when the panel closes. */
  open(p: Panel): void | (() => void);
}

export function defineTool(d: ToolDef) {
  register({
    id: d.id, name: d.name, tint: d.tint, icon: d.icon, size: "small",
    mount(el, ctx) {
      el.innerHTML = `<div class="w-head">${d.name}</div><div class="w-sub">${d.sub}</div><div class="camb"><button class="chip sm" data-go>Open</button></div>`;
      let panel: HTMLElement | null = null, cleanup: (void | (() => void)) = undefined, board: HTMLElement | null = null, rel: (() => void) | null = null;
      const close = () => {
        cleanup?.(); cleanup = undefined; panel?.remove(); panel = null; rel?.(); rel = null;
        if (board) board.hidden = false; board = null;
        dispatchEvent(new Event(REMEASURE_EVENT));
      };
      el.querySelector("[data-go]")!.addEventListener("click", () => {
        const host = el.closest<HTMLElement>(".bhost"); if (!host || panel) return;
        board = host.querySelector<HTMLElement>(".board"); if (board) board.hidden = true;
        panel = document.createElement("div"); panel.className = "tpanel";
        panel.innerHTML = `<div class="tp-head"><button class="chip sm" data-back>Back</button><b>${d.name}</b></div><div class="tp-body"></div>`;
        host.appendChild(panel); rel = ctx.hold();
        panel.querySelector("[data-back]")!.addEventListener("click", close);
        cleanup = d.open({ body: panel.querySelector<HTMLElement>(".tp-body")!, close, ctx });
        dispatchEvent(new Event(REMEASURE_EVENT));
      });
      return close;
    },
  });
}

/** Copy text and say so in the header. */
export function copyText(ctx: PageCtx, text: string, what = "Copied") {
  import("../platform/bridge").then(({ bridge }) => { bridge.copy(text); ctx.toast(what); });
}
