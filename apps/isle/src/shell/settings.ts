// Every option the user can change (docs/isle/customization.md). Phase 1 holds the shell subset; groups are added as
// features land. Unknown keys in a stored file are kept, never dropped.

export type OpenOn = "hover" | "click" | "hover+click" | "hotkey";
export type OpenStyle = "grow" | "drop" | "fade" | "none";
export type IdleState = "hidden" | "sliver" | "activity";
export type Shape = "auto" | "notch" | "pill" | "flush";
export type Intro = "first-run" | "always" | "never";
export type MusicActivity = "keep" | "brief" | "off";
export type HomeSlot = string; // "none" or a widget id (system, clock, agents, focus, tasks, notes)
export type LyricsMode = "off" | "ask" | "on";
export type Feel = "snappy" | "balanced" | "soft";
export type ThemeId = "midnight" | "graphite" | "dusk" | "moss" | "smoke" | "soft" | "terminal" | "pixel";
export type Surface = "solid" | "glass";
export type Density = "compact" | "regular" | "comfortable";
export type Face = "system" | "mono" | "pixel";
/** The look-and-feel fields a theme sets in one go (Belay's Theme.swift presets, same names and numbers). */
export interface Look { bgColor: string; ink: string; accent: string; live: string; surface: Surface; glassTint: number; shadow: number; roundness: number; widthPct: number; density: Density; speed: number; blur: number; bounce: number; scale: number; statusUpper: boolean; face: Face }
const MID: Look = { bgColor: "#000000", ink: "#F5F5F3", accent: "#2F7BF2", live: "#5BD08A", surface: "solid", glassTint: 0.55, shadow: 0.5, roundness: 1, widthPct: 100, density: "regular", speed: 1, blur: 6, bounce: 0.12, scale: 1, statusUpper: true, face: "system" };
export const PRESETS: Record<ThemeId, Look> = {
  midnight: MID,
  graphite: { ...MID, bgColor: "#121315", ink: "#ECEDEF", accent: "#5B7BA8", live: "#6FCF97", shadow: 0.4 },
  dusk: { ...MID, bgColor: "#17120F", ink: "#F3EDE6", accent: "#C2703A", live: "#E3B25B", roundness: 1.1 },
  moss: { ...MID, bgColor: "#0E1411", ink: "#E8EEE9", accent: "#4F8F6C", live: "#86D6A3" },
  smoke: { ...MID, surface: "glass", glassTint: 0.45, blur: 8, roundness: 1.2 },
  soft: { ...MID, scale: 1.05, statusUpper: false, roundness: 1.5, density: "comfortable", widthPct: 109, blur: 10, bounce: 0.18, speed: 0.85 },
  terminal: { ...MID, face: "mono", live: "#7CE38B", accent: "#2E9E4B", roundness: 0.6, density: "compact", blur: 0, bounce: 0, speed: 1.3 },
  pixel: { ...MID, bgColor: "#0B1020", ink: "#FFFFFF", accent: "#4CC9F0", live: "#7BFF6B", roundness: 0, face: "pixel", blur: 0, bounce: 0, shadow: 0.7, statusUpper: false },
};
export const THEMES: { id: ThemeId; name: string }[] = (Object.keys(PRESETS) as ThemeId[]).map((id) => ({ id, name: id[0]!.toUpperCase() + id.slice(1) }));

export interface Settings {
  version: 1;
  openOn: OpenOn;
  hoverInMs: number;
  hoverOutMs: number;
  openStyle: OpenStyle;
  idleState: IdleState;
  shape: Shape;
  feel: Feel;
  intro: Intro;
  haptics: boolean;
  musicActivity: MusicActivity;
  musicBars: boolean;
  homeSlot: HomeSlot;
  lyrics: LyricsMode;
  agentScan: boolean;
  agentsPill: boolean;
  scale: number;
  widthPct: number;
  theme: ThemeId;
  shadow: number; // 0..1
  speed: number;
  bgColor: string;
  ink: string;
  live: string;
  surface: Surface;
  glassTint: number;
  density: Density;
  blur: number;
  bounce: number;
  statusUpper: boolean;
  face: Face;
  timerPill: boolean;
  roundness: number; // 0..1.6, 1 = Belay
  accent: string;
  reduceMotion: "system" | "on" | "off";
  pinned: boolean;
  hour12: boolean;
  pages: string[];
  /** Pages the user has already been offered, so a page added later appears once and can then be removed. */
  pagesSeen: string[];
  clipboardMax: number;
  clipboardKeepHours: number;
}

