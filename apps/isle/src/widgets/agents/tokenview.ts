import type { PageCtx } from "../../pages/types";
import { REMEASURE_EVENT } from "../../shell/events";
import { esc } from "../../shell/ui";
import type { Size } from "../catalog";
import { register } from "../registry";
import { TOOLS, WINDOW, LIVE, shares, short, starts, streak, sum, type Tokens } from "./tokens";
import { tokens } from "./tokenstore";
import { hue, mark } from "./view";
import "./tokens.css";

// "AI tokens": today in one number, the last two weeks in dots, who used them, and the days in a row. Pointing at a day
// shows that day. Nothing is counted before the person has said so, here or in Settings.
const dayName = (ms: number, long = false) => new Date(ms).toLocaleDateString(undefined, long ? { weekday: "short", day: "numeric", month: "short" } : { day: "numeric", month: "short" });
const FLAME = `<svg class="tok-fl" viewBox="0 0 9 11" shape-rendering="crispEdges" aria-hidden="true"><path d="M4 0h1v1h1v2h1v1h1v2h1v3H8v1H7v1H2v-1H1V9H0V6h1V4h1v1h1V2h1z"/><path class="in" d="M4 5h1v1h1v2h1v1H6v1H3V9H2V7h1V6h1z"/></svg>`;

const ask = (small: boolean) => `<div class="tok-ask"><b>See what your coding agents use</b>${small ? "" : `<span>Isle adds up the dates, models and token numbers in the logs that Claude Code, Codex and Gemini CLI keep on this computer, and asks opencode for its own. Nothing you wrote is kept or sent.</span>`}<button class="chip sm pri" data-count>Count tokens</button></div>`;

/** `day`: the one being pointed at, or null for today with the two weeks behind it. */
export function tokensHtml(t: Tokens, size: Size, day: number | null, now = Date.now()): string {
  const days = t.days.slice(-WINDOW), when = starts(WINDOW, new Date(now)), pick = day ?? WINDOW - 1, s = sum(days[pick] ?? []), values = days.map((d) => sum(d).all), top = Math.max(...values, 1), row = streak(t);
  const full = size === "l" || size === "f", fresh = s.all - s.again;
  const head = `<div class="tok-h"><span class="k-label">${pick === WINDOW - 1 ? "Today" : dayName(when[pick]!, true)}</span>${row > 1 && size !== "s" ? `<span class="tok-row" title="Days in a row with a coding agent">${FLAME}${row} days in a row</span>` : ""}</div>`;
  const number = `<div class="tok-n tnum" data-n="${s.all}"><b>${size === "s" ? short(s.all) : s.all.toLocaleString()}</b><span>${s.all ? "tokens" : day === null ? "tokens so far" : "tokens"}</span></div>`;
  const sub = size === "s" ? "" : `<p class="tok-sub" title="What the model still knew from the step before is read again at a fraction of the price">${s.all ? `${short(fresh)} new, ${short(s.again)} read again` : "Nothing used"}</p>`;
  const chart = `<div class="tok-c">${values.map((v, i) => { const say = `${i === WINDOW - 1 ? "Today" : dayName(when[i]!, true)}: ${v ? `${short(v)} tokens` : "nothing"}`; return `<button type="button" data-day="${i}" aria-label="${esc(say)}"${i === WINDOW - 1 ? ` class="now"` : ""}${i === day ? ` aria-current="true"` : ""}>${v ? `<i style="--v:${(v / top).toFixed(4)}"></i>` : ""}</button>`; }).join("")}</div>${!full ? "" : `<div class="tok-x"><span>${dayName(when[0]!)}</span><span>Today</span></div>`}`;
  const left = `<div class="tok-l">${head}${number}${sub}${chart}</div>`; if (!full) return left;
  const who = shares(day === null ? days.flat() : days[pick] ?? []);
  const rows = who.map((w) => { const name = TOOLS[w.who] ?? w.who, live = day === null && now - (t.last[w.who] ?? 0) < LIVE; return `<div class="tok-w" style="--h:${hue(w.who)}" title="${short(w.all)} tokens"><span class="mono sm">${mark(w.who, name)}</span><b>${esc(name)}${live ? `<i class="live-dot on" title="Working now"></i>` : ""}</b><em class="tnum">${w.percent}</em><u style="--p:${w.share.toFixed(4)}"></u></div>`; }).join("");
  return `${left}<div class="tok-r"><span class="k-label">${day === null ? `Who, last ${WINDOW} days` : "Who, that day"}</span>${rows || `<p class="tok-sub">Nobody</p>`}</div>`;
}

export function mountTokens(el: HTMLElement, ctx: PageCtx, size: Size): () => void {
  el.classList.add("tok"); el.dataset.size = size; let html = "", day: number | null = null, high = 0;
  const draw = () => {
    const t = tokens.get(), on = tokens.on(ctx.settings), used = t?.days.some((d) => d.some((r) => r.all > 0));
    const h = !on ? ask(size === "s") : !t ? `<p class="tok-sub">${tokens.why() ? esc(tokens.why()) : "Adding it up. The first time takes a few seconds…"}</p>` : !used ? `<div class="tok-ask"><b>Nothing used yet</b><span>Work with Claude Code, Codex, Gemini CLI or opencode, and it shows up here.</span></div>` : tokensHtml(t, size, day);
    if (h === html) return; const held = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>(".tok [data-day]"), back = held && el.contains(held) ? held.dataset.day : null;
    html = h; el.innerHTML = h; if (back) el.querySelector<HTMLElement>(`[data-day="${back}"]`)?.focus({ preventScroll: true });
    if (el.offsetHeight !== high) { high = el.offsetHeight; dispatchEvent(new Event(REMEASURE_EVENT)); }
  };
  const point = (d: number | null) => { if (d !== day) { day = d; draw(); } };
  const over = (e: Event) => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-day]"); point(b && Number(b.dataset.day) < WINDOW - 1 ? Number(b.dataset.day) : null); };
  const leave = () => point(null), blur = (e: FocusEvent) => { if (!el.contains(e.relatedTarget as Node | null)) point(null); };
  const see = () => { if (ctx.isOpen() && tokens.on(ctx.settings)) void tokens.look(); };
  const click = (e: Event) => { if ((e.target as HTMLElement).closest("[data-count]")) { ctx.update({ countTokens: true }); draw(); void tokens.look(); } };
  el.addEventListener("pointerover", over); el.addEventListener("focusin", over); el.addEventListener("pointerleave", leave); el.addEventListener("focusout", blur); el.addEventListener("click", click);
  const off = tokens.sub(draw), t = setInterval(see, 12_000); draw(); see();
  return () => { off(); clearInterval(t); el.removeEventListener("pointerover", over); el.removeEventListener("focusin", over); el.removeEventListener("pointerleave", leave); el.removeEventListener("focusout", blur); el.removeEventListener("click", click); };
}
register({ id: "tokens", mount: mountTokens });
