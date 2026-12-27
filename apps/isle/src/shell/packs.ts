// Packs: a full set of screens for the kind of day you have. Written with the same pieces as any
// other layout (screens.ts), so everything stays editable afterwards. Pure data, no DOM, so it is tested.
import type { Settings } from "./settings";
import { defaultScreens, screen, skipper, type Screen } from "./screens";

export interface Pack {
  id: string;
  name: string;
  /** One line, plain words: what is in it, the first thing first. */
  blurb: string;
  /** The dot on its card. Colours and theme are chosen under Appearance and stay as they are. */
  accent: string;
  screens: Screen[];
}

const clipboard = () => screen("clipboard", "Clipboard", "clipboard", "clipboard:f");
const shelf = () => screen("shelf", "Shelf", "shelf", "shelf:f");
const timer = () => screen("timer", "Timer", "timer", "timer:f");

// The first row of a screen is its compact view, so what the pack is for stands there. In the wide view a medium and a
// small widget fill a row: the lists below come in such pairs.
export const PACKS: Pack[] = [
  { id: "everyday", name: "Everyday", blurb: "Music, to-dos, clipboard, files and a timer", accent: "#2F7BF2", screens: defaultScreens() },
  { id: "builder", name: "Coding", blurb: "Your coding agents, what is left of their plans, and small developer tools", accent: "#30D158", screens: [
    screen("agents", "Agents", "agents", "agents:f"),
    screen("home", "Usage", "chart", "now:f claude:m system:s codex:m time:s today:m timer:s"),
    skipper(), clipboard(),
    screen("tools", "Dev tools", "tools", "transform:s generate:s colour:s thismac:m awake:s cleanup:m audio:s"),
    screen("music", "Music", "music", "player:m lyrics:s tasks:m notes:s"),
  ] },
  { id: "scholar", name: "Study", blurb: "What to do today, a timer, your calendar and notes", accent: "#FF9F0A", screens: [
    screen("home", "Today", "tasks", "tasks:m timer:s calendar:m time:s player:m alarm:s"),
    skipper(), timer(),
    screen("notes", "Notes", "notes", "notes:l memo:s awake:s"),
    clipboard(), shelf(),
  ] },
  { id: "studio", name: "Create", blurb: "Files and copied pictures up front, then the camera, colours and recording", accent: "#BF5AF2", screens: [
    shelf(), skipper(), clipboard(),
    screen("tools", "Record", "camera", "camera:l prompter:s audio:s memo:s awake:s readycheck:s"),
    screen("home", "Desk", "home", "player:m colour:s tasks:m time:s"),
    timer(),
  ] },
  { id: "listener", name: "Music", blurb: "The player and lyrics, with a tuner and a metronome to play along", accent: "#FF375F", screens: [
    screen("home", "Listen", "music", "player:f lyrics:l audio:s time:s"),
    skipper(),
    screen("tools", "Practice", "metronome", "metronome:m memo:s tuner:m timer:s"),
    clipboard(), timer(),
  ] },
];

export const packById = (id: string) => PACKS.find((p) => p.id === id);
/** What choosing a pack changes in the settings: nothing but its name. It is about what is where, not about how it looks. */
export const packPatch = (p: Pack): Partial<Settings> => ({ pack: p.id });
export const packScreens = (p: Pack): Screen[] => p.screens.map((s) => ({ ...s, items: s.items.map((i) => ({ ...i })) }));
