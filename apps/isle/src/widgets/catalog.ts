// Every widget Isle has, as plain data: name, group, glyph and the sizes it can take. No DOM, so the layout model, the
// packs and the tests can use it. The code that draws a widget registers itself under the same id (registry.ts).
import type { GlyphName } from "../shell/glyphs";

/** s: one column. m: two columns. l: two columns, two rows. f: the full width of the screen, as tall as it needs. */
export type Size = "s" | "m" | "l" | "f";
export const SIZE_NAME: Record<Size, string> = { s: "Small", m: "Medium", l: "Large", f: "Full" };
export type Group = "music" | "time" | "capture" | "agents" | "system" | "tools";
/** The kinds of widget, each with the picture and colour it has everywhere in the customise window. */
export const GROUPS: { id: Group; name: string; glyph: GlyphName; tint: string; about: string }[] = [
  { id: "music", name: "Music", glyph: "music", tint: "#FA2D48", about: "What is playing, and for making it" },
  { id: "time", name: "Time", glyph: "clock", tint: "#FF9F0A", about: "Clocks, timers and the weather" },
  { id: "capture", name: "Capture", glyph: "clipboard", tint: "#0A84FF", about: "Copies, files, notes and tasks" },
  { id: "agents", name: "Agents", glyph: "agents", tint: "#AF52DE", about: "Your coding agents" },
  { id: "system", name: "System", glyph: "cpu", tint: "#8E8E93", about: "This computer" },
  { id: "tools", name: "Tools", glyph: "tools", tint: "#34C759", about: "Small helpers" },
];

export interface CatalogEntry {
  id: string; name: string; group: Group; glyph: GlyphName;
  /** One plain line for the gallery. */
  about: string;
  sizes: Size[];
  /** The size it is added at. */
  size: Size;
  /** Colour of its icon tile. */
  tint: string;
  /** Draws straight on the island, without a card behind it. */
  bare?: boolean;
  /** Takes no room while it has nothing to say (it marks itself with data-empty). */
  auto?: boolean;
  /** At full size it is a whole page: its own height, and a wider arrangement when the island is extended. */
  page?: boolean;
  /** Width the screen should have in the normal view when this is on it at full size. */
  width?: number;
  /** Extra words for search. */
  words?: string[];
}

const e = (id: string, name: string, group: Group, glyph: GlyphName, tint: string, sizes: string, size: Size, about: string, more: Partial<CatalogEntry> = {}): CatalogEntry =>
  ({ id, name, group, glyph, tint, sizes: [...sizes] as Size[], size, about, ...more });

