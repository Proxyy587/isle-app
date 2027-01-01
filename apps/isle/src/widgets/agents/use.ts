// How much of a coding agent's plan is used: what Claude Code and Codex say about themselves (src-tauri/src/limits.rs).
// Pure, so it is tested; usestore.ts keeps it and asks.
import type { AgentUse } from "../../platform/bridge";

export type Who = "claude" | "codex";
export interface Limit { mins: number; used: number; resets: number; /** A limit of one model only: which. */ name?: string }
/** `days`: dollars at list prices for Claude Code, tokens for Codex; each says only that about itself. */
export interface Use { at: number; limits: Limit[]; days: Record<string, number>; model: string; folder: string; context: number | null; costs: Record<string, [cost: number, at: number]> }
export type Book = Partial<Record<Who, Use>>;

const KEEP = 60, HOURS = 36e5;
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** Seconds, milliseconds or a date, always given back in milliseconds. */
const ms = (t: number | string | null) => (typeof t === "string" ? Date.parse(t) || 0 : !t ? 0 : t < 1e11 ? t * 1000 : t);

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** "Dec 29 at 3:40am", "7pm": the next time it is that late on this computer. */
export function clockTime(s: string, now = Date.now()): number | null {
  const m = /(?:([a-z]{3})[a-z]* (\d{1,2})(?:, (\d{4}))?(?:,| at)? )?(\d{1,2})(?::(\d\d))? ?(am|pm)/i.exec(s); if (!m) return null;
  const n = new Date(now), h = (Number(m[4]) % 12) + (m[6]!.toLowerCase() === "pm" ? 12 : 0), min = Number(m[5] ?? 0), mon = m[1] ? MONTHS.indexOf(m[1].toLowerCase()) : -1;
  if (mon < 0) { const d = new Date(n.getFullYear(), n.getMonth(), n.getDate(), h, min); if (d.getTime() < now) d.setDate(d.getDate() + 1); return d.getTime(); }
  const d = new Date(m[3] ? Number(m[3]) : n.getFullYear(), mon, Number(m[2]), h, min); if (!m[3] && d.getTime() < now - 30 * 864e5) d.setFullYear(d.getFullYear() + 1); return d.getTime();
}
/** What Claude Code answers to `/usage`: "Current week (all models): 66% used · resets Dec 30 at 7:30pm (Asia/Calcutta)". */
export function claudeSays(lines: string[], now = Date.now()): AgentUse {
  const windows = lines.flatMap((l) => {
    const m = /^Current (session|week)(?: \(([^)]*)\))?: ([\d.]+)% used(.*)$/i.exec(l); if (!m) return [];
    const name = m[2] && !/all models/i.test(m[2]) ? m[2].replace(/ only$/i, "") : undefined;
    return [{ mins: m[1]!.toLowerCase() === "session" ? 300 : 10080, used: Number(m[3]), resets: clockTime(m[4]!, now), ...(name ? { name } : {}) }];
  });
  return { agent: "claude", windows };
}

/** Puts what an agent just said into what was known. Claude Code gives the cost of a whole session, so a day gets the difference. */
export function take(was: Use | undefined, u: AgentUse, now = Date.now()): Use {
  const costs = { ...was?.costs }, days = { ...was?.days, ...u.days }, today = isoDay(new Date(now));
  if (typeof u.cost === "number" && u.session) {
    const before = costs[u.session]?.[0] ?? 0, more = u.cost >= before ? u.cost - before : u.cost; // a session taken up again may count from zero
    if (more > 0) days[today] = (days[today] ?? 0) + more; costs[u.session] = [u.cost, now];
  }
  const newest = <T>(o: Record<string, T>, n: number, by: (e: [string, T]) => number | string) => Object.fromEntries(Object.entries(o).sort((a, b) => (by(a) < by(b) ? 1 : -1)).slice(0, n));
  const limits = u.windows.map((w) => ({ mins: w.mins ?? 0, used: Math.max(0, Math.min(100, w.used)), resets: ms(w.resets), ...(w.name ? { name: w.name } : {}) })).sort((a, b) => a.mins - b.mins);
  // Before its first answer a session knows no limits; that is no news about them.
  return { at: now, limits: limits.length || u.agent === "codex" ? limits : (was?.limits ?? []), days: newest(days, KEEP, (e) => e[0]), costs: newest(costs, 40, (e) => e[1][1]), model: u.model || was?.model || "", folder: u.folder || was?.folder || "", context: u.context ?? null };
}
/** What is left right now: a window that has ended since is full again. */
export const left = (l: Limit, now = Date.now()) => (l.resets && l.resets <= now ? 100 : Math.round(100 - l.used));
/** The window that runs out first. */
export const tightest = (l: Limit[], now = Date.now()): Limit | undefined => [...l].sort((a, b) => left(a, now) - left(b, now))[0];
/** What a limit is called: "Week", or the model it is for. */
export const limitName = (l: Limit) => l.name ?? windowName(l.mins);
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
