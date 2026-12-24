// Talking over each other, like on the phone. Isle hears while it speaks, so two things have to be told apart from the
// words alone: its own voice coming back through the microphone, and what a person answers to a question. Pure functions.
import { FILLERS } from "./spoken";

export const tokens = (text: string) => text.trim().split(/\s+/).filter(Boolean);
const key = (t: string) => t.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[^\p{L}\p{N}']/gu, "");
const NUMBER = /\d|^(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|percent|am|pm|o'clock)$/;
/** Said on its own, each of these means "listen to me". */
const CUT = new Set(["stop", "wait", "no", "nope", "nah", "yes", "yeah", "yep", "yup", "isle", "cancel", "hey", "actually", "okay", "ok", "sure", "quiet", "enough", "pause", "allow", "don't"]);

/** The same word, allowing for a slip of the recogniser in longer ones. */
export function alike(a: string, b: string): boolean {
  if (a === b) return true; const n = Math.max(a.length, b.length); if (n < 4 || Math.abs(a.length - b.length) > 2) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return row[b.length]! <= Math.floor(n / 3);
}

/** Where in `heard` a person starts to speak over `spoken`, or -1 while it can all be Isle's own voice. `tail`: where words that
 *  do not fit begin at the very end; they may become a person speaking. `need`: how many such words in a row it takes. */
export function over(spoken: string, heard: string[], need = 2): { cut: number; tail: number } {
  const mine = tokens(spoken).map(key).filter(Boolean); let p = 0, from = -1, run = 0, met = false, hits = 0, last = -1;
  for (let i = 0; i < heard.length; i++) {
    const w = key(heard[i]!); if (!w || FILLERS.has(w) || NUMBER.test(w)) continue; // numbers are written in too many ways to compare
    let at = -1; const end = met ? Math.min(mine.length, p + 14) : mine.length; for (let j = p; j < end; j++) if (alike(w, mine[j]!)) { at = j; break; }
    if (at >= 0) { p = at + 1; met = true; run = 0; from = -1; hits++; last = i; continue; }
    // "Should I press Send?" "Send it.": one of its words on its own, with a word it did not say behind it.
    if (hits === 1 && last === i - 1 && p === mine.length && (w === "it" || w === "that")) return { cut: last, tail: last };
    if (!run++) from = i; if (run >= need || CUT.has(w)) return { cut: from, tail: from };
  }
  return { cut: -1, tail: from < 0 ? heard.length : from };
}
/** Enough to be meant for Isle when it is silent itself: a cough or one stray word is not. */
export function meant(heard: string[]): boolean { const w = heard.map(key).filter((x) => x && !FILLERS.has(x)); return w.length > 1 || (w.length === 1 && CUT.has(w[0]!)); }

const AGREE = new Set(["yes", "yeah", "yea", "yep", "yup", "ya", "sure", "ok", "okay", "alright", "fine", "absolutely", "definitely", "certainly", "course", "correct", "exactly", "perfect", "great", "good", "go", "do", "allow", "allowed", "approve", "approved", "confirm", "confirmed", "accept", "accepted", "agree", "agreed", "proceed", "continue", "granted"]);
const REFUSE = new Set(["no", "nope", "nah", "don't", "dont", "not", "never", "cancel", "stop", "deny", "denied", "decline", "reject", "refuse", "leave"]);
const GLUE = new Set(["it", "that", "this", "please", "now", "isle", "hey", "oh", "well", "so", "just", "thanks", "thank", "you", "the", "a", "ahead", "for", "of", "all", "them", "right", "is", "that's", "it's", "i", "can", "may", "should", "anyway", "anyways", "then", "to", "sounds", "looks", "mind", "way", "yet", "him", "her", "me", "with", "and", "want", "am", "let", "message", "thing", "need"]);
/** Verbs that agree when the question asked about them: "Send it?" "Send it." */
const VERBS = new Set(["send", "post", "press", "click", "delete", "remove", "pay", "buy", "order", "book", "share", "use", "open", "reopen", "restart", "keep", "try", "trying", "move", "trash", "replace", "close", "quit", "submit", "publish", "reply", "message", "type", "play", "start", "run", "save", "agree", "sign"]);

export type Verdict = { is: "yes"; more: string } | { is: "no" } | { is: "other" };
/** What an answer means. A yes counts only when nothing else is in it, apart from something to do afterwards; whatever is not
 *  clearly a yes or a no is new information, and nothing is done on it. */
export function verdict(answer: string, question: string, yes = ""): Verdict {
  const raw = tokens(answer), all = raw.map(key), asked = new Set(tokens(`${question} ${yes}`).map(key)), said = all.filter((w) => w && !FILLERS.has(w));
  // What is quoted is somebody's text, not what would be done, except on the button that would be pressed.
  const does = new Set(tokens(`${/^(?:should i )?(?:press|click)\b/i.test(question) ? question : question.replace(/“[^”]*”/g, " ")} ${yes}`).map(key));
  const agrees = (w: string) => AGREE.has(w) || (VERBS.has(w) && does.has(w)), known = (w: string) => GLUE.has(w) || asked.has(w);
  if (!said.length || /^(?:is|are|am|should|may|do i|does|did|what|who|why|how|when|where|which)\b/.test(said.join(" "))) return { is: "other" }; // a question back
  if (said.some((w) => REFUSE.has(w))) return said.every((w) => REFUSE.has(w) || agrees(w) || known(w) || VERBS.has(w)) ? { is: "no" } : { is: "other" };
  if (said.every((w) => agrees(w) || known(w)) && said.some(agrees)) return { is: "yes", more: "" };
  // "Yes, and then close the tab": the yes stands on its own, the rest comes after it.
  const and = all.findIndex((w, i) => i > 0 && (w === "and" || w === "then")); if (and > 0) { const head = all.slice(0, and).filter((w) => w && !FILLERS.has(w)); if (head.some(agrees) && head.every((w) => agrees(w) || known(w)) && !said.includes("but")) return { is: "yes", more: raw.slice(and).join(" ").replace(/^(?:(?:and|then)\s+)+/i, "") }; }
  return { is: "other" };
}
