// What Claude Code and Codex last said about their plans, kept on this computer with what every day came to, so the bars
// do not start empty after a restart.
import { bridge, type AgentUse } from "../../platform/bridge";
import { load, save } from "../../shell/store";
import { claudeSays, take, type Book, type Who } from "./use";

let book: Book | null = null, started = false;
/** `next`: when it may be asked again. `missed`: how often in a row its server was too busy to say. */
const fresh = () => ({ next: 0, on: null as Promise<void> | null, why: "", missed: 0 }), asked: Record<Who, ReturnType<typeof fresh>> = { claude: fresh(), codex: fresh() };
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
    const a = asked[w]; if (a.on) return a.on; if (!now && Date.now() < a.next) return Promise.resolve(); a.next = Date.now() + 3e5; if (now) { a.why = ""; tell(); }
    const said = w === "codex" ? bridge.uses.codex() : bridge.uses.claude().then((l) => (l && "lines" in l ? claudeSays(l.lines) : l));
    return (a.on = said.then((u) => { a.why = u ? "" : "none"; a.missed = 0; if (u) put(w, u); else tell(); }, (e) => {
      // Busy is no fault: the last numbers stay, and it is asked again by itself, a little later each time.
      if (String(e) === "busy") { a.why = ""; a.next = Date.now() + Math.min(3e5, 2e4 * 2 ** a.missed++); } else a.why = String(e);
      tell();
    }).finally(() => { a.on = null; }));
  },
  on(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },
};
