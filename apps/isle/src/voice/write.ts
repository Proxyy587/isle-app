// What was said, the way one would have written it. Only rules, so it costs nothing, needs no model and never leaves the
// computer: hesitations and filler phrases go, a correction replaces what it corrects, things counted off become a list,
// and times, amounts and addresses look like themselves. Every rule needs a clear sign; without one the words stay.
import { tidy } from "./polish";

const DAY = "monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tonight|tomorrow|yesterday";
const MONTH = "january|february|march|april|may|june|july|august|september|october|november|december";
const UNIT: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TEN: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const LOW = Object.keys(UNIT).join("|"), HIGH = Object.keys(TEN).join("|"), SMALL = Object.keys(UNIT).slice(0, 9).join("|");
/** A number below a hundred, in words or digits. */
const NUM = `(?:(?:${HIGH})(?:[ -](?:${SMALL}))?|${LOW}|\\d+(?:[.,]\\d+)?)`;
function digits(w: string): string { const t = w.toLowerCase(); if (/^\d/.test(t)) return t; const [a, b] = t.split(/[ -]/) as [string, string?]; return String((TEN[a] ?? UNIT[a] ?? 0) + (b ? UNIT[b] ?? 0 : 0)); }
const re = (s: string, f = "gi") => new RegExp(s, f);

