// Packs: a full set of screens, a theme and an accent for the kind of day you have. Written with the same pieces as any
// other layout (screens.ts), so everything stays editable afterwards. Pure data, no DOM, so it is tested.
import { presetPatch, type Settings, type ThemeId } from "./settings";
import { defaultScreens, screen, type Screen } from "./screens";

export interface Pack {
  id: string;
  name: string;
  /** One line, plain words: who it is for and what comes first. */
  blurb: string;
  theme: ThemeId;
  accent: string;
  screens: Screen[];
}

const clipboard = () => screen("clipboard", "Clipboard", "clipboard", "clipboard:f");
const timer = () => screen("timer", "Timer", "timer", "timer:f");

export const PACKS: Pack[] = [
  { id: "everyday", name: "Everyday", blurb: "A bit of everything. Music, clipboard, shelf, timer.", theme: "midnight", accent: "#2F7BF2", screens: defaultScreens() },
  { id: "builder", name: "Builder", blurb: "Coding agents and the clipboard come first. Allow or deny without leaving your editor.", theme: "graphite", accent: "#30D158", screens: [
    screen("agents", "Agents", "agents", "agents:f"),
    screen("home", "Desk", "home", "now:f player:m timer:s tasks:m system:s notes:s today:m"),
    clipboard(), timer(),
    screen("tools", "Dev tools", "tools", "transform:s generate:s colour:s thismac:m awake:s"),
  ] },
  { id: "scholar", name: "Scholar", blurb: "Timer, tasks and a notepad. Quiet, for long stretches of work.", theme: "dusk", accent: "#FF9F0A", screens: [
    screen("timer", "Study", "timer", "timer:m awake:s tasks:m time:s"),
    screen("home", "Notes", "notes", "notes:l alarm:s stopwatch:s player:m audio:s"),
    clipboard(),
    screen("tools", "Present", "prompter", "prompter:s readycheck:s memo:s"),
  ] },
  { id: "studio", name: "Studio", blurb: "Shelf and clipboard up front for moving images and files around. Glass look.", theme: "smoke", accent: "#BF5AF2", screens: [
    screen("shelf", "Shelf", "shelf", "shelf:f"),
    clipboard(),
    screen("home", "Studio", "home", "player:m colour:s tasks:m time:s"),
    screen("tools", "Record", "camera", "camera:l audio:s awake:s prompter:s readycheck:s memo:s"),
    timer(),
  ] },
  { id: "listener", name: "Listener", blurb: "The player, lyrics and a clock. Nothing else in the way.", theme: "soft", accent: "#FF375F", screens: [
    screen("home", "Listen", "music", "player:f lyrics:l audio:s time:s", { peek: true }),
    timer(),
    screen("tools", "Practice", "metronome", "metronome:m audio:s tuner:m memo:s"),
  ] },
];

export const packById = (id: string) => PACKS.find((p) => p.id === id);
/** What choosing a pack changes. Look fields come from the theme first, then the accent on top. */
export const packPatch = (p: Pack): Partial<Settings> => ({ ...presetPatch(p.theme), accent: p.accent, pack: p.id });
export const packScreens = (p: Pack): Screen[] => p.screens.map((s) => ({ ...s, items: s.items.map((i) => ({ ...i })) }));
