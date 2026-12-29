// What Claude Code and Codex last said about their plans, kept on this computer with what every day came to, so the bars
// do not start empty after a restart.
import { bridge, type AgentUse } from "../../platform/bridge";
import { load, save } from "../../shell/store";
import { claudeSays, take, type Book, type Who } from "./use";

let book: Book | null = null, started = false;
const asked: Record<Who, { at: number; on: Promise<void> | null; why: string }> = { claude: { at: 0, on: null, why: "" }, codex: { at: 0, on: null, why: "" } };
const subs = new Set<() => void>(), all = () => (book ??= load<Book>("agent.use", {}));
const tell = () => subs.forEach((f) => f());
const put = (who: Who, u: AgentUse) => { book = { ...all(), [who]: take(all()[who], u) }; save("agent.use", book); tell(); };
export const uses = {
  get: (w: Who) => all()[w],
  /** Why there is nothing: "none" is not installed, anything else is what it said. */
  why: (w: Who) => asked[w].why,
  start() { if (started) return; started = true; bridge.uses.onUse((u) => { if (u.agent === "claude") put("claude", u); }); },
  /** They are only asked while somebody looks, and at most every five minutes: it means starting them for a moment. */
  ask(w: Who, now = false): Promise<void> {
    const a = asked[w]; if (a.on) return a.on; if (!now && Date.now() - a.at < 3e5) return Promise.resolve(); a.at = Date.now(); if (now) { a.why = ""; tell(); }
    const said = w === "codex" ? bridge.uses.codex() : bridge.uses.claude().then((l) => l && claudeSays(l));
    return (a.on = said.then((u) => { a.why = u ? "" : "none"; if (u) put(w, u); else tell(); }, (e) => { a.why = String(e); tell(); }).finally(() => { a.on = null; }));
  },
  on(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },
};
