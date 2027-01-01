import { agentStatus, answerAsk, canAnswer, subscribeAgents, visibleRows } from "../widgets/agents/store";
import { agentRow, hue, KNOWN, mark } from "../widgets/agents/view";
import { summary, type AgentRow } from "../widgets/agents/model";
import { mountMini } from "../widgets/agents/widget";
import { mountTokens } from "../widgets/agents/tokenview";
import { mountPlan } from "../widgets/agents/usewidget";
import { register } from "../widgets/registry";
import { esc, subtabs } from "../shell/ui";
import { compactNumber, todayCounts, todayRows } from "./agents-model";
import { statCard } from "../shell/cards";
import { REMEASURE_EVENT } from "../shell/events";
import { bridge } from "../platform/bridge";
import type { Page, PageCtx } from "./types";

type F = "sessions" | "today" | "usage";

/** Today's sessions as number cards. 7-day totals arrive from belayd when it runs. */
export function agentStats(all: AgentRow[]): string {
  const c = todayCounts(todayRows(all, new Date())), u = agentStatus().usage;
  const usage = u ? statCard({ label: `Tokens, ${u.days} d`, value: compactNumber(u.tokens) }) + statCard({ label: "Runs", value: String(u.runs) }) + statCard({ label: "Cost", value: u.costUsd === null ? "n/a" : `$${u.costUsd.toFixed(2)}` }) : "";
  return `<div class="agstats">${statCard({ label: "Sessions", value: String(c.total) })}${statCard({ label: "Finished", value: String(c.finished) })}${statCard({ label: c.waiting ? "Need you" : "Working", value: String(c.waiting || c.working), hot: c.waiting > 0 })}${usage}</div>`;
}

/** The snippet for the person's own Claude Code settings. Isle never writes it there itself. */
export async function copyHookSetup(ctx: PageCtx) {
  const { command } = await bridge.asks.info();
  bridge.copy(JSON.stringify({ hooks: { PermissionRequest: [{ hooks: [{ type: "command", command, timeout: 120 }] }] } }, null, 2));
  ctx.toast("Copied. Paste it into ~/.claude/settings.json");
}
export type Setup = "claude" | "codex" | "json";
/** How an agent learns of Isle: a line for its terminal, or the piece for its settings file. Isle writes neither itself. */
export const toolSetup = (exe: string, how: Setup): string => how === "json" ? JSON.stringify({ mcpServers: { isle: { command: exe, args: ["--isle-mcp"] } } }, null, 2) : `${how === "claude" ? "claude mcp add --scope user isle --" : "codex mcp add isle --"} "${exe}" --isle-mcp`;
export async function copyToolSetup(ctx: PageCtx, how: Setup) {
  const { exe } = await bridge.asks.info(); bridge.copy(toolSetup(exe, how));
  ctx.toast(how === "json" ? "Copied. Paste it into ~/.cursor/mcp.json" : "Copied. Run it once in a terminal");
}
/** Ask a pretend question through the real hook, so Allow and Deny can be tried without an agent. */
export async function testHook(ctx: PageCtx) {
  const r = await bridge.asks.test().catch(() => "failed" as const);
  const said = { allow: "Works. The agent was told yes", deny: "Works. The agent was told no", none: "No answer given", failed: "Isle could not reach itself. Restart Isle" };
  ctx.toast(said[r]);
}