// ---- corrections
/** The clear ones always mean a correction, the others only when what follows takes the place of what came before. */
const TURN = re(`[ ,.;:–—-]+(?:(?:oh |um |uh )?(?:no,? wait|wait,? no|no,? sorry|sorry,? no|no,? no|no,? actually|actually,? no|sorry,? i meant?|i meant|i mean|or rather|make (?:that|it)|sorry|no|actually|wait))[ ,.;:–—-]+(?:(?:make (?:that|it)|i meant?|actually|let's say|it's)[ ,]+)?`);
const bare = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}:']+/gu, "");
/** Words that can stand for each other. */
const kind = (w: string) => { const b = bare(w); return re(`^(?:${DAY})$`, "i").test(b) ? "day" : re(`^(?:${MONTH})$`, "i").test(b) ? "month" : /^\d+(?::\d\d)?$/.test(b) || b in UNIT || b in TEN ? "number" : ""; };
const LEAD = new Set(["at", "on", "in", "by", "to", "for", "from", "with", "the", "a", "an", "my", "your", "our", "his", "her", "their", "this", "next", "it's", "is", "i'll", "we'll", "we", "i", "they", "he", "she", "you", "around", "about", "every", "until", "before", "after"]);
/** What someone took back is replaced by what they said instead. */
function corrected(t: string): string {
  // "Scratch that" takes the sentence before it along.
  t = t.replace(/(?:^|(?<=[.!?\n]))[^.!?\n]*[.!?]?\s*\b(?:scratch|strike|delete|forget) that\b[ ,.!]*/gi, " ").replace(/^\s+/, "");
  for (let from = 0, i = 0; i < 12; i++) {
    TURN.lastIndex = from; const m = TURN.exec(t); if (!m) break;
    const before = t.slice(0, m.index), after = t.slice(m.index + m[0].length), head = after.match(/^\S+/)?.[0] ?? ""; from = m.index + 1; if (!head) break;
    const words = [...before.matchAll(/\S+/g)], start = Math.max(0, words.findLastIndex((w, n) => n < words.length - 1 && /[.!?]["”)]?$/.test(w[0])) + 1);
    let cut = -1; const h = bare(head), k = kind(head);
    // "at five, no, at six": the same little word begins both. "Thursday, no wait, Friday": the same kind of thing.
    if (LEAD.has(h)) for (let n = words.length - 1; n >= Math.max(start, words.length - 6); n--) if (bare(words[n]![0]) === h) { cut = words[n]!.index; break; }
    if (cut < 0 && k) for (let n = words.length - 1; n >= Math.max(start, words.length - 3); n--) if (kind(words[n]![0]) === k) { cut = words[n]!.index; if (k === "number") while (n-- > start && kind(words[n]![0]) === k) cut = words[n]!.index; break; }
    if (cut < 0) continue;
    // What stood after the thing they took back, and is not said again, stays: "on Thursday at five, no, Friday".
    t = before.slice(0, cut) + after; from = Math.max(0, cut - 1);
  }
  return t;
}

// ---- phrases that say nothing
const AT = "(^|[.!?]\\s+|\\n)";
function plain(t: string): string {
  const drop = (r: RegExp, to = "$1") => { t = t.replace(r, to); };
  drop(re(`${AT}(?:(?:so|and|but|yeah|okay|ok|well|right|alright|like|i mean|you know|basically|anyway|anyways),? )*(?:yeah|i mean|you know|basically|so),\\s+(?=\\S+\\s+\\S+)`));
  drop(re(`${AT}(?:okay|ok|yeah|alright|well),? so,?\\s+(?=\\S+\\s+\\S+)`)); drop(re(`${AT}so basically,?\\s+`)); drop(re(`${AT}basically,?\\s+`));
  t = t.replace(/\b(?!(?:that|had|no|bye|ha|very|really|so|new|one|two|three|four|five|six|seven|eight|nine|zero|oh)\b)([\p{L}][\p{L}'’]*)(?:[ ,]+\1\b)+/giu, "$1").replace(/(?<![\p{L}'’])((?:[\p{L}][\p{L}'’]*\s+){1,3}[\p{L}][\p{L}'’]*)[ ,]+\1(?![\p{L}'’])/giu, "$1");
  drop(/,\s*so yeah,?\s+/gi, ", "); drop(/,\s*(?:you know(?: what i mean)?|i mean|like|i guess|or something like that|or whatever|and stuff(?: like that)?|kind of|sort of|basically|literally|honestly)\s*,/gi, "");
  drop(/,?\s*\b(?:you know what i mean|if you know what i mean|or something like that|or whatever|and stuff like that|and stuff|and all that)(?=[.!]|$)|,\s*(?:you know|i guess|right)(?=[.!]|$)/gi, "");
  t = t.replace(/((?:\b(?:is|are|was|were|am|be|been|not)|'(?:s|re|m)) )?\bbasically\b,? /gi, (m, b?: string) => (b ? m : "")); drop(/\b(just|like|really|very) \1\b/gi); drop(/\bbasically just\b/gi, "just");
  drop(/(^|[.!?]\s+)(?:so|and|but)? ?yeah[.!]?\s*$/gi);
  const say = (from: string, to: string) => { t = t.replace(re(`\\b${from}\\b`), (m) => (/^\p{Lu}/u.test(m) ? to[0]!.toUpperCase() + to.slice(1) : to)); };
  say("gonna", "going to"); say("wanna", "want to"); say("gotta", "have to"); say("kinda", "kind of"); say("sorta", "sort of"); say("lemme", "let me"); say("gimme", "give me"); say("dunno", "don't know"); say("cuz|coz", "because"); say("y'all", "you all");
  return t.replace(/\b(have|has|'ve|'s) have to\b/gi, "$1 to");
}

// ---- things that have a way to be written
const TLD = "com|org|net|io|dev|app|ai|co|in|uk|de|me|edu|gov|tv|gg|xyz";
function written(t: string): string {
  // "Look at github dot com" is a page. An address follows "to" or "is", has a mail service in it, or is no plain word.
  t = t.replace(re(`\\b((?:to|cc|email|mail|contact|address is|email is|mail is|it's) )?([\\w.+-]+(?: (?:dot|underscore|dash) [\\w+-]+)*) at ([\\w-]+(?: dot [\\w-]+)*) ?(?: dot |\\.)(${TLD})\\b`), (m, lead: string | undefined, a: string, b: string, c: string) => (lead || /^(?:gmail|outlook|hotmail|yahoo|icloud|proton|protonmail|live)$/i.test(b) || /[\d._+-]| dot /.test(a) ? `${lead ?? ""}${`${a.replace(/ dot /gi, ".").replace(/ underscore /gi, "_").replace(/ dash /gi, "-")}@${b.replace(/ dot /gi, ".")}.${c}`.toLowerCase()}` : m));
  t = t.replace(re(`\\b([\\w-]+(?: dot [\\w-]+)*) dot (${TLD})\\b`), (_m, a: string, b: string) => `${a.replace(/ dot /gi, ".")}.${b}`.toLowerCase());
  const time = (h: string, m = "") => { const a = +digits(h), b = m ? digits(m.replace(/^(?:oh|o) /i, "")) : ""; return a >= 1 && a <= 23 && (!b || +b < 60) ? `${a}${b ? `:${b.padStart(2, "0")}` : ""}` : ""; };
  const MIN = `(?:(?:oh|o) (?:${SMALL})|(?:${HIGH})(?:[ -](?:${SMALL}))?|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|[0-5]\\d)`, HOUR = `(?:${LOW}|\\d{1,2})`;
  t = t.replace(re(`\\b(${HOUR})(?:[: ](${MIN}))? ?([ap])\\.? ?m\\b\\.?`), (m, h: string, n: string | undefined, x: string, at: number) => { const c = time(h, n), then = t.slice(at + m.length); return c ? `${c} ${x.toLowerCase()}m${m.endsWith(".") && (!then.trim() || /^\s+\p{Lu}/u.test(then)) ? "." : ""}` : m; });
  t = t.replace(re(`\\b(at|by|until|till|around|from|before|after|(?:${DAY})) (${HOUR}) (${MIN})\\b(?! ?(?:${HIGH}|percent|people|minutes|hours|days|\\d|%))`), (m, a: string, h: string, n: string) => { const c = time(h, n); return c ? `${a} ${c}` : m; });
  t = t.replace(re(`\\b(${NUM}) per ?cent\\b`), (_m, n: string) => `${digits(n)}%`);
  t = t.replace(re(`\\b(${NUM}) (dollars|bucks|euros|pounds|rupees)\\b`), (_m, n: string, c: string) => ({ d: "$", b: "$", e: "€", p: "£", r: "₹" })[c[0]!.toLowerCase()]! + digits(n));
  return t.replace(/\b(?:lol|omg|asap|fyi|eta|faq|url|api|pdf|usb|cv)\b/gi, (m) => (/lol|omg/i.test(m) ? m : m.toUpperCase()));
}

// ---- counting off
const NTH = ["first|firstly|first of all", "second|secondly", "third|thirdly", "fourth|fourthly", "fifth|fifthly", "sixth", "seventh", "eighth"], NO = ["one", "two", "three", "four", "five", "six", "seven", "eight"];
const upper = (s: string) => s.replace(/^\p{Ll}/u, (c) => c.toUpperCase());
/** "First … second … third …" and "number one … number two …" become lines with numbers. Two short things stay a sentence. */
function listed(t: string): string {
  const all = (name: (n: number) => string, last: string, least: number): string | null => {
    const at: [number, number][] = [];
    for (let n = 0, from = 0; n < 8; n++) {
      const r = re(`(?:^|(?<=[,.;:?!\\n]\\s*)|(?<=[,.;:?!]\\s+)|\\s)(?:(?:and |then |and then )?(?:${name(n)}${n >= 2 && last ? `|${last}` : ""}))\\b[,:.]?\\s+(?!(?:time|one|of|half|floor|thing|place|day|week|video|page|tab|person)\\b)`); r.lastIndex = from;
      let m: RegExpExecArray | null; while ((m = r.exec(t)) && /\b(?:the|a|an|my|your|our|his|her|their|this|that|every|each|at|on|in)\s*$/i.test(t.slice(0, m.index))) r.lastIndex = m.index + 1;
      if (!m) break; at.push([m.index, m.index + m[0].length]); from = m.index + m[0].length; if (n >= 2 && last && re(last, "i").test(m[0])) break;
    }
    if (at.length < least) return null;
    const parts = at.map(([, a], n) => (n + 1 < at.length ? t.slice(a, at[n + 1]![0]) : t.slice(a))); let rest = "";
    const end = parts.at(-1)!.match(/^[^\n]*?[.!?](?=\s)/); if (end) { rest = parts.at(-1)!.slice(end[0].length).trim(); parts[parts.length - 1] = end[0]; }
    const items = parts.map((p) => upper(p.trim().replace(/(?:[,;.]|\s+and|\s+then)+$/i, "").trim())); if (items.some((p) => !p)) return null;
    const intro = t.slice(0, at[0]![0]).trim().replace(/[,.;:]+$/, "");
    return `${intro ? `${intro}:\n` : ""}${items.map((p, n) => `${n + 1}. ${p}`).join("\n")}${rest ? `\n\n${rest}` : ""}`;
  };
  const dots = t.split(/[ ,.;:]*\bbullet(?: point)?\b[ ,.:]*/i); if (dots.length > 2) return `${dots[0]!.trim() ? `${dots[0]!.trim()}:\n` : ""}${dots.slice(1).map((p) => `- ${upper(p.trim().replace(/[,;.]+$/, ""))}`).join("\n")}`;
  return all((n) => `number (?:${NO[n]}|${n + 1})`, "", 2) ?? all((n) => NTH[n]!, "finally|lastly|last", 3) ?? t;
}

/** The finished text. `caps`: false in a terminal, where everything stays as it was said. */
export function write(said: string, caps = true): string {
  if (!caps) return tidy(said, false);
  let t = tidy(said, false); t = corrected(t); t = plain(` ${t} `.replace(/^ | $/g, "")); t = listed(written(t));
  t = t.replace(/\bi(?='(?:m|ll|ve|d)\b|\b(?!['.]))/g, "I");
  // "um" had been taken out before: what is left of the sentence begins with a capital again.
  return tidy(t.replace(/(^|\n)[ ,.;:]+(?=\S)/g, "$1"), true);
}

// ---- names
const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
/** Two engines heard the same sound. Where the other one has a name the person uses and this one has something else in
 *  the same place, the name is what was said. */
export function named(text: string, other: string, names: string[]): string {
  const a = text.split(/(\s+)/), at = a.map((w, i) => (w.trim() ? i : -1)).filter((i) => i >= 0), b = other.split(/\s+/).filter(Boolean), A = at.map((i) => key(a[i]!)), B = b.map(key);
  if (!A.length || !B.length || A.length > 400 || B.length > 400) return text;
  const n = A.length, m = B.length, d = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) d[i]![j] = A[i] === B[j] ? d[i + 1]![j + 1]! + 1 : Math.max(d[i + 1]![j]!, d[i]![j + 1]!);
  const same = new Map<number, number>(); for (let i = 0, j = 0; i < n && j < m; ) if (A[i] === B[j]) same.set(j++, i++); else if (d[i + 1]![j]! >= d[i]![j + 1]!) i++; else j++;
  const have = ` ${A.join(" ")} `;
  for (const name of new Set(names.map((x) => x.trim()).filter((x) => key(x).length > 2))) for (let from = 0; from < m; from++) for (let to = from + 1; to <= Math.min(m, from + 4); to++) {
    if (B.slice(from, to).join("") !== key(name) || have.includes(` ${B.slice(from, to).join(" ")} `)) continue;
    // The words around it are the same in both, so what lies between them is this name.
    const x = from ? same.get(from - 1) ?? -2 : -1, y = to < m ? same.get(to) ?? -2 : n, long = y - x - 1;
    if (x === -2 || y === -2 || long < 1 || long > to - from + 2) continue;
    const p = at[x + 1]!, q = at[y - 1]!;
    const tail = a[q]!.match(/[^\p{L}\p{N}]*$/u)![0]; a[p] = name + tail; for (let k = p + 1; k <= q; k++) a[k] = "";
  }
  return a.join("");
}
