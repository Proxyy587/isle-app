// Every option the user can change (docs/isle/customization.md). Phase 1 holds the shell subset; groups are added as
// features land. Unknown keys in a stored file are kept, never dropped.

import { NATURAL, PREFIX } from "../platform/natural";
export type OpenOn = "hover" | "click" | "hover+click" | "hotkey";
export type OpenStyle = "grow" | "drop" | "fade" | "none";
export type IdleState = "hidden" | "sliver" | "activity";
export type Shape = "auto" | "notch" | "pill" | "flush";
export type Intro = "first-run" | "always" | "never";
export type MusicActivity = "keep" | "brief" | "off";
export type PlayerStyle = "cover" | "classic";
export type HomeSlot = string; // "none" or a widget id (system, clock, agents, focus, tasks, notes)
export type LyricsMode = "off" | "ask" | "on";
export type GlowMotion = "flow" | "breathe" | "still";
/** once: one request, then it goes. follow: it listens a little longer after each answer. always: until you close it. */
export type VoiceStay = "once" | "follow" | "always";
export type Glow = "off" | "subtle" | "full";
/** The six screens Isle ships with (shell/screens.ts has what is on them). */
export const PAGE_IDS = ["home", "clipboard", "shelf", "timer", "agents", "tools"];
export type Feel = "snappy" | "balanced" | "soft";
export type ThemeId = "midnight" | "graphite" | "dusk" | "moss" | "smoke" | "soft" | "terminal" | "pixel" | "harbour";
export type Surface = "solid" | "glass";
export type Density = "compact" | "regular" | "comfortable";
export type DockLabels = "active" | "all" | "none";
/** fast: act at once, short answers. normal: think, use several steps, check the result. */
export type VoiceModeSetting = "fast" | "normal";
export type Face = "system" | "mono" | "pixel";
import { POINTERS, type PointerColour, type PointerId } from "../hand/pointers";
import { PALETTE_IDS, parseMix, type PaletteId } from "./glow";
import { DEFAULT_LAYOUT, normalizeLayout, type LayoutMode } from "./layout";
/** The look-and-feel fields a theme sets in one go (Belay's Theme.swift presets, same names and numbers). */
export interface Look { bgColor: string; ink: string; accent: string; live: string; surface: Surface; glassTint: number; shadow: number; roundness: number; widthPct: number; density: Density; speed: number; blur: number; bounce: number; scale: number; statusUpper: boolean; face: Face }
const MID: Look = { bgColor: "#000000", ink: "#F5F5F3", accent: "#2F7BF2", live: "#5BD08A", surface: "solid", glassTint: 0.55, shadow: 0.5, roundness: 1, widthPct: 100, density: "regular", speed: 1, blur: 6, bounce: 0.12, scale: 1, statusUpper: true, face: "system" };
export const PRESETS: Record<ThemeId, Look> = {
  // Its colours are only where it starts: they follow the sky (shell/harbour.ts).
  harbour: { ...MID, bgColor: "#0D2239", ink: "#FFFAEC", accent: "#93D2EE", live: "#8FE3B4", shadow: 0.55, statusUpper: false },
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
  /** The page it shows each time it is opened: a screen's id, "w:player", or "" for the last one used. */
  openAt: string;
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
  /** How the player looks: the cover as the whole card, or the plain row with a small cover. */
  playerStyle: PlayerStyle;
  /** Widgets grow into empty places beside them. */
  fillRows: boolean;
  homeSlot: HomeSlot;
  lyrics: LyricsMode;
  /** Windows: the line being sung, in the empty left part of the taskbar. Needs lyrics on (the lookup sends title and artist). */
  taskbarLyrics: boolean;
  /** Windows: list other apps' notifications in the Notifications widget. Off until the owner asks for it; never stored. */
  sysNotices: boolean;
  glow: Glow;
  /** Glow colour; empty follows the accent (live colour for agents and the mic). */
  glowColor: string;
  glowStrength: number; // 0.1..1
  glowSize: number; // 0.5..2, how wide and tall the light spreads
  /** shell/glow.ts: a named set of colours, the accent, or the person's own mix. `glowColor`, when set, wins. */
  glowPalette: PaletteId;
  /** Up to six colours, comma separated, for the palette "mix". */
  glowMix: string;
  /** flow: the colours travel round the notch. breathe: they stay and swell. still: nothing moves. */
  glowMotion: GlowMotion;
  glowSpeed: number; // 0.25..3
  glowSoft: number; // 0..1, crisp rim to wide haze
  glowPlace: "around" | "below";
  /** Brighter with the voice or the beat. */
  glowReact: boolean;
  /** Also with nothing going on, and also while the island is open. */
  glowAlways: boolean;
  glowOpen: boolean;
  glowMusic: boolean;
  glowTimer: boolean;
  glowAgents: boolean;
  glowMic: boolean;
  agentScan: boolean;
  /** Other agents may use Isle as a tool (voice/guest.ts). Each session still asks. */
  agentTools: boolean;
  agentsPill: boolean;
  /** Files from a connected phone or computer wait for a yes. */
  shareAsk: boolean;
  /** Download new versions in the background and say so in the notch. Off: Isle only tells you one exists. */
  autoUpdate: boolean;
  /** Opt-in, off by default: once a day send a random install id, the version, the system and the chip (shell/ping.ts). Nothing else. */
  shareUsage: boolean;
  /** Opt-in, off by default: add up the token numbers in the logs of the coding agents here (src-tauri/src/tokens.rs). They stay here. */
  countTokens: boolean;
  scale: number;
  widthPct: number;
  theme: ThemeId;
  /** Island: dock under the island. Command: dock above the page with search. Desk: wider sheet with a tab rail. */
  layout: LayoutMode;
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
  /** Short notices in the closed notch (shell/system.ts, shell/songpeek.ts, shell/soon.ts). */
  volumeGlance: boolean;
  brightnessGlance: boolean;
  powerGlance: boolean;
  deviceGlance: boolean;
  songGlance: boolean;
  calendarGlance: boolean;
  /** Minutes before an event that the notch says so. */
  calendarLead: number;
  /** A subscription that is about to renew (widgets/subs/store.ts). */
  subsGlance: boolean;
  /** Days before. */
  subsLead: number;
  /** A finished download, by name. Off until asked for: macOS asks before an app may see that folder. */
  downloadGlance: boolean;
  /** Once a morning, what the day holds, if it holds anything. */
  morningBrief: boolean;
  /** A soft bell with timers, alarms, reminders and rules. */
  chime: boolean;
  /** Two fingers sideways on the closed notch skip the song. */
  swipeSkip: boolean;
  /** Fine tuning on top of the measured camera housing, in points. */
  notchW: number;
  notchH: number;
  /** "pointer", "main", "builtin" or a display id. */
  display: string;
  hideFull: boolean;
  outline: "off" | "soft" | "accent";
  roundness: number; // 0..1.6, 1 = Belay
  accent: string;
  reduceMotion: "system" | "on" | "off";
  pinned: boolean;
  hour12: boolean;
  /** The screens that have a tab, in order. A copy of what shell/screenstore.ts holds, kept for older versions and the website. */
  pages: string[];
  /** Names in the dock: only the open tab, every tab, or none. */
  dockLabels: DockLabels;
  /** The symbols: Isle's own, or the ones of the system it runs on (macOS and Windows). */
  icons: "isle" | "system";
  /** Pages the user has already been offered, so a page added later appears once and can then be removed. */
  pagesSeen: string[];
  /** macOS: a new screenshot is copied to the clipboard by itself. */
  screenshotCopy: boolean;
  /** How long a new screenshot stays in the closed notch, in seconds; "0" never shows it. */
  shotStay: "0" | "2" | "5" | "10";
  /** What pressing it does. */
  shotPress: "beautify" | "clipboard" | "shelf" | "open";
  /** macOS: its own picture in the corner. The system keeps this one; Settings asks for it when it opens. */
  shotCorner: boolean;
  /** Smart paste: its shortcuts are taken. */
  paste: boolean;
  /** Who picks the copy: the person's AI model, or rules on this computer. Empty: not asked yet. */
  pasteBy: "" | "model" | "here";
  clipboardMax: number;
  clipboardKeepHours: number;
  /** The pack last chosen (shell/packs.ts); empty when none. Only a label: every setting it touched stays editable. */
  pack: string;
  /** Talk to Isle with the voice keys. The microphone opens only while a key is held or a request is being heard. */
  voice: boolean;
  voiceMode: VoiceModeSetting;
  /** Which model answers what the built-in commands cannot: a provider id (brain.rs), "none", or "" until the person has said yes to one. */
  voiceBrain: string;
  /** Model names for each mode; empty takes the provider's own fast and strong ones. */
  voiceFastModel: string;
  voiceNormalModel: string;
  /** Read answers aloud. */
  voiceSpeak: boolean;
  /** Speaking is enough to interrupt: the microphone stays open while Isle talks, asks and works. */
  voiceCut: boolean;
  /** May read the window in front when a request needs it. */
  voiceScreen: boolean;
  /** Which voice; empty takes the best one there is. */
  voiceVoice: string;
  /** Nothing out loud while another app uses the microphone, and only its name counts then. */
  voiceCalls: boolean;
  /** Ask the model at the first short silence instead of waiting for the end of the request. */
  voiceAhead: boolean;
  /** Do what is clear and harmless while the person is still speaking. */
  voiceEarly: boolean;
  /** Point and explain, never click or type. */
  voiceGuide: boolean;
  /** What it was asked to remember goes along with each request. */
  voiceRemember: boolean;
  /** Keep a list of what Isle did lately (voice/diary.ts). */
  voiceDiary: boolean;
  /** Isle's own cursor shows where it works. */
  voiceCursor: boolean;
  voicePointer: PointerId;
  voicePointerColour: PointerColour;
  /** A few words beside the pointer about what it is doing. */
  voicePointerSay: boolean;
  /** "app": it writes and clicks in the app itself, as a person would. "quick": it opens finished drafts where there is a shortcut. */
  voiceHands: "app" | "quick";
  /** It asks before every step in another app, not only before what cannot be taken back. */
  voiceAsk: boolean;
  /** "nice": what is dictated is written as one would write it (voice/write.ts). "exact": every word, only without um and uh. */
  voiceWrite: "nice" | "exact";
  /** The chosen model may go over it too, which costs tokens. */
  voicePolish: boolean;
  /** "" follows the system, else a language tag such as en-GB. */
  voiceLang: string;
  /** Names and jargon, comma separated, so they are spelled right. */
  voiceVocab: string;
  voiceStay: VoiceStay;
  /** Listens for "Hey Isle" from the moment it starts, so no key is ever needed. */
  voiceWake: boolean;
  voiceLinger: number; // 2..20 s an answer stays in view
  voiceSize: "small" | "regular" | "large";
  /** The coloured light around the notch while it listens and works. */
  glowVoice: boolean;
}

