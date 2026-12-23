// One shared store of agent rows, so the island pill, the Agents page and the widget always agree. Two sources feed it:
// the process scan (any harness running on this computer shows up with no set-up) and belayd (hooks and ACP: plans,
// sub-agents, questions). A scanned row is hidden when belayd already reports the same harness in the same folder.
import { reduce, sorted, summary, type AgentEvent, type AgentRow } from "./model";
import { pickProvider, type UsageSummary } from "./provider";
import { bridge, type AgentAsk, type AgentProc } from "../../platform/bridge";

let rows = new Map<string, AgentRow>();
const subs = new Set<() => void>();
const provider = pickProvider();
let started = false, connected = false, usage: UsageSummary | null = null, scanOk = false;
let onWaitingCb: (n: number, running: number) => void = () => {};
let getOpen: () => boolean = () => true;
let scanOn = true, lastScan = "";
const busyAt = new Map<number, number>();

const base = (p: string) => p.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? "";
const same = (a: AgentRow, b: AgentRow) => a.agent.id === b.agent.id && base(a.cwd) !== "" && base(a.cwd) === base(b.cwd);

export function visibleRows(): AgentRow[] {
  const all = sorted(rows);
  const real = all.filter((r) => r.source !== "proc");
  return all.filter((r) => r.source !== "proc" || !real.some((x) => same(x, r)));
}
const askSubs = new Set<(a: AgentAsk) => void>();
/** A coding agent just asked for permission (from the hook Isle hosts). */
export const onAgentAsk = (f: (a: AgentAsk) => void) => { askSubs.add(f); };
const doneSubs = new Set<(id: string) => void>();
/** A permission question was answered or went away (in the terminal, or by timeout). */
export const onAgentAskDone = (f: (id: string) => void) => { doneSubs.add(f); };

function addAsk(a: AgentAsk) {
  const key = `a:${a.id}`;
  rows = new Map(rows).set(key, {
    key, agent: { id: "claude", name: "Claude Code", caps: { list: false, resume: false, subagents: false } }, source: "hook",
    title: base(a.cwd) || "Session", cwd: a.cwd, updatedAt: new Date().toISOString(), state: "waiting",
    now: `Asks: ${a.summary || a.tool}`, subagents: [], canStop: false, canResume: false,
    ask: { requestId: a.id, tool: a.tool, summary: a.summary, holdable: true },
  });
  changed(); askSubs.forEach((f) => f(a));
}
function dropAsk(id: string) {
  doneSubs.forEach((f) => f(id));
  if (!rows.has(`a:${id}`)) return;
  rows = new Map(rows); rows.delete(`a:${id}`); changed();
}

function changed() {
  const s = summary(visibleRows());
  onWaitingCb(s.waiting, s.running);
  subs.forEach((f) => f());
}

function applyScan(list: AgentProc[]) {
  const now = Date.now(), seen = new Set<string>();
  const next = new Map(rows);
  for (const a of list) {
    const key = `p:${a.pid}`; seen.add(key);
    if (a.cpu > 2.5) busyAt.set(a.pid, now);
    // A session waiting on the model uses almost no CPU, so "working" has to outlast the gaps between bursts.
    const busy = now - (busyAt.get(a.pid) ?? 0) < 40_000;
    const prev = rows.get(key);
    next.set(key, {
      key, agent: { id: a.harness, name: a.name, caps: { list: false, resume: false, subagents: false } }, source: "proc",
      title: a.cwd ? base(a.cwd) || "Session" : "Session", cwd: a.cwd ?? "", updatedAt: busy ? new Date().toISOString() : prev?.updatedAt ?? new Date(now - a.runSecs * 1000).toISOString(),
      startedAt: new Date(now - a.runSecs * 1000).toISOString(),
      state: busy ? "running" : "idle", now: a.background ? "Running in the background" : undefined, subagents: [], canStop: false, canResume: false,
    });
  }
  for (const k of [...next.keys()]) if (k.startsWith("p:") && !seen.has(k)) next.delete(k);
  rows = next;
  // Nearly every scan finds the same as the last one: redraw only when something on screen would differ.
  const look = visibleRows().map((r) => [r.key, r.state, r.title, r.cwd, r.now].join("|")).join("\n");
  if (scanOk && look === lastScan) return;
  scanOk = true; lastScan = look; changed();
}

export function startAgents(onWaiting: (waiting: number, running: number) => void, isOpen: () => boolean = () => true) {
  if (started) return; started = true; onWaitingCb = onWaiting; getOpen = isOpen;
  bridge.asks.onAsk(addAsk); bridge.asks.onDone(dropAsk);
  provider.subscribe((e: AgentEvent) => { rows = reduce(rows, e); changed(); });
  provider.onUsage?.((u) => { usage = u; subs.forEach((f) => f()); });
  provider.onConnection?.((c) => { connected = c; if (!c) { rows = new Map([...rows].filter(([k]) => k.startsWith("p:"))); } changed(); });
  const loop = async () => {
    if (scanOn && !provider.demo) applyScan(await bridge.agentScan());
    setTimeout(loop, getOpen() ? 2500 : 7000);
  };
  void loop();
}
/** The "detect running agents" setting. Off clears scanned rows. */
export function setScanning(on: boolean) { scanOn = on; if (!on) { rows = new Map([...rows].filter(([k]) => !k.startsWith("p:"))); scanOk = false; changed(); } }

/** Agent processes found on this computer, working or not. */
export const agentPresence = () => [...rows.values()].filter((r) => r.source === "proc").length;
export const agentCounts = () => { const s = summary(visibleRows()); return { running: s.running, waiting: s.waiting }; };
export const harnesses = () => [...new Set(visibleRows().filter((r) => r.state === "running" || r.state === "waiting").map((r) => r.agent.id))];
export const agentStatus = () => ({ connected, scanning: scanOn && scanOk, demo: provider.demo, usage, hasBelayd: !!provider.onConnection });
export const answerAsk = (id: string, d: "allow" | "deny") => {
  // Only a press on Allow or Deny gets here. Questions from Isle's own hook go to the app; belayd's go to belayd.
  if (id.startsWith("h:")) { bridge.asks.answer(id, d === "allow"); dropAsk(id); } else provider.answer?.(id, d);
};
export const canAnswer = () => true;
export function subscribeAgents(f: () => void) { subs.add(f); return () => { subs.delete(f); }; }
