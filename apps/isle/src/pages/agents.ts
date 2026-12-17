import { agentStatus, answerAsk, canAnswer, hookSeen, subscribeAgents, visibleRows } from "../widgets/agents/store";
import { agentRow, hue, KNOWN, mark } from "../widgets/agents/view";
import { summary } from "../widgets/agents/model";
import { esc, seg } from "../shell/ui";
import { bridge } from "../platform/bridge";
import type { Page } from "./types";

type F = "all" | "working" | "waiting";

// Agents: every AI harness running on this computer, found by itself. Rows come from the process scan and, when
// belayd is running, from hooks and ACP (plans, sub-agents, questions you can answer). docs/isle/agents-widget.md.
export const agents: Page = {
  id: "agents", name: "Agents", icon: "agents", width: 380, xl: 680,
  mount(el, ctx) {
    let filter: F = "all", open: string | null = null;
    el.innerHTML = `<div class="agp"><div class="agp-top"><div><b class="agp-title">Agents</b><span class="dim" data-sum></span></div><div data-seg></div></div><div class="ag-list agp-list" data-list></div><div class="agp-hook" data-hook></div></div>`;
    const list = el.querySelector<HTMLElement>("[data-list]")!, sum = el.querySelector<HTMLElement>("[data-sum]")!;
    const sg = seg([{ id: "all", label: "All" }, { id: "working", label: "Working" }, { id: "waiting", label: "Needs you" }], filter, (id) => { filter = id as F; sg.set(id); draw(); }, "sm plain");
    el.querySelector("[data-seg]")!.append(sg.el);
    const draw = () => {
      const all = visibleRows(), s = summary(all), st = agentStatus();
      sum.innerHTML = all.length ? `<i class="live-dot${s.running + s.waiting ? " on" : ""}"></i>${s.running} working${s.waiting ? `, ${s.waiting} need you` : ""} · ${all.length} found` : "";
      const shown = all.filter((r) => filter === "all" || (filter === "working" ? r.state === "running" : r.state === "waiting"));
      if (shown.length) list.innerHTML = shown.map((r) => agentRow(r, open === r.key, canAnswer())).join("");
      else if (all.length) list.innerHTML = `<div class="empty-state"><b>Nothing here</b><span>No agent matches this filter.</span></div>`;
      else list.innerHTML = `<div class="agempty"><div class="monos">${KNOWN.slice(0, 5).map(([id, n]) => `<span class="mono lg" style="--h:${hue(id)}" title="${esc(n)}">${mark(id, n)}</span>`).join("")}</div>
        <b>Your coding agent reports here</b><span>Run Claude Code, Codex, Gemini CLI, opencode or another harness in a terminal. It appears by itself, no set-up.${st.hasBelayd && !st.connected ? "<br>Start Belay's engine for plans, sub-agents and questions you can answer here." : ""}</span></div>`;
    };
    const hook = el.querySelector<HTMLElement>("[data-hook]")!;
    const drawHook = () => {
      if (hookSeen()) { hook.hidden = true; return; }
      hook.innerHTML = `<div><b>Answer Claude Code from here</b><span class="dim">Allow or deny its permission prompts without leaving your work.</span></div><button class="chip sm" data-copyhook>Copy setup</button>`;
    };
    hook.addEventListener("click", async (e) => {
      if (!(e.target as HTMLElement).closest("[data-copyhook]")) return;
      const { command } = await bridge.asks.info();
      bridge.copy(JSON.stringify({ hooks: { PermissionRequest: [{ hooks: [{ type: "command", command, timeout: 120 }] }] } }, null, 2));
      ctx.toast("Copied. Paste into the hooks of ~/.claude/settings.json");
    });
    drawHook();
    list.addEventListener("click", (e) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>("[data-ans]");
      if (a) { e.stopPropagation(); answerAsk(a.dataset.rid!, a.dataset.ans as "allow" | "deny"); return; }
      const r = (e.target as HTMLElement).closest<HTMLElement>("[data-key]"); if (r) { open = open === r.dataset.key ? null : r.dataset.key!; draw(); }
    });
    const off = subscribeAgents(() => { draw(); drawHook(); }); draw();
    const t = setInterval(() => { if (ctx.isOpen()) draw(); }, 15000);
    return () => { off(); clearInterval(t); };
  },
};
