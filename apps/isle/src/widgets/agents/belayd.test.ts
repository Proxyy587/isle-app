import { expect, test } from "bun:test";
import { belaydProvider, rowOf, usageOf } from "./belayd";
import { reduce, summary, sorted, type AgentEvent, type AgentRow } from "./model";
import type { Belayd } from "../../platform/bridge";

const s = (o: Record<string, unknown> = {}) => ({ id: "claude:a1", agent: "claude" as const, cwd: "/p/isle", project: "isle", status: "working" as const, activity: "Edit src/a.ts", startedAt: "2026-12-15T10:00:00Z", updatedAt: "2026-12-15T10:01:00Z", subagents: 2, pending: null, ...o });

test("hook statuses map to widget states", () => {
  expect(rowOf(s()).state).toBe("running");
  expect(rowOf(s({ status: "review" })).state).toBe("done");
  expect(rowOf(s({ status: "failed" })).state).toBe("failed");
  expect(rowOf(s({ status: "idle" })).state).toBe("idle");
  expect(rowOf(s({ status: "permission", pending: { requestId: "r1", tool: "Bash", summary: "bun test", holdable: true, holdUntil: null } }))).toMatchObject({ state: "waiting", now: "Asks: bun test", ask: { requestId: "r1", holdable: true } });
});

test("row shows project, activity and the sub-agent count, and cannot be stopped from Isle", () => {
  expect(rowOf(s())).toMatchObject({ title: "isle", now: "Edit src/a.ts", subCount: 2, canStop: false, source: "hook", agent: { name: "Claude Code" } });
  expect(rowOf(s({ agent: "codex", id: "codex:z" })).agent.name).toBe("Codex");
});

test("summary counts waiting and sub-agents from upserted rows", () => {
  const m = [rowOf(s()), rowOf(s({ id: "codex:b", agent: "codex", status: "permission", subagents: 0, pending: { requestId: "r", tool: "t", summary: "x", holdable: false, holdUntil: null } }))]
    .reduce((acc, row) => reduce(acc, { t: "upsert", row }), new Map<string, AgentRow>());
  expect(summary(sorted(m))).toMatchObject({ running: 1, waiting: 1, subagents: 2 });
  expect(sorted(m)[0]!.state).toBe("waiting");
});

test("drop removes a row", () => {
  let m = reduce(new Map(), { t: "upsert", row: rowOf(s()) });
  m = reduce(m, { t: "drop", key: "claude:a1" });
  expect(m.size).toBe(0);
});

test("usage keeps null cost as null (not reported), sums tokens", () => {
  expect(usageOf({ days: 7, totals: { inputTokens: 10, outputTokens: 5, costUsd: null, runs: 3 } })).toEqual({ days: 7, tokens: 15, costUsd: null, runs: 3 });
});

test("provider asks for sessions and usage on connect and maps replies; answer sends only what it is told", () => {
  const sent: [string, object | undefined][] = [];
  let onMsg: (m: { type: string; [k: string]: unknown }) => void = () => {}, onSt: (c: boolean) => void = () => {};
  const b: Belayd = { send: (t, d) => sent.push([t, d]), onMessage: (f) => { onMsg = f; }, onStatus: (f) => { onSt = f; } };
  const p = belaydProvider(b);
  const got: AgentEvent[] = [];
  p.subscribe((e) => got.push(e));
  onSt(true);
  expect(sent.map((x) => x[0])).toEqual(["sessions.list", "usage.report"]);
  onMsg({ type: "sessions.result", sessions: [s()] });
  onMsg({ type: "session.removed", id: "claude:a1" });
  expect(got.map((e) => e.t)).toEqual(["upsert", "drop"]);
  p.answer!("r1", "deny");
  expect(sent.at(-1)).toEqual(["sessions.answer", { requestId: "r1", decision: "deny" }]);
});
