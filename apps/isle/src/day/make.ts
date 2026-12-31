// A sentence becomes a rule, if Isle surely understands both halves of it and may do the second one by itself.
import { SAFE, parseRule, type Rule } from "./rules";
import { instant } from "../voice/instant";
import { routines } from "../voice/routines";

/** The rule, or in plain words why not. `apps`: the names of the apps here, so that "open Slack" is understood. */
export function ruleOf(said: string, apps: string[] = known): string | Omit<Rule, "id"> {
  const p = parseRule(said); if (!p) return "Say when and what, such as “when my battery drops to 25%, say it is charger time”.";
  if (p.say) return { when: p.when, say: p.say, words: p.words };
  const l = routines(), calls = instant(p.act!, { screens: [], current: "", apps, specs: [], routines: l })?.flatMap((c) => (c.t === "routine.run" ? l.find((r) => r.name === c.a.name)?.steps ?? [c] : [c]));
  if (!calls?.length) return `I don’t know how to “${p.act}” by myself. Try opening an app or a page, playing music, the volume, a timer, or “tell me …”.`;
  return calls.every((c) => SAFE.test(c.t) || (c.t === "computer" && /^(?:dark|light|bright)$/.test(String(c.a.do)))) ? { when: p.when, steps: calls, words: p.words } : "A rule runs while you may be busy, so it can only open, play, set the volume or a timer, or tell you something.";
}
let known: string[] = [];
export const knowApps = (l: string[]) => { known = l; };
