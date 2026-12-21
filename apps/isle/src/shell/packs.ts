// Packs: one choice that sets up the island for the kind of day you have. A pack picks the tabs and their order, the
// widgets on Home and Tools, a theme and an accent. Everything stays editable afterwards. Pure data, no DOM, so it is tested.
import { PAGE_IDS, presetPatch, type Settings, type ThemeId } from "./settings";
import type { Layout } from "./boardmodel";

export interface Pack {
  id: string;
  name: string;
  /** One line, plain words: who it is for and what comes first. */
  blurb: string;
  theme: ThemeId;
  accent: string;
  /** Tabs in order. A tab not listed is hidden (and can be turned back on in Settings). */
  pages: string[];
  /** Home keeps the player in its first row; Tools has two slots in every row. */
  home: Layout;
  tools: Layout;
}

export const PACKS: Pack[] = [
  { id: "everyday", name: "Everyday", blurb: "A bit of everything. Music, clipboard, shelf, timer.", theme: "midnight", accent: "#2F7BF2",
    pages: ["home", "clipboard", "shelf", "timer", "agents", "tools"], home: [["system"], ["tasks", "notes"], ["time", "agents"]], tools: [["audio", "camera"], ["notifications", "agents"]] },
  { id: "builder", name: "Builder", blurb: "Coding agents and the clipboard come first. Allow or deny without leaving your editor.", theme: "graphite", accent: "#30D158",
    pages: ["agents", "home", "clipboard", "timer", "tools"], home: [["system"], ["agents", "tasks"], ["focus", "notes"]], tools: [["system", "audio"], ["notifications", "camera"]] },
  { id: "scholar", name: "Scholar", blurb: "Timer, tasks and a notepad. Quiet, for long stretches of work.", theme: "dusk", accent: "#FF9F0A",
    pages: ["timer", "home", "clipboard", "tools"], home: [["system"], ["tasks", "notes"], ["focus", "time"]], tools: [["audio", "notifications"]] },
  { id: "studio", name: "Studio", blurb: "Shelf and clipboard up front for moving images and files around. Glass look.", theme: "smoke", accent: "#BF5AF2",
    pages: ["shelf", "clipboard", "home", "tools", "timer"], home: [["system"], ["notes", "tasks"], ["camera", "time"]], tools: [["camera", "audio"], ["notifications", ""]] },
  { id: "listener", name: "Listener", blurb: "The player and a clock. Nothing else in the way.", theme: "soft", accent: "#FF375F",
    pages: ["home", "timer", "tools"], home: [["audio"], ["time", "notes"]], tools: [["audio", "time"]] },
];

export const packById = (id: string) => PACKS.find((p) => p.id === id);

/** What choosing a pack changes. Look fields come from the theme first, then the accent on top. */
export function packChanges(p: Pack): { patch: Partial<Settings>; home: Layout; tools: Layout } {
  const pages = p.pages.filter((id) => PAGE_IDS.includes(id));
  return { patch: { ...presetPatch(p.theme), accent: p.accent, pages: pages.length ? pages : [...PAGE_IDS], pack: p.id }, home: p.home, tools: p.tools };
}
