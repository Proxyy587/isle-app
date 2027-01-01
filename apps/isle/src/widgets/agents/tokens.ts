// How many tokens the coding agents of this computer used, by day (src-tauri/src/tokens.rs counts them). Pure, so it is
// tested; tokenstore.ts keeps it and asks, tokenview.ts draws it.
export interface TokenRow { who: string; model: string; all: number; /** What the model still knew from the step before. */ again: number; answers: number }
/** `days`: oldest first, the last one is today. `last`: when each agent was last heard of, in milliseconds. */
export interface Tokens { days: TokenRow[][]; last: Record<string, number> }

export const WINDOW = 14, HISTORY = 400, LIVE = 3 * 60_000;
export const TOOLS: Record<string, string> = { claude: "Claude Code", codex: "Codex", gemini: "Gemini CLI", opencode: "opencode" };
/** When each of the last `n` days began here. Days are not always 24 hours long, so the calendar is asked. */
export const starts = (n: number, now = new Date()): number[] => Array.from({ length: n }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - (n - 1 - i)).getTime());
export const sum = (l: TokenRow[]) => l.reduce((a, r) => ({ all: a.all + r.all, again: a.again + r.again, answers: a.answers + r.answers }), { all: 0, again: 0, answers: 0 });

export interface Share { who: string; all: number; share: number; percent: string }
/** Who used how much of it, the most first. The percentages are whole and add up to 100. */
export function shares(l: TokenRow[]): Share[] {
  const by = new Map<string, number>(); for (const r of l) by.set(r.who, (by.get(r.who) ?? 0) + r.all);
  const all = [...by.values()].reduce((a, b) => a + b, 0); if (!all) return [];
  const rows = [...by].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([who, n]) => ({ who, all: n, share: n / all, whole: Math.floor((n / all) * 100) }));
  let rest = 100 - rows.reduce((a, r) => a + r.whole, 0);
  for (const r of [...rows].sort((a, b) => (b.share * 100 - b.whole) - (a.share * 100 - a.whole))) { if (!rest) break; r.whole++; rest--; }
  return rows.map(({ whole, ...r }) => ({ ...r, percent: whole ? `${whole}%` : "<1%" }));
}
/** Days in a row with any use. Today only ends it once it is over. */
export function streak(t: Tokens): number {
  const on = t.days.map((d) => d.some((r) => r.all > 0)); let i = on.length - 1, n = 0; if (!on[i]) i--;
  while (i >= 0 && on[i]) { n++; i--; } return n;
}
export const short = (n: number): string => {
  if (n < 1000) return String(Math.round(n)); const [v, u] = n < 999_500 ? [n / 1e3, "k"] : n < 999_500_000 ? [n / 1e6, "M"] : [n / 1e9, "B"];
  return `${v < 9.95 ? v.toFixed(1).replace(/\.0$/, "") : Math.round(v)}${u}`;
};
