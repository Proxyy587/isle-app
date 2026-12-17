// A short history of what asked for your attention (timer done, alarm, anything routed through `alert`). Kept in memory
// and in local storage; the Tools page lists it. This is Isle's own log, not the system's Notification Center.
import { load, save } from "./store";

export interface Notice { t: number; text: string }
let list = load<Notice[]>("notices", []);
const subs = new Set<() => void>();
export const notices = {
  all: () => list,
  add(text: string) { list = [{ t: Date.now(), text }, ...list].slice(0, 30); save("notices", list); subs.forEach((f) => f()); },
  clear() { list = []; save("notices", list); subs.forEach((f) => f()); },
  subscribe(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },
};
