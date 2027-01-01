// What can go from this computer, looked up once and shared by the widget and the voice. Nothing here knows any path: the
// native side (src-tauri/src/clean.rs) decides what counts as a mere copy, and looks again before it clears anything.
import { bridge } from "../../platform/bridge";

export interface CleanGroup { id: string; name: string; about: string; bytes: number; /** Goes to the Trash instead of being cleared. */ trash: boolean }
export interface CleanReport { total: number; free: number; groups: CleanGroup[]; big: { path: string; bytes: number }[]; busy: { name: string; bytes: number; cpu: number }[]; trash: number | null }

const FRESH_MS = 90_000;
let last: CleanReport | null = null, at = 0, going: Promise<CleanReport> | null = null;
const subs = new Set<() => void>();
export const cleaner = {
  get: () => last,
  get busy() { return !!going; },
  on(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },
  /** The last look, or a new one when that is old. */
  scan(again = false): Promise<CleanReport> {
    if (!again && last && performance.now() - at < FRESH_MS) return Promise.resolve(last); if (going) return going;
    going = bridge.clean.scan().then((r) => { last = r; at = performance.now(); return r; }).finally(() => { going = null; tell(); }); tell(); return going;
  },
  async run(ids: string[]) { const f = await bridge.clean.run(ids); await this.scan(true); return f; },
  async trash() { await bridge.clean.trash(); await this.scan(true); },
};
const tell = () => subs.forEach((f) => f());

/** "4.1 GB", "820 MB". */
export const amount = (n: number): string => (n >= 1e9 ? `${(n / 1e9).toFixed(n >= 1e11 ? 0 : 1)} GB` : `${Math.max(n > 0 ? 1 : 0, Math.round(n / 1e6))} MB`);
export const sum = (l: { bytes: number }[]) => l.reduce((n, g) => n + g.bytes, 0);
/** The kinds that would go: those named, or all of them. */
export const chosen = (r: CleanReport, ids?: unknown): CleanGroup[] => { const want = Array.isArray(ids) ? ids.map(String) : []; return want.length ? r.groups.filter((g) => want.includes(g.id)) : r.groups; };
/** What is asked before it is done, said the way a person would. */
export function question(l: CleanGroup[]): string {
  const names = l.map((g) => `${g.name.toLowerCase()} ${amount(g.bytes)}`), parts = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0] ?? "";
  return `Clean up ${amount(sum(l))}? That is ${parts}. Your own files stay`;
}
