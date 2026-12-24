// Which of the two models a request begins with, so that the big one is used only where it makes a difference. Pure.
import { tokens } from "./turns";

/** What needs thought from beginning to end: making something, working something out, or a program where every move counts. */
const HARD = /\b(?:figma|photoshop|illustrator|premiere|after effects|blender|canva|design|chess|wordle|sudoku|puzzle|debug|refactor|prompt|plan|strategy|research|compare|analy[sz]e|essay|article|report|proposal|presentation|slides|resume|cv|cover letter|contract|step by step|carefully|think)\b/i;
/** "hard": the strong model throughout. "some": the strong one finds the way, the quick one walks it. "light": the quick one. */
export type Effort = "light" | "some" | "hard";
export function effort(said: string): Effort { const n = tokens(said).length; return HARD.test(said) || n > 45 ? "hard" : n > 14 ? "some" : "light"; }
/** Fast mode always begins with the quick model; normal mode only with what is light. */
export const quickFirst = (said: string, fast: boolean) => fast || effort(said) === "light";
/** For how many steps the strong model leads a job before it hands over. */
export const LEAD = 2;
