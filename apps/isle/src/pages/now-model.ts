// "Now" on Home: what needs you or just finished, from the agent rows Isle already has. Pure, no DOM.
import type { AgentRow } from "../widgets/agents/model";

export interface NowItem {
  key: string;
  kind: "ask" | "waiting" | "failed" | "done";
  agentId: string; agentName: string;
  /** The folder or session it belongs to. */
  where: string;
  /** What it wants or what happened, one short line. */
  text: string;
  at: string;
  /** Set when Isle can answer for the agent right here. */
  requestId?: string; tool?: string;
}

const base = (p: string) => p.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? "";
const place = (r: AgentRow) => (r.source === "proc" ? r.title : base(r.cwd) || (r.title !== r.agent.name ? r.title : ""));
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

/**
 * Items for the list, most urgent first: questions waiting on you, then failures, then work that finished lately.
 * `dismissed` holds keys the person cleared; a cleared item comes back only if the row changes (its time is part of the key).
 */
export function nowItems(rows: AgentRow[], nowMs: number, dismissed: ReadonlySet<string> = new Set(), limit = 3, recentMs = 60 * 60_000): NowItem[] {
  const out: NowItem[] = [];
  for (const r of rows) {
    const age = nowMs - Date.parse(r.updatedAt);
    const base0 = { key: `${r.key}@${r.updatedAt}`, agentId: r.agent.id, agentName: r.agent.name, where: place(r), at: r.updatedAt };
    if (r.state === "waiting") out.push({ ...base0, kind: r.ask ? "ask" : "waiting", text: r.ask ? clip((r.ask.summary || r.ask.tool).trim(), 64) : clip((r.now ?? "Waiting for you").trim(), 64), requestId: r.ask?.holdable ? r.ask.requestId : undefined, tool: r.ask?.tool });
    else if ((r.state === "failed" || r.state === "done") && age >= 0 && age < recentMs) out.push({ ...base0, kind: r.state, text: r.state === "failed" ? "Stopped with an error" : "Finished" });
  }
  const order = { ask: 0, waiting: 1, failed: 2, done: 3 } as const;
  return out.filter((i) => i.kind === "ask" || i.kind === "waiting" || !dismissed.has(i.key)).sort((a, b) => order[a.kind] - order[b.kind] || b.at.localeCompare(a.at)).slice(0, limit);
}
