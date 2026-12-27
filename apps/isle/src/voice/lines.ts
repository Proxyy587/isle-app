// What a model says back, one line at a time: `tool.name {"json": "arguments"}` does something, any other line is words
// for the person. A line runs the moment it is complete, so the first action starts while the rest is still being written.
// Plain text on purpose: every model and every signed-in tool can speak it.

export interface Call { t: string; a: Record<string, unknown> }
export type Line = { k: "call"; call: Call } | { k: "say"; text: string } | { k: "bad"; name: string };

const HEAD = /^[\s>*`-]*([a-z]+(?:[._][a-z]+)*)\s*(\{[\s\S]*)?$/;
const MAX_HELD = 200_000;

export class LineReader {
  private buf = "";
  private held = ""; // a command whose JSON goes on over several lines
  constructor(private known: (name: string) => boolean) {}

  push(chunk: string): Line[] {
    this.buf += chunk;
    const out: Line[] = [];
    for (let i = this.buf.indexOf("\n"); i >= 0; i = this.buf.indexOf("\n")) { const l = this.buf.slice(0, i); this.buf = this.buf.slice(i + 1); this.line(l, out, false); }
    return out;
  }
  end(): Line[] { const out: Line[] = [], l = this.buf; this.buf = ""; this.line(l, out, true); return out; }
  /** Words of the line still being written, or empty while it looks like a command. */
  tail(): string { const t = this.buf.trimStart(); return this.held || !t || /^[`{>*-]/.test(t) || /^[a-z._]+\s*(\{[\s\S]*)?$/.test(t) || this.isCall(t) ? "" : t; }

  /** The command that is still being written, as far as it has come. */
  open(): { t: string; text: string } | null { const l = this.held || this.buf, m = l.length > 40 ? l.trimStart().match(/^[>*`-]*\s*([a-z]+(?:[._][a-z]+)*)\s*\{/) : null; return m && this.known(m[1]!) ? { t: m[1]!, text: l } : null; }

  private isCall(l: string) { const m = l.match(HEAD); return !!m && !!m[2] && this.known(m[1]!); }
  private line(l: string, out: Line[], last: boolean) {
    if (this.held) {
      this.held += `\n${l}`;
      const m = this.held.match(HEAD)!, a = json(m[2]!);
      if (a) { this.held = ""; out.push({ k: "call", call: { t: m[1]!, a } }); } else if (last || this.held.length > MAX_HELD) { this.held = ""; out.push({ k: "bad", name: m[1]! }); }
      return;
    }
    const t = l.trim();
    if (!t || /^`{3}/.test(t)) return;
    const m = t.match(HEAD);
    if (m && this.known(m[1]!)) {
      if (!m[2]) { out.push({ k: "call", call: { t: m[1]!, a: {} } }); return; }
      const a = json(m[2]);
      if (a) out.push({ k: "call", call: { t: m[1]!, a } }); else if (last) out.push({ k: "bad", name: m[1]! }); else this.held = t;
      return;
    }
    out.push({ k: "say", text: t });
  }
}

/** An object, or null. Forgives a closing back-tick and real line breaks inside a string. */
function json(s: string): Record<string, unknown> | null {
  const t = s.replace(/`+\s*$/, "").trim();
  for (const x of [t, t.replace(/\r?\n/g, "\\n")]) try { const v = JSON.parse(x) as unknown; if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>; } catch { /* try the next reading */ }
  return null;
}
