// Where agent events come from. The widget never invents data: with no provider connected it shows an honest empty
// state. `demoProvider` (only with ?demo) plays a scripted session so the UI can be designed and screenshotted.
// The real provider is belayd (ACP client + Claude Code hooks, docs/isle/agents-widget.md); not connected yet: UNVERIFIED.
import type { AgentEvent } from "./model";
import { bridge } from "../../platform/bridge";
import { belaydProvider } from "./belayd";

export interface UsageSummary { days: number; tokens: number; costUsd: number | null; runs: number }
export interface Provider {
  name: string; demo: boolean;
  subscribe(cb: (e: AgentEvent) => void): () => void;
  onUsage?(cb: (u: UsageSummary) => void): () => void;
  /** Reports whether the source itself is reachable (belayd running). */
  onConnection?(cb: (connected: boolean) => void): () => void;
  answer?(requestId: string, decision: "allow" | "deny"): void;
}

const claude = { id: "claude", name: "Claude Code", version: "2.4", caps: { list: true, resume: true, subagents: true } };
const codex = { id: "codex", name: "Codex", version: "0.9", caps: { list: true, resume: false, subagents: false } };
const gemini = { id: "gemini", name: "Gemini CLI", caps: { list: false, resume: false, subagents: false } };

export const demoProvider: Provider = {
  name: "Demo data", demo: true,
  subscribe(cb) {
    const at = () => new Date().toISOString();
    const steps: [number, AgentEvent][] = [
      [0, { t: "session", key: "g:1", agent: gemini, source: "history", title: "Explain the build pipeline", cwd: "~/Developer/docs-site", at: "2026-12-14T18:02:00Z" }],
      [0, { t: "session", key: "x:1", agent: codex, source: "acp", title: "Fix flaky clipboard test", cwd: "~/Developer/isle", at: at() }],
      [0, { t: "prompt", key: "x:1", at: at() }],
      [0, { t: "tool", key: "x:1", title: "Run bun test src", at: at() }],
      [0, { t: "usage", key: "x:1", used: 38_000, size: 200_000, costUsd: 0.11 }],
      [0, { t: "session", key: "c:1", agent: claude, source: "hook", title: "Build the shell", cwd: "~/Developer/isle", at: at() }],
      [0, { t: "prompt", key: "c:1", at: at() }],
      [0, { t: "plan", key: "c:1", at: at(), entries: [{ content: "Spring solver", status: "completed" }, { content: "State machine", status: "completed" }, { content: "Clip-path renderer", status: "in_progress" }, { content: "Tabs", status: "pending" }, { content: "Settings", status: "pending" }] }],
      [0, { t: "tool", key: "c:1", title: "Editing src/shell/island.ts", at: at() }],
      [0, { t: "usage", key: "c:1", used: 121_000, size: 200_000, costUsd: 0.64 }],
      [0, { t: "sub", key: "c:1", sub: { id: "s1", name: "explore", state: "running", last: "Reading platform/macos.rs" } }],
      [0, { t: "sub", key: "c:1", sub: { id: "s2", name: "test-runner", state: "done", last: "20 passed" } }],
      [5000, { t: "permission", key: "x:1", pending: true }],
      [9000, { t: "permission", key: "x:1", pending: false }],
      [12000, { t: "plan", key: "c:1", at: at(), entries: [{ content: "Spring solver", status: "completed" }, { content: "State machine", status: "completed" }, { content: "Clip-path renderer", status: "completed" }, { content: "Tabs", status: "in_progress" }, { content: "Settings", status: "pending" }] }],
      [14000, { t: "stop", key: "x:1", reason: "end_turn", at: at() }],
    ];
    const timers = steps.map(([ms, e]) => setTimeout(() => cb(e), ms));
    return () => timers.forEach(clearTimeout);
  },
};

const none: Provider = { name: "No source connected", demo: false, subscribe: () => () => {} };
export function pickProvider(): Provider {
  if (new URLSearchParams(location.search).has("demo")) return demoProvider;
  return bridge.belayd ? belaydProvider(bridge.belayd) : none;
}
