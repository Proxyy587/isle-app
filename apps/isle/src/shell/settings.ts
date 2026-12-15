// Every option the user can change (docs/isle/customization.md). Phase 1 holds the shell subset; groups are added as
// features land. Unknown keys in a stored file are kept, never dropped.

export type OpenOn = "hover" | "click" | "hover+click" | "hotkey";
export type OpenStyle = "grow" | "drop" | "fade" | "none";
export type IdleState = "hidden" | "sliver" | "activity";
export type Shape = "auto" | "notch" | "pill" | "flush";
export type Intro = "first-run" | "always" | "never";
export type MusicActivity = "keep" | "brief" | "off";
export type HomeSlot = "system" | "clock" | "agents" | "none";
export type Feel = "snappy" | "balanced" | "soft";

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
  agentScan: boolean;
  agentsPill: boolean;
  scale: number;
  roundness: number; // 0..1
  accent: string;
  reduceMotion: "system" | "on" | "off";
  pinned: boolean;
  hour12: boolean;
  pages: string[];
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
  musicActivity: "keep",
  musicBars: true,
  homeSlot: "system",
  agentScan: true,
  agentsPill: true,
  scale: 1,
  roundness: 0.6,
  accent: "#0A84FF",
  reduceMotion: "system",
  pinned: false,
  hour12: true,
  pages: ["home", "clipboard", "shelf", "timer", "agents", "widgets"],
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
  n.roundness = clamp(n.roundness, 0, 1);
  n.clipboardMax = clamp(n.clipboardMax, 10, 500);
  n.clipboardKeepHours = clamp(n.clipboardKeepHours, 0, 24 * 90);
  // Pages added in later versions appear for users who saved an older list.
  for (const id of DEFAULTS.pages) if (!n.pages.includes(id) && !(o.pages as string[] | undefined)?.length) n.pages.push(id);
  if (!n.pages.length) n.pages = [...DEFAULTS.pages];
  return n;
}

function clamp(v: number, lo: number, hi: number) { return Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo)); }

export const FEEL = {
  snappy: { open: { response: 0.32, damping: 0.8 }, close: { response: 0.26, damping: 0.9 }, content: { response: 0.24, damping: 0.88 } },
  balanced: { open: { response: 0.42, damping: 0.82 }, close: { response: 0.32, damping: 0.9 }, content: { response: 0.3, damping: 0.88 } },
  soft: { open: { response: 0.56, damping: 0.86 }, close: { response: 0.42, damping: 0.94 }, content: { response: 0.4, damping: 0.92 } },
} as const;

const KEY = "isle.settings.3";
export function loadSettings(): Settings {
  try { return normalize(JSON.parse(localStorage.getItem(KEY) ?? "null")); } catch { return { ...DEFAULTS }; }
}
export function saveSettings(s: Settings) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } }
