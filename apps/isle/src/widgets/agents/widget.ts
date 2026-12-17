import { sorted as _s, summary } from "./model";
import { subscribeAgents, visibleRows } from "./store";
import { hue, mark } from "./view";
import { esc } from "../../shell/ui";
import { register } from "../registry";

export { startAgents, agentCounts, agentPresence } from "./store";
void _s;

// The compact widget for the Widgets page: the same rows as the Agents page, in a card.
register({
  id: "agents", name: "Agents", tint: "#a8325e", size: "small",
  mount(el) {
    el.innerHTML = `<div class="w-head">Agents</div><div class="w-sub" data-sum></div><div class="w-body" data-list></div>`;
    const list = el.querySelector<HTMLElement>("[data-list]")!, sum = el.querySelector<HTMLElement>("[data-sum]")!;
    const draw = () => {
      const all = visibleRows(), s = summary(all);
      sum.textContent = all.length ? `${s.running} working${s.waiting ? `, ${s.waiting} need you` : ""}` : "";
      list.innerHTML = all.length ? all.slice(0, 5).map((r) => `<div class="mini"><span class="mono sm" style="--h:${hue(r.agent.id)}">${mark(r.agent.id, r.agent.name)}<i class="dot ${r.state}"></i></span><span class="mt">${esc(r.title === r.agent.name ? r.agent.name : r.title)}</span></div>`).join("")
        : `<div class="w-empty">No agent running.<br>Start one in a terminal.</div>`;
    };
    const off = subscribeAgents(draw); draw();
    return off;
  },
});
