// The saved screens, for the whole app. One list, one event when it changes. Old installs are migrated the first time;
// their old keys are left where they are, so going back to an older Isle still works.
import { defaultScreens, migrateScreens, normalizeScreens, setOrder, visible, type Screen } from "./screens";
import { load, save } from "./store";

const KEY = "screens";
let list: Screen[] = [], persist = true;
const subs = new Set<(l: Screen[]) => void>();

export const screens = {
  /** `keep` off (the website's demo): start from the shipped layout every time and store nothing. */
  start(pages: string[], keep = true) {
    persist = keep;
    if (!keep) { list = defaultScreens(); return; }
    const raw = load<unknown>(KEY, null);
    list = raw ? normalizeScreens(raw) : migrateScreens({ pages, home: load<unknown>("board.home", null), tools: load<unknown>("board.tools", null) });
    if (!raw) save(KEY, list);
  },
  all: () => list,
  visible: () => visible(list),
  ids: () => visible(list).map((s) => s.id),
  get: (id: string) => list.find((s) => s.id === id),
  set(next: Screen[]) { list = normalizeScreens(next); if (persist) save(KEY, list); subs.forEach((f) => f(list)); },
  /** Tabs and their order by id (the website and older callers set `pages` this way). */
  order(ids: string[]) { if (ids.join() !== visible(list).map((s) => s.id).join()) this.set(setOrder(list, ids)); },
  subscribe(f: (l: Screen[]) => void) { subs.add(f); return () => { subs.delete(f); }; },
};