export const CATALOG: CatalogEntry[] = [
  e("player", "Now playing", "music", "music", "#FA2D48", "smf", "m", "Play, skip and scrub", { bare: true, words: ["music", "player", "spotify"] }),
  e("lyrics", "Lyrics", "music", "lyrics", "#FA2D48", "sml", "l", "The line being sung", { words: ["music", "words"] }),
  e("audio", "Audio", "music", "volume", "#0A84FF", "sm", "s", "Output volume", { words: ["volume", "sound", "mute"] }),
  e("metronome", "Metronome", "music", "metronome", "#5E5CE6", "sm", "s", "30 to 300, with tap tempo"),
  e("tuner", "Tuner", "music", "tuner", "#30B0C7", "sm", "s", "The note you play"),

  e("timer", "Timer", "time", "timer", "#FF9F0A", "smf", "s", "Countdown, stopwatch and alarm", { page: true, words: ["countdown", "pomodoro"] }),
  e("stopwatch", "Stopwatch", "time", "stopwatch", "#FF9F0A", "s", "s", "Counts up"),
  e("alarm", "Alarm", "time", "alarm", "#FF9F0A", "s", "s", "Rings once a day"),
  e("time", "Time", "time", "clock", "#1C1C1E", "sm", "s", "The time and date", { words: ["date", "clock"] }),
  e("weather", "Weather", "time", "sun", "#2F7FCB", "smlf", "l", "A living picture of today's weather", { words: ["forecast", "rain", "sun", "temperature", "lighthouse"] }),
  e("calendar", "Calendar", "time", "calendar", "#FF3B30", "sml", "m", "What is next today", { words: ["events", "meeting", "agenda", "schedule", "join"] }),
  e("day", "Your day", "time", "sun", "#FF9F0A", "ml", "m", "Events, reminders and to-dos, by time", { words: ["today", "brief", "agenda", "reminders", "plan"] }),
  e("clock", "Clock", "time", "clock", "#1C1C1E", "s", "s", "Analog, with a second hand"),
  e("focus", "Focus", "time", "focus", "#5E5CE6", "s", "s", "What is counting now"),

  e("clipboard", "Clipboard", "capture", "clipboard", "#0A84FF", "smlf", "m", "Everything you copied", { page: true, width: 500, words: ["copy", "paste", "history"] }),
  e("shelf", "Shelf", "capture", "shelf", "#30B0C7", "smlf", "m", "Keep files at hand, convert them, drag them out", { page: true, width: 460, words: ["files", "drop", "convert"] }),
  e("shot", "Beautify", "capture", "wand", "#FF375F", "sf", "s", "Backgrounds, corners and arrows for a screenshot", { page: true, width: 600, words: ["screenshot", "picture", "image", "background", "frame", "arrow", "annotate", "blur", "shot"] }),
  e("share", "Share", "capture", "share", "#34C759", "smlf", "m", "Scan, and files cross to or from your phone", { page: true, width: 560, words: ["qr", "send", "phone", "transfer", "files", "receive", "airdrop", "code", "pair", "upload"] }),
  e("tasks", "Tasks", "capture", "tasks", "#FF9500", "sml", "s", "A short list", { words: ["todo", "reminders"] }),
  e("notes", "Notepad", "capture", "notes", "#FFCC00", "sml", "s", "Plain text, always here", { words: ["notes", "text"] }),
  e("memo", "Voice memo", "capture", "mic", "#FF3B30", "slf", "s", "Record, replay, delete", { words: ["record", "audio"] }),
  e("camera", "Camera", "capture", "camera", "#8E8E93", "sml", "s", "Mirror and snapshot", { words: ["mirror", "photo"] }),

  e("skipper", "Skipper", "tools", "mic", "#FF453A", "smlf", "f", "Type or say what you want done", { words: ["voice", "ask", "assistant", "talk", "ai", "chat"] }),
  e("agents", "Agents", "agents", "agents", "#AF52DE", "smlf", "m", "Who is running, who needs you", { page: true, words: ["claude", "codex", "approve"] }),
  e("claude", "Claude Code", "agents", "agents", "#D97757", "sml", "m", "How much of your Claude plan is left", { words: ["usage", "limit", "tokens", "plan", "anthropic", "cost"] }),
  e("codex", "Codex", "agents", "agents", "#10A37F", "sml", "m", "How much of your Codex plan is left", { words: ["usage", "limit", "tokens", "plan", "openai", "chatgpt"] }),
  e("tokens", "AI tokens", "agents", "chart", "#5E5CE6", "sml", "m", "What your coding agents use, day by day", { words: ["usage", "tokens", "claude", "codex", "gemini", "opencode", "streak", "cost", "burn"] }),
  e("now", "Needs you", "agents", "alert", "#FF9F0A", "f", "f", "Agents waiting or just finished", { bare: true, auto: true, words: ["agents", "waiting"] }),
  e("today", "Agents today", "agents", "chart", "#AF52DE", "mf", "m", "Sessions today, in numbers", { words: ["usage", "tokens"] }),

  e("thismac", "This Mac", "system", "computer", "#8E8E93", "mf", "m", "Disk, battery, CPU and memory", { words: ["system", "disk", "battery"] }),
  e("cleanup", "Clean up", "system", "bolt", "#34C759", "sml", "m", "Free space in one press", { words: ["storage", "disk", "space", "cache", "clean", "memory", "trash"] }),
  e("system", "System", "system", "cpu", "#8E8E93", "sm", "s", "CPU, memory and network"),
  e("awake", "Keep awake", "system", "awake", "#A2845E", "sm", "s", "Stops the computer sleeping", { words: ["sleep", "caffeine"] }),
  e("notifications", "Notifications", "system", "bell", "#FF3B30", "sml", "s", "What asked for your attention"),

  e("rules", "Rules", "tools", "bolt", "#FF9F0A", "ml", "m", "When this happens, do that", { words: ["automation", "when", "every day", "battery", "trigger"] }),
  e("subs", "Subscriptions", "tools", "card", "#14A3A8", "smlf", "m", "What renews, and what it costs", { page: true, width: 460, words: ["subscription", "renewal", "renew", "bills", "money", "monthly", "yearly", "payments", "netflix", "spotify", "cost"] }),
  e("generate", "Generate", "tools", "generate", "#34C759", "slf", "s", "UUID, password, time, filler", { words: ["password", "uuid", "lorem"] }),
  e("transform", "Transform", "tools", "transform", "#5856D6", "slf", "s", "Clean up what you copied", { words: ["json", "base64", "jwt"] }),
  e("colour", "Colour", "tools", "colour", "#FF2D55", "slf", "s", "Pick, copy, check contrast", { words: ["color", "picker", "hex"] }),
  e("prompter", "Prompter", "tools", "prompter", "#007AFF", "slf", "s", "Your script under the camera", { words: ["teleprompter", "script"] }),
  e("readycheck", "Ready check", "tools", "ready", "#34C759", "s", "s", "Camera, mic, light and space", { words: ["call", "webcam"] }),
];

const by = new Map(CATALOG.map((c) => [c.id, c]));
export const entry = (id: string) => by.get(id);
/** The size to use: the one asked for when the widget has it, else its own default. */
export const fitSize = (id: string, size: unknown): Size => { const c = by.get(id); return !c ? "s" : c.sizes.includes(size as Size) ? (size as Size) : c.size; };
