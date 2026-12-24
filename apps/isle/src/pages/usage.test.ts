import { expect, test } from "bun:test";
import type { UsedBook, UsedRow } from "../platform/assist";
import { count, modelName, sumUp, total, usageHtml } from "./usage";
const row = (model: string, what: UsedRow["what"], input: number, output: number): UsedRow => ({ provider: "claude", model, what, answers: 2, input, cached: input / 2, output, about: 0 });
const book: UsedBook = { days: { "2026-12-24": [row("claude-haiku-5-5-20260915", "ask", 1000, 50), row("claude-sonnet-5-6", "job", 4000, 100)], "2026-12-20": [row("claude-haiku-5-5", "dictate", 300, 30)], "2026-10-02": [row("gpt-6-luna", "ask", 70, 7)] } }, now = new Date(2026, 11, 24, 9);
test("adds up by day, model and purpose, quiet days included", () => {
  const w = sumUp(book, "7", now); expect(w.days.length).toBe(7); expect(total(w.all)).toBe(5480); expect(w.all.answers).toBe(6); expect(w.models.map(([m, s]) => [m, total(s)])).toEqual([["Claude Sonnet 5.6", 4100], ["Claude Haiku 5.5", 1380]]); expect(w.uses.map(([k]) => k)).toEqual(["job", "ask", "dictate"]);
  expect(total(sumUp(book, "1", now).all)).toBe(5150); expect(sumUp(book, "all", now).days.length).toBe(84); expect(total(sumUp(book, "all", now).all)).toBe(5557); expect(sumUp({ days: {} }, "all", now).days.length).toBe(1);
  const young: UsedBook = { days: { "2026-12-23": [row("haiku", "ask", 100, 0)] } }; expect(sumUp(young, "30", now).counted).toBe(2); expect(w.counted).toBe(7);
});
test("names and numbers a person can read", () => {
  expect(["claude-opus-5-6", "haiku", "openai/gpt-oss-20b", "claude-fable-5-20270101", ""].map(modelName)).toEqual(["Claude Opus 5.6", "Claude Haiku", "gpt-oss-20b", "Claude Fable 5", "Unknown model"]);
  expect([0, 999, 1000, 1240, 9960, 48_200, 999_600, 1_240_000, 12_300_000].map(count)).toEqual(["0", "999", "1k", "1.2k", "10k", "48k", "1M", "1.2M", "12M"]);
});
test("nothing yet is said plainly, and names cannot break the page", () => { expect(usageHtml({ days: {} }, "30")).toContain("Nothing used yet"); expect(usageHtml({ days: { [new Date().toISOString().slice(0, 10)]: [row("<b>x", "ask", 1, 1)] } }, "all")).not.toContain("<b>x"); });