// Agents: every AI harness running on this computer, found by itself. Rows come from the process scan and, when
// belayd is running, from hooks and ACP (plans, sub-agents, questions you can answer). docs/isle/agents-widget.md.
export const agents: Page = {
  id: "agents", name: "Agents", icon: "agents", width: 380, xl: 680,
  mount(el, ctx) {
    let filter: F = "sessions", open: string | null = null;
    el.innerHTML = `<div class="agp"><div class="agp-top"><span class="dim agp-sum" data-sum></span><div data-seg></div></div><div class="ag-list agp-list" data-list></div><div class="agp-hook" data-hook hidden></div></div>`;
    const list = el.querySelector<HTMLElement>("[data-list]")!, sum = el.querySelector<HTMLElement>("[data-sum]")!, hook = el.querySelector<HTMLElement>("[data-hook]")!;
    const sg = subtabs([{ id: "sessions", label: "Sessions" }, { id: "today", label: "Today" }, { id: "usage", label: "Usage" }], filter, (id) => { filter = id as F; draw(); });
    el.querySelector("[data-seg]")!.append(sg.el);
    // What they used, day by day, and under it what is left of every plan.
    let use: (() => void)[] = [];
    const drawUse = () => {
      if (filter !== "usage") { use.forEach((f) => f()); use = []; return false; }
      if (!use.length) { list.innerHTML = `<div data-tokens></div><div class="tok-plans"></div>`; use.push(mountTokens(list.querySelector("[data-tokens]")!, ctx, "f")); for (const who of ["claude", "codex"] as const) { const d = document.createElement("div"); list.lastElementChild!.append(d); use.push(mountPlan(d, ctx, who)); } dispatchEvent(new Event(REMEASURE_EVENT)); }
      return true;
    };
    const draw = () => {
      const all = visibleRows(), s = summary(all);
      sum.innerHTML = all.length ? `<i class="live-dot${s.running + s.waiting ? " on" : ""}"></i>${s.waiting ? `${s.waiting} need${s.waiting === 1 ? "s" : ""} you` : s.running ? `${s.running} working` : `${all.length} idle`}` : "";
      hook.hidden = hook.dataset.done !== "false" || filter === "usage";
      if (drawUse()) return;
      const shown = filter === "today" ? todayRows(all, new Date()) : all;
      if (shown.length) list.innerHTML = (filter === "today" ? agentStats(all) : "") + shown.map((r) => agentRow(r, open === r.key, canAnswer())).join("");
      else if (all.length) list.innerHTML = `<div class="agempty"><b>Nothing today</b></div>`;
      else list.innerHTML = `<div class="agempty"><div class="monos">${KNOWN.slice(0, 5).map(([id, n]) => `<span class="mono" style="--h:${hue(id)}" title="${esc(n)}">${mark(id, n)}</span>`).join("")}</div><b>No agents running</b><span>Start one in a terminal.</span></div>`;
    };
    let hookKey = "";
    const drawHook = async () => {
      const i = await bridge.asks.info(), key = i.connected ? "on" : i.listening ? "setup" : "none";
      if (key === hookKey) return; hookKey = key;
      hook.dataset.done = String(key === "on"); hook.hidden = key === "on" || filter === "usage"; // once Claude Code has asked through Isle there is nothing left to set up (Settings keeps both buttons)
      if (key === "none") hook.innerHTML = `<b>Isle can't take questions right now<span class="dim">Restart Isle to answer agents from here</span></b>`;
      if (key === "setup") hook.innerHTML = `<b>Answer Claude Code from here<span class="dim">Paste the setup into its settings once</span></b><span class="chips"><button class="chip sm" data-testhook>Try it</button><button class="chip sm pri" data-copyhook>Copy setup</button></span>`;
      dispatchEvent(new Event(REMEASURE_EVENT));
    };
    hook.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      if (t.closest("[data-copyhook]")) void copyHookSetup(ctx);
      else if (t.closest("[data-testhook]")) void testHook(ctx);
    });
    void drawHook();
    list.addEventListener("click", (e) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>("[data-ans]");
      if (a) { e.stopPropagation(); answerAsk(a.dataset.rid!, a.dataset.ans as "allow" | "deny"); return; }
      const r = (e.target as HTMLElement).closest<HTMLElement>("[data-key]"); if (r) { open = open === r.dataset.key ? null : r.dataset.key!; draw(); }
    });
    const off = subscribeAgents(() => { draw(); void drawHook(); }); draw();
    const t = setInterval(() => { if (ctx.isOpen()) draw(); }, 15000);
    return () => { use.forEach((f) => f()); off(); clearInterval(t); };
  },
};
register({ id: "agents", mount: (el, ctx, size) => (size === "f" ? agents.mount(el, ctx) : mountMini(el, ctx, size)) });
