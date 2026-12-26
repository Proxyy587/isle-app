// What was said -> what Isle does. Pure and instant: no network, no DOM. The model is only asked when this cannot tell
// (see assist.ts), and anything the model returns goes back through `validateIntent` before it can run.
import type { ThemeId } from "../shell/settings";
import { numberize, parseClock, parseDuration, words } from "./spoken";

export type Intent =
  | { t: "timer.start"; seconds?: number }
  | { t: "timer.pause" }
  | { t: "timer.reset" }
  | { t: "timer.add"; seconds: number }
  | { t: "stopwatch"; cmd: "start" | "stop" | "reset" }
  | { t: "alarm.set"; time: string }
  | { t: "alarm.off" }
  | { t: "music"; cmd: "play" | "pause" | "next" | "prev" }
  | { t: "volume.set"; level: number }
  | { t: "volume.step"; delta: number }
  | { t: "volume.mute"; muted: boolean }
  | { t: "open"; page: string }
  | { t: "island"; cmd: "open" | "close" | "expand" | "collapse" }
  | { t: "task.add"; text: string }
  | { t: "note.add"; text: string }
  | { t: "theme"; id: ThemeId }
  | { t: "ask"; what: "nowplaying" | "time" | "timer" };

export type KeyName = "enter" | "tab" | "escape";
export type VoiceMode = "commands" | "dictate";

export type Routed =
  | { kind: "empty" }
  | { kind: "command"; intent: Intent }
  /** The wake word, then something that is not a command: for the assistant, if the owner turned it on. */
  | { kind: "ask"; query: string }
  /** Dictation: type `text`, then press `keys`. `scratch` takes back the last thing typed instead. */
  | { kind: "text"; text: string; keys: KeyName[]; scratch: boolean }
  /** Commands-only mode and nothing matched. */
  | { kind: "unknown"; text: string };

export const PAGE_NAMES = ["home", "clipboard", "shelf", "timer", "agents", "tools", "settings"];
const THEME_IDS: ThemeId[] = ["midnight", "graphite", "dusk", "moss", "smoke", "soft", "terminal", "pixel", "harbour"];

