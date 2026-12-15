import { expect, test } from "bun:test";
import { reduce, sorted, summary, contextFill, type AgentEvent, type AgentRow } from "./model";

const agent = { id: "claude", name: "Claude Code", caps: { list: true, resume: true, subagents: true } };
const run = (evs: AgentEvent[]) => evs.reduce((m, e) => reduce(m, e), new Map<string, AgentRow>());
const open: AgentEvent = { t: "session", key: "c:1", agent, source: "acp", cwd: "/p/isle", at: "2026-12-15T10:00:00Z" };

test("a prompt makes a stoppable running row; end_turn makes it done", () => {
  let m = run([open, { t: "prompt", key: "c:1", at: "2026-12-15T10:01:00Z" }]);
  expect(m.get("c:1")).toMatchObject({ state: "running", canStop: true });
  m = reduce(m, { t: "stop", key: "c:1", reason: "end_turn", at: "2026-12-15T10:02:00Z" });
  expect(m.get("c:1")).toMatchObject({ state: "done", canStop: false });
});

test("cancelled and failed stop reasons map to their own states", () => {
  const a = run([open, { t: "prompt", key: "c:1", at: "x" }, { t: "stop", key: "c:1", reason: "cancelled", at: "y" }]);
  expect(a.get("c:1")!.state).toBe("cancelled");
  const b = run([open, { t: "prompt", key: "c:1", at: "x" }, { t: "stop", key: "c:1", reason: "refusal", at: "y" }]);
  expect(b.get("c:1")!.state).toBe("failed");
});

test("a pending permission shows waiting, answering returns to running", () => {
  let m = run([open, { t: "prompt", key: "c:1", at: "x" }, { t: "permission", key: "c:1", pending: true }]);
  expect(m.get("c:1")!.state).toBe("waiting");
  m = reduce(m, { t: "permission", key: "c:1", pending: false });
  expect(m.get("c:1")!.state).toBe("running");
});

test("plan progress counts completed entries", () => {
  const m = run([open, { t: "plan", key: "c:1", at: "x", entries: [{ content: "a", status: "completed" }, { content: "b", status: "in_progress" }, { content: "c", status: "pending" }] }]);
  expect(m.get("c:1")!.plan).toMatchObject({ done: 1, total: 3 });
});

test("sub-agents upsert by id and are closed when the turn ends", () => {
  let m = run([open, { t: "prompt", key: "c:1", at: "x" }, { t: "sub", key: "c:1", sub: { id: "s1", name: "explore", state: "running" } }, { t: "sub", key: "c:1", sub: { id: "s1", name: "explore", state: "running", last: "reading" } }, { t: "sub", key: "c:1", sub: { id: "s2", name: "review", state: "waiting" } }]);
  expect(m.get("c:1")!.subagents).toHaveLength(2);
  expect(m.get("c:1")!.subagents[0]!.last).toBe("reading");
  m = reduce(m, { t: "stop", key: "c:1", reason: "end_turn", at: "z" });
  expect(m.get("c:1")!.subagents.every((s) => s.state === "done")).toBe(true);
});

test("events for an unknown session are ignored, not invented", () => {
  const m = run([{ t: "tool", key: "nope", title: "Edit", at: "x" }]);
  expect(m.size).toBe(0);
});

test("context fill is null with no usage, clamped with usage", () => {
  const m = run([open, { t: "usage", key: "c:1", used: 150, size: 100, costUsd: 0.42 }]);
  expect(contextFill(m.get("c:1")!)).toBe(1);
  expect(contextFill(run([open]).get("c:1")!)).toBeNull();
});

test("sorting puts waiting first, then running, then newest; summary counts", () => {
  const mk = (k: string, at: string): AgentEvent => ({ ...open, key: k, at });
  const m = run([mk("a", "1"), mk("b", "2"), mk("c", "3"), { t: "prompt", key: "a", at: "5" }, { t: "prompt", key: "b", at: "4" }, { t: "permission", key: "b", pending: true }, { t: "sub", key: "a", sub: { id: "s", name: "n", state: "running" } }]);
  expect(sorted(m).map((r) => r.key)).toEqual(["b", "a", "c"]);
  expect(summary(sorted(m))).toMatchObject({ running: 1, waiting: 1, ended: 1, subagents: 1 });
});

test("history sessions can resume only when the agent says so", () => {
  const h = run([{ ...open, source: "history" }]);
  expect(h.get("c:1")).toMatchObject({ canResume: true, canStop: false });
  const n = run([{ ...open, source: "history", agent: { ...agent, caps: { list: true, resume: false, subagents: false } } }]);
  expect(n.get("c:1")!.canResume).toBe(false);
});
