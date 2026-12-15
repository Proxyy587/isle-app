import { contextFill, reduce, sorted, summary, type AgentEvent, type AgentRow, type RowState } from "./model";
import { pickProvider, type UsageSummary } from "./provider";
import { register } from "../registry";

// One shared store, so the island pill and the widget agree. Starts at boot.
let rows = new Map<string, AgentRow>();
const subs = new Set<() => void>();
const provider = pickProvider();
let started = false;
let connected = false;
let usage: UsageSummary | null = null;
export function startAgents(onWaiting: (n: number) => void) {
  if (started) return; started = true;
  provider.subscribe((e: AgentEvent) => { rows = reduce(rows, e); subs.forEach((f) => f()); onWaiting(summary(sorted(rows)).waiting); });
  provider.onUsage?.((u) => { usage = u; subs.forEach((f) => f()); });
  provider.onConnection?.((c) => { connected = c; if (!c) { rows = new Map(); onWaiting(0); } subs.forEach((f) => f()); });
}

export const agentCounts = () => { const s = summary(sorted(rows)); return { running: s.running, waiting: s.waiting }; };
const tok = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const LABEL: Record<RowState, string> = { running: "Running", waiting: "Waiting for you", idle: "Idle", done: "Done", failed: "Failed", cancelled: "Cancelled" };
const SRC = { acp: "ACP", hook: "Hooks", history: "History" } as const;
type F = "all" | "running" | "waiting" | "ended";

register({
  id: "agents", name: "AI agents", tint: "#0b1220", size: "wide",
  mount(el) {
    let filter: F = "all", open: string | null = null;
    el.innerHTML = `<div class="ag"><div class="ag-head"><span class="w-head">AI agents</span><div class="chips" data-f></div></div><div class="ag-list" data-list></div><div class="ag-foot" data-foot></div></div>`;
    const list = el.querySelector<HTMLElement>("[data-list]")!, fEl = el.querySelector<HTMLElement>("[data-f]")!, foot = el.querySelector<HTMLElement>("[data-foot]")!;
    const match = (r: AgentRow) => filter === "all" || (filter === "ended" ? ["idle", "done", "failed", "cancelled"].includes(r.state) : r.state === filter);
    const draw = () => {
      const all = sorted(rows), sm = summary(all);
      fEl.innerHTML = ([["all", "All"], ["running", `Running ${sm.running || ""}`], ["waiting", `Waiting ${sm.waiting || ""}`], ["ended", "Ended"]] as [F, string][]).map(([k, n]) => `<button class="chip" data-k="${k}" aria-pressed="${k === filter}">${n.trim()}</button>`).join("");
      const shown = all.filter(match);
      list.innerHTML = shown.length ? shown.map((r) => {
        const fill = contextFill(r), subsLive = r.subCount ?? r.subagents.filter((s) => s.state === "running" || s.state === "waiting").length, isOpen = open === r.key;
        return `<div class="arow s-${r.state}${isOpen ? " open" : ""}" data-key="${r.key}" role="button" tabindex="0">
          <div class="aline"><i class="dot"></i><b>${esc(r.agent.name)}</b><span class="atitle">${esc(r.now ?? r.title)}</span>
            ${r.plan ? `<span class="tnum pl">${r.plan.done}/${r.plan.total}</span>` : ""}${subsLive ? `<span class="pl">${subsLive} sub-agent${subsLive > 1 ? "s" : ""}</span>` : ""}
            ${r.usage?.costUsd !== undefined ? `<span class="tnum pl">$${r.usage.costUsd.toFixed(2)}</span>` : ""}<span class="st">${LABEL[r.state]}</span></div>
          ${r.ask ? `<div class="ask"><span class="dim">${esc(r.ask.tool)}</span><span class="asum">${esc(r.ask.summary)}</span>${r.ask.holdable && provider.answer ? `<button class="chip pri" data-ans="allow" data-rid="${esc(r.ask.requestId)}">Allow</button><button class="chip" data-ans="deny" data-rid="${esc(r.ask.requestId)}">Deny</button>` : `<span class="dim">Answer in its terminal</span>`}</div>` : ""}
          ${fill !== null ? `<div class="meter"><i style="--p:${fill}"></i></div>` : ""}
          ${isOpen ? `<div class="adetail"><div class="dim">${esc(r.cwd)} · ${SRC[r.source]}${r.mode ? ` · ${esc(r.mode)}` : ""}${r.usage ? ` · context ${Math.round((fill ?? 0) * 100)}%` : ""}</div>
            ${r.plan ? `<ul class="plan">${r.plan.entries.map((e) => `<li class="${e.status}">${esc(e.content)}</li>`).join("")}</ul>` : ""}
            ${r.subagents.length ? `<div class="subs">${r.subagents.map((s) => `<div class="sub s-${s.state}"><i class="dot"></i>${esc(s.name)}<span class="dim">${esc(s.last ?? s.state)}</span></div>`).join("")}</div>` : ""}</div>` : ""}</div>`;
      }).join("") : `<div class="w-empty">${provider.demo || all.length ? "Nothing here." : provider.onConnection && !connected ? "Belay's engine isn't running.<br>Start Belay to see your agent sessions." : provider.onConnection ? "No sessions yet.<br>Start Claude Code or Codex with Belay's hooks on." : "No agent source connected."}</div>`;
      const u = usage && usage.runs ? ` · ${usage.days} days: ${tok(usage.tokens)} tokens${usage.costUsd !== null ? `, $${usage.costUsd.toFixed(2)}` : ""} (seen by Belay)` : "";
      foot.textContent = provider.demo ? "Demo data, not real sessions" : connected || all.length ? `${sm.running} running · ${sm.waiting} waiting · ${sm.ended} ended${u}` : "";
    };
    fEl.addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-k]"); if (b) { filter = b.dataset.k as F; draw(); } });
    list.addEventListener("click", (e) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>("[data-ans]");
      if (a) { e.stopPropagation(); provider.answer?.(a.dataset.rid!, a.dataset.ans as "allow" | "deny"); return; }
      const r = (e.target as HTMLElement).closest<HTMLElement>("[data-key]"); if (r) { open = open === r.dataset.key ? null : r.dataset.key!; draw(); }
    });
    const sub = () => draw(); subs.add(sub); draw();
    return () => { subs.delete(sub); };
  },
});
