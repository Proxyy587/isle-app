// The "Now" list at the top of Home: agents waiting on you (with Allow and Deny right in the row) and work that just
// finished. Hidden when there is nothing, so an idle Home looks the way it always did.
import { answerAsk, subscribeAgents, visibleRows } from "../widgets/agents/store";
import { elapsed, hue, mark } from "../widgets/agents/view";
import { esc } from "../shell/ui";
import { riskHtml } from "../widgets/agents/risk";
import { nowItems, type NowItem } from "./now-model";
import type { PageCtx } from "./types";

const dismissed = new Set<string>();
const x = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';

function rowHtml(i: NowItem): string {
  const what = i.kind === "ask" || i.kind === "waiting" ? esc(i.text) : `${esc(i.text)} · ${esc(elapsed(i.at))}`;
  const acts = i.requestId
    ? `<button class="chip sm pri" data-now-allow="${esc(i.requestId)}">Allow</button><button class="chip sm" data-now-deny="${esc(i.requestId)}">Deny</button>`
    : `<button class="chip sm" data-now-review>Review</button>${i.kind === "done" || i.kind === "failed" ? `<button class="ibtn" data-now-x="${esc(i.key)}" aria-label="Clear">${x}</button>` : ""}`;
  return `<div class="nowrow k-${i.kind}"><span class="mono sm" style="--h:${hue(i.agentId)}">${mark(i.agentId, i.agentName)}</span><div class="nowmain"><b>${esc(i.agentName)}${i.where ? ` <em>${esc(i.where)}</em>` : ""}</b><span>${i.requestId || i.kind === "ask" ? riskHtml(i.tool) : ""}${what}</span></div><div class="nowacts">${acts}</div></div>`;
}

export function mountNow(host: HTMLElement, ctx: PageCtx): () => void {
  const el = document.createElement("section"); el.className = "now"; el.hidden = true; el.setAttribute("aria-label", "Now");
  host.prepend(el);
  let html = "";
  const draw = () => {
    const items = nowItems(visibleRows(), Date.now(), dismissed);
    const next = items.length ? `<div class="now-h"><span class="k-label">Now</span><i class="live-dot on"></i></div>${items.map(rowHtml).join("")}` : "";
    el.hidden = !items.length;
    if (next !== html) { html = next; el.innerHTML = next; }
  };
  el.addEventListener("click", (e) => {
    const t = e.target as HTMLElement, a = t.closest<HTMLElement>("[data-now-allow],[data-now-deny]");
    if (a) { e.stopPropagation(); answerAsk((a.dataset.nowAllow ?? a.dataset.nowDeny)!, a.dataset.nowAllow ? "allow" : "deny"); return; }
    const c = t.closest<HTMLElement>("[data-now-x]");
    if (c) { e.stopPropagation(); dismissed.add(c.dataset.nowX!); draw(); return; }
    if (t.closest("[data-now-review]")) { e.stopPropagation(); ctx.goto("agents"); }
  });
  const off = subscribeAgents(draw), tm = setInterval(() => { if (ctx.isOpen()) draw(); }, 30_000);
  draw();
  return () => { off(); clearInterval(tm); el.remove(); };
}
