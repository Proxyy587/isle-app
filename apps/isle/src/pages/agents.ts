import { agentStatus, answerAsk, canAnswer, hookSeen, subscribeAgents, visibleRows } from "../widgets/agents/store";
import { agentRow, hue, KNOWN, mark } from "../widgets/agents/view";
import { summary } from "../widgets/agents/model";
import { esc, subtabs } from "../shell/ui";
import { compactNumber, todayCounts, todayRows } from "./agents-model";
import { statCard } from "../shell/cards";
import { bridge } from "../platform/bridge";
import type { Page } from "./types";

type F = "sessions" | "today";

// Agents: every AI harness running on this computer, found by itself. Rows come from the process scan and, when
// belayd is running, from hooks and ACP (plans, sub-agents, questions you can answer). docs/isle/agents-widget.md.
export const agents: Page = {
  id: "agents", name: "Agents", icon: "agents", width: 380, xl: 680,
  mount(el, ctx) {
    let filter: F = "sessions", open: string | null = null;
    el.innerHTML = `<div class="agp"><div class="agp-top"><span class="dim agp-sum" data-sum></span><div data-seg></div></div><div class="ag-list agp-list" data-list></div><div class="agp-hook" data-hook></div></div>`;
    const list = el.querySelector<HTMLElement>("[data-list]")!, sum = el.querySelector<HTMLElement>("[data-sum]")!;
    const sg = subtabs([{ id: "sessions", label: "Sessions" }, { id: "today", label: "Today" }], filter, (id) => { filter = id as F; draw(); });
    el.querySelector("[data-seg]")!.append(sg.el);
    const draw = () => {
      const all = visibleRows(), s = summary(all);
      sum.innerHTML = all.length ? `<i class="live-dot${s.running + s.waiting ? " on" : ""}"></i>${s.waiting ? `${s.waiting} need${s.waiting === 1 ? "s" : ""} you` : s.running ? `${s.running} working` : `${all.length} idle`}` : "";
      const shown = filter === "today" ? todayRows(all, new Date()) : all;
      if (shown.length) {
        const c = filter === "today" ? todayCounts(shown) : null, u = agentStatus().usage; // 7-day totals arrive from belayd when it runs; nothing is read from agent folders
        const usage = u ? statCard({ label: `Tokens, ${u.days} d`, value: compactNumber(u.tokens) }) + statCard({ label: "Runs", value: String(u.runs) }) + statCard({ label: "Cost", value: u.costUsd === null ? "n/a" : `$${u.costUsd.toFixed(2)}` }) : "";
        list.innerHTML = (c ? `<div class="agstats">${statCard({ label: "Sessions", value: String(c.total) })}${statCard({ label: "Finished", value: String(c.finished) })}${statCard({ label: c.waiting ? "Need you" : "Working", value: String(c.waiting || c.working), hot: c.waiting > 0 })}${usage}</div>` : "") + shown.map((r) => agentRow(r, open === r.key, canAnswer())).join("");
      }
      else if (all.length) list.innerHTML = `<div class="agempty"><b>Nothing today</b></div>`;
      else list.innerHTML = `<div class="agempty"><div class="monos">${KNOWN.slice(0, 5).map(([id, n]) => `<span class="mono" style="--h:${hue(id)}" title="${esc(n)}">${mark(id, n)}</span>`).join("")}</div><b>No agents running</b><span>Start one in a terminal.</span></div>`;
    };
    const hook = el.querySelector<HTMLElement>("[data-hook]")!;
    const drawHook = () => {
      if (hookSeen()) { hook.hidden = true; return; }
      hook.innerHTML = `<b>Approve Claude Code from here</b><button class="chip sm" data-copyhook>Copy setup</button>`;
    };
    hook.addEventListener("click", async (e) => {
      if (!(e.target as HTMLElement).closest("[data-copyhook]")) return;
      const { command } = await bridge.asks.info();
      bridge.copy(JSON.stringify({ hooks: { PermissionRequest: [{ hooks: [{ type: "command", command, timeout: 120 }] }] } }, null, 2));
      ctx.toast("Copied. Add it to ~/.claude/settings.json");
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
