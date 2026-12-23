import type { PageCtx } from "../../pages/types";
import { esc } from "../../shell/ui";
import type { Size } from "../catalog";
import { summary, type AgentRow } from "./model";
import { answerAsk, subscribeAgents, visibleRows } from "./store";
import { STATE_LABEL, hue, mark } from "./view";

export { startAgents, agentCounts, agentPresence } from "./store";

function row(r: AgentRow, small: boolean): string {
  const name = esc(r.title === r.agent.name ? r.agent.name : r.title);
  const head = `<div class="mini"><span class="mono sm" style="--h:${hue(r.agent.id)}">${mark(r.agent.id, r.agent.name)}<i class="dot ${r.state}"></i></span><span class="mt">${name}</span>${small ? "" : `<span class="dim">${STATE_LABEL[r.state]}</span>`}</div>`;
  if (!r.ask?.holdable) return head;
  const id = esc(r.ask.requestId), what = esc(r.ask.summary || r.ask.tool);
  return `${head}<div class="miniask" title="${what}"><button class="chip sm pri" data-ans="allow" data-rid="${id}">Allow</button><button class="chip sm" data-ans="deny" data-rid="${id}">Deny</button>${small ? "" : `<span class="asum">${what}</span>`}</div>`;
}

/** The card sizes of Agents: one line per session, and Allow and Deny under one that is waiting on you. */
export function mountMini(el: HTMLElement, ctx: PageCtx, size: Size): () => void {
  el.innerHTML = `<div class="w-top"><span class="w-head">Agents</span><button class="wlink" data-sum title="Open Agents"></button></div><div class="w-body" data-list></div>`;
  const list = el.querySelector<HTMLElement>("[data-list]")!, sum = el.querySelector<HTMLElement>("[data-sum]")!;
  const draw = () => {
    const all = visibleRows(), s = summary(all);
    sum.textContent = s.waiting ? `${s.waiting} need${s.waiting === 1 ? "s" : ""} you` : s.running ? `${s.running} working` : "";
    sum.classList.toggle("warm", s.waiting > 0);
    list.innerHTML = all.length ? all.slice(0, size === "l" ? 12 : 6).map((r) => row(r, size === "s")).join("") : `<div class="w-empty">No agents running</div>`;
  };
  const click = (e: Event) => {
    const t = e.target as HTMLElement, a = t.closest<HTMLElement>("[data-ans]");
    if (a) answerAsk(a.dataset.rid!, a.dataset.ans as "allow" | "deny");
    else if (t.closest("[data-sum], .mini")) ctx.goto("agents");
  };
  el.addEventListener("click", click);
  const off = subscribeAgents(draw); draw();
  return () => { off(); el.removeEventListener("click", click); };
}
