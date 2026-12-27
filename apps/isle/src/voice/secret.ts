// Passwords, codes and card numbers, said aloud. Heard on this computer only, put together here and typed straight into the
// field: no model, no history and no file ever has them. Pure, so it is tested without a microphone.
import { numberize } from "./spoken";

export type Kind = "password" | "pin" | "code" | "card number" | "card date" | "security code" | "id number";
const KINDS: [RegExp, Kind][] = [[/cvc|cvv|security/i, "security code"], [/expir|valid|date/i, "card date"], [/card/i, "card number"], [/\bpin\b/i, "pin"], [/pass(?!port)/i, "password"], [/\bid\b|identity|passport|social|national|tax|licen[cs]e/i, "id number"], [/code|otp|token|2fa|factor/i, "code"]];
/** What a model called it, as one of the few things Isle asks for. */
export const kindOf = (what: unknown): Kind => KINDS.find(([re]) => re.test(String(what ?? "")))?.[1] ?? "password";

const LETTERS: Record<string, string> = {
  alpha: "a", alfa: "a", bravo: "b", charlie: "c", delta: "d", echo: "e", foxtrot: "f", golf: "g", hotel: "h", india: "i", juliet: "j", juliett: "j", kilo: "k", lima: "l", mike: "m", november: "n", oscar: "o", papa: "p", quebec: "q", romeo: "r", sierra: "s", tango: "t", uniform: "u", victor: "v", whiskey: "w", whisky: "w", xray: "x", "x-ray": "x", yankee: "y", zulu: "z",
  bee: "b", cee: "c", dee: "d", gee: "g", aitch: "h", jay: "j", kay: "k", el: "l", ell: "l", em: "m", en: "n", pee: "p", cue: "q", queue: "q", ess: "s", tee: "t", vee: "v", ex: "x", zee: "z", zed: "z",
};
/** Names of letters that are also plain words: letters only among other single characters. */
const EITHER: Record<string, string> = { be: "b", see: "c", sea: "c", eye: "i", oh: "o", pea: "p", are: "r", tea: "t", you: "u", why: "y", ay: "a", eh: "a" };
const SIGNS: [RegExp, string][] = [
  [/\bexclamation (?:mark|point)\b/g, "!"], [/\bquestion mark\b/g, "?"], [/\bat sign\b|\bat symbol\b/g, "@"], [/\b(?:hash(?:tag)?|pound sign|number sign)\b/g, "#"], [/\bdollar(?: sign)?\b/g, "$"], [/\bpercent(?: sign)?\b/g, "%"], [/\b(?:caret|circumflex)\b/g, "^"], [/\bampersand\b|\band sign\b/g, "&"], [/\b(?:asterisk|star)\b/g, "*"],
  [/\bopen (?:parenthesis|bracket|paren)\b/g, "("], [/\bclose (?:parenthesis|bracket|paren)\b/g, ")"], [/\bunderscore\b|\bunder score\b/g, "_"], [/\b(?:dash|hyphen|minus)\b/g, "-"], [/\bplus(?: sign)?\b/g, "+"], [/\bequals?(?: sign)?\b/g, "="], [/\bback ?slash\b/g, "\\"], [/\b(?:forward )?slash\b/g, "/"],
  [/\bsemi ?colon\b/g, ";"], [/\bcolon\b/g, ":"], [/\bcomma\b/g, ","], [/\b(?:dot|full stop|period)\b/g, "."], [/\b(?:double )?quote(?: mark)?\b/g, "\""], [/\bapostrophe\b/g, "'"], [/\btilde\b/g, "~"], [/\bless than\b/g, "<"], [/\b(?:greater|more) than\b/g, ">"], [/\bspace ?(?:bar)?\b/g, "\u2423"],
];
const MARK = "\u0001"; // stands before a sign that was said by name, so that the engine's own commas can be told apart

