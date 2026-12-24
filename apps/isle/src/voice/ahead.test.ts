import { expect, test } from "bun:test";
import { aboutScreen, nearly, ripe, sameWords } from "./ahead";

test("what is about the screen, and what is not", () => {
  for (const t of ["what is on my screen", "what does this mean", "explain this", "fill in this form", "press the blue button", "show me how to add a layer", "reply saying that works", "circle the total", "what's this error", "summarize this article", "where is the export button", "translate that", "what does it say"]) expect([t, aboutScreen(t)]).toEqual([t, true]);
  for (const t of ["what is the capital of Peru", "open Safari and search for flights", "set a timer for ten minutes", "add this widget to my notch", "how do I cook rice", "play some music", "where is Lisbon", "email Priya that I am late", "make the glow blue", "tell me a joke"]) expect([t, aboutScreen(t)]).toEqual([t, false]);
  expect(aboutScreen("translate that", false)).toBe(false); expect(aboutScreen("translate this", false)).toBe(true); // after an answer, "that" is the answer
});
test("the same words, however they are written", () => {
  expect(sameWords("open my notes, please", "Open my notes please.")).toBe(true); expect(sameWords("turn on the light", "turn off the light")).toBe(false);
  expect(nearly("write to Priya that I am late", "")).toBe(true); expect(nearly("write to Priya that I am late", "write to Pria that I am late")).toBe(true); expect(nearly("write to Priya that I am late", "right two Pria that I am late")).toBe(false); expect(nearly("call Sam", "call Pam")).toBe(false);
});
test("not in the middle of a thought", () => {
  expect(ripe("what is the weather in Lisbon")).toBe(true); for (const t of ["what is", "write an email to", "I want you to go and", "send it to my", "the thing is um"]) expect(ripe(t)).toBe(false);
});
