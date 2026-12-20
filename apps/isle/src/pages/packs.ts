import { icons, type IconName } from "../shell/icons";
import { load, save } from "../shell/store";
import { PACKS, packById, packChanges, type Pack } from "../shell/packs";
import { esc } from "../shell/ui";
import type { Page, PageCtx } from "./types";

/** Raised after a pack (or its undo) rewrote the saved layouts, so a mounted board redraws from storage. */
export const LAYOUT_EVENT = "isle:layout";
export const PACK_ASKED_KEY = "pack.asked";

interface Undo { patch: Record<string, unknown>; home: unknown; tools: unknown; from: string }

/** Switch to a pack. The state it replaces is kept once, so "Undo" can put it back. */
export function applyPack(ctx: PageCtx, p: Pack) {
  const c = packChanges(p), cur = ctx.settings as unknown as Record<string, unknown>;
  save<Undo>("pack.undo", { patch: Object.fromEntries(Object.keys(c.patch).map((k) => [k, cur[k]])), home: load<unknown>("board.home", null), tools: load<unknown>("board.tools", null), from: ctx.settings.pack });
  save("board.home", c.home); save("board.tools", c.tools);
  ctx.update(c.patch);
  window.dispatchEvent(new Event(LAYOUT_EVENT));
}
export const canUndoPack = () => load<Undo | null>("pack.undo", null) !== null;
export function undoPack(ctx: PageCtx): boolean {
  const u = load<Undo | null>("pack.undo", null);
  if (!u) return false;
  ctx.update(u.patch as Partial<typeof ctx.settings>);
  save("board.home", u.home); save("board.tools", u.tools);
  try { localStorage.removeItem("isle.pack.undo"); } catch { /* ignore */ }
  window.dispatchEvent(new Event(LAYOUT_EVENT));
  return true;
}

/** The cards: a colour dot, the name, one line, and the tabs it sets up in order. */
export function packCards(current: string): string {
  return `<div class="packs" role="radiogroup" aria-label="Packs">${PACKS.map((p) => `<button class="pack" role="radio" data-pack="${p.id}" aria-checked="${p.id === current}" style="--pa:${p.accent}"><span class="pk-top"><i class="pk-dot"></i><b>${esc(p.name)}</b></span><span class="pk-blurb">${esc(p.blurb)}</span><span class="pk-tabs">${p.pages.map((id) => `<em title="${id}">${icons[id as IconName] ?? ""}</em>`).join("")}</span></button>`).join("")}</div>`;
}

/** Shown once after the intro on a first run; Settings has the same cards any time. */
export const packPage: Page = {
  id: "pack", name: "Pick a pack", icon: "home", width: 560,
  mount(el, ctx) {
    try { localStorage.setItem(`isle.${PACK_ASKED_KEY}`, "1"); } catch { /* ignore */ }
    const release = ctx.hold(); // stays open until you choose
    el.innerHTML = `<div class="packpage"><h3>How do you use your computer?</h3><p class="dim">Pick a pack. It sets your tabs, widgets and colour. You can change anything later in Settings.</p>${packCards(ctx.settings.pack)}<div class="packfoot"><button class="chip sm" data-skip>Keep the default</button></div></div>`;
    el.addEventListener("click", (e) => {
      const t = e.target as HTMLElement, b = t.closest<HTMLElement>("[data-pack]");
      if (b) { const p = packById(b.dataset.pack!); if (p) { applyPack(ctx, p); ctx.toast(`${p.name} pack`); release(); setTimeout(() => ctx.goto(ctx.settings.pages[0] ?? "home"), 350); } }
      else if (t.closest("[data-skip]")) { release(); ctx.goto(ctx.settings.pages[0] ?? "home"); }
    });
    return () => release();
  },
};
