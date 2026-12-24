// Dictation that types while you speak. The recogniser says how much of the words will hardly change any more; that part
// is typed at once, and the end puts right what it understood better later. It only ever takes back what it typed itself,
// and only when the app still has exactly that before the cursor (`erase`).
import { tidy } from "./polish";

/** Words that may be the beginning of a spoken mark or key ("new line", "press enter"): they wait for the next word. */
const HALF = /[\s,.]*\b(?:new|next|full|question|exclamation|open|close|left|right|end|quote|press|hit|scratch|semi)(?:\s+(?:line|paragraph|the|enter|that|unquote))?[\s,.]*$/i;
/** They corrected themselves or count things off. Rules cannot put that right, a model can. */
const MESSY = /\bscratch that\b|\bi mean\b|\b(?:no|wait|sorry|actually),? (?:no|wait|sorry|actually|not|make (?:it|that)|i meant|by|at|on|in|to|for|the)\b|\bfirst(?:ly)?\b.*\bsecond(?:ly)?\b|\bnumber one\b.*\b(?:number )?two\b|\bbullet point\b|\b(?:all caps|in quotes|quote unquote)\b/is;
export const messy = (t: string) => MESSY.test(t);
/** No marks in all of this: the recogniser does not set them. */
export const bald = (t: string) => t.split(/\s+/).length >= 10 && !/[.,?!;:]/.test(t.slice(0, -1));

/** What of the words so far can be typed already. */
export function ready(firm: string, capitals: boolean): string {
  let t = firm.trim(); if (!/[.?!…]["”’)]*$/.test(t)) t = t.replace(/\s*\S+$/, ""); // the last word may be half a word
  t = t.replace(HALF, ""); return t ? tidy(t, capitals) : "";
}

const words = (t: string) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
/** `text` from after its first `n` words. */
function after(text: string, n: number): string { let i = 0; for (const m of text.matchAll(/\S+/g)) { if (!/[\p{L}\p{N}]/u.test(m[0])) continue; if (n-- <= 0) break; i = m.index + m[0].length; } return text.slice(i); }
/** How to get from what stands there to what should: letters to take back, then letters to add. With more than `most` to take back, it stays as it is and only goes on. */
export function patch(there: string, want: string, most: number): { back: string; add: string } {
  const a = [...there], b = [...want]; let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length - i <= most) return { back: a.slice(i).join(""), add: b.slice(i).join("") };
  const rest = after(want, words(there)); return { back: "", add: /[\p{L}\p{N}]/u.test(rest) ? (/[,.;:?!]$/.test(there) ? rest.replace(/^[,.;:?!]+/, "") : rest) : "" };
}

export class Typist {
  /** What it has typed, without the space at the beginning. */
  private out = ""; private want = ""; private most = 0; private begun = false; private stuck = false; private off = false; private busy: Promise<void> | null = null;
  /** `write` types a text and says what really went in; `erase` is the link's. */
  constructor(private hand: { write(t: string): Promise<string>; erase(t: string): Promise<boolean> }, private lead: string) {}
  /** Everything it put there. */
  get text() { return this.begun ? this.lead + this.out : ""; }
  /** Words so far. Never waits; the newest version counts. */
  along(text: string) { if (text && !this.off && !this.stuck) this.go(text, 40).catch(() => { this.stuck = true; }); }
  /** The finished text. Fails when it cannot be typed. */
  async finish(text: string) { this.stuck = false; await this.busy?.catch(() => {}); await this.go(text, 400); }
  stop() { this.off = true; }
  private go(text: string, most: number): Promise<void> { this.want = text; this.most = most; return (this.busy ??= this.type().finally(() => { this.busy = null; })); }
  private async type() {
    for (let seen: string | null = null; seen !== this.want && !this.off; ) {
      seen = this.want; let p = patch(this.out, seen, this.most);
      if (p.back) { if (await this.hand.erase(p.back)) this.out = this.out.slice(0, this.out.length - p.back.length); else p = patch(this.out, seen, -1); }
      if (this.off) return; if (!p.add) continue;
      if (this.begun) this.out += await this.hand.write(p.add); else { const did = await this.hand.write(this.lead + p.add); this.begun = true; this.out = did.slice(this.lead.length); }
    }
  }
}
