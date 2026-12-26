// Writing and getting about without touching anything: words that become keys, and numbers on everything that can be pressed.
// Pure, so the phrases are tested without an app.
import type { Call } from "./lines";
import { numberize, words } from "./spoken";

const mac = () => /mac/i.test(globalThis.navigator?.platform ?? "");
const list = (...l: string[]): Call[] => [{ t: "keys", a: l.length === 1 ? { combo: l[0]!, times: 1 } : { list: l } }], many = (combo: string, n: number): Call[] => [{ t: "keys", a: { combo, times: Math.min(60, Math.max(1, n)) } }];

/** "Delete the last three words", "go to the end of the line", "next field". */
export function editing(s: string, on = mac()): Call[] | null {
  const t = numberize(words(s)).join(" "), k = (m: string, w: string) => (on ? m : w); let m: RegExpMatchArray | null; const n = (x?: string) => (x ? Number(x) : 1);
  if ((m = t.match(/^(?:delete|erase|remove) (?:the )?(?:last |previous )?(?:(\d+) )?(word|letter|character)s?$/)) || (m = t.match(/^(?:delete|erase|remove) (?:the )?last (\d+ )?(word|letter|character)s?$/))) return many(m[2] === "word" ? k("alt+backspace", "ctrl+backspace") : "backspace", n(m[1]));
  if (/^(?:delete|erase|remove|clear) (?:the |this |that )?(?:last |whole |entire )?line$/.test(t)) return on ? list("cmd+right", "cmd+shift+left", "backspace") : list("end", "shift+home", "backspace");
  if ((m = t.match(/^(?:go|move|jump)(?: back)? to (?:the )?(start|beginning|end)(?: of (?:the |this )?(line|text|document|page|paragraph))?$/))) {
    const end = m[1] === "end", line = m[2] === "line"; return line ? list(k(end ? "cmd+right" : "cmd+left", end ? "end" : "home")) : list(k(end ? "cmd+down" : "cmd+up", end ? "ctrl+end" : "ctrl+home"));
  }
  if ((m = t.match(/^select (?:the |this |that )?(?:last |previous )?(?:(\d+) )?words?$/))) return many(k("alt+shift+left", "ctrl+shift+left"), n(m[1]));
  if (/^select (?:the |this |that )?(?:whole |entire |current )?line$/.test(t)) return on ? list("cmd+left", "cmd+shift+right") : list("home", "shift+end");
  if (/^select (?:the |this |that )?(?:whole |entire |current )?paragraph$/.test(t)) return on ? list("alt+up", "alt+shift+down") : list("ctrl+up", "ctrl+shift+down");
  if ((m = t.match(/^(?:go|move) (left|right|back|forward) (?:by )?(\d+|an?) (word|letter|character)s?$/))) { const way = /left|back/.test(m[1]!) ? "left" : "right"; return many(m[3] === "word" ? `${k("alt", "ctrl")}+${way}` : way, /^\d/.test(m[2]!) ? Number(m[2]) : 1); }
  if ((m = t.match(/^(?:go|move) (up|down) (?:by )?(\d+|a) lines?$/))) return many(m[1]!, /^\d/.test(m[2]!) ? Number(m[2]) : 1);
  if (/^(?:new|next) line$/.test(t)) return list("shift+enter"); if (/^new paragraph$/.test(t)) return many("shift+enter", 2);
  if (/^(?:(?:go to |move to )?(?:the )?next (?:field|box|input)|tab over)$/.test(t)) return list("tab"); if (/^(?:go to |move to )?(?:the )?(?:previous|last) (?:field|box|input)$/.test(t)) return list("shift+tab");
  return null;
}

const SHOW = /^(?:(?:show|give|put)(?: me)?(?: the| some)? numbers?(?: (?:on|over) (?:it|this|that|them|everything|(?:the )?(?:screen|page|buttons)))?|number (?:it|them|everything|the (?:screen|page|buttons))|what can i (?:click|press)(?: here| on)?|numbers(?: on)?)$/;
/** "Show numbers", then "seven", "click 7", "right click 7", "hide numbers". `on`: numbers are to be seen now. */
export function numbers(s: string, on: boolean): Call[] | null {
  if (SHOW.test(s)) return [{ t: "draw.numbers", a: {} }]; if (/^(?:hide|remove|clear|no|take away)(?: the)?(?: more)? numbers?$|^numbers off$/.test(s)) return [{ t: "draw.clear", a: {} }]; if (!on) return null;
  const m = numberize(words(s)).join(" ").match(/^(?:(?:(double|right|triple) ?)?(?:click|press|tap|open|choose|pick|select|hit|go to)(?: on)? )?(?:the )?(?:number )?(\d{1,3})$/); return m ? [{ t: "number", a: { n: Number(m[2]), ...(m[1] ? { kind: m[1] } : {}) } }] : null;
}
