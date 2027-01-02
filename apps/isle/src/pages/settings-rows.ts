// What Settings has, as data: pages, the cards on them and the rows in those. The page draws it, search looks through it,
// and voice changes things by it.
import { LAYOUTS } from "../shell/layout";
import { PALETTES } from "../shell/glow";
import type { GlyphName } from "../shell/glyphs";
import type { Settings } from "../shell/settings";
import { POINTERS } from "../hand/pointers";
import { VOICE } from "../voice/flag";
import type { Spec } from "../voice/names";

interface Base { k: keyof Settings; label: string; /** The label away from its page ("Glow speed"), for search and voice. */ full?: string; hint?: string; /** Shown only while it does something. */ when?: (s: Settings) => boolean; /** Other words to find it by. */ find?: string }
export type Row = Base & (
  | { kind: "choice"; opts: [string, string][] }
  | { kind: "range"; also?: (keyof Settings)[]; min: number; max: number; step: number; fmt?: (v: number) => string }
  | { kind: "text"; ph: string }
  | { kind: "switch" | "swatch" | "color" | "palette" | "mix" | "theme" | "brain" | "access" | "packs" | "voice" | "pointer" | "talk" | "ahead" | "page" | "memory" | "routines" | "links" | "ear" });
export interface Card { title?: string; rows: Row[]; when?: (s: Settings) => boolean }
export interface Group { id: string; name: string; tint: string; icon: GlyphName; about: string; cards: Card[]; /** A gap above it in the sidebar. */ gap?: boolean; /** Stands out at the foot of the sidebar, always in view. */ foot?: boolean }

const pct = (v: number) => `${Math.round(v * 100)}%`, ms = (v: number) => (v === 0 ? "None" : `${v} ms`), times = (v: number) => `${v.toFixed(v % 1 && (v * 100) % 10 ? 2 : 1)}×`;
const lit = (s: Settings) => s.glow !== "off" || (VOICE && s.glowVoice), glowing = (s: Settings) => s.glow !== "off", talks = (s: Settings) => s.voice, works = (s: Settings) => s.voice && s.voiceScreen;

