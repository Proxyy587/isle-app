// Pure helpers for the Agents page: what counts as "today", and the one-line summary above the list. No DOM.
import type { AgentRow } from "../widgets/agents/model";

/** True when the ISO time is on the same local calendar day as `now`. */
export function isToday(iso: string | undefined, now: Date): boolean {
  if (!iso) return false;
  const t = new Date(iso);
  return !Number.isNaN(t.getTime()) && t.getFullYear() === now.getFullYear() && t.getMonth() === now.getMonth() && t.getDate() === now.getDate();
}

/** Rows that were started or touched today, most recent first. */
export function todayRows(rows: AgentRow[], now: Date): AgentRow[] {
  return rows.filter((r) => isToday(r.updatedAt, now) || isToday(r.startedAt, now)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export interface TodayCounts { total: number; working: number; waiting: number; finished: number; failed: number }
export function todayCounts(rows: AgentRow[]): TodayCounts {
  const c: TodayCounts = { total: rows.length, working: 0, waiting: 0, finished: 0, failed: 0 };
  for (const r of rows) {
    if (r.state === "running") c.working++; else if (r.state === "waiting") c.waiting++; else if (r.state === "failed") c.failed++; else c.finished++;
  }
  return c;
}

/** 1234 -> "1.2k", 2_500_000 -> "2.5M". Small numbers stay whole. */
export function compactNumber(n: number): string {
  if (!Number.isFinite(n)) return "0";
  const a = Math.abs(n);
  if (a < 1000) return String(Math.round(n));
  const [v, u] = a < 1e6 ? [n / 1e3, "k"] : a < 1e9 ? [n / 1e6, "M"] : [n / 1e9, "B"];
  return `${(Math.round(v * 10) / 10).toString().replace(/\.0$/, "")}${u}`;
}
