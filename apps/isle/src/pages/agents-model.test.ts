import { expect, test } from "bun:test";
import { compactNumber, isToday, todayCounts, todayRows } from "./agents-model";
import type { AgentRow } from "../widgets/agents/model";

const row = (key: string, state: AgentRow["state"], updatedAt: string, startedAt?: string): AgentRow => ({
  key, agent: { id: "claude", name: "Claude Code", caps: { list: false, resume: false, subagents: false } }, source: "proc", title: key, cwd: "", updatedAt, startedAt, state, subagents: [], canStop: false, canResume: false,
});
const now = new Date(2026, 11, 21, 15, 0, 0);

test("isToday uses the local calendar day", () => {
  expect(isToday(new Date(2026, 11, 21, 0, 5).toISOString(), now)).toBe(true);
  expect(isToday(new Date(2026, 11, 20, 23, 55).toISOString(), now)).toBe(false);
  expect(isToday(undefined, now)).toBe(false);
  expect(isToday("nonsense", now)).toBe(false);
});
test("todayRows keeps today's sessions, newest first, and counts them", () => {
  const a = row("a", "done", new Date(2026, 11, 21, 9).toISOString()), b = row("b", "running", new Date(2026, 11, 21, 14).toISOString()), c = row("c", "done", new Date(2026, 11, 19, 14).toISOString());
  const r = todayRows([a, b, c], now);
  expect(r.map((x) => x.key)).toEqual(["b", "a"]);
  expect(todayCounts(r)).toEqual({ total: 2, working: 1, waiting: 0, finished: 1, failed: 0 });
});

test("compactNumber", () => {
  expect(compactNumber(999)).toBe("999");
  expect(compactNumber(1234)).toBe("1.2k");
  expect(compactNumber(12000)).toBe("12k");
  expect(compactNumber(2500000)).toBe("2.5M");
  expect(compactNumber(NaN)).toBe("0");
});