const on = (re: RegExp) => re.test(globalThis.navigator?.platform ?? ""), ON = { linux: on(/linux/i), win: on(/win/i) };
/** What matters most comes first: talking to it, then how it looks and opens, then its parts, then what is set once. */
const ALL: Group[] = [
  { id: "voice", name: "Skipper", tint: "#FF453A", icon: "mic", about: "Say or type what you want done on this computer, and it gets done", cards: [
    { rows: [{ k: "voice", label: "Talk to Skipper", kind: "talk", hint: "Ask, and it gets done", find: "microphone dictation shortcut key" }] },
    { title: "Its voice", when: talks, rows: [
      { k: "voiceSpeak", label: "Speak to me", full: "Speak answers and questions", kind: "switch", hint: "Answers and questions, out loud", find: "read answers aloud narration" },
      { k: "voiceVoice", label: "Voice", full: "Speaking voice", kind: "voice", when: (s) => s.voice && s.voiceSpeak, find: "narration speech sound female anna eve mary jane vera" },
      { k: "voiceCut", label: "Interrupt by speaking", kind: "switch", hint: "Like a call: talk over it, say yes to a question, or change what it is doing. The microphone stays on until it has finished", find: "barge in cut off stop talking microphone" },
      { k: "voiceCalls", label: "Quiet in calls", kind: "switch", hint: "Says nothing out loud while another app uses the microphone, and listens only for “Isle”", find: "meeting zoom teams facetime silent mute" },
    ] },
    { title: "Conversation", when: talks, rows: [
      { k: "voiceStay", label: "After an answer", kind: "choice", opts: [["once", "Close"], ["follow", "Listen on"], ["always", "Stay on"]], hint: "Stay on: until you say “stop listening”. After a pause it waits for “Hey Skipper”", find: "stay open keep listening" },
      { k: "voiceWake", label: "Wait for “Hey Skipper”", kind: "switch", when: (s) => s.voice && !ON.linux, hint: `Hands-free: listens for its name from the moment it starts, so no key is needed. Heard on this computer. ${ON.win ? "Say “Hey Skipper”, wait for the sign, then say what you want" : "Whatever does not begin with its name is dropped at once"}`, find: "wake word hands free always listen alexa siri start hotword" },
      { k: "voiceMode", label: "Mode", full: "Voice mode", kind: "choice", opts: [["fast", "Fast"], ["normal", "Normal"]], hint: "Fast: the quick model, with the stronger one when it is stuck" },
      { k: "voiceEarly", label: "Act while I speak", kind: "switch", hint: "Opens and searches as soon as you have said it. Whatever sends, deletes or types waits until you have finished", find: "speed fast quick latency instant reflex" },
      { k: "voiceAhead", label: "Head start", kind: "ahead", hint: "Your model starts thinking at your first short pause. If you go on, that is thrown away, which costs a few more tokens", find: "speed fast quick latency" },
    ] },
    { title: "In your apps", when: talks, rows: [
      { k: "voiceScreen", label: "Control this computer", kind: "access", hint: "See, click and type until it is done. It asks before it sends, pays or deletes. Esc or “stop” ends it", find: "accessibility permission screen recording act other apps click" },
      { k: "voiceHands", label: "Emails and posts", kind: "choice", opts: [["app", "In the app"], ["quick", "Quick draft"]], when: works, hint: "Written while you watch, or opened as a finished draft", find: "email post write compose link" },
      { k: "voiceAsk", label: "Ask before every step", kind: "switch", when: works, hint: "Otherwise only before it sends, pays or deletes", find: "approve permission careful confirm" },
      { k: "voiceGuide", label: "Only show me how", kind: "switch", when: works, hint: "It points, draws and explains. You do the clicking", find: "teach learn guide tutorial tutor" },
      { k: "voiceCursor", label: "Show its pointer", full: "Show Isle's pointer", kind: "switch", when: works, hint: "A second pointer shows where it is working. Yours stays yours", find: "cursor mouse" },
      { k: "voicePointer", label: "Shape", full: "Isle's pointer", kind: "pointer", when: (s) => works(s) && s.voiceCursor, find: "cursor mouse shape arrow dot ring cross" },
      { k: "voicePointerColour", label: "Colour", full: "Pointer colour", kind: "choice", opts: [["accent", "Accent"], ["black", "Black"], ["white", "White"]], when: (s) => works(s) && s.voiceCursor, find: "cursor color" },
      { k: "voicePointerSay", label: "Words beside it", full: "Words beside Isle's pointer", kind: "switch", when: (s) => works(s) && s.voiceCursor, find: "label cursor" },
    ] },
    { title: "Dictation", when: talks, rows: [
      { k: "voice", label: "Better hearing", kind: "ear", find: "speech recognition model parakeet transcribe accuracy accent whisper flow offline" },
      { k: "voiceWrite", label: "Write it", full: "How dictation is written", kind: "choice", opts: [["nice", "Nicely"], ["exact", "Word for word"]], hint: "Nicely: without filler words, false starts and slang, with your corrections and lists in place. Done on this computer, no tokens", find: "punctuation clean typing whisper flow tidy" },
      { k: "voicePolish", label: "Let my model go over it", full: "Dictation: let my model go over it", kind: "switch", hint: "Only where you correct yourself or list things. Sends that text to your model and uses its tokens", find: "tidy clean polish" },
      { k: "voiceVocab", label: "Names and words", kind: "text", ph: "Priya, Kubernetes, Figma", hint: "So they are spelled right", find: "spelling vocabulary dictionary" },
    ] },
    { title: "Memory", when: talks, rows: [{ k: "voiceRemember", label: "Remember what I ask it to", kind: "memory", hint: "Say “remember that…”. Kept on this computer, and sent to your model with each request", find: "notes facts preferences about me forget" }] },
    { title: "Routines", when: talks, rows: [{ k: "voiceSpeak", label: "Several things, one name", kind: "routines", hint: "Do something, say “save this as my morning setup”, and later “run my morning setup”", find: "macro shortcut automation workflow save again" }] },
    { title: "Model", when: talks, rows: [{ k: "voiceBrain", label: "Model", full: "Voice model", kind: "brain", hint: "Common requests never leave Isle. The rest go to the model you pick: your words, what is on the notch and pictures of the app it works in. Never sound", find: "claude codex openrouter ollama ai key" }] },
    { title: "Panel", when: talks, rows: [
      { k: "voiceSize", label: "Size", full: "Voice panel size", kind: "choice", opts: [["small", "Small"], ["regular", "Regular"], ["large", "Large"]] },
      { k: "voiceLinger", label: "Answers stay for", kind: "range", min: 2, max: 20, step: 1, fmt: (v) => `${v} s` },
      { k: "glowVoice", label: "Light while you talk", full: "Glow while you talk", kind: "switch", hint: "Its colours are under Glow" },
    ] },
  ] },
  { id: "usage", name: "AI usage", tint: "#30B0C7", icon: "chart", about: "What Isle did lately, and what it used of your AI models", cards: [] },
  { id: "look", name: "Appearance", tint: "#BF5AF2", icon: "palette", about: "Theme, colours and text", gap: true, cards: [
    { title: "Theme", rows: [{ k: "theme", label: "Theme", kind: "theme" }] },
    { title: "Colour", rows: [
      { k: "accent", label: "Accent", kind: "swatch", hint: "Buttons, highlights and the live dot", find: "color" },
      { k: "surface", label: "Surface", kind: "choice", opts: [["solid", "Black"], ["glass", "Glass"]], hint: "Glass blurs what is behind. Where the system cannot blur (not macOS), it stays Black", find: "transparent background" },
      { k: "glassTint", label: "Glass tint", kind: "range", min: 0, max: 0.9, step: 0.05, fmt: pct, when: (s) => s.surface === "glass" },
      { k: "shadow", label: "Shadow", kind: "range", min: 0, max: 1, step: 0.05, fmt: pct },
    ] },
    { title: "Text", rows: [
      { k: "face", label: "Font", kind: "choice", opts: [["system", "System"], ["mono", "Mono"], ["pixel", "Pixel"]] },
      { k: "statusUpper", label: "Uppercase status lines", kind: "switch" },
      { k: "hour12", label: "12-hour clock", kind: "switch", find: "time am pm" },
    ] },
  ] },
  { id: "layout", name: "Layout", tint: "#30D158", icon: "panel", about: "Shape and size of the island", cards: [
    { title: "Arrangement", rows: [
      { k: "layout", label: "Layout", kind: "choice", opts: LAYOUTS.map((l) => [l.id, l.name] as [string, string]), hint: "Island: tabs float under it. Command: tabs in the middle and search on top. Desk: tabs down the side" },
      { k: "shape", label: "Shape", kind: "choice", opts: [["auto", "Auto"], ["notch", "Notch"], ["pill", "Capsule"], ["flush", "Flush"]], hint: "Notch merges with the camera housing" },
      { k: "outline", label: "Outline", kind: "choice", opts: [["off", "Off"], ["soft", "Soft"], ["accent", "Accent"]], hint: "A thin edge, so it stands out on dark windows", find: "border edge contrast" },
      { k: "icons", label: "Icons", kind: "choice", opts: [["isle", "Isle"], ["system", ON.win ? "Windows" : "macOS"]], when: () => !ON.linux, hint: "Isle’s own, or the ones your system uses", find: "symbols glyphs icon style" },
      { k: "dockLabels", label: "Names in the dock", kind: "choice", opts: [["active", "Open tab"], ["all", "All"], ["none", "None"]], find: "tabs labels" },
    ] },
    { title: "Widgets", rows: [
      { k: "fillRows", label: "Fill empty space", kind: "switch", hint: "Widgets grow into a gap beside them, so every row is full", find: "auto adjust fit stretch gaps layout" },
    ] },
    { title: "Size", rows: [
      { k: "widthPct", label: "Width", kind: "range", min: 80, max: 140, step: 5, fmt: (v) => `${Math.round((v / 100) * 440)} pt` },
      { k: "scale", label: "Size", full: "Island size", kind: "range", min: 0.8, max: 1.3, step: 0.05, fmt: pct },
      { k: "roundness", label: "Roundness", kind: "range", min: 0, max: 1.6, step: 0.05, fmt: pct, find: "corners radius" },
      { k: "density", label: "Density", kind: "choice", opts: [["compact", "Compact"], ["regular", "Regular"], ["comfortable", "Roomy"]], find: "spacing" },
    ] },
  ] },
  { id: "place", name: "Displays", tint: "#64D2FF", icon: "computer", about: "Which screen it is on, and how it fits the camera", cards: [
    { rows: [
      { k: "display", label: "Show on", full: "Display", kind: "choice", opts: [["pointer", "Where I am"], ["main", "Main"], ["builtin", "Built-in"]], find: "monitor screen external" },
      { k: "hideFull", label: "Hide in full screen", kind: "switch", hint: "While an app fills the screen (Mac). Without a camera notch it always does, so it never covers a video", find: "fullscreen video game" },
    ] },
    { title: "Fit the camera", rows: [
      { k: "notchW", label: "Wider or narrower", full: "Notch width", kind: "range", min: -40, max: 60, step: 1, fmt: (v) => `${v > 0 ? "+" : ""}${v} pt`, find: "fine tune" },
      { k: "notchH", label: "Taller or shorter", full: "Notch height", kind: "range", min: -8, max: 16, step: 1, fmt: (v) => `${v > 0 ? "+" : ""}${v} pt`, find: "fine tune" },
    ] },
  ] },
  { id: "tabs", name: "Screens", tint: "#8E8E93", icon: "layout", about: "Your tabs: order, names and what is on them", cards: [] },
  { id: "open", name: "Opening", tint: "#0A84FF", icon: "cursor", about: "How it opens, closes and moves", cards: [
    { title: "Open and close", rows: [
      { k: "openOn", label: "Open with", kind: "choice", opts: [["hover+click", "Hover"], ["click", "Click"], ["hotkey", "Hotkey"]], hint: "Hotkey is Control+Option+Space (Mac)", find: "shortcut keyboard" },
      { k: "openAt", label: "Always open on", kind: "page", hint: "The screen you see each time you open Isle", find: "default page tab hover start home now playing music" },
      { k: "hoverInMs", also: ["hoverOutMs"], label: "Hover delay", kind: "range", min: 0, max: 800, step: 20, fmt: ms, hint: "Wait before it opens and closes", when: (s) => s.openOn === "hover+click" },
      { k: "pinned", label: "Keep open", kind: "switch", hint: "Stays open until you unpin or press Esc", find: "pin" },
    ] },
    { title: "While closed", rows: [
      { k: "idleState", label: "When idle", kind: "choice", opts: [["sliver", "Capsule"], ["activity", "Live only"], ["hidden", "Hidden"]], hint: "What shows when nothing is happening" },
      { k: "timerPill", label: "Show a running timer", kind: "switch" },
    ] },
    { title: "Motion", rows: [
      { k: "openStyle", label: "Opening animation", kind: "choice", opts: [["grow", "Grow"], ["fade", "Fade"], ["none", "None"]] },
      { k: "feel", label: "Spring feel", kind: "choice", opts: [["snappy", "Snappy"], ["balanced", "Balanced"], ["soft", "Soft"]] },
      { k: "speed", label: "Speed", full: "Animation speed", kind: "range", min: 0.6, max: 1.6, step: 0.1, fmt: times },
      { k: "bounce", label: "Bounce", kind: "range", min: 0, max: 0.3, step: 0.02, fmt: pct },
      { k: "blur", label: "Blur", full: "Page blur", kind: "range", min: 0, max: 16, step: 1, fmt: (v) => `${v} pt`, hint: "Softens pages as they change" },
      { k: "reduceMotion", label: "Reduce motion", kind: "choice", opts: [["system", "System"], ["on", "On"], ["off", "Off"]], hint: "Also holds the glow still" },
      { k: "intro", label: "Intro animation", kind: "choice", opts: [["first-run", "First run"], ["always", "Always"], ["never", "Never"]] },
    ] },
  ] },
  { id: "notices", name: "Live notices", tint: "#FF9F0A", icon: "bell", about: "What the closed notch tells you for a moment", cards: [
    { title: "This computer", rows: [
      { k: "volumeGlance", label: "Volume", full: "Show volume changes", kind: "switch", hint: "macOS may show its own as well (Mac)", find: "sound hud" },
      { k: "brightnessGlance", label: "Brightness", full: "Show brightness changes", kind: "switch", hint: "Of the built-in screen (Mac)", find: "display hud" },
      { k: "powerGlance", label: "Charging and battery", kind: "switch", hint: "Plugged in, unplugged, low and Low Power Mode (Mac)", find: "power" },
      { k: "deviceGlance", label: "Headphones and speakers", kind: "switch", hint: "When they connect or disconnect (Mac)", find: "airpods bluetooth audio" },
    ] },
    { title: "Music", rows: [
      { k: "songGlance", label: "New song", full: "Show each new song", kind: "switch", hint: "Cover and title for a moment", find: "track" },
      { k: "swipeSkip", label: "Swipe to skip", kind: "switch", hint: "Two fingers sideways on the closed notch", find: "gesture next previous" },
    ] },
    { title: "Calendar", rows: [
      { k: "calendarGlance", label: "Next event", full: "Say when an event is near", kind: "switch", hint: "Needs the Calendar widget once, to allow it (Mac)", find: "meeting reminder" },
      { k: "calendarLead", label: "How long before", full: "Warn before an event", kind: "range", min: 1, max: 60, step: 1, fmt: (v) => `${v} min`, when: (s) => s.calendarGlance },
    ] },
    { title: "Subscriptions", rows: [
      { k: "subsGlance", label: "Renewals", full: "Say when a subscription is about to renew", kind: "switch", hint: "Once for each renewal, between 9 and 22", find: "subscription bill payment renew netflix" },
      { k: "subsLead", label: "How long before", full: "Warn before a renewal", kind: "range", min: 0, max: 14, step: 1, fmt: (v) => (v ? `${v} day${v === 1 ? "" : "s"}` : "Same day"), when: (s) => s.subsGlance },
    ] },
    { title: "Your day", rows: [
      { k: "chime", label: "Sound", full: "Play a soft bell", kind: "switch", hint: "With timers, alarms, reminders and rules", find: "chime alarm noise mute" },
      { k: "morningBrief", label: "Morning", full: "Say what the day holds", kind: "switch", hint: "Once a morning, only when there is something", find: "brief today" },
      { k: "downloadGlance", label: "Downloads", full: "Say when a download is finished", kind: "switch", hint: "Press it to see the file. A Mac asks once for the folder", find: "file finished" },
    ] },
  ] },
  { id: "glow", name: "Glow", tint: "#FFCC00", icon: "sun", about: "The light around the notch. It shows here as you change it", cards: [
    { rows: [{ k: "glow", label: "Glow", kind: "choice", opts: [["off", "Off"], ["subtle", "On"], ["full", "Bright"]], find: "light siri" }] },
    { title: "Colours", when: lit, rows: [
      { k: "glowPalette", label: "Palette", full: "Glow palette", kind: "palette", find: "color colours gradient siri" },
      { k: "glowMix", label: "Your colours", full: "Your own glow colours", kind: "mix", when: (s) => s.glowPalette === "mix" && !s.glowColor },
      { k: "glowColor", label: "One colour", full: "Glow colour", kind: "color", hint: "Used in place of a palette" },
    ] },
    { title: "Movement", when: lit, rows: [
      { k: "glowMotion", label: "Motion", full: "Glow motion", kind: "choice", opts: [["flow", "Flow"], ["breathe", "Breathe"], ["still", "Still"]], hint: "Flow: the colours travel round the notch", find: "moving still animate" },
      { k: "glowSpeed", label: "Speed", full: "Glow speed", kind: "range", min: 0.25, max: 3, step: 0.25, fmt: times, when: (s) => s.glowMotion !== "still" },
      { k: "glowReact", label: "Follow the sound", full: "Glow follows the sound", kind: "switch", hint: "Brighter with your voice and the beat" },
    ] },
    { title: "Shape", when: lit, rows: [
      { k: "glowPlace", label: "Where", full: "Glow position", kind: "choice", opts: [["around", "All around"], ["below", "Below"]] },
      { k: "glowStrength", label: "Strength", full: "Glow strength", kind: "range", min: 0.1, max: 1, step: 0.05, fmt: pct, find: "brightness" },
      { k: "glowSize", label: "Size", full: "Glow size", kind: "range", min: 0.5, max: 2, step: 0.1, fmt: times },
      { k: "glowSoft", label: "Softness", full: "Glow softness", kind: "range", min: 0, max: 1, step: 0.05, fmt: pct, hint: "From a crisp rim to a wide haze" },
    ] },
    { title: "When", rows: [
      { k: "glowVoice", label: "While you talk to Isle", full: "Glow while you talk", kind: "switch", hint: "Also with Glow off" },
      { k: "glowMusic", label: "While music plays", full: "Glow while music plays", kind: "switch", when: glowing },
      { k: "glowTimer", label: "While a timer runs", full: "Glow while a timer runs", kind: "switch", when: glowing },
      { k: "glowAgents", label: "While an agent works", full: "Glow while an agent works", kind: "switch", when: glowing },
      { k: "glowMic", label: "While the mic is on", full: "Glow while the mic is on", kind: "switch", hint: "Any app using the microphone (macOS and Windows)", when: glowing },
      { k: "glowAlways", label: "All the time", full: "Glow all the time", kind: "switch", when: glowing },
      { k: "glowOpen", label: "Also while the island is open", full: "Glow while the island is open", kind: "switch", when: glowing },
    ] },
  ] },
  { id: "agents", name: "Agents", tint: "#5E5CE6", icon: "agents", about: "Coding agents at work on this computer", gap: true, cards: [
    { rows: [
      { k: "agentScan", label: "Detect running agents", kind: "switch", hint: "Finds Claude Code, Codex, Gemini CLI and more" },
      { k: "agentsPill", label: "Show in the closed island", full: "Show agents in the closed island", kind: "switch", hint: "A dot beside the camera while one works" },
    ] },
  ] },
  { id: "links", name: "Connections", tint: "#30B0C7", icon: "link", about: "Tools Isle can use, and agents that can use Isle", cards: [
    { title: "What Isle can use", rows: [
      { k: "voice", label: "Connect a service or program", kind: "links", hint: "Any MCP server. Then ask for it by name: “find the trip page in Notion”. Isle asks before it changes anything there", find: "mcp server connector integration plugin tools notion github linear" },
    ] },
    { title: "Who can use Isle", rows: [
      { k: "agentTools", label: "Let agents use Isle", kind: "switch", hint: "Claude Code, Codex or Cursor can look at your screen, point at things and work in your apps. Each session asks you first, and so does everything that sends, pays or deletes", find: "mcp server tool claude code codex cursor computer use" },
    ] },
  ] },
  { id: "music", name: "Music", tint: "#FF375F", icon: "music", about: "What shows while something plays", cards: [
    { title: "Player", rows: [
      { k: "playerStyle", label: "Player style", kind: "choice", opts: [["cover", "Cover"], ["classic", "Classic"]], hint: "Cover: the album art fills the card. Classic: a small cover beside the title. Pixel and Harbour always use Classic", find: "music album art look design" },
    ] },
    { title: "Closed island", rows: [
      { k: "musicActivity", label: "While music plays", kind: "choice", opts: [["keep", "Keep"], ["brief", "Briefly"], ["off", "Hide"]], hint: "Cover and bars beside the camera" },
      { k: "musicBars", label: "Bars follow the beat", kind: "switch", hint: "On a Mac they react to the song itself (needs audio permission). Elsewhere they sway" },
    ] },
    { title: "Lyrics", rows: [
      { k: "lyrics", label: "Lyrics", kind: "choice", opts: [["off", "Off"], ["ask", "Ask"], ["on", "On"]], hint: "Looks the song up on lrclib.net (sends title and artist). Ask checks once" },
      { k: "taskbarLyrics", label: "Lyrics on the taskbar", kind: "switch", hint: "The line being sung, beside the taskbar widgets. Turns Lyrics on" },
    ] },
  ] },
  { id: "clip", name: "Clipboard", tint: "#FFD60A", icon: "clipboard", about: "What you copied, kept on this computer", cards: [
    { title: "Smart paste", rows: [
      { k: "paste", label: "Paste the copy that belongs", full: "Smart paste", kind: "switch", hint: `Press ${ON.linux ? "Paste what belongs here, in Isle's menu in the tray," : ON.win ? "Ctrl+Alt+P" : "⌥V"} in any text field, and Isle finds the right one among your last copies${ON.linux || ON.win ? "" : ". ⌥⇧V does it for pictures"}`, find: "shortcut hotkey autofill form field ai option v" },
      { k: "pasteBy", label: "Who picks", full: "Smart paste: who picks", kind: "choice", opts: [["model", "My AI model"], ["here", "This computer"]], when: (s) => s.paste, hint: "Your model sees the field, the text around it and your last copies, but nothing that looks like a password, key or card", find: "privacy model claude" },
    ] },
    { rows: [
      { k: "clipboardMax", label: "Items kept", kind: "range", min: 10, max: 300, step: 10 },
      { k: "clipboardKeepHours", label: "Keep for", kind: "range", min: 0, max: 720, step: 24, fmt: (v) => (v === 0 ? "Until quit" : v < 48 ? `${v} h` : `${Math.round(v / 24)} days`) },
    ] },
    { title: "Screenshots", rows: [
      { k: "shotStay", label: "Show in the notch", full: "Screenshots: show in the notch", kind: "choice", opts: [["0", "Off"], ["2", "2 s"], ["5", "5 s"], ["10", "10 s"]], hint: "A new screenshot shows beside the camera for this long", find: "preview thumbnail screenshot time" },
      { k: "shotPress", label: "When you press it", full: "Screenshots: when you press it", kind: "choice", opts: [["beautify", "Beautify"], ["clipboard", "Clipboard"], ["shelf", "Shelf"], ["open", "Open"]], when: (s) => s.shotStay !== "0" },
      { k: "shotCorner", label: "The Mac's own corner preview", kind: "switch", hint: "It floats for five seconds, and the file waits for it. Off: Isle shows the screenshot at once", find: "thumbnail floating screenshot slow" },
      { k: "screenshotCopy", label: "Copy screenshots automatically", kind: "switch", hint: "A new screenshot goes straight to the clipboard, and is kept here" },
    ] },
  ] },
  { id: "share", name: "Share", tint: "#34C759", icon: "share", about: "Files to and from your phone and other computers", cards: [
    { rows: [
      { k: "shareAsk", label: "Ask before receiving", kind: "switch", hint: "Files from a connected device wait until you accept them. Off: they go straight to Downloads, in the Isle folder" },
    ] },
  ] },
  { id: "packs", name: "Packs", tint: "#FF9F0A", icon: "layout", about: "Screens and widgets for what you do most. Your colours stay", gap: true, cards: [{ rows: [{ k: "pack", label: "Pack", kind: "packs", hint: "Sets your screens, widgets and colour in one go" }] }] },
  { id: "about", name: "General", tint: "#98989D", icon: "gear", about: "Notifications, updates and privacy", cards: [
    { title: "Notifications", rows: [
      { k: "sysNotices", label: "Notifications from other apps", kind: "switch", hint: "Lists them in the Notifications widget. They stay on this computer and are not saved" },
      { k: "haptics", label: "Trackpad haptics", kind: "switch", hint: "A small tap when you point at the notch and it opens, or an alarm rings. Never on a click" },
    ] },
    { title: "Updates and privacy", rows: [
      { k: "autoUpdate", label: "Update automatically", kind: "switch", hint: "New versions download in the background and the notch tells you when one is ready" },
      { k: "shareUsage", label: "Share anonymous usage", kind: "switch", hint: "Once a day, sends only a random id, the Isle version, your system and chip. Nothing about what you do. Off until you turn it on" },
      { k: "countTokens", label: "Count tokens of coding agents", kind: "switch", hint: "Adds up the dates, models and token numbers in the logs of Claude Code, Codex and Gemini CLI, and asks opencode. Nothing you wrote is kept or sent. Turning it off deletes the numbers" },
    ] },
  ] },
  { id: "feedback", name: "Feedback", tint: "#FF6A55", icon: "message", about: "Tell the people who make Isle what you think", foot: true, cards: [] },
];
export const GROUPS = ALL.filter((g) => VOICE || (g.id !== "voice" && g.id !== "usage")).map((g) => (VOICE ? g : { ...g, cards: g.cards.map((c) => ({ ...c, rows: c.rows.filter((r) => r.k !== "glowVoice") })) }));
export const rowsOf = (g: Group) => g.cards.flatMap((c) => c.rows);