/** Default hover delay: long enough that brushing past the edge never opens it, short enough to feel instant. */
export const HOVER_MS = 220;
/** The system's own clock style, so a 24-hour PC does not start with a 12-hour island. */
const SYSTEM_HOUR12 = (() => { try { return new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12 ?? true; } catch { return true; } })();

export const DEFAULTS: Settings = {
  version: 1,
  openOn: "hover+click",
  openAt: "",
  hoverInMs: HOVER_MS,
  hoverOutMs: HOVER_MS,
  openStyle: "grow",
  idleState: "sliver",
  shape: "auto",
  feel: "balanced",
  intro: "first-run",
  haptics: true,
  musicActivity: "brief",
  musicBars: true,
  playerStyle: "cover",
  fillRows: true,
  homeSlot: "system",
  lyrics: "ask",
  taskbarLyrics: false,
  sysNotices: false,
  glow: "subtle",
  glowColor: "",
  glowStrength: 0.6,
  glowSize: 1,
  glowPalette: "spectrum",
  glowMix: "",
  glowMotion: "flow",
  glowSpeed: 1,
  glowSoft: 0.5,
  glowPlace: "around",
  glowReact: true,
  glowAlways: false,
  glowOpen: false,
  glowMusic: true,
  glowTimer: true,
  glowAgents: true,
  glowMic: true,
  agentScan: true,
  agentTools: false,
  agentsPill: true,
  shareAsk: false,
  autoUpdate: true,
  shareUsage: false,
  countTokens: false,
  theme: "midnight",
  layout: DEFAULT_LAYOUT,
  ...MID,
  timerPill: true,
  volumeGlance: true,
  brightnessGlance: true,
  powerGlance: true,
  deviceGlance: true,
  songGlance: false,
  calendarGlance: true,
  calendarLead: 10,
  subsGlance: true,
  subsLead: 1,
  downloadGlance: false,
  morningBrief: true,
  chime: true,
  swipeSkip: true,
  notchW: 0,
  notchH: 0,
  display: "pointer",
  hideFull: false,
  outline: "off",
  reduceMotion: "system",
  pinned: false,
  hour12: SYSTEM_HOUR12,
  pages: [...PAGE_IDS],
  dockLabels: "active",
  icons: "isle",
  pagesSeen: [],
  screenshotCopy: true,
  shotStay: "2",
  shotPress: "beautify",
  shotCorner: true,
  paste: true,
  pasteBy: "",
  clipboardMax: 50,
  clipboardKeepHours: 168,
  pack: "",
  voice: true,
  voiceMode: "fast",
  voiceBrain: "",
  voiceFastModel: "",
  voiceNormalModel: "",
  voiceSpeak: false,
  voiceCut: true,
  voiceVoice: "",
  voiceCalls: true,
  voiceAhead: true,
  voiceEarly: true,
  voiceGuide: false,
  voiceRemember: true,
  voiceDiary: true,
  voiceCursor: true,
  // Not the look of the system's own pointer, so nobody takes one for the other.
  voicePointer: "soft",
  voicePointerColour: "accent",
  voicePointerSay: false,
  voiceHands: "app",
  voiceAsk: false,
  voiceWrite: "nice",
  voicePolish: false,
  voiceScreen: true,
  voiceLang: "",
  voiceVocab: "",
  voiceStay: "follow",
  voiceWake: false,
  voiceLinger: 5,
  voiceSize: "small",
  glowVoice: true,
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
  if (typeof n.openAt !== "string") n.openAt = "";
  n.widthPct = clamp(n.widthPct, 80, 140);
  n.shadow = clamp(n.shadow, 0, 1);
  n.speed = clamp(n.speed, 0.6, 1.6);
  if (!THEMES.some((t) => t.id === n.theme)) n.theme = "midnight";
  n.layout = normalizeLayout(n.layout);
  n.roundness = clamp(n.roundness, 0, 1.6);
  n.glassTint = clamp(n.glassTint, 0, 0.9);
  n.blur = clamp(n.blur, 0, 16);
  n.bounce = clamp(n.bounce, 0, 0.3);
  if (!["solid", "glass"].includes(n.surface)) n.surface = "solid";
  if (!["compact", "regular", "comfortable"].includes(n.density)) n.density = "regular";
  if (!["system", "mono", "pixel"].includes(n.face)) n.face = "system";
  if (!["", "model", "here"].includes(n.pasteBy)) n.pasteBy = "";
  n.clipboardMax = clamp(n.clipboardMax, 10, 500);
  n.clipboardKeepHours = clamp(n.clipboardKeepHours, 0, 24 * 90);
  if (!["off", "subtle", "full"].includes(n.glow)) n.glow = "subtle";
  // Ids only: whether a screen exists is up to the saved screens. A page missing from an old list stays hidden on purpose.
  n.pages = [...new Set(n.pages.filter((id) => typeof id === "string" && /^[a-z0-9-]{1,32}$/.test(id) && !["drop", "widgets"].includes(id)))];
  if (!["active", "all", "none"].includes(n.dockLabels)) n.dockLabels = "active";
  if (n.icons !== "system") n.icons = "isle";
  if (!n.pages.length) n.pages = [...PAGE_IDS];
  if (!(o.pagesSeen as string[] | undefined)?.includes?.("v10") && !n.pages.includes("tools")) n.pages.push("tools");
  // v13: one hover delay for opening and closing, default none. Older saved delays are reset once.
  if (!(o.pagesSeen as string[] | undefined)?.includes?.("v13")) { n.hoverInMs = 0; n.hoverOutMs = 0; }
  // v14: the default is now a short delay (220 ms). Anyone still on the old "None" gets it once; later choices are kept.
  if (!(o.pagesSeen as string[] | undefined)?.includes?.("v14")) n.hoverInMs = HOVER_MS;
  n.hoverOutMs = n.hoverInMs;
  if (!["cover", "classic"].includes(n.playerStyle)) n.playerStyle = "cover";
  if (n.lyrics !== "on") n.taskbarLyrics = false; // the strip is a lyrics view: it cannot outlive the opt-in
  n.calendarLead = clamp(n.calendarLead, 1, 60);
  n.subsLead = Math.round(clamp(n.subsLead, 0, 14));
  n.notchW = clamp(n.notchW, -40, 60);
  n.notchH = clamp(n.notchH, -8, 16);
  if (!["off", "soft", "accent"].includes(n.outline)) n.outline = "off";
  n.glowStrength = clamp(n.glowStrength, 0.1, 1);
  n.glowSize = clamp(n.glowSize, 0.5, 2);
  if (!PALETTE_IDS.includes(n.glowPalette)) n.glowPalette = "spectrum";
  n.glowMix = parseMix(n.glowMix).join(",");
  if (!["flow", "breathe", "still"].includes(n.glowMotion)) n.glowMotion = "flow";
  n.glowSpeed = clamp(n.glowSpeed, 0.25, 3);
  n.glowSoft = clamp(n.glowSoft, 0, 1);
  if (!["around", "below"].includes(n.glowPlace)) n.glowPlace = "around";
  if (!["once", "follow", "always"].includes(n.voiceStay)) n.voiceStay = "follow";
  n.voiceLinger = clamp(n.voiceLinger, 2, 20);
  if (!["small", "regular", "large"].includes(n.voiceSize)) n.voiceSize = "small";
  if (!["app", "quick"].includes(n.voiceHands)) n.voiceHands = "app";
  if (!POINTERS.some(([id]) => id === n.voicePointer)) n.voicePointer = "soft";
  if (!["black", "white", "accent"].includes(n.voicePointerColour)) n.voicePointerColour = "accent";
  if (!NATURAL.some(([v]) => n.voiceVoice === PREFIX + v)) n.voiceVoice = "";
  if (n.glowColor && !/^#[0-9a-f]{6}$/i.test(n.glowColor)) n.glowColor = "";
  if (!["fast", "normal"].includes(n.voiceMode)) n.voiceMode = "fast";
  // v15: voice arrived, and the glow became one you can see. The old stored values were defaults nobody had chosen on a page.
  if (!(o.pagesSeen as string[] | undefined)?.includes?.("v15")) { n.voice = true; if (n.glowStrength === 0.3) n.glowStrength = DEFAULTS.glowStrength; }
  // v16: rules on this computer write dictation now. The model costs tokens, so it is only used by those who ask for it.
  if (!(o.pagesSeen as string[] | undefined)?.includes?.("v16")) n.voicePolish = false;
  if (!["nice", "exact"].includes(n.voiceWrite)) n.voiceWrite = "nice";
  if (!/^[a-z]{0,20}$/.test(n.voiceBrain)) n.voiceBrain = "";
  for (const k of ["voiceFastModel", "voiceNormalModel"] as const) if (!/^[\w./:@+-]{0,120}$/.test(n[k])) n[k] = "";
  if (!/^[A-Za-z-]{0,12}$/.test(n.voiceLang)) n.voiceLang = "";
  n.pack = n.pack.slice(0, 24);
  n.voiceVocab = n.voiceVocab.slice(0, 400);
  // v17: a new song no longer shows itself. The cover beside the camera is enough, unless somebody wants more.
  if (!(o.pagesSeen as string[] | undefined)?.includes?.("v17")) n.songGlance = false;
  n.pagesSeen = ["v10", "v13", "v14", "v15", "v16", "v17"];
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
