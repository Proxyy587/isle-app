import { expect, test } from "bun:test";
import { meant, over, tokens, verdict } from "./turns";
const SAYS = "You have three meetings today. The first one is at half past nine with Priya, then lunch with Sam at noon.";
const cut = (heard: string, need?: number) => { const t = tokens(heard), r = over(SAYS, t, need); return r.cut < 0 ? "" : t.slice(r.cut).join(" "); };

test("its own voice in the microphone is not somebody speaking", () => {
  for (const h of ["you have three meetings today", "have 3 meetings today the first one is at 9:30 with Prya", "You have free meetings today, the first one", "first one is at half past", "um you have three meetings", ""]) expect(cut(h)).toBe("");
});
test("somebody speaking over it is heard from their first word", () => {
  expect(cut("you have three meetings stop")).toBe("stop"); expect(cut("you have three meetings today cancel the first one")).toBe("cancel the first one");
  expect(cut("you have three just move lunch to one")).toBe("just move lunch to one"); expect(cut("do it anyway")).toBe("do it anyway"); expect(cut("you have wait")).toBe("wait");
});
test("one word that does not fit is only kept in mind", () => { const t = tokens("you have three meetings banana"), r = over(SAYS, t); expect(r.cut).toBe(-1); expect(r.tail).toBe(4); expect(over(SAYS, tokens("you have three"), 2).tail).toBe(3); });
test("a cough is not a request", () => { expect(meant(["um"])).toBe(false); expect(meant(["the"])).toBe(false); expect(meant(["stop."])).toBe(true); expect(meant(["do", "it"])).toBe(true); });

const Q = "Send “Running ten minutes late” to Priya?", is = (a: string, q = Q, y = "Yes") => verdict(a, q, y).is;
test("yes in the ways people say it", () => {
  for (const a of ["Yes", "yeah, allow it", "Yeah allow it.", "sure go ahead", "ok do it", "send it", "yes please send it to Priya", "um yeah", "go for it", "of course", "allow", "yep that's fine", "Yes, you can", "confirm", "alright send the message", "do it anyway"]) expect([a, is(a)]).toEqual([a, "yes"]);
  expect(is("keep trying", "I am stuck. Keep trying?", "Keep trying")).toBe("yes"); expect(is("reopen it", "Isle has to open once more", "Reopen")).toBe("yes");
});
test("no in the ways people say it", () => { for (const a of ["No", "nope", "no thanks", "don't send it", "no don't do it", "cancel that", "not now", "stop", "never mind", "please don't"]) expect([a, is(a)]).toEqual([a, "no"]); });
test("anything else is never taken for a yes", () => {
  for (const a of ["no, make it twenty minutes", "yes but change ten to twenty", "delete it", "what does it say", "who is Priya", "yes no wait make it later", "send it to Sam instead", "the weather is nice", "is that okay", "should I allow it", "", "um"]) expect([a, is(a)]).toEqual([a, "other"]);
});
test("a yes with something to do afterwards", () => { expect(verdict("yes and then close the tab", Q)).toEqual({ is: "yes", more: "close the tab" }); });
test("the question itself is never its own answer, and every short yes to it gets through", () => {
  const q = "Should I press Send?", ask = "Should I press “Send”?";
  for (const echo of ["should I press send", "press send", "send", "I press send"]) expect(over(q, tokens(echo), 2).cut).toBe(-1);
  for (const yes of ["go ahead", "yes", "yeah allow it", "send it", "do it now", "sure send it", "should I press send yes", "should I press send go ahead"]) { const h = tokens(yes), { cut } = over(q, h, 2); expect(cut).toBeGreaterThanOrEqual(0); expect(verdict(h.slice(cut).join(" "), ask, "Send").is).toBe("yes"); }
  for (const no of ["no", "not yet", "don't send it", "wait no"]) { const h = tokens(no), { cut } = over(q, h, 2); expect(cut).toBeGreaterThanOrEqual(0); expect(verdict(h.slice(cut).join(" "), ask, "Send").is).not.toBe("yes"); }
});
