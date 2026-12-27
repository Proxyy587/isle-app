// What Claude Code and Codex last said about their plans, kept on this computer with what every day came to, so the bars
// do not start empty after a restart.
import { bridge, type AgentUse } from "../../platform/bridge";
import { load, save } from "../../shell/store";
import { take, type Book, type Who } from "./use";

let book: Book | null = null, started = false, asking: Promise<void> | null = null, askedAt = 0;
let codexState: "" | "none" | string = "";
const subs = new Set<() => void>(), all = () => (book ??= load<Book>("agent.use", {}));
const tell = () => subs.forEach((f) => f());
const put = (who: Who, u: AgentUse) => { book = { ...all(), [who]: take(all()[who], u) }; save("agent.use", book); tell(); };
export const uses = {
  get: (w: Who) => all()[w],
  /** Why there is nothing of Codex: "none" is not installed, anything else is what it said. */
  why: () => codexState,
  start() { if (started) return; started = true; bridge.uses.onUse((u) => { if (u.agent === "claude") put("claude", u); }); },
  /** Codex is only asked while somebody looks, and at most every five minutes: it means starting it for a moment. */
  codex(now = false): Promise<void> {
    if (asking) return asking; if (!now && Date.now() - askedAt < 3e5) return Promise.resolve(); askedAt = Date.now();
    return (asking = bridge.uses.codex().then((u) => { codexState = u ? "" : "none"; if (u) put("codex", u); else tell(); }, (e) => { codexState = String(e); tell(); }).finally(() => { asking = null; }));
  },
  on(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },
};
