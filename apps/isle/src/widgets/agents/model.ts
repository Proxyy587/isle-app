// View model for the AI harness widget (docs/isle/agents-widget.md). A pure reducer folds events into rows, so the
// widget can be tested without belayd or any agent. Event names follow ACP session/update variants; belayd maps its
// own events to this shape (the UI renders, belayd decides: ADR 0001).

export type RowState = "running" | "waiting" | "idle" | "done" | "failed" | "cancelled";
export type Source = "acp" | "hook" | "history" | "proc";
export interface Sub { id: string; name: string; state: "running" | "waiting" | "done" | "failed"; last?: string }
export interface AgentRow {
  key: string;
  agent: { id: string; name: string; version?: string; caps: { list: boolean; resume: boolean; subagents: boolean } };
  source: Source;
  title: string; cwd: string; updatedAt: string;
  /** When the process or session began (ISO), for the elapsed time. */
  startedAt?: string;
  state: RowState;
  now?: string;
  mode?: string;
  plan?: { done: number; total: number; entries: { content: string; status: string }[] };
  usage?: { used: number; size: number; costUsd?: number; tokens?: { in?: number; out?: number; cacheRead?: number } };
  subagents: Sub[];
  /** Sub-agent count when the source gives only a number (hooks), not rows. */
  subCount?: number;
  /** A question the agent is waiting on. `holdable`: Belay holds it open, so Allow and Deny can answer it (your action only). */
  ask?: { requestId: string; tool: string; summary: string; holdable: boolean };
  canStop: boolean; canResume: boolean;
}

export type AgentEvent =
  | { t: "session"; key: string; agent: AgentRow["agent"]; source: Source; title?: string; cwd: string; at: string }
  | { t: "prompt"; key: string; at: string }
  | { t: "stop"; key: string; reason: "end_turn" | "max_tokens" | "max_turn_requests" | "refusal" | "cancelled" | "error"; at: string }
  | { t: "tool"; key: string; title: string; at: string }
  | { t: "plan"; key: string; entries: { content: string; status: string }[]; at: string }
  | { t: "mode"; key: string; mode: string }
  | { t: "usage"; key: string; used: number; size: number; costUsd?: number }
  | { t: "permission"; key: string; pending: boolean }
  | { t: "sub"; key: string; sub: Sub }
  | { t: "title"; key: string; title: string; at: string }
  | { t: "closed"; key: string }
  /** A source that reports whole rows (belayd's session bus) replaces the row; `state` is explicit. */
  | { t: "upsert"; row: AgentRow }
  | { t: "drop"; key: string };

const blank = (e: Extract<AgentEvent, { t: "session" }>): AgentRow => ({
  key: e.key, agent: e.agent, source: e.source, title: e.title ?? "Untitled session", cwd: e.cwd, updatedAt: e.at,
  state: e.source === "history" ? "idle" : "idle", subagents: [],
  canStop: false, canResume: e.agent.caps.resume && e.source === "history",
});

export function reduce(rows: Map<string, AgentRow>, e: AgentEvent): Map<string, AgentRow> {
  const next = new Map(rows);
  if (e.t === "upsert") { next.set(e.row.key, e.row); return next; }
  if (e.t === "drop") { next.delete(e.key); return next; }
  if (e.t === "session") { next.set(e.key, { ...(rows.get(e.key) ?? blank(e)), ...blank(e), ...(rows.get(e.key) ? { state: rows.get(e.key)!.state } : {}) }); return next; }
  const r = rows.get(e.key); if (!r) return rows; // events for an unknown session are ignored, never invented
  const row = { ...r };
  const touch = (at?: string) => { if (at) row.updatedAt = at; };
  switch (e.t) {
    case "prompt": row.state = "running"; row.canStop = row.source !== "history"; touch(e.at); break;
    case "stop":
      row.state = e.reason === "end_turn" ? "done" : e.reason === "cancelled" ? "cancelled" : "failed";
      row.canStop = false; row.now = undefined;
      row.subagents = row.subagents.map((s) => (s.state === "running" || s.state === "waiting" ? { ...s, state: e.reason === "end_turn" ? "done" : "failed" } : s));
      touch(e.at); break;
    case "tool": row.now = e.title; touch(e.at); break;
    case "plan": {
      const total = e.entries.length, done = e.entries.filter((x) => x.status === "completed").length;
      row.plan = { done, total, entries: e.entries }; touch(e.at); break;
    }
    case "mode": row.mode = e.mode; break;
    case "usage": row.usage = { ...row.usage, used: e.used, size: e.size, ...(e.costUsd !== undefined ? { costUsd: e.costUsd } : {}) }; break;
    case "permission": row.state = e.pending ? "waiting" : row.canStop ? "running" : row.state; break;
    case "sub": {
      const i = row.subagents.findIndex((s) => s.id === e.sub.id);
      row.subagents = i < 0 ? [...row.subagents, e.sub] : row.subagents.map((s, j) => (j === i ? { ...s, ...e.sub } : s)); break;
    }
    case "title": row.title = e.title; touch(e.at); break;
    case "closed": row.canStop = false; if (row.state === "running" || row.state === "waiting") row.state = "idle"; break;
  }
  next.set(e.key, row);
  return next;
}

const ORDER: Record<RowState, number> = { waiting: 0, running: 1, failed: 2, idle: 3, done: 4, cancelled: 5 };
/** Waiting for you first, then running, then by recency. */
export function sorted(rows: Map<string, AgentRow>): AgentRow[] {
  return [...rows.values()].sort((a, b) => ORDER[a.state] - ORDER[b.state] || b.updatedAt.localeCompare(a.updatedAt));
}

export function summary(rows: AgentRow[]) {
  const c = { running: 0, waiting: 0, ended: 0, subagents: 0, busiest: null as AgentRow | null };
  for (const r of rows) {
    if (r.state === "running") c.running++; else if (r.state === "waiting") c.waiting++; else c.ended++;
    c.subagents += r.subCount ?? r.subagents.filter((s) => s.state === "running" || s.state === "waiting").length;
    if (r.usage && (!c.busiest || (r.usage.used / r.usage.size) > (c.busiest.usage!.used / c.busiest.usage!.size))) c.busiest = r;
  }
  return c;
}

/** Context meter value 0..1, or null when the agent never sent usage (show nothing, not a guess). */
export const contextFill = (r: AgentRow) => (r.usage && r.usage.size > 0 ? Math.min(1, r.usage.used / r.usage.size) : null);
