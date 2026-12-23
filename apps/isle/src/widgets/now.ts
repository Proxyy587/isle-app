// The "Now" list: agents waiting on you in their own terminal, and work that just finished. It takes no room when there is
// nothing. Questions Isle can answer are not listed: they come up as a bar with Allow and Deny on every screen (island.ts).
import { subscribeAgents, visibleRows } from "./agents/store";
import { elapsed, hue, mark } from "./agents/view";
import { icons } from "../shell/icons";
import { register } from "./registry";
import { esc } from "../shell/ui";
import { riskHtml } from "./agents/risk";
import { nowItems, type NowItem } from "../pages/now-model";

const dismissed = new Set<string>();

function rowHtml(i: NowItem): string {
  const what = i.kind === "ask" || i.kind === "waiting" ? esc(i.text) : `${esc(i.text)} · ${esc(elapsed(i.at))}`;
  const acts = `<button class="chip sm" data-now-review>Review</button>${i.kind === "done" || i.kind === "failed" ? `<button class="ibtn" data-now-x="${esc(i.key)}" aria-label="Clear">${icons.x}</button>` : ""}`;
  return `<div class="nowrow k-${i.kind}"><span class="mono sm" style="--h:${hue(i.agentId)}">${mark(i.agentId, i.agentName)}</span><div class="nowmain"><b>${esc(i.agentName)}${i.where ? ` <em>${esc(i.where)}</em>` : ""}</b><span>${i.kind === "ask" ? riskHtml(i.tool) : ""}${what}</span></div><div class="nowacts">${acts}</div></div>`;
}

register({
  id: "now",
  mount(host, ctx) {
    const el = document.createElement("section"); el.className = "now"; el.setAttribute("aria-label", "Now"); host.append(el);
    if (ctx.preview) { el.innerHTML = `<div class="nowrow k-waiting"><span class="mono sm" style="--h:${hue("claude")}">${mark("claude", "Claude Code")}</span><div class="nowmain"><b>Agents that need you</b><span>Shows only when one is waiting or just finished</span></div></div>`; return () => {}; }
    let html = "";
    const draw = () => {
      const items = nowItems(visibleRows().filter((r) => !r.ask?.holdable), Date.now(), dismissed);
      const next = items.length ? `<div class="now-h"><span class="k-label">Now</span><i class="live-dot on"></i></div>${items.map(rowHtml).join("")}` : "";
      host.toggleAttribute("data-empty", !items.length);
      if (next !== html) { html = next; el.innerHTML = next; }
    };
    el.addEventListener("click", (e) => {
      const t = e.target as HTMLElement, c = t.closest<HTMLElement>("[data-now-x]");
      if (c) { e.stopPropagation(); dismissed.add(c.dataset.nowX!); draw(); }
      else if (t.closest("[data-now-review]")) { e.stopPropagation(); ctx.goto("agents"); }
    });
    const off = subscribeAgents(draw), tm = setInterval(() => { if (ctx.isOpen()) draw(); }, 30_000);
    draw();
    return () => { off(); clearInterval(tm); };
  },
});
