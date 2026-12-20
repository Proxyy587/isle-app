// Pure lyric helpers (no DOM, no bridge) so they can be unit tested.
export interface Line { t: number; s: string }
export interface Lyr { status: "loading" | "ok" | "none" | "error"; lines: Line[]; synced: boolean }

/** "[01:23.45] text" lines to timed lines; ignores tags like [ar:...] and empty lines at the very start. */
export function parseLrc(text: string): Line[] {
  const out: Line[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d+):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)];
    if (!stamps.length) continue;
    const s = raw.replace(/\[[^\]]*\]/g, "").trim();
    for (const m of stamps) out.push({ t: Number(m[1]) * 60 + Number(m[2]) + (m[3] ? Number(m[3].padEnd(3, "0")) / 1000 : 0), s });
  }
  out.sort((a, b) => a.t - b.t);
  while (out.length && !out[0]!.s) out.shift();
  return out;
}
export const plainLines = (text: string): Line[] => text.split(/\r?\n/).map((s) => ({ t: -1, s: s.trim() })).filter((l, i, a) => l.s || (i > 0 && i < a.length - 1));

/** Index of the line being sung at `pos` seconds (-1 before the first line). */
export function activeIndex(lines: Line[], pos: number): number {
  let lo = 0, hi = lines.length - 1, ans = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (lines[mid]!.t <= pos + 0.15) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
  return ans;
}