/** The characters somebody meant. Letters are small unless "capital" stands before them; engines write them any way they like. */
export function spelled(text: string, kind: Kind = "password"): string {
  let t = ` ${text.toLowerCase().replace(/[\u2018\u2019]/g, "'")} `.replace(/\bdouble[- ]?(?:u|you)\b/g, "w");
  const kept: string[] = []; t = t.replace(/\b(?:the )?word ([a-z']+)/g, (_, w: string) => ` ${MARK}k${kept.push(w) - 1}${MARK} `);
  t = t.replace(/(?<=\s)([a-z]|[a-z]{2,4}(?=\s(?:as in)\b)) (?:as in|for|like) [a-z-]+/g, "$1");
  for (const [re, s] of SIGNS) t = t.replace(re, () => ` ${MARK}${s} `);
  const raw = t.split(/\s+/).filter(Boolean).flatMap((w) => {
    if (w[0] === MARK) return [w]; if (/^(?:[a-z0-9]-)+[a-z0-9]$/.test(w)) return w.split("-"); // "A-B-C" is how some engines write spelling
    const x = w.replace(/^["(]+|[.,;:")]+$/g, ""); return x ? [x] : /^[-_@#&*+=/\\!?$%.]$/.test(w) ? [MARK + w] : [];
  });
  const all = numberize(raw), BIG = /^(?:capital|cap|uppercase|upper|big)$/, unit = (w: string) => w.length === 1 || w[0] === MARK || w in LETTERS || /^\d+$/.test(w);
  const plain = all.filter((w) => !(w in EITHER) && !BIG.test(w) && !/^(?:case|lowercase|lower|small|double|triple|all|caps|letter|and|then)$/.test(w)), spelling = plain.filter(unit).length * 2 > plain.length || (!plain.length && all.length > 1);
  let out = "", big = 0, times = 1; // big: 1 the next letter, 2 the whole next word
  for (let i = 0; i < all.length; i++) {
    const w = all[i]!, next = all[i + 1];
    if (BIG.test(w) && next !== undefined) { big = 1; if (next === "case" || next === "letter") i++; continue; }
    if (w === "all" && /^(?:caps|capitals?|uppercase)$/.test(next ?? "")) { big = 2; i++; continue; }
    if ((w === "lowercase" || w === "small" || w === "lower") && next !== undefined) { big = 0; if (next === "case" || next === "letter") i++; continue; }
    if ((w === "double" || w === "triple") && next !== undefined && (unit(next) || next in EITHER)) { times = w === "double" ? 2 : 3; continue; }
    if (spelling && (w === "letter" || w === "and" || w === "then")) continue;
    let c = w[0] === MARK ? (w[1] === "k" && w.endsWith(MARK) ? kept[Number(w.slice(2, -1))]! : w.slice(1)) : spelling && w in LETTERS ? LETTERS[w]! : spelling && w in EITHER ? EITHER[w]! : !spelling && w.length > 3 && w in LETTERS && all.length === 1 ? w : w;
    if (/number|date|pin|security/.test(kind) && kind !== "id number" && (w === "oh" || w === "o")) c = "0"; if (kind === "code" && w === "oh") c = "0";
    if (big === 2) c = c.toUpperCase(); else if (big === 1) c = c[0]!.toUpperCase() + c.slice(1); big = 0; out += c.repeat(times); times = 1;
  }
  out = out.replaceAll("\u2423", " ");
  return kind === "password" ? out : kind === "card date" ? cardDate(out, text) : /^(?:pin|card number|security code)$/.test(kind) ? out.replace(/\D/g, "") : out.replace(kind === "code" ? /[^\p{L}\p{N}]/gu : /[^\p{L}\p{N}-]/gu, "").toUpperCase();
}
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** "March twenty twenty nine", "oh three slash twenty nine": 0329, which card forms take with or without their slash. */
function cardDate(out: string, text: string): string {
  const m = MONTHS.findIndex((x) => new RegExp(`\\b${x}[a-z]*\\b`, "i").test(text)), d = out.replace(/\D/g, "");
  if (m >= 0) return `${String(m + 1).padStart(2, "0")}${d.slice(-2)}`; const [a, b] = out.split("/").map((x) => x.replace(/\D/g, "")); return a && b ? `${a.padStart(2, "0")}${b.slice(-2)}` : d;
}

export type Order = "yes" | "again" | "back" | "show" | "cancel";
/** Something said about it, not a part of it. Only when it is all that was said. */
export function order(text: string, some: boolean): Order | null {
  const t = text.toLowerCase().replace(/[^a-z' ]/g, " ").replace(/\b(?:please|isle|hey|ok|okay|just|now)\b/g, " ").replace(/\s+/g, " ").trim();
  if (/^(?:cancel|stop|never ?mind|forget it|cancel (?:it|that))$/.test(t)) return "cancel";
  if (/^(?:start (?:over|again)|clear(?: it| that)?|again|from the (?:start|beginning)|delete (?:it )?all|that's wrong)$/.test(t) || (some && /^(?:no|nope|wrong)$/.test(t))) return "again";
  if (/^(?:(?:delete|remove|scratch|undo) (?:the )?last(?: one| letter| character)?|scratch that|backspace|undo)$/.test(t)) return some ? "back" : null;
  if (/^(?:show|hide)(?: it| me)?$|^(?:let me see(?: it)?|read it back)$/.test(t)) return "show";
  if (/^(?:done|i'm done|that's it|that's all|finished|i (?:have )?(?:typed|filled) it(?: in)?(?: myself)?)$/.test(t)) return "yes";
  return some && /^(?:yes|yep|yeah|yes (?:it is|fill it in)|fill it in|enter it|go ahead|send it|correct|right|that's right|sign in)$/.test(t) || (!t && some && /^ok/i.test(text.trim())) ? "yes" : null;
}

const HARD = ["capital", "word", "double", "triple", "at sign", "dot", "dash", "underscore", "exclamation mark", "question mark", "hash", "dollar", "percent", "ampersand", "star", "plus", "equals", "slash", "backslash", "comma", "colon", "semicolon", "space", "apostrophe", "quote", "open bracket", "close bracket", "tilde", "caret"];
const NATO = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf", "hotel", "india", "juliet", "kilo", "lima", "mike", "november", "oscar", "papa", "quebec", "romeo", "sierra", "tango", "uniform", "victor", "whiskey", "x-ray", "yankee", "zulu"];
const ORDERS = ["yes", "no", "done", "cancel", "stop", "start over", "delete last", "show it", "fill it in"];
/** Everything Windows listens for: there only a fixed list is heard without its online service. macOS takes it as a hint. */
export const SPELL = [..."abcdefghijklmnopqrstuvwxyz".split(""), ...NATO, ..."zero one two three four five six seven eight nine".split(" "), ...HARD, ...ORDERS, ..."abcdefghijklmnopqrstuvwxyz".split("").map((c) => `capital ${c}`)];
export const CALLS = ["Isle", "Hey Isle", "OK Isle", "Okay Isle", "Skipper", "Hey Skipper"];

/** The same text with what was said privately taken out, in case a page shows it. */
export function veil(text: string, secrets: string[]): string {
  const bare = (s: string) => s.replace(/[\s-]/g, ""), t = bare(text); return secrets.some((s) => s.length > 2 && t.includes(bare(s))) ? "(filled in)" : text;
}
