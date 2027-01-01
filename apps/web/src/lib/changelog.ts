/** Parses the repo-root CHANGELOG.md (Keep a Changelog style) into releases. Pure: no file access, so it is tested. */
export interface Entry { area: string | null; text: string }
export interface Group { title: string; entries: Entry[] }
export interface Release { id: string; name: string; date: string | null; unreleased: boolean; groups: Group[] }

/** Inline markdown we allow in an entry: **bold**, `code` and links (their words only). Everything else is plain text. */
export type Span = { t: "text" | "b" | "code"; v: string };
export function spans(s: string): Span[] {
  s = s.replace(/\[([^\]]+)\]\([^)\s]+\)/g, "$1");
  const out: Span[] = [];
  const re = /\*\*([^*]+)\*\*|`([^`]+)`/g;
  let last = 0, m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push({ t: "text", v: s.slice(last, m.index) });
    out.push(m[1] !== undefined ? { t: "b", v: m[1] } : { t: "code", v: m[2] });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ t: "text", v: s.slice(last) });
  return out;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9.]+/g, "-").replace(/^-+|-+$/g, "");

/** "- **Area:** text" becomes { area, text }; a line without the bold lead-in keeps area null. */
export function entry(line: string): Entry {
  const m = /^\*\*([^*]+?):?\*\*:?\s*(.*)$/.exec(line.trim());
  return m ? { area: m[1].replace(/:$/, ""), text: m[2] } : { area: null, text: line.trim() };
}

export function parseChangelog(md: string): Release[] {
  const releases: Release[] = [];
  let rel: Release | null = null, grp: Group | null = null;
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trimEnd();
    const h2 = /^##\s+(.+)$/.exec(line);
    if (h2) {
      const title = h2[1].replace(/^\[|\]$/g, "").trim();
      const m = /^\[?v?([^\]\s]+)\]?\s*(?:[-–—(]\s*)?(\d{4}-\d{2}-\d{2})?\)?\s*$/.exec(title);
      const unreleased = /^unreleased$/i.test(title);
      const name = unreleased ? "Unreleased" : (m ? m[1] : title);
      rel = { id: unreleased ? "unreleased" : `v${slug(name.replace(/^v/i, ""))}`, name, date: unreleased ? null : (m?.[2] ?? null), unreleased, groups: [] };
      releases.push(rel); grp = null; continue;
    }
    if (!rel) continue;
    const h3 = /^###\s+(.+)$/.exec(line);
    if (h3) { grp = { title: h3[1].trim(), entries: [] }; rel.groups.push(grp); continue; }
    const li = /^[-*]\s+(.+)$/.exec(line);
    if (li) {
      if (!grp) { grp = { title: "Changes", entries: [] }; rel.groups.push(grp); }
      grp.entries.push(entry(li[1]));
    } else if (grp && /^\s{2,}\S/.test(line) && grp.entries.length) {
      grp.entries[grp.entries.length - 1].text += ` ${line.trim()}`; // wrapped continuation of the last entry
    }
  }
  return releases.filter((r) => r.groups.some((g) => g.entries.length));
}

/** "2026-12-17" as "17 December 2026", in UTC so the build machine's zone never moves the day. */
export function longDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}
