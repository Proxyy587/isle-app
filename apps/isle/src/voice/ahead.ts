// The head start. People fall silent for a moment before a request is over, and the model needs about that long for its
// first word. So it is asked at the first short silence. Nothing of its answer is read, shown or done until the request
// has really ended with the same words; if the person says more, the answer is thrown away.
import type { BrainEvent } from "../platform/assist";
import { numberize } from "./spoken";
import { tokens } from "./turns";

/** Asked before it was sure that this was all. `P`: what it was asked with, once that is put together. */
export interface Early<P> {
  id: string; said: string;
  plan: Promise<P | null>;
  /** Everything it has answered so far. */
  events: BrainEvent[];
  /** It has really been sent. */
  sent: boolean;
  /** They said more: it no longer counts. */
  off: boolean;
}

const bare = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const LOOSE = /\b(?:um+|uh+|please|the|an?)\b/g;
const tight = (s: string) => numberize(bare(s).replace(LOOSE, " ").split(" ").filter(Boolean)).join("");
/** The same request, however the recogniser wrote it: "lo-fi" or "lofi", "ten" or "10", with or without "the". */
export const sameWords = (a: string, b: string) => bare(a) === bare(b) || (!!tight(a) && tight(a) === tight(b));
/** A second listener that heard nearly the same thing adds nothing worth asking again for. */
export function nearly(a: string, b: string): boolean {
  if (sameWords(a, b)) return true; const x = tokens(bare(a)), y = tokens(bare(b)), all = tight(a); if (!y.length) return true;
  return x.length >= 4 && Math.abs(x.length - y.length) <= Math.max(1, x.length / 5) && y.filter((w) => !all.includes(tight(w))).length <= Math.max(1, Math.floor(x.length / 5));
}

/** Words after which a sentence plainly goes on. */
const OPEN = /\b(?:and|or|but|then|the|a|an|to|of|in|on|at|for|with|from|by|my|your|his|her|their|our|this|that|is|are|was|because|if|when|while|so|as|into|about|um|uh|like|called|named|say|says|saying)[\s,.…]*$/i;
/** Is it worth asking already? Long enough to mean something, and it does not end in the middle of a thought. */
/** The recogniser itself has set the mark at the end: the sentence is complete. */
export const closed = (said: string) => /[.?!…]["”’)]*$/.test(said.trim()) && ripe(said);
/** It breaks off in the middle of a thought, so more is coming. */
export const hangs = (said: string) => OPEN.test(said);
export const ripe = (said: string) => tokens(said).length >= 3 && !OPEN.test(said);

/** Requests about what is on the screen: the first look goes along with them, which saves a whole round with the model. */
const HERE = /\b(?:(?:on|in|at) (?:the|my|this) (?:screen|page|window|site|website|tab|form|chart|picture|video)|(?:this|these) (?:page|screen|window|app|site|website|tab|article|email|mail|message|thread|chat|form|field|button|error|chart|graph|picture|image|photo|video|code|file|document|post|tweet|table|sheet|one|word|sentence|paragraph|part|thing|mean|say)s?|(?:am|i'm) (?:i )?(?:looking at|seeing)|what(?:'s| is| does| do| are)? (?:this|these|here)|(?:can|do) you see|(?:circle|highlight|underline|annotate|cross out)\b|(?:point (?:to|at|out)|draw (?:on|a circle|an arrow|a box|around))\b|show me (?:how|where|what to)|(?:how|where) (?:do|can|would|should|is|are)\b.*\b(?:here|this|button|settings?|menu|option|tab|click|press)\b|(?:click|press|tick|untick|uncheck|fill (?:in|out|it|this)|scroll to|reply)\b|answer (?:this|him|her|them)|(?:explain|summari[sz]e|translate|read|fix|finish|continue|solve|answer) this\b)/i;
/** "That" and "it" mean the screen only when nothing has been talked about yet. */
const THERE = /\b(?:(?:that|those) (?:page|screen|window|email|mail|message|form|field|button|error|chart|picture|image|post)s?|what(?:'s| is| does| are) (?:that|those|it say)|(?:explain|summari[sz]e|translate|read|fix|finish|continue|solve) (?:that|it|those))\b/i;
/** Those that name something Isle does without looking. */
const NOT_HERE = /\b(?:notch|widget|glow|accent|theme|timer|alarm|stopwatch|playlist|song|volume|clipboard|shelf)\b/i;
/** Going somewhere else first: what is on the screen now does not matter. */
const AWAY = /^(?:please |can you |could you )*(?:open|launch|start|go to|play|search|google|find me|book|buy|order|email|write (?:an?|to)|send (?:an?|the)|make (?:a|me)|create|remind|set)\b/i;
/** `fresh`: a new conversation, so nothing else can be meant. */
export const aboutScreen = (said: string, fresh = true) => (HERE.test(said) || (fresh && THERE.test(said))) && !NOT_HERE.test(said) && !AWAY.test(said);
