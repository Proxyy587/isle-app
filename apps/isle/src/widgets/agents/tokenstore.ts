// The tokens of the last days, asked for only while somebody looks and only once it is switched on (Settings: countTokens).
import { bridge } from "../../platform/bridge";
import { HISTORY, starts, type Tokens } from "./tokens";

let now: Tokens | null = null, busy: Promise<void> | null = null, failed = "";
const subs = new Set<() => void>(), tell = () => subs.forEach((f) => f());
export const tokens = {
  get: () => now,
  why: () => failed,
  /** A page in the browser shows made-up numbers, so there is nobody to ask. */
  on: (s: { countTokens: boolean }) => s.countTokens || !bridge.native,
  look(): Promise<void> {
    return (busy ??= bridge.uses.tokens(starts(HISTORY)).then((t) => { now = t; failed = ""; }, (e) => { failed = String(e); }).finally(() => { busy = null; tell(); }));
  },
  /** A count that is still running ends first, or it would bring the numbers back. */
  async forget() { await busy; await bridge.uses.forgetTokens(); now = null; tell(); },
  sub(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },
};
