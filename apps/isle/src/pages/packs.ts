import { voiceMark } from "../shell/voicemark";
import { VOICE } from "../voice/flag";
import { entry } from "../widgets/catalog";
import { glyph } from "../shell/glyphs";
import { load, save } from "../shell/store";
import { PACKS, packById, packPatch, packScreens, type Pack } from "../shell/packs";
import { migrateScreens, type Screen } from "../shell/screens";
import { screens } from "../shell/screenstore";
import { esc } from "../shell/ui";
import type { Page, PageCtx } from "./types";

export const PACK_ASKED_KEY = "pack.asked";

/** `home` and `tools` are only in an undo kept by an older Isle, which had two boards instead of screens. */
interface Undo { patch: Record<string, unknown>; screens?: Screen[]; home?: unknown; tools?: unknown; from: string }

/** Switch to a pack. The state it replaces is kept once, so "Undo" can put it back. */
export function applyPack(ctx: PageCtx, p: Pack) {
  const patch = packPatch(p), cur = ctx.settings as unknown as Record<string, unknown>;
  save<Undo>("pack.undo", { patch: Object.fromEntries(Object.keys(patch).map((k) => [k, cur[k]])), screens: screens.all(), from: ctx.settings.pack });
  ctx.update(patch); screens.set(packScreens(p));
}
export const canUndoPack = () => load<Undo | null>("pack.undo", null) !== null;
export function undoPack(ctx: PageCtx): boolean {
  const u = load<Undo | null>("pack.undo", null);
  if (!u) return false;
  const { pages, ...patch } = u.patch;
  ctx.update(patch as Partial<typeof ctx.settings>);
  screens.set(u.screens ?? migrateScreens({ pages, home: u.home, tools: u.tools }));
  try { localStorage.removeItem("isle.pack.undo"); } catch { /* ignore */ }
  return true;
}

const SPAN = { s: "", m: "m", l: "l", f: "f" } as const;
/** A tiny drawing of a screen: its blocks in their real sizes and order. */
const miniMap = (s: Screen) => `<span class="pk-s"><i class="pk-map">${s.items.filter((i) => !entry(i.w)?.auto).slice(0, 7).map((i) => `<u class="${SPAN[i.s]}${s.items.length === 1 ? " one" : ""}"></u>`).join("")}</i><em>${glyph(s.icon)}</em></span>`;

/** The cards: name, one line, and a small picture of every screen it sets up, in order. */
export function packCards(current: string): string {
  return `<div class="packs" role="radiogroup" aria-label="Packs">${PACKS.map((p) => `<button class="pack" role="radio" data-pack="${p.id}" aria-checked="${p.id === current}" style="--pa:${p.accent}"><span class="pk-top"><i class="pk-dot"></i><b>${esc(p.name)}</b></span><span class="pk-blurb">${esc(p.blurb)}</span><span class="pk-tabs">${p.screens.map(miniMap).join("")}</span></button>`).join("")}</div>`;
}

const mac = /Mac/.test(navigator.platform || navigator.userAgent);
/** Shown once after the intro on a first run; Settings has the same cards any time. */
export const packPage: Page = {
  id: "pack", name: "Pick a pack", icon: "home", width: 760,
  mount(el, ctx) {
    try { localStorage.setItem(`isle.${PACK_ASKED_KEY}`, "1"); } catch { /* ignore */ }
    const release = ctx.hold(); // stays open until you choose
    el.innerHTML = `<div class="packpage">${VOICE ? `<div class="hello">${voiceMark("talk")}<div><b>Tell Isle what to do, and it does it</b><p>Hold <kbd>${mac ? "Control Option V" : "Ctrl Alt V"}</kbd> and speak. “Play chess until you win.” “Email Priya that I am late.” “Ask Claude to fix the login page.”</p></div></div>` : ""}<h3>How do you use your computer?</h3><p class="dim">Pick a pack. It sets your screens, widgets and colour. Right-click the island any time to change them.</p>${packCards(ctx.settings.pack)}<div class="packfoot"><button class="chip sm" data-skip>Keep the default</button></div></div>`;
    el.addEventListener("click", (e) => {
      const t = e.target as HTMLElement, b = t.closest<HTMLElement>("[data-pack]");
      const go = () => ctx.goto(screens.ids()[0]!);
      if (b) { const p = packById(b.dataset.pack!); if (p) { applyPack(ctx, p); ctx.toast(`${p.name} pack`); release(); setTimeout(go, 350); } }
      else if (t.closest("[data-skip]")) { release(); go(); }
    });
    return () => release();
  },
};
