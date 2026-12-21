import { expect, test } from "bun:test";
import { nowItems } from "./now-model";
import type { AgentRow } from "../widgets/agents/model";

const NOW = Date.parse("2026-12-21T15:00:00Z");
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString();
const row = (key: string, state: AgentRow["state"], updatedAt: string, extra: Partial<AgentRow> = {}): AgentRow => ({
  key, agent: { id: "claude", name: "Claude Code", caps: { list: false, resume: false, subagents: false } }, source: "hook", title: key, cwd: "/Users/x/isle", updatedAt, state, subagents: [], canStop: false, canResume: false, ...extra,
});

test("a waiting question comes first and can be answered when held", () => {
  const items = nowItems([row("d", "done", ago(5)), row("a", "waiting", ago(1), { ask: { requestId: "h:1", tool: "Bash", summary: "bun test", holdable: true } })], NOW);
  expect(items.map((i) => i.kind)).toEqual(["ask", "done"]);
  expect(items[0]).toMatchObject({ requestId: "h:1", tool: "Bash", text: "bun test", where: "isle" });
});
test("a question belayd cannot hold is shown but not answerable", () => {
  const [i] = nowItems([row("a", "waiting", ago(1), { ask: { requestId: "x", tool: "Edit", summary: "", holdable: false } })], NOW);
  expect(i!.requestId).toBeUndefined();
  expect(i!.text).toBe("Edit");
});
test("finished items are recent only and can be dismissed; questions cannot", () => {
  const rows = [row("old", "done", ago(300)), row("new", "done", ago(10)), row("bad", "failed", ago(20)), row("w", "waiting", ago(2))];
  const all = nowItems(rows, NOW, new Set(), 10);
  expect(all.map((i) => i.kind)).toEqual(["waiting", "failed", "done"]);
  const gone = nowItems(rows, NOW, new Set(all.map((i) => i.key)), 10);
  expect(gone.map((i) => i.kind)).toEqual(["waiting"]);
});
test("running and idle rows never appear, and the list is capped", () => {
  const rows = [row("r", "running", ago(0)), row("i", "idle", ago(0)), ...[1, 2, 3, 4].map((n) => row(`w${n}`, "waiting", ago(n)))];
  const items = nowItems(rows, NOW);
  expect(items.length).toBe(3);
  expect(items.every((i) => i.kind === "waiting")).toBe(true);
});
