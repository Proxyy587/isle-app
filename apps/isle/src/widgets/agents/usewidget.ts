import type { PageCtx } from "../../pages/types";
import { bridge } from "../../platform/bridge";
import { esc } from "../../shell/ui";
import type { Size } from "../catalog";
import { register } from "../registry";
import { again, lastDays, left, tightest, windowName, type Limit, type Use, type Who } from "./use";
import { uses } from "./usestore";
import { mark, hue } from "./view";
import "./use.css";

// "Claude Code" and "Codex": what is left of the plan, when it is full again, and what the last days came to. The number
// that runs out first is the big one. The Usage tab of the Agents page shows the same two, one below the other.
const NAMES: Record<Who, string> = { claude: "Claude Code", codex: "Codex" };
const short = (n: number) => (n < 1000 ? String(Math.round(n)) : n < 999_500 ? `${(n / 1000).toFixed(n < 9950 ? 1 : 0).replace(/\.0$/, "")}k` : `${(n / 1e6).toFixed(n < 9.95e6 ? 1 : 0).replace(/\.0$/, "")}M`);
/** Claude Code says what a day would cost at list prices, Codex how many tokens it took. */
export const amountOf = (who: Who, n: number) => (who === "claude" ? `$${n.toFixed(n < 10 ? 2 : 0)}` : `${short(n)} tokens`);
const level = (n: number) => (n <= 10 ? " low" : n <= 25 ? " warm" : "");
const meter = (l: Limit) => { const n = left(l); return `<div class="us-m${level(n)}"><span>${windowName(l.mins)}</span><i role="img" aria-label="${n}% left"><u style="width:${n}%"></u></i><b class="tnum">${n}% left</b><small>${again(l)}</small></div>`; };

const slim = (l: Limit) => { const n = left(l); return `<div class="us-sl${level(n)}"><span>${windowName(l.mins)}</span><i role="img" aria-label="${n}% left"><u style="width:${n}%"></u></i><b class="tnum">${n}%</b></div>`; };

function chart(who: Who, u: Use, n: number): string {
  const d = lastDays(u, n), top = Math.max(...d.map((x) => x.value)); if (!top) return "";
  const today = d[d.length - 1]!, rest = `Today ${today.value ? amountOf(who, today.value) : "nothing yet"}`, name = (x: Date) => x.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  return `<div class="us-c"><div class="us-say" data-say data-rest="${esc(rest)}">${esc(rest)}</div><div class="us-bars" style="--n:${n}">${d.map((x, i) => { const say = `${i === n - 1 ? "Today" : name(x.day)}: ${x.value ? amountOf(who, x.value) : "nothing"}`; return `<span tabindex="0" role="img" aria-label="${esc(say)}" data-d="${esc(say)}"${i === n - 1 ? ` class="now"` : ""}><i style="height:${x.value ? Math.max(4, (x.value / top) * 100).toFixed(1) : 0}%"></i><em>${x.day.toLocaleDateString(undefined, { weekday: "narrow" })}</em></span>`; }).join("")}</div></div>`;
}
/** What to do when there is nothing to show yet, in one line and at most one button. */
function empty(who: Who): string {
  if (who === "claude") return `<div class="us-e"><p>Claude Code can tell Isle how much of your plan is left. Paste one line into its settings.</p><button class="chip sm pri" data-setup>Copy the line</button></div>`;
  const why = uses.why(); return `<div class="us-e"><p>${!why ? "Asking Codex…" : why === "none" ? "Codex is not on this computer." : esc(why)}</p>${why && why !== "none" ? `<button class="chip sm" data-ask>Try again</button>` : ""}</div>`;
}
export function useHtml(who: Who, size: Size): string {
  const u = uses.get(who), t = u && tightest(u.limits), head = `<div class="w-top"><span class="w-head us-h"><span class="mono sm" style="--h:${hue(who)}">${mark(who, NAMES[who])}</span>${NAMES[who]}</span>${u?.model && size !== "s" ? `<span class="dim">${esc(u.model)}</span>` : ""}</div>`;
  if (!u || (!t && !Object.keys(u.days).length)) return head + empty(who);
  if (size === "s") return `${head}<div class="us-s${t ? level(left(t)) : ""}">${t ? `<b class="tnum">${left(t)}%</b><span>left, ${windowName(t.mins).toLowerCase()}</span><i><u style="width:${left(t)}%"></u></i><small>${again(t)}</small>` : `<b class="tnum">${amountOf(who, lastDays(u, 1)[0]!.value)}</b><span>today</span>`}</div>`;
  if (size === "m" && t) { // the one that runs out first in large, the others as a line under it, and the week beside them
    const rest = u.limits.filter((l) => l !== t).slice(0, 2);
    return `${head}<div class="us-two"><div class="us-l"><div class="us-big${level(left(t))}"><b class="tnum">${left(t)}<sup>%</sup></b><span>left, ${windowName(t.mins).toLowerCase()}<small>${again(t)}</small></span></div>${[t, ...rest].map(slim).join("")}</div>${chart(who, u, 7)}</div>`;
  }
  const meters = u.limits.length ? `<div class="us-ms">${u.limits.map(meter).join("")}</div>` : `<p class="us-p">No plan limits. That is normal with a key.</p>`;
  return `${head}${meters}${chart(who, u, size === "m" ? 7 : 14)}${size !== "m" ? `<p class="us-p">${who === "claude" ? `${u.context !== null ? `The last session has used ${Math.round(u.context)}% of its memory. ` : ""}Dollars are list prices, not a bill.` : "Told by Codex itself."}</p>` : ""}`;
}
export async function copyStatusSetup(ctx: PageCtx) {
  const { status } = await bridge.asks.info(); bridge.copy(JSON.stringify({ statusLine: { type: "command", command: status } }, null, 2));
  ctx.toast("Copied. Paste it into ~/.claude/settings.json");
}
export function mountUse(el: HTMLElement, ctx: PageCtx, who: Who, size: Size): () => void {
  el.classList.add("us"); el.dataset.size = size; el.style.setProperty("--hue", hue(who)); let html = "";
  const draw = () => { const h = useHtml(who, size); if (h !== html) { html = h; el.innerHTML = h; } }; uses.start();
  const say = (e: Event) => { const s = el.querySelector<HTMLElement>("[data-say]"); if (s) s.textContent = (e.type === "pointerleave" ? "" : (e.target as HTMLElement).closest<HTMLElement>("[data-d]")?.dataset.d) || s.dataset.rest!; };
  const click = (e: Event) => { const t = e.target as HTMLElement; if (t.closest("[data-setup]")) void copyStatusSetup(ctx); else if (t.closest("[data-ask]")) void uses.codex(true); };
  el.addEventListener("click", click); el.addEventListener("pointerover", say); el.addEventListener("focusin", say); el.addEventListener("pointerleave", say);
  const see = () => { if (!ctx.isOpen()) return; if (who === "codex") void uses.codex(); draw(); }; // the time left moves on by itself
  const off = uses.on(draw), t = setInterval(see, 30_000); draw(); see();
  return () => { off(); clearInterval(t); el.removeEventListener("click", click); el.removeEventListener("pointerover", say); el.removeEventListener("focusin", say); el.removeEventListener("pointerleave", say); };
}
for (const who of ["claude", "codex"] as const) register({ id: who, mount: (el, ctx, size) => mountUse(el, ctx, who, size) });
