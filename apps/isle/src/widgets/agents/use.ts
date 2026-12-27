// How much of a coding agent's plan is used: what Claude Code and Codex say about themselves (src-tauri/src/limits.rs).
// Pure, so it is tested; usestore.ts keeps it and asks.
import type { AgentUse } from "../../platform/bridge";

export type Who = "claude" | "codex";
export interface Limit { mins: number; used: number; resets: number }
/** `days`: dollars at list prices for Claude Code, tokens for Codex; each says only that about itself. */
export interface Use { at: number; limits: Limit[]; days: Record<string, number>; model: string; folder: string; context: number | null; costs: Record<string, [cost: number, at: number]> }
export type Book = Partial<Record<Who, Use>>;

const KEEP = 60, HOURS = 36e5;
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** Seconds or milliseconds, always given back in milliseconds. */
const ms = (t: number | null) => (!t ? 0 : t < 1e11 ? t * 1000 : t);

/** Puts what an agent just said into what was known. Claude Code gives the cost of a whole session, so a day gets the difference. */
export function take(was: Use | undefined, u: AgentUse, now = Date.now()): Use {
  const costs = { ...was?.costs }, days = { ...was?.days, ...u.days }, today = isoDay(new Date(now));
  if (typeof u.cost === "number" && u.session) {
    const before = costs[u.session]?.[0] ?? 0, more = u.cost >= before ? u.cost - before : u.cost; // a session taken up again may count from zero
    if (more > 0) days[today] = (days[today] ?? 0) + more; costs[u.session] = [u.cost, now];
  }
  const newest = <T>(o: Record<string, T>, n: number, by: (e: [string, T]) => number | string) => Object.fromEntries(Object.entries(o).sort((a, b) => (by(a) < by(b) ? 1 : -1)).slice(0, n));
  const limits = u.windows.map((w) => ({ mins: w.mins ?? 0, used: Math.max(0, Math.min(100, w.used)), resets: ms(w.resets) })).sort((a, b) => a.mins - b.mins);
  // Before its first answer a session knows no limits; that is no news about them.
  return { at: now, limits: limits.length || u.agent === "codex" ? limits : (was?.limits ?? []), days: newest(days, KEEP, (e) => e[0]), costs: newest(costs, 40, (e) => e[1][1]), model: u.model || was?.model || "", folder: u.folder || was?.folder || "", context: u.context ?? null };
}
/** What is left right now: a window that has ended since is full again. */
export const left = (l: Limit, now = Date.now()) => (l.resets && l.resets <= now ? 100 : Math.round(100 - l.used));
/** The window that runs out first. */
export const tightest = (l: Limit[], now = Date.now()): Limit | undefined => [...l].sort((a, b) => left(a, now) - left(b, now))[0];
export const windowName = (mins: number) => (!mins ? "Limit" : mins % 10080 === 0 ? (mins === 10080 ? "Week" : `${mins / 10080} weeks`) : mins % 1440 === 0 ? (mins === 1440 ? "Day" : `${mins / 1440} days`) : mins >= 60 ? `${Math.round(mins / 60)} hours` : `${mins} min`);
/** "in 2 h 10 min", or the day when that is further off. */
export function again(l: Limit, now = Date.now()): string {
  const d = l.resets - now; if (!l.resets) return ""; if (d <= 0) return "Full again";
  const m = Math.ceil(d / 6e4), h = Math.floor(m / 60);
  return d < 24 * HOURS ? `Resets in ${h ? `${h} h` : ""}${h && m % 60 ? " " : ""}${m % 60 || !h ? `${m % 60} min` : ""}` : `Resets ${new Date(l.resets).toLocaleDateString(undefined, { weekday: "long" })}`;
}
export function lastDays(u: Use, n: number, now = new Date()): { day: Date; value: number }[] {
  return Array.from({ length: n }, (_, i) => { const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (n - 1 - i)); return { day, value: u.days[isoDay(day)] ?? 0 }; });
}
