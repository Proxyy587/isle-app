// The real agent source: belayd's session bus (protocol v1 `sessions.*`, fed by the Claude Code and Codex hooks) plus its
// usage report. Pure mapping lives here so it is tested; the transport is the bridge. Belay decides, Isle draws (ADR 0001).
import type { Belayd } from "../../platform/bridge";
import type { AgentEvent, AgentRow, RowState } from "./model";
import type { Provider, UsageSummary } from "./provider";

interface WireSession {
  id: string; agent: "claude" | "codex"; cwd: string; project: string;
  status: "idle" | "review" | "working" | "failed" | "permission";
  activity: string | null; startedAt: string; updatedAt: string; subagents: number;
  pending: { requestId: string; tool: string; summary: string; holdable: boolean; holdUntil: string | null } | null;
}

const NAMES = { claude: "Claude Code", codex: "Codex" } as const;
const STATE: Record<WireSession["status"], RowState> = { working: "running", permission: "waiting", review: "done", failed: "failed", idle: "idle" };

export function rowOf(s: WireSession): AgentRow {
  return {
    key: s.id, agent: { id: s.agent, name: NAMES[s.agent] ?? s.agent, caps: { list: false, resume: false, subagents: true } },
    source: "hook", title: s.project || s.cwd, cwd: s.cwd, updatedAt: s.updatedAt,
    state: STATE[s.status] ?? "idle",
    now: s.pending ? `Asks: ${s.pending.summary || s.pending.tool}` : s.activity ?? undefined,
    subagents: [], subCount: s.subagents || undefined,
    ask: s.pending ? { requestId: s.pending.requestId, tool: s.pending.tool, summary: s.pending.summary, holdable: s.pending.holdable } : undefined,
    canStop: false, canResume: false,
  };
}

export function usageOf(r: { totals: { inputTokens: number; outputTokens: number; costUsd: number | null; runs: number }; days: number }): UsageSummary {
  return { days: r.days, tokens: r.totals.inputTokens + r.totals.outputTokens, costUsd: r.totals.costUsd, runs: r.totals.runs };
}

export function belaydProvider(b: Belayd): Provider {
  const cbs = new Set<(e: AgentEvent) => void>(), ucbs = new Set<(u: UsageSummary) => void>(), scbs = new Set<(c: boolean) => void>();
  let wired = false, connected = false;
  const wire = () => {
    if (wired) return; wired = true;
    b.onStatus((c) => {
      connected = c; scbs.forEach((f) => f(c));
      if (c) { b.send("sessions.list"); b.send("usage.report", { days: 7 }); }
    });
    b.onMessage((m) => {
      if (m.type === "sessions.result") { for (const s of m.sessions as WireSession[]) cbs.forEach((f) => f({ t: "upsert", row: rowOf(s) })); }
      else if (m.type === "session.updated") cbs.forEach((f) => f({ t: "upsert", row: rowOf(m.session as WireSession) }));
      else if (m.type === "session.removed") cbs.forEach((f) => f({ t: "drop", key: m.id as string }));
      else if (m.type === "usage.report.result") { const u = usageOf(m.report as Parameters<typeof usageOf>[0]); ucbs.forEach((f) => f(u)); }
    });
  };
  return {
    name: "belayd", demo: false,
    subscribe(cb) { cbs.add(cb); wire(); return () => cbs.delete(cb); },
    onUsage(cb) { ucbs.add(cb); return () => ucbs.delete(cb); },
    onConnection(cb) { scbs.add(cb); cb(connected); return () => scbs.delete(cb); },
    // Only a press on Allow or Deny gets here (ADR 0005, 0011): nothing in a session's text can answer for you.
    answer(requestId, decision) { b.send("sessions.answer", { requestId, decision }); },
  };
}