export const DEFAULTS: Settings = {
  version: 1,
  openOn: "hover+click",
  hoverInMs: 120,
  hoverOutMs: 350,
  openStyle: "grow",
  idleState: "sliver",
  shape: "auto",
  feel: "balanced",
  intro: "first-run",
  haptics: true,
  musicActivity: "brief",
  musicBars: true,
  homeSlot: "system",
  lyrics: "ask",
  agentScan: true,
  agentsPill: true,
  theme: "midnight",
  ...MID,
  timerPill: true,
  reduceMotion: "system",
  pinned: false,
  hour12: true,
  pages: ["home", "clipboard", "shelf", "drop", "timer", "agents", "tools", "widgets"],
  pagesSeen: ["drop", "tools"],
  clipboardMax: 50,
  clipboardKeepHours: 168,
};

export function normalize(raw: unknown): Settings {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = { ...o, ...DEFAULTS };
  for (const key of Object.keys(DEFAULTS) as (keyof Settings)[]) {
    const d = DEFAULTS[key];
    const v = o[key];
    if (typeof v === typeof d && v !== null && !(Array.isArray(d) !== Array.isArray(v))) out[key] = v;
  }
  const n = out as unknown as Settings;
  n.version = 1;
  n.hoverInMs = clamp(n.hoverInMs, 0, 1000);
  n.hoverOutMs = clamp(n.hoverOutMs, 0, 2000);
  n.scale = clamp(n.scale, 0.8, 1.3);
  n.widthPct = clamp(n.widthPct, 80, 140);
  n.shadow = clamp(n.shadow, 0, 1);
  n.speed = clamp(n.speed, 0.6, 1.6);
  if (!THEMES.some((t) => t.id === n.theme)) n.theme = "midnight";
  n.roundness = clamp(n.roundness, 0, 1.6);
  n.glassTint = clamp(n.glassTint, 0, 0.9);
  n.blur = clamp(n.blur, 0, 16);
  n.bounce = clamp(n.bounce, 0, 0.3);
  if (!["solid", "glass"].includes(n.surface)) n.surface = "solid";
  if (!["compact", "regular", "comfortable"].includes(n.density)) n.density = "regular";
  if (!["system", "mono", "pixel"].includes(n.face)) n.face = "system";
  n.clipboardMax = clamp(n.clipboardMax, 10, 500);
  n.clipboardKeepHours = clamp(n.clipboardKeepHours, 0, 24 * 90);
  // Pages added in later versions appear for users who saved an older list.
  for (const id of DEFAULTS.pages) if (!n.pages.includes(id) && !(o.pages as string[] | undefined)?.length) n.pages.push(id);
  if (!n.pages.length) n.pages = [...DEFAULTS.pages];
  if (!(o.pagesSeen as string[] | undefined)?.includes?.("drop") && !n.pages.includes("drop")) n.pages.splice(n.pages.includes("shelf") ? n.pages.indexOf("shelf") + 1 : n.pages.length, 0, "drop");
  if (!(o.pagesSeen as string[] | undefined)?.includes?.("tools") && !n.pages.includes("tools")) n.pages.splice(n.pages.includes("agents") ? n.pages.indexOf("agents") + 1 : n.pages.length, 0, "tools");
  n.pagesSeen = ["drop", "tools"];
  return n;
}

function clamp(v: number, lo: number, hi: number) { return Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo)); }

export const FEEL = {
  snappy: { open: { response: 0.32, damping: 0.8 }, close: { response: 0.26, damping: 0.9 }, content: { response: 0.24, damping: 0.88 } },
  balanced: { open: { response: 0.42, damping: 0.82 }, close: { response: 0.32, damping: 0.9 }, content: { response: 0.3, damping: 0.88 } },
  soft: { open: { response: 0.56, damping: 0.86 }, close: { response: 0.42, damping: 0.94 }, content: { response: 0.4, damping: 0.92 } },
} as const;

export const SETTINGS_KEY = "isle.settings.5";
const KEY = SETTINGS_KEY;
export function loadSettings(): Settings {
  try { return normalize(JSON.parse(localStorage.getItem(KEY) ?? "null")); } catch { return { ...DEFAULTS }; }
}
export function saveSettings(s: Settings) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } }

/** Pick a theme: copies its whole look into the settings (everything stays editable afterwards). */
export function presetPatch(id: ThemeId): Partial<Settings> { return { theme: id, ...PRESETS[id] }; }
