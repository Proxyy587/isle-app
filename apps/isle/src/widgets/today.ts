import { agentStats } from "../pages/agents";
import { subscribeAgents, visibleRows } from "./agents/store";
import { register } from "./registry";

// Today's agent sessions as numbers. The same figures as the Today tab on the Agents page.
register({
  id: "today",
  mount(el) {
    el.innerHTML = `<div class="w-head">Agents today</div><div class="w-body" data-b></div>`;
    const b = el.querySelector<HTMLElement>("[data-b]")!, draw = () => { b.innerHTML = agentStats(visibleRows()); };
    draw(); return subscribeAgents(draw);
  },
});
