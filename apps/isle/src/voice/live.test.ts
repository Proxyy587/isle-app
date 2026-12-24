import { expect, test } from "bun:test";
import { closed, nearly, sameWords } from "./ahead";
import { Typist, bald, messy, patch, ready } from "./live";

test("what can be typed already: never half a word, never half of a spoken mark", () => {
  expect(ready("Hey Sam, I will be ab", true)).toBe("Hey Sam, I will be"); expect(ready("so um I think that", true)).toBe("So I think"); expect(ready("That is all.", true)).toBe("That is all.");
  expect(ready("Thanks a lot new line", true)).toBe("Thanks a lot"); expect(ready("See you then. Press enter.", true)).toBe("See you then"); expect(ready("Hi", true)).toBe(""); expect(ready("ls dash la now", false)).toBe("ls dash la");
});
test("from what stands there to what should", () => {
  expect(patch("", "Hello", 40)).toEqual({ back: "", add: "Hello" }); expect(patch("Hello wor", "Hello world", 40)).toEqual({ back: "", add: "ld" }); expect(patch("I like lofi", "I like lo-fi beats.", 40)).toEqual({ back: "fi", add: "-fi beats." });
  expect(patch("So the thing is I think", "So, the thing is, I think we go", 5)).toEqual({ back: "", add: " we go" }); expect(patch("One two", "One, two.", 0)).toEqual({ back: "", add: "" }); expect(patch("a 😀", "a b", 9)).toEqual({ back: "😀", add: "b" });
});
test("which dictation needs a model", () => {
  for (const t of ["the report by five no by six", "Tuesday, sorry, not Tuesday", "first a logo second a name", "I mean the other one"]) expect(messy(t)).toBe(true);
  for (const t of ["There is no way to know.", "I will be there first.", "Do you want to join us?"]) expect(messy(t)).toBe(false);
  expect(bald("and then we went to the shop and bought some bread")).toBe(true); expect(bald("We went to the shop, and then we bought some bread.")).toBe(false);
});
test("the same request, written another way", () => {
  expect(sameWords("search for lofi beats", "Search for lo-fi beats.")).toBe(true); expect(sameWords("a timer for ten minutes", "Timer for 10 minutes.")).toBe(true); expect(sameWords("open notes", "open notion")).toBe(false); expect(sameWords("um", "the")).toBe(false);
  expect(nearly("Open YouTube and search for lo-fi beats.", "Open YouTube and search for Lofi beats")).toBe(true); expect(nearly("call mum", "call tom")).toBe(false);
  expect(closed("What is the capital of Peru?")).toBe(true); expect(closed("What is the capital of")).toBe(false);
});

/** An app with a text field, slow enough for words to pile up. */
const field = (erases = true) => { const f = { text: "", calls: 0, fail: false }; const wait = () => new Promise((r) => setTimeout(r, 3));
  const link = { write: async (t: string) => { await wait(); if (f.fail) throw new Error("No"); f.text += t; f.calls++; return t; }, erase: async (t: string) => { await wait(); if (!erases || !f.text.endsWith(t)) return false; f.text = f.text.slice(0, -t.length); return true; } }; return { f, link }; };
test("words appear while they are said, and the end puts them right", async () => {
  const { f, link } = field(), t = new Typist(link, " "); t.along("So the"); t.along("So the thing is"); t.along("So the thing is lofi"); await new Promise((r) => setTimeout(r, 40)); expect(f.text).toBe(" So the thing is lofi"); expect(f.calls).toBeLessThan(4);
  await t.finish("So, the thing is lo-fi."); expect(f.text).toBe(" So, the thing is lo-fi."); expect(t.text).toBe(f.text);
});
test("an app that changed the words keeps them, and nothing is said twice", async () => {
  const { f, link } = field(false), t = new Typist(link, ""); t.along("So the thing is"); await new Promise((r) => setTimeout(r, 20)); await t.finish("So, the thing is, we go."); expect(f.text).toBe("So the thing is we go.");
});
test("it stops when told to, and says when it could not", async () => {
  const { f, link } = field(), t = new Typist(link, ""); t.along("One two"); t.stop(); await new Promise((r) => setTimeout(r, 20)); await t.finish("One two three"); expect(f.text).toBe("One two"); expect(t.text).toBe("One two");
  const g = field(), u = new Typist(g.link, ""); g.f.fail = true; u.along("One"); await new Promise((r) => setTimeout(r, 15)); expect(u.finish("One two")).rejects.toThrow("No"); await new Promise((r) => setTimeout(r, 15)); g.f.fail = false; await u.finish("One two"); expect(g.f.text).toBe("One two");
});
