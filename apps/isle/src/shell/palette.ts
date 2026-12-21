// Command palette ranking: pure, no DOM. Searches pages, tools and settings by name and keywords, best match first.
// Order of strength: exact name, name starts with, a word in the name starts with, name contains, keyword hit, letters in order.

export type EntryKind = "page" | "tool" | "setting";
export interface Entry { id: string; label: string; kind: EntryKind; /** Shown in grey after the name (the group a setting lives in, a shortcut). */ hint?: string; keywords?: string[] }

const KIND_ORDER: Record<EntryKind, number> = { page: 0, tool: 1, setting: 2 };
const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();

/** Letters of `q` appear in `t` in order. Returns a small score (tighter is better) or 0 for no match. */
function subsequence(q: string, t: string): number {
  let at = -1, gaps = 0;
  for (const ch of q) {
    const i = t.indexOf(ch, at + 1);
    if (i < 0) return 0;
    if (at >= 0) gaps += i - at - 1;
    at = i;
  }
  return Math.max(1, 20 - gaps);
}

/** Score one entry against a normalized query: 0 means no match. */
export function score(e: Entry, q: string): number {
  const label = norm(e.label);
  if (label === q) return 1000;
  if (label.startsWith(q)) return 800 - Math.min(label.length, 60);
  if (label.split(" ").some((w) => w.startsWith(q))) return 600 - Math.min(label.length, 60);
  if (label.includes(q)) return 400 - Math.min(label.length, 60);
  if ((e.keywords ?? []).some((k) => norm(k).startsWith(q))) return 300;
  if ((e.keywords ?? []).some((k) => norm(k).includes(q))) return 200;
  // Words spread over the name, its group and keywords: "glow col" finds Colour in the Glow group.
  const words = norm([e.label, e.hint ?? "", ...(e.keywords ?? [])].join(" ")).split(" ");
  const tokens = q.split(" ");
  if (tokens.every((t) => words.some((w) => w.startsWith(t)))) return tokens.length > 1 ? 250 : 150;
  const sub = subsequence(q, label);
  return q.length >= 2 && sub ? sub : 0;
}

/** Entries that match `query`, best first. An empty query lists pages, then tools, then settings, in the given order. */
export function rank(entries: Entry[], query: string, limit = 8): Entry[] {
  const q = norm(query);
  if (!q) return [...entries].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind]).slice(0, limit);
  return entries
    .map((e, i) => ({ e, s: score(e, q), i }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || KIND_ORDER[a.e.kind] - KIND_ORDER[b.e.kind] || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.e);
}

/** Move the highlighted row by one, wrapping at the ends. */
export function moveSel(sel: number, dir: 1 | -1, count: number): number { return count ? (sel + dir + count) % count : 0; }
