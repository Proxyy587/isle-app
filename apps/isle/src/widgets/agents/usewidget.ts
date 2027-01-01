import type { PageCtx } from "../../pages/types";
import { bridge } from "../../platform/bridge";
import { esc } from "../../shell/ui";
import type { Size } from "../catalog";
import { register } from "../registry";
import { sum } from "./tokens";
import { tokens } from "./tokenstore";
import { again, lastDays, left, tightest, limitName, type Limit, type Use, type Who } from "./use";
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
const meter = (l: Limit) => { const n = left(l); return `<div class="us-m${level(n)}"><span>${limitName(l)}</span><i role="img" aria-label="${n}% left"><u style="width:${n}%"></u></i><b class="tnum">${n}% left</b><small>${again(l)}</small></div>`; };

const slim = (l: Limit) => { const n = left(l); return `<div class="us-sl${level(n)}"><span>${limitName(l)}</span><i role="img" aria-label="${n}% left"><u style="width:${n}%"></u></i><b class="tnum">${n}%</b></div>`; };

/** The tokens of every day where they are counted (tokens.rs), else what the agent says about its days itself. */
function daysOf(who: Who, u: Use, n: number) {
  const t = tokens.get(), d = lastDays(u, n); if (!t) return { d, say: (x: number) => amountOf(who, x) };
  const l = t.days.slice(-n); return { d: d.map((x, i) => ({ ...x, value: sum((l[i] ?? []).filter((r) => r.who === who)).all })), say: (x: number) => amountOf("codex", x) };
}
function chart(who: Who, u: Use, n: number): string {
  const { d, say: amount } = daysOf(who, u, n), top = Math.max(...d.map((x) => x.value)); if (!top) return "";
  const today = d[d.length - 1]!, rest = `Today ${today.value ? amount(today.value) : "nothing yet"}`, name = (x: Date) => x.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  return `<div class="us-c"><div class="us-say" data-say data-rest="${esc(rest)}">${esc(rest)}</div><div class="us-bars" style="--n:${n}">${d.map((x, i) => { const say = `${i === n - 1 ? "Today" : name(x.day)}: ${x.value ? amount(x.value) : "nothing"}`; return `<span tabindex="0" role="img" aria-label="${esc(say)}" data-d="${esc(say)}"${i === n - 1 ? ` class="now"` : ""}><i style="height:${x.value ? Math.max(4, (x.value / top) * 100).toFixed(1) : 0}%"></i><em>${x.day.toLocaleDateString(undefined, { weekday: "narrow" })}</em></span>`; }).join("")}</div></div>`;
}
/** What to do when there is nothing to show yet, in one line and at most one button. */
function empty(who: Who): string {
  const why = uses.why(who); return `<div class="us-e"><p>${!why ? `Asking ${NAMES[who]}…` : why === "none" ? `${NAMES[who]} is not on this computer.` : esc(why)}</p>${why && why !== "none" ? `<button class="chip sm" data-ask>Try again</button>` : ""}</div>`;
}
export function useHtml(who: Who, size: Size): string {
  const u = uses.get(who), t = u && tightest(u.limits), head = `<div class="w-top"><span class="w-head us-h"><span class="mono sm" style="--h:${hue(who)}">${mark(who, NAMES[who])}</span>${NAMES[who]}</span>${u?.model && size !== "s" ? `<span class="dim">${esc(u.model)}</span>` : ""}</div>`;
  if (!u || (!t && !Object.keys(u.days).length)) return head + empty(who);
  if (size === "s") return `${head}<div class="us-s${t ? level(left(t)) : ""}">${t ? `<b class="tnum">${left(t)}%</b><span>left, ${limitName(t).toLowerCase()}</span><i><u style="width:${left(t)}%"></u></i><small>${again(t)}</small>` : `<b class="tnum">${amountOf(who, lastDays(u, 1)[0]!.value)}</b><span>today</span>`}</div>`;
  if (size === "m" && t) { // the one that runs out first in large, the others as a line under it, and the week beside them
    const rest = u.limits.filter((l) => l !== t).slice(0, 2);
    return `${head}<div class="us-two"><div class="us-l"><div class="us-big${level(left(t))}"><b class="tnum">${left(t)}<sup>%</sup></b><span>left, ${limitName(t).toLowerCase()}<small>${again(t)}</small></span></div>${[t, ...rest].map(slim).join("")}</div>${chart(who, u, 7)}</div>`;
  }
  const meters = u.limits.length ? `<div class="us-ms">${u.limits.map(meter).join("")}</div>` : `<p class="us-p">No plan limits. That is normal with a key.</p>`;
  return `${head}${meters}${chart(who, u, size === "m" ? 7 : 14)}${size !== "m" ? `<p class="us-p">${who === "claude" ? `${u.context !== null ? `The last session has used ${Math.round(u.context)}% of its memory. ` : ""}${Object.values(u.days).some(Boolean) ? "Dollars are list prices, not a bill." : "Told by Claude Code itself."}` : "Told by Codex itself."}</p>` : ""}`;
}
/** Only the limits, for the Usage tab: the days stand above them there. Nothing for an agent that is not on this computer. */
function planHtml(who: Who): string {
  const u = uses.get(who), why = uses.why(who); if (!u && why === "none") return "";
  const age = u ? Math.round((Date.now() - u.at) / 60_000) : 0, t = u && tightest(u.limits), note = age > 15 ? `Told ${age < 90 ? `${age} min` : `${Math.round(age / 60)} h`} ago` : t ? again(t) : "";
  return `<div class="w-top"><span class="w-head us-h"><span class="mono sm" style="--h:${hue(who)}">${mark(who, NAMES[who])}</span>${NAMES[who]}</span>${note ? `<span class="dim">${note}</span>` : ""}</div>${u?.limits.length ? `<div class="us-ms">${u.limits.map(meter).join("")}</div>` : u ? `<p class="us-p">No plan limits. That is normal with a key.</p>` : empty(who)}`;
}
export const mountPlan = (el: HTMLElement, ctx: PageCtx, who: Who) => mountUse(el, ctx, who, "l", () => planHtml(who));
export function mountUse(el: HTMLElement, ctx: PageCtx, who: Who, size: Size, write = () => useHtml(who, size)): () => void {
  el.classList.add("us"); el.dataset.size = size; el.style.setProperty("--hue", hue(who)); let html = "";
  const draw = () => { const h = write(); if (h !== html) { html = h; el.innerHTML = h; el.hidden = !h; } }; uses.start();
  const say = (e: Event) => { const s = el.querySelector<HTMLElement>("[data-say]"); if (s) s.textContent = (e.type === "pointerleave" ? "" : (e.target as HTMLElement).closest<HTMLElement>("[data-d]")?.dataset.d) || s.dataset.rest!; };
  const click = (e: Event) => { const t = e.target as HTMLElement; if (t.closest("[data-ask]")) void uses.ask(who, true); };
  el.addEventListener("click", click); el.addEventListener("pointerover", say); el.addEventListener("focusin", say); el.addEventListener("pointerleave", say);
  const see = () => { if (!ctx.isOpen()) return; void uses.ask(who); if (tokens.on(ctx.settings) && !tokens.get()) void tokens.look(); draw(); }; // the time left moves on by itself
  const off = uses.on(draw), off2 = tokens.sub(draw), t = setInterval(see, 30_000); draw(); see();
  return () => { off(); off2(); clearInterval(t); el.removeEventListener("click", click); el.removeEventListener("pointerover", say); el.removeEventListener("focusin", say); el.removeEventListener("pointerleave", say); };
}
for (const who of ["claude", "codex"] as const) register({ id: who, mount: (el, ctx, size) => mountUse(el, ctx, who, size) });