/** Every setting by name and the page it is on, for the command palette. */
export function settingsIndex(): { group: string; groupName: string; label: string }[] {
  const out: { group: string; groupName: string; label: string }[] = [];
  for (const g of GROUPS) { out.push({ group: g.id, groupName: g.name, label: g.name }); for (const r of rowsOf(g)) if (r.label !== g.name) out.push({ group: g.id, groupName: g.name, label: r.full ?? r.label }); }
  out.push({ group: "about", groupName: "General", label: "About and updates" });
  return out;
}
/** Not by voice: a word misheard must not switch the listener off for good, or send anything anywhere. */
const HANDS_ONLY = new Set<string>(["voice", "shareUsage", "countTokens", "autoUpdate"]);
/** The options as data, for voice: what can be changed by name, and to what. */
export function settingSpecs(): Spec[] {
  const seen = new Set<string>();
  return GROUPS.flatMap(rowsOf).flatMap((r): Spec[] => {
    if (HANDS_ONLY.has(r.k) || seen.has(r.k)) return []; seen.add(r.k); const label = r.full ?? r.label;
    if (r.kind === "choice") return [{ k: r.k, label, kind: "choice", opts: r.opts }];
    if (r.kind === "pointer") return [{ k: r.k, label, kind: "choice", opts: POINTERS }];
    if (r.kind === "palette") return [{ k: r.k, label, kind: "choice", opts: [...Object.entries(PALETTES).map(([id, p]) => [id, p.name] as [string, string]), ["accent", "Accent"]] }];
    if (r.kind === "range") return [{ k: r.k, label, kind: "range", min: r.min, max: r.max }];
    if (r.kind === "switch") return [{ k: r.k, label, kind: "switch" }];
    return r.kind === "swatch" || r.kind === "color" ? [{ k: r.k, label, kind: "color" }] : [];
  });
}
/** Rows that answer to every word typed. */
export function findRows(q: string): { group: Group; rows: Row[] }[] {
  const want = q.toLowerCase().split(/\s+/).filter(Boolean); if (!want.length) return [];
  const seen = new Set<string>();
  return GROUPS.map((group) => ({ group, rows: rowsOf(group).filter((r) => { const t = `${group.name} ${r.full ?? ""} ${r.label} ${r.find ?? ""} ${"opts" in r ? r.opts.map((o) => o[1]).join(" ") : ""}`.toLowerCase(); return want.every((w) => t.includes(w)) && !seen.has(r.k) && !!seen.add(r.k); }) })).filter((x) => x.rows.length || (want.every((w) => x.group.name.toLowerCase().includes(w)) && !x.group.cards.length));
}