const STRONG_WAKE = /^(?:(?:hey|ok|okay)\s+)?(?:isle|aisle|iles?|eyel|ile)\b[\s,.:;!?-]*/i;
/** "I'll" starts real sentences ("I'll send it"): it only counts as the wake word when a command follows. */
const WEAK_WAKE = /^(?:(?:hey|ok|okay)\s+)?(?:i'll|ill|i will)\b[\s,.:;!?-]*/i;

/** The wake word and what follows it. */
export function stripWake(text: string): { rest: string; wake: "strong" | "weak" | null } {
  const t = text.trim();
  let m = t.match(STRONG_WAKE);
  if (m) return { rest: t.slice(m[0].length), wake: "strong" };
  m = t.match(WEAK_WAKE);
  if (m) return { rest: t.slice(m[0].length), wake: "weak" };
  return { rest: t, wake: null };
}

const tidy = (s: string) => s.replace(/\s+/g, " ").replace(/^[\s,.:;!?-]+|[\s,.:;!?-]+$/g, "");

/** A command in `text` (the wake word already removed), or null. */
export function matchCommand(text: string, now = new Date()): Intent | null {
  const raw = tidy(text);
  if (!raw) return null;
  const w = words(raw), s = w.join(" "), n = numberize(w).join(" ");
  const has = (re: RegExp) => re.test(s);

  // Things to remember keep the speaker's own words and casing, so they match on the raw text.
  let m = raw.match(/^(?:please\s+)?(?:add|create|make)\s+(?:a\s+|an\s+)?(?:new\s+)?(?:task|to-?do|todo)(?:\s+(?:to|for|called|named))?[\s:,]+(.+)$/i)
    ?? raw.match(/^(?:please\s+)?remind me to\s+(.+)$/i)
    ?? raw.match(/^(?:please\s+)?add\s+(.+?)\s+to\s+(?:my\s+|the\s+)?(?:tasks?|to-?do(?:\s+list)?|todos?)$/i);
  if (m?.[1]) return { t: "task.add", text: cap(tidy(m[1])) };
  m = raw.match(/^(?:please\s+)?(?:take a note|make a note|note|jot down|write down)(?:\s+that)?[\s:,]+(.+)$/i)
    ?? raw.match(/^(?:please\s+)?add\s+(.+?)\s+to\s+(?:my\s+|the\s+)?notes?(?:pad)?$/i);
  if (m?.[1]) return { t: "note.add", text: cap(tidy(m[1])) };

  // Timer
  if (has(/\btimer\b/)) {
    if (has(/\b(?:how much|how long|time left|remaining|what'?s left)\b/)) return { t: "ask", what: "timer" };
    if (has(/\b(?:pause|stop|hold|freeze)\b/)) return { t: "timer.pause" };
    if (has(/\b(?:reset|cancel|clear|dismiss|delete|kill)\b/)) return { t: "timer.reset" };
    const d = parseDuration(raw, true);
    if (has(/\b(?:add|extend|another|more|plus)\b/) && d) return { t: "timer.add", seconds: d };
    if (d) return { t: "timer.start", seconds: d };
    if (has(/\b(?:start|resume|continue|go|begin|unpause)\b/)) return { t: "timer.start" };
    return null;
  }
  if (has(/^(?:set|start)\s+(?:a\s+|an\s+)?\d/) && parseDuration(raw) && !has(/\balarm\b/)) return { t: "timer.start", seconds: parseDuration(raw)! };
  if (has(/\bstop ?watch\b/)) {
    if (has(/\b(?:reset|clear)\b/)) return { t: "stopwatch", cmd: "reset" };
    if (has(/\b(?:stop|pause)\b/)) return { t: "stopwatch", cmd: "stop" };
    if (has(/\b(?:start|begin|go|resume)\b/)) return { t: "stopwatch", cmd: "start" };
    return null;
  }

  // Alarm
  if (has(/\balarm\b/) || has(/\bwake me(?: up)?\b/)) {
    if (has(/\b(?:off|cancel|stop|disable|delete|clear|remove)\b/) && !has(/\b(?:at|for)\s+\d/)) return { t: "alarm.off" };
    const time = parseClock(raw.replace(/^.*?\b(?:alarm|wake me(?: up)?)\b/i, ""), now) ?? parseClock(raw, now);
    return time ? { t: "alarm.set", time } : null;
  }

  // Music
  if (/^(?:please\s+)?(?:play|resume|continue)(?:\s+(?:the\s+)?(?:music|song|track|playback|it|something))?$/.test(s)) return { t: "music", cmd: "play" };
  if (/^(?:please\s+)?(?:pause|stop)(?:\s+(?:the\s+)?(?:music|song|track|playback|it|playing))?$/.test(s)) return { t: "music", cmd: "pause" };
  if (/^(?:next|skip)(?:\s+(?:this\s+|the\s+)?(?:song|track))?$/.test(s) || /^(?:play\s+)?(?:the\s+)?next (?:song|track)$/.test(s)) return { t: "music", cmd: "next" };
  if (/^(?:previous|prev|last|go back)(?:\s+(?:song|track))?$/.test(s) || /^(?:play\s+)?(?:the\s+)?(?:previous|last) (?:song|track)$/.test(s)) return { t: "music", cmd: "prev" };

  // Volume
  if (/^(?:please\s+)?(?:un ?mute|unmute)(?:\s+(?:the\s+)?(?:sound|volume|audio|it))?$/.test(s)) return { t: "volume.mute", muted: false };
  if (/^(?:please\s+)?mute(?:\s+(?:the\s+)?(?:sound|volume|audio|it|everything))?$/.test(s)) return { t: "volume.mute", muted: true };
  m = n.match(/\bvolume\b.*?\b(?:to|at)\s+(\d{1,3})\b/) ?? n.match(/\b(?:set|make)\b.*?\bvolume\b.*?\b(\d{1,3})\b/);
  if (m && has(/\bvolume\b/)) return { t: "volume.set", level: Math.min(100, Number(m[1])) };
  if (/^(?:please\s+)?(?:turn\s+(?:the\s+)?(?:volume\s+|it\s+|sound\s+)?up|volume up|louder|raise the volume|increase the volume)$/.test(s)) return { t: "volume.step", delta: 12 };
  if (/^(?:please\s+)?(?:turn\s+(?:the\s+)?(?:volume\s+|it\s+|sound\s+)?down|volume down|quieter|softer|lower the volume|decrease the volume)$/.test(s)) return { t: "volume.step", delta: -12 };

  // Island
  m = s.match(/^(?:please\s+)?(open|close|hide|collapse|expand|show)\s+(?:the\s+)?(?:isle|island|notch)$/);
  if (m) return { t: "island", cmd: m[1] === "open" || m[1] === "show" ? "open" : m[1] === "expand" ? "expand" : m[1] === "collapse" ? "collapse" : "close" };
  m = s.match(/^(?:please\s+)?(?:open|go to|show(?: me)?|switch to|take me to)\s+(?:the\s+|my\s+)?(home|clipboard|shelf|timer|agents|tools|settings)(?:\s+(?:page|tab|screen))?$/);
  if (m) return { t: "open", page: m[1]! };

  // Theme
  m = s.match(/^(?:please\s+)?(?:(?:switch|change|set|use|go)\s+(?:the\s+)?(?:theme\s+)?(?:to\s+)?(?:the\s+)?)?(midnight|graphite|dusk|moss|smoke|soft|terminal|pixel|harbour|harbor)(?:\s+theme)?$/);
  if (m && (/\btheme\b/.test(s) || /^(?:switch|change|set|use|go)/.test(s))) return { t: "theme", id: (m[1] === "harbor" ? "harbour" : m[1]) as ThemeId };

  // Questions the island can answer by itself
  if (/^(?:what'?s|what is|what song is|whats)(?:\s+(?:currently\s+)?(?:playing|this(?:\s+(?:song|track))?))$/.test(s) || /^what(?: song| track)? is (?:this|playing)$/.test(s)) return { t: "ask", what: "nowplaying" };
  if (/^(?:what'?s|what is|whats)\s+the\s+time$|^what time is it(?:\s+now)?$|^what'?s the time(?:\s+now)?$/.test(s)) return { t: "ask", what: "time" };
  return null;
}

const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

const KEY_PHRASES: [RegExp, KeyName[]][] = [
  [/(?:^|[\s,.;!?])(?:press|hit)\s+(?:the\s+)?(?:enter|return)[\s.!?]*$/i, ["enter"]],
  [/(?:^|[\s,.;!?])(?:press|hit)\s+(?:the\s+)?tab(?:\s+key)?[\s.!?]*$/i, ["tab"]],
  [/(?:^|[\s,.;!?])(?:press|hit)\s+(?:the\s+)?escape(?:\s+key)?[\s.!?]*$/i, ["escape"]],
  [/(?:^|[\s,.;!?])new\s+paragraph[\s.!?]*$/i, ["enter", "enter"]],
  [/(?:^|[\s,.;!?])new\s*line[\s.!?]*$/i, ["enter"]],
];
const SCRATCH = /^(?:scratch that|delete that|undo that|never ?mind)[\s.!?]*$/i;

/** Dictation: the words to type, and the keys spoken at the very end ("... press enter"). */
export function dictation(text: string): Extract<Routed, { kind: "text" }> {
  let t = text.trim();
  if (SCRATCH.test(t)) return { kind: "text", text: "", keys: [], scratch: true };
  let keys: KeyName[] = [];
  for (const [re, k] of KEY_PHRASES) {
    const m = t.match(re);
    if (m) { t = t.slice(0, m.index).replace(/[\s,;]+$/, ""); keys = k; break; }
  }
  return { kind: "text", text: t, keys, scratch: false };
}

export function route(text: string, mode: VoiceMode, now = new Date()): Routed {
  const clean = text.trim();
  if (!clean) return { kind: "empty" };
  const { rest, wake } = stripWake(clean);
  const intent = matchCommand(rest, now);
  if (wake === "strong") {
    if (intent) return { kind: "command", intent };
    return tidy(rest) ? { kind: "ask", query: tidy(rest) } : { kind: "empty" };
  }
  if (wake === "weak" && intent) return { kind: "command", intent };
  if (mode === "commands") {
    const whole = matchCommand(clean, now);
    return whole ? { kind: "command", intent: whole } : { kind: "unknown", text: clean };
  }
  return dictation(clean);
}

/** Accept an intent that came back from a model only if it is exactly one of ours, with sane values. */
export function validateIntent(x: unknown): Intent | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
  const str = (v: unknown) => (typeof v === "string" && v.trim() && v.length <= 300 ? v.trim() : null);
  switch (o.t) {
    case "timer.start": { if (o.seconds === undefined) return { t: "timer.start" }; const s = num(o.seconds, 1, 86400); return s === null ? null : { t: "timer.start", seconds: Math.round(s) }; }
    case "timer.pause": return { t: "timer.pause" };
    case "timer.reset": return { t: "timer.reset" };
    case "timer.add": { const s = num(o.seconds, 1, 86400); return s === null ? null : { t: "timer.add", seconds: Math.round(s) }; }
    case "stopwatch": return o.cmd === "start" || o.cmd === "stop" || o.cmd === "reset" ? { t: "stopwatch", cmd: o.cmd } : null;
    case "alarm.set": return typeof o.time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(o.time) ? { t: "alarm.set", time: o.time } : null;
    case "alarm.off": return { t: "alarm.off" };
    case "music": return o.cmd === "play" || o.cmd === "pause" || o.cmd === "next" || o.cmd === "prev" ? { t: "music", cmd: o.cmd } : null;
    case "volume.set": { const l = num(o.level, 0, 100); return l === null ? null : { t: "volume.set", level: Math.round(l) }; }
    case "volume.step": { const d = num(o.delta, -100, 100); return d === null ? null : { t: "volume.step", delta: Math.round(d) }; }
    case "volume.mute": return typeof o.muted === "boolean" ? { t: "volume.mute", muted: o.muted } : null;
    case "open": return typeof o.page === "string" && PAGE_NAMES.includes(o.page) ? { t: "open", page: o.page } : null;
    case "island": return o.cmd === "open" || o.cmd === "close" || o.cmd === "expand" || o.cmd === "collapse" ? { t: "island", cmd: o.cmd } : null;
    case "task.add": { const s = str(o.text); return s ? { t: "task.add", text: s } : null; }
    case "note.add": { const s = str(o.text); return s ? { t: "note.add", text: s } : null; }
    case "theme": return typeof o.id === "string" && (THEME_IDS as string[]).includes(o.id) ? { t: "theme", id: o.id as ThemeId } : null;
    case "ask": return o.what === "nowplaying" || o.what === "time" || o.what === "timer" ? { t: "ask", what: o.what } : null;
    default: return null;
  }
}
