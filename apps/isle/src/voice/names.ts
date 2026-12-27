// From spoken names to the things in Isle: widgets, screens, settings, colours. Pure, so the instant router and the tools
// agree on what "the music player" is.
import { CATALOG, entry, type CatalogEntry, type Size } from "../widgets/catalog";
import type { Screen } from "../shell/screens";

export const norm = (s: string) => s.toLowerCase().replace(/[\u2018\u2019']/g, "").replace(/[^a-z0-9#+. ]+/g, " ").replace(/\s+/g, " ").trim();
const bare = (s: string) => norm(s).replace(/^(?:the|my|a|an|some)\s+/, "").replace(/\s+(?:widget|card|tile|block)s?$/, "");

/** Names people use that are not in the catalog. */
const ALSO: Record<string, string> = {
  "music player": "player", music: "player", player: "player", song: "player", "now playing": "player", volume: "audio", sound: "audio", "to do": "tasks", "to do list": "tasks", "todo list": "tasks", todo: "tasks", todos: "tasks", "task list": "tasks", task: "tasks",
  "note pad": "notes", note: "notes", "voice memos": "memo", recorder: "memo", "voice recorder": "memo", "stop watch": "stopwatch", countdown: "timer", pomodoro: "timer", mirror: "camera", webcam: "camera", color: "colour", "color picker": "colour", "colour picker": "colour",
  battery: "thismac", disk: "cleanup", storage: "cleanup", "clean up": "cleanup", "disk space": "cleanup", cleaner: "cleanup", "this computer": "thismac", "this mac": "thismac", cpu: "system", memory: "system", "system stats": "system", stats: "system", "keep awake": "awake", caffeine: "awake", teleprompter: "prompter", script: "prompter", "clipboard history": "clipboard",
  "agent list": "agents", "coding agents": "agents", date: "time", "analog clock": "clock", lyric: "lyrics", "password generator": "generate", passwords: "generate", "needs you": "now", "alarm clock": "alarm", files: "shelf", "file sharing": "share", "share files": "share", "send files": "share", "qr code": "share", airdrop: "share", "phone link": "share", notification: "notifications", alerts: "notifications",
};

export function findWidget(name: string): CatalogEntry | null {
  const n = bare(name); if (!n) return null;
  const direct = entry(n) ?? entry(ALSO[n] ?? ""); if (direct) return direct;
  const s = n.replace(/s$/, "");
  return CATALOG.find((c) => { const x = norm(c.name); return x === n || x === s || c.id === s; }) ?? null;
}

/** "this", "here" and nothing at all mean the screen in front. */
export function findScreenNamed(list: Screen[], name: string | undefined, current: string): Screen | null {
  const n = norm(name ?? "").replace(/^(?:the|my|a)\s+/, "").replace(/\s+(?:screen|page|tab)$/, "");
  if (!n || /^(?:this|here|current|it|this one|(?:this |current )?(?:screen|page|tab))$/.test(n)) return list.find((s) => s.id === current) ?? list.find((s) => !s.hidden) ?? null;
  const nth = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth"].indexOf(n), vis = list.filter((s) => !s.hidden);
  if (nth >= 0) return vis[nth] ?? null; if (n === "last") return vis[vis.length - 1] ?? null;
  return list.find((s) => s.id === n || norm(s.name) === n) ?? list.find((s) => norm(s.name).replace(/s$/, "") === n.replace(/s$/, "")) ?? null;
}

export const SIZE_WORDS: Record<string, Size> = { s: "s", small: "s", little: "s", tiny: "s", m: "m", medium: "m", normal: "m", wide: "m", l: "l", large: "l", big: "l", tall: "l", f: "f", full: "f", "full width": "f", "full size": "f", huge: "f" };
/** One step up or down among the sizes a widget has. */
export function stepSize(id: string, now: Size, up: boolean): Size | null { const z = entry(id)?.sizes ?? [], i = z.indexOf(now) + (up ? 1 : -1); return z[i] ?? null; }

export const COLOURS: Record<string, string> = {
  red: "#FF453A", orange: "#FF9F0A", yellow: "#FFD60A", green: "#30D158", mint: "#63E6E2", teal: "#40C8E0", cyan: "#64D2FF", blue: "#0A84FF", indigo: "#5E5CE6", purple: "#BF5AF2", violet: "#BF5AF2", pink: "#FF375F", magenta: "#FF2D9B", brown: "#AC8E68", grey: "#8E8E93", gray: "#8E8E93", white: "#F5F5F7", gold: "#E3B25B", lime: "#A6E22E",
};
export const colour = (v: string): string | null => { const n = v.trim(), h = n.match(/^#?([0-9a-f]{6})$/i); return h ? `#${h[1]!.toUpperCase()}` : COLOURS[norm(n)] ?? null; };

export const SITES: Record<string, { url: string; search?: string }> = {
  google: { url: "https://www.google.com", search: "https://www.google.com/search?q=" }, youtube: { url: "https://www.youtube.com", search: "https://www.youtube.com/results?search_query=" },
  gmail: { url: "https://mail.google.com", search: "https://mail.google.com/mail/u/0/#search/" }, github: { url: "https://github.com", search: "https://github.com/search?q=" }, reddit: { url: "https://www.reddit.com", search: "https://www.reddit.com/search/?q=" },
  twitter: { url: "https://x.com", search: "https://x.com/search?q=" }, x: { url: "https://x.com", search: "https://x.com/search?q=" }, amazon: { url: "https://www.amazon.com", search: "https://www.amazon.com/s?k=" }, wikipedia: { url: "https://www.wikipedia.org", search: "https://en.wikipedia.org/w/index.php?search=" },
  maps: { url: "https://www.google.com/maps", search: "https://www.google.com/maps/search/" }, "google maps": { url: "https://www.google.com/maps", search: "https://www.google.com/maps/search/" }, "stack overflow": { url: "https://stackoverflow.com", search: "https://stackoverflow.com/search?q=" },
  netflix: { url: "https://www.netflix.com", search: "https://www.netflix.com/search?q=" }, linkedin: { url: "https://www.linkedin.com" }, instagram: { url: "https://www.instagram.com" }, facebook: { url: "https://www.facebook.com" }, chatgpt: { url: "https://chatgpt.com" }, claude: { url: "https://claude.ai" },
  "google calendar": { url: "https://calendar.google.com" }, "google docs": { url: "https://docs.google.com" }, "google drive": { url: "https://drive.google.com" }, "google sheets": { url: "https://sheets.google.com" }, notion: { url: "https://www.notion.so" }, figma: { url: "https://www.figma.com" }, whatsapp: { url: "https://web.whatsapp.com" }, "product hunt": { url: "https://www.producthunt.com" },
};
/** An address someone said or wrote: "example dot com", "news.ycombinator.com". Null when it is not one. */
export function address(s: string): string | null {
  const t = s.trim().toLowerCase().replace(/\s+dot\s+/g, ".").replace(/\s+slash\s+/g, "/").replace(/[.!?]+$/, "");
  return /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s]*)?$/.test(t) ? (/^https?:/.test(t) ? t : `https://${t}`) : null;
}

/** The installed app a spoken name means, only when it is clear. The native side does the looser matching. */
export function findApp(apps: string[], name: string): string | null {
  const n = bare(name).replace(/\s+app$/, ""); if (n.length < 2) return null;
  const tight = (s: string) => norm(s).replace(/ /g, ""), short: Record<string, string> = { "vs code": "visual studio code", vscode: "visual studio code", code: "visual studio code", chrome: "google chrome", word: "microsoft word", excel: "microsoft excel", powerpoint: "microsoft powerpoint", teams: "microsoft teams", outlook: "microsoft outlook", brave: "brave browser", edge: "microsoft edge", zoom: "zoom.us", iterm: "iterm", facetime: "facetime" };
  const want = [n, short[n]].filter((x): x is string => !!x).map(tight);
  return apps.find((a) => want.includes(tight(a))) ?? null;
}

/** One option from Settings, as the settings page describes it. */
export interface Spec { k: string; label: string; kind: "choice" | "range" | "switch" | "color"; opts?: [string, string][]; min?: number; max?: number }
export const str = (v: unknown, max = 400) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");
export const num = (v: unknown) => { const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN; return Number.isFinite(n) ? n : null; };

// ---- settings by name
export function findSpec(specs: Spec[], name: string): Spec | null {
  const n = norm(name).replace(/^(?:the|my)\s+/, ""); if (!n) return null;
  return specs.find((s) => s.k.toLowerCase() === n.replace(/ /g, "")) ?? specs.find((s) => norm(s.label) === n) ?? null;
}
/** A checked value for an option, or null when it does not fit. */
export function settingValue(s: Spec, v: unknown, cur: unknown): unknown {
  const t = norm(str(v)), on = v === true || /^(?:on|yes|true|enable|enabled|show)$/.test(t), off = v === false || /^(?:off|no|false|disable|disabled|none|hide)$/.test(t);
  if (s.kind === "switch") return on ? true : off ? false : null;
  if (s.kind === "color") return t === "auto" ? "" : colour(str(v));
  if (s.kind === "choice") {
    const o = s.opts!, hit = o.find(([id, l]) => norm(id) === t || norm(l) === t); if (hit) return hit[0];
    if (off) return o.find(([id]) => id === "off" || id === "none" || id === "never")?.[0] ?? null;
    return on ? (o.find(([id]) => id === "on" || id === "subtle" || id === "always" || id === "keep")?.[0] ?? null) : null;
  }
  const lo = s.min!, hi = s.max!, c = typeof cur === "number" ? cur : lo, step = (hi - lo) / 6;
  if (/^(?:up|more|bigger|higher|wider|faster|stronger|increase)$/.test(t)) return Math.min(hi, c + step);
  if (/^(?:down|less|smaller|lower|narrower|slower|weaker|decrease)$/.test(t)) return Math.max(lo, c - step);
  let x = num(typeof v === "string" ? v.replace(/%|ms|pt|x$/gi, "") : v); if (x === null) return null;
  if (hi <= 2 && x > hi) x /= 100; // "80" or "80%" for something stored as 0.8
  return x < lo || x > hi ? null : x;
}

