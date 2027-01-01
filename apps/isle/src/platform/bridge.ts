// The only file that knows whether we run inside Tauri or a plain browser (dev, tests, screenshots).
// Everything OS-specific is behind Rust commands; the UI asks for capabilities, never for the OS name.

import { demoPaste, nativePaste } from "./paste";
import { demoAssist, nativeAssist, type AssistLink } from "./assist";
import { shareDemo } from "./share-demo";
import { shelfDemo } from "./shelf-demo";
import type { Tokens } from "../widgets/agents/tokens";
import type { Reply, Visit } from "../voice/guest";
import type { CleanReport } from "../widgets/cleanup/store";

/** A pretend disk for the browser and the tests. */
const demoUses = (): Bridge["uses"] => {
  const now = Date.now() / 1000, day = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  return {
    onUse: (f) => { setTimeout(() => f({ agent: "claude", session: "demo", model: "Opus", folder: "isle", cost: 6.4, context: 61, windows: [{ mins: 300, used: 28, resets: now + 2 * 3600 }, { mins: 10080, used: 41, resets: now + 4 * 86400 }], days: Object.fromEntries([3.1, 5.8, 0, 2.2, 7.9, 4.6].map((c, i) => [day(6 - i), c])) }), 300); },
    claude: async () => null,
    tokens: async (starts) => {
      const row = (who: string, model: string, all: number) => ({ who, model, all, again: Math.round(all * 0.91), answers: Math.round(all / 82_000) }), c = [8.2, 12.9, 0, 6.1, 15.4, 9.7, 18.3, 11.2, 4.4, 13.8, 21.6, 16.1, 9.9, 14.2], x = [2.1, 0, 0, 3.2, 1.4, 4.9, 2.2, 0, 1.1, 5.2, 3.8, 0, 2.9, 3.6], o = [0, 1.2, 0, 0, 0.7, 0, 0, 2.4, 0, 0, 1.1, 0.8, 0, 0.6];
      return { days: starts.map((_, i) => { const k = i - (starts.length - 14), n = Math.max(0, k); return k < 0 ? [] : [row("claude", "claude-opus-5-6", Math.round(c[n]! * 1.0381e6)), row("codex", "gpt-6.1-sol", Math.round(x[n]! * 1.0173e6)), row("opencode", "big-pickle", Math.round(o[n]! * 1.0419e6))].filter((r) => r.all); }), last: { claude: Date.now() } };
    },
    forgetTokens: async () => {},
    codex: async () => ({ agent: "codex", plan: "plus", windows: [{ mins: 300, used: 84, resets: now + 40 * 60 }, { mins: 10080, used: 52, resets: now + 2 * 86400 }], days: Object.fromEntries([310_000, 0, 1_240_000, 860_000, 402_000, 1_620_000, 730_000].map((c, i) => [day(6 - i), c])) }),
  };
};
const demoClean = () => {
  let groups = [{ id: "caches", name: "App caches", about: "Copies that apps make again. Open apps are left alone", bytes: 2_400_000_000, trash: false }, { id: "dev", name: "Developer", about: "Builds and packages that are fetched again when needed", bytes: 3_180_000_000, trash: false }, { id: "logs", name: "Logs", about: "Older than a week", bytes: 84_000_000, trash: false }, { id: "installers", name: "Installers", about: "In Downloads for over a week. They go to the Trash", bytes: 410_000_000, trash: true }], free = 182_000_000_000;
  return {
    scan: async (): Promise<CleanReport> => ({ total: 494_000_000_000, free, groups: [...groups], big: [{ path: "~/Movies/Holiday.mov", bytes: 6_900_000_000 }, { path: "~/Downloads/dataset.zip", bytes: 2_100_000_000 }], busy: [{ name: "Safari", bytes: 3_100_000_000, cpu: 12 }, { name: "Figma", bytes: 1_600_000_000, cpu: 3 }], trash: null }),
    run: async (ids: string[]) => { const go = groups.filter((g) => ids.includes(g.id)), n = (l: typeof go) => l.reduce((x, g) => x + g.bytes, 0), bytes = n(go.filter((g) => !g.trash)); groups = groups.filter((g) => !go.includes(g)); free += bytes; return { bytes, trashed: n(go.filter((g) => g.trash)), left: 0 }; },
    trash: async () => {},
  };
};

export interface Pointer { x: number; y: number; inside: boolean; down?: boolean }
export interface Media { title: string; artist: string; album?: string; playing: boolean; position: number; duration: number; art?: string; app?: string;
  /** Left out where the player cannot say. */ shuffle?: boolean | null; repeat?: Repeat | null; loved?: boolean | null;
  /** A page for this song that can be shared. */ url?: string | null }
export type Repeat = "off" | "all" | "one";
/** Something about the computer changed by itself or by a key. Only changes are told, never the state at the start. */
export type SystemEvent =
  | { kind: "volume"; level: number; muted: boolean; /** Where the sound goes. */ device?: string | null }
  | { kind: "brightness"; level: number }
  | { kind: "power"; what: "plugged" | "unplugged" | "low" | "full" | "saver-on" | "saver-off"; percent: number }
  | { kind: "device"; name: string; type: "headphones" | "speaker" | "display" | "other"; on: boolean; percent?: number | null };
/** `start` and `end`: Unix milliseconds. `join`: the video call link found in it. */
export interface CalEvent { id: string; title: string; start: number; end: number; allDay: boolean; place: string | null; calendar: string; colour: string; join: string | null }
export interface Display { id: string; name: string; main: boolean; builtin: boolean }
export interface Lyrics { synced: string | null; plain: string | null }
export interface Volume { level: number; muted: boolean }
export interface Stats { cpu: number; ramUsed: number; ramTotal: number; netDown: number; netUp: number }
export interface AgentProc { pid: number; harness: string; name: string; cwd: string | null; cpu: number; runSecs: number; background: boolean }
export interface Battery { percent: number; charging: boolean; /** Share of design capacity (0..1) when the OS says. */ health?: number | null; cycles?: number | null }
export interface AwakeState { on: boolean; untilMs: number | null; supported: boolean }
export interface Disk { total: number; free: number }
export interface Notch { has: boolean; width: number; height: number }
export interface Capabilities { hardwareNotch: boolean; haptics: boolean; media: boolean; blur: boolean; /** Windows and Linux: no notch, so the island hangs from the top edge and uses the middle. */ docked: boolean; /** Can show lyrics in the taskbar (Windows). */ taskbar: boolean; /** Can copy new screenshots to the clipboard by itself (macOS). */ screenshots: boolean; /** Can read other apps' notifications and name the app using the mic or camera (Windows). */ notifications: boolean; /** Where icon shapes come from: the system's symbols (macOS), its icon font (Windows), or Isle's own drawings. */ glyphs: "symbols" | "font" | "own"; /** The OS layer reports music and microphone changes by itself (macOS): no need to keep asking. */ push: boolean }
export interface SysNotice { id: number; app: string; title: string; text: string; at: number }
export interface MemoFile { name: string; size: number; /** Seconds since the epoch. */ at: number }
export interface InUse { mic: string | null; camera: string | null }
export type MediaCommand = "playpause" | "next" | "prev" | "shuffle" | "repeat" | "love" | { seek: number };

export interface BeatPacket { l: number[]; p: number; state: "on" | "unavailable" }

export interface Belayd { send(type: string, data?: object): void; onMessage(cb: (m: { type: string; [k: string]: unknown }) => void): void; onStatus(cb: (connected: boolean) => void): void }

/** `gone`: moved or thrown away since. */
export interface Look { path: string; folder: boolean; bytes: number; gone: boolean }
export interface ShelfLink {
  /** The whole picture, as it is in its file. */
  picture(path: string): Promise<ArrayBuffer>;
  /** Keeps a PNG (base64) beside the picture it was made from, or in Pictures, and says where. */
  keep(name: string, data: string, beside?: string): Promise<string>;
  look(paths: string[]): Promise<Look[]>;
  /** A picture of the file, or of the icon of its kind (`shows` false). */
  thumb(path: string, side: number): Promise<{ url: string; shows: boolean } | null>;
  /** Files leave the island with the pointer, into any other app. While the button is held. */
  carry(paths: string[]): Promise<void>;
  /** They were let go: whether another app took them. */
  onCarried(cb: (taken: boolean) => void): void;
  /** What is selected in the file manager. */
  selected(): Promise<string[]>;
  /** The basics, by the system: jpg, png, small, pdf, zip, unzip. Beside the first file, never over another one. */
  make(what: string, paths: string[]): Promise<string[]>;
  /** Flick, the app beside Isle. */
  /** Opens files there with one of its moves. The number of this round, or null when Flick is not here. */
  flickSend(action: string, paths: string[]): Promise<number | null>;
  /** Holds files ready for Flick's website, on this computer only: what goes after `#isle=`. */
  flickWeb(paths: string[]): Promise<string>;
  flickStop(id: number): void;
  /** What was saved there, and when nobody looks out for more. */
  onFlick(cb: (b: { id: number; paths: string[]; over: boolean }) => void): void;
}

/** Sharing files with phones and other computers (src-tauri/src/share). `state`: "ask" waits for a yes, "wait" for the other side. */
/** `kept`: connected until somebody ends it, also while it is away. `hold`: the phone takes nothing for now. */
export interface SharePeer { id: string; name: string; phone: boolean; online: boolean; kept: boolean; hold: boolean; /** Receives although its page is closed. */ wakes: boolean; seen: number }
export interface Transfer { id: string; peer: string; from: string; phone: boolean; incoming: boolean; title: string; files: number; done: number; total: number; bps: number; state: "ask" | "wait" | "active" | "done" | "failed" | "stopped"; why: string; paths: string[]; at: number; /** Words or a link instead of files. */ text: string | null; /** Put on hold by the phone. */ paused: boolean }
export interface ShareView { name: string; folder: string; ask: boolean; peers: SharePeer[]; transfers: Transfer[]; /** Changes when the QR or the code did. */ invite: number }
/** `qr`: rows of 0 and 1. `own`: the phone opens the page from this computer, not from the website. */
export interface ShareTicket { url: string; qr: string[]; code: string | null; addr: string; own: boolean }
export interface ShareLink {
  /** Starts sharing if nothing has yet. */
  view(): Promise<ShareView>;
  onView(cb: (v: ShareView) => void): void;
  /** Rejects with "offline" when the computer is on no network. */
  invite(own: boolean): Promise<ShareTicket>;
  close(): void;
  /** A code from another computer, or the link behind its QR. Several computers showing one: `choose` has [id, name]. */
  enter(text: string, which?: string): Promise<{ peer: string | null; choose: [string, string][] }>;
  /** To a device that is away it goes as soon as that is back, however long it takes. */
  send(peer: string, paths: string[]): Promise<void>;
  text(peer: string, text: string): Promise<void>;
  /** Files handed over by the system: "Send with Isle" in Finder. Also those from before the page was there. */
  onGiven(cb: (paths: string[]) => void): void;
  answer(id: string, yes: boolean): void;
  stop(id: string): void;
  clear(): void;
  forget(peer: string): void;
  ask(on: boolean): void;
}

/** A coding agent asking permission, relayed by the hook that Isle itself hosts (docs/isle/approvals.md). */
export interface AgentAsk { id: string; session: string; cwd: string; tool: string; summary: string }
/** What an agent says about its own plan. `resets` is in seconds or milliseconds, or an ISO date, whichever the agent uses. */
export interface AgentUse { agent: string; session?: string; model?: string; folder?: string; cost?: number | null; context?: number | null; plan?: string | null; windows: { mins: number | null; used: number; resets: number | string | null; name?: string | null }[]; days?: Record<string, number> }
export interface AskLink {
  onAsk(cb: (a: AgentAsk) => void): void;
  /** The question is over (answered, timed out, or answered in the terminal). */
  onDone(cb: (id: string) => void): void;
  answer(id: string, allow: boolean): void;
  /** `connected`: an agent has asked through this copy of Isle before. `command`: what goes in the agent's own settings. */
  info(): Promise<{ listening: boolean; connected: boolean; command: string; /** This program, as others start it. */ exe: string }>;
  /** Sends a pretend question through the real hook and gives back the answer. */
  test(): Promise<"allow" | "deny" | "none" | "failed">;
}

/** An update event. `kind`: "major" gets a pop-up with the notes, "minor" a quiet alert. */
export interface UpdateInfo { stage: "available" | "downloading" | "ready"; version: string; current: string; kind: "major" | "minor"; notes: string; percent?: number | null }

/** "tap": Talk was chosen in the tray menu, which has no key-up. "escape" comes only while Isle is listening or working. */
export type VoiceKey = "down" | "up" | "tap" | "dictate-down" | "dictate-up" | "dictate-tap" | "mute" | "escape";
export interface Bridge {
  /** The voice keys. */
  onVoiceKey(cb: (k: VoiceKey) => void): void;
  paste: import("./paste").PasteLink;
  /** Hearing, speaking, models, and acting in other apps (assist.ts). */
  assist: AssistLink;
  asks: AskLink;
  /** Claude Code tells after every answer; Codex is asked, and is `null` when it is not installed. */
  uses: { onUse(cb: (u: AgentUse) => void): void; /** Null: not on this computer. An older Claude Code answers in lines of text. Fails with "busy" when its server was. */ claude(): Promise<AgentUse | { lines: string[] } | null>; codex(): Promise<AgentUse | null>;
    /** The tokens of the days that begin at `starts`. Only to be asked once the person has switched it on. */ tokens(starts: number[]): Promise<Tokens>; /** Deletes what was counted. */ forgetTokens(): Promise<void> };
  /** Calls from other agents that use Isle as a tool, or null where there are none. */
  tools: { onCall(f: (v: Visit) => void): void; onGone(f: (id: string) => void): void; answer(id: string, r: Reply): void } | null;
  /** Line transport to belayd (Belay's engine), when this shell can reach it. */
  belayd: Belayd | null;
  native: boolean;
  capabilities(): Promise<Capabilities>;
  /** The system's own symbol pictures by name, as PNG data URLs (macOS). Names it does not have are left out. */
  symbols(names: string[]): Promise<Record<string, string>>;
  onPointer(cb: (p: Pointer) => void): void;
  /** Calls back when a mouse button is pressed anywhere but on the island, until it is released with what this returns. */
  onOutside(cb: () => void): () => void;
  setHitRect(r: { x: number; y: number; w: number; h: number } | null): void;
  media(): Promise<Media | null>;
  /** What is playing may have changed: ask `media()` now. Fires only where `capabilities().push` is true. */
  onMediaChange(cb: () => void): void;
  mediaCommand(c: MediaCommand): void;
  /** Volume, brightness, power and devices, as they change (macOS). */
  onSystem(cb: (e: SystemEvent) => void): void;
  /** Today's and tomorrow's events. `ask` may show the system's permission question. Null: not allowed or not available. */
  calendar(ask: boolean): Promise<CalEvent[] | null>;
  onCalendarChange(cb: () => void): void;
  /** Puts an event into the calendar this computer uses for new ones. "no": not allowed. null: there is no such calendar here. */
  calendarAdd(e: { title: string; start: number; end: number }): Promise<"ok" | "no" | null>;
  /** What one euro is worth in other currencies, from the European Central Bank. */
  rates(): Promise<unknown>;
  /** macOS Shortcuts, by name. */
  shortcuts(): Promise<string[]>;
  runShortcut(name: string): Promise<void>;
  setDownloads(on: boolean): void;
  onDownload(cb: (f: { name: string; path: string }) => void): void;
  displays(): Promise<Display[]>;
  /** Where the island lives: "pointer" follows the pointer, else "main", "builtin" or a display id. `hideFull`: gone while an app fills that screen. */
  setPlacement(display: string, hideFull: boolean): void;
  /** An app began or stopped filling the island's screen. Only told while `hideFull` is on. */
  onCovered(cb: (on: boolean) => void): void;
  /** Look lyrics up (only after the owner opted in: it sends title, artist and length to lrclib.net). Null: none exist.
   *  Rejects when the service could not be reached, so the caller can try again. */
  lyrics(m: { title: string; artist: string; duration: number }): Promise<Lyrics | null>;
  /** Today's forecast for a spot, as Open-Meteo sends it. Only for a town the person chose. Rejects when offline. */
  weather(at: { lat: number; lon: number }): Promise<unknown>;
  /** Towns with this name. Sends the name to Open-Meteo. */
  places(name: string): Promise<{ name: string; where: string; lat: number; lon: number }[]>;
  /** Show or hide the current lyric line in the empty left part of the taskbar. Resolves to whether it is showing. */
  taskbarLyrics(on: boolean): Promise<boolean>;
  stats(): Promise<Stats | null>;
  /** The apps with the most memory, biggest first. Empty when the system does not say. */
  memoryApps(): Promise<{ name: string; bytes: number }[]>;
  battery(): Promise<Battery | null>;
  /** Keep the computer awake: `secs` for a timed hold, null until switched off. */
  setAwake(on: boolean, secs?: number | null): Promise<AwakeState>;
  awake(): Promise<AwakeState>;
  /** Main disk size and free space in GB. */
  disk(): Promise<Disk | null>;
  /** What can go from this computer, clearing it, and emptying the Trash (src-tauri/src/clean.rs). */
  clean: { scan(): Promise<CleanReport>; run(ids: string[]): Promise<{ bytes: number; trashed: number; left: number }>; trash(): Promise<void> };
  /** AI harnesses running on this computer (a process-list scan; never reads their files). */
  agentScan(): Promise<AgentProc[]>;
  quit(): void;
  /** Auto-update (Tauri shell only). `onUpdate`: a newer version was found ("available") or is ready to apply ("ready"). */
  onUpdate(cb: (u: UpdateInfo) => void): void;
  /** Look for an update now: true when a newer version exists (it is then announced through `onUpdate`). */
  checkUpdate(): Promise<boolean>;
  /** Apply the pending update now (relaunches), or check for one when none is pending. */
  updateNow(): Promise<void>;
  setAutoUpdate(on: boolean): void;
  /** Opt-in install ping (shell/ping.ts): sends only `id` plus version, system and chip, which Rust adds. True when the server took it. */
  usagePing(id: string): Promise<boolean>;
  /** macOS: copy each new screenshot to the clipboard, and say so for the notch. */
  setScreenshots(copy: boolean, show: boolean): void;
  /** macOS: a new screenshot, as soon as its file is there. */
  onShot(cb: (path: string) => void): void;
  /** macOS: its own picture in the corner after a screenshot. Asks, or with `on` changes it first. */
  shotCorner(on?: boolean): Promise<boolean>;
  version(): Promise<string>;
  /** Native blur behind the island rectangle (macOS); null hides it. */
  glass(rect: { x: number; y: number; w: number; h: number } | null, radius: number, roundTop: boolean): void;
  /** Live band levels from the player's own audio (macOS). `beatListen(null)` stops it; resolves true when a tap runs. */
  onBeat(cb: (b: BeatPacket) => void): void;
  beatListen(player: string | null): Promise<boolean>;
  /** System output volume, or null where the OS layer has none yet. */
  volume(): Promise<Volume | null>;
  setVolume(level: number, muted: boolean): void;
  /** True while an app records from the microphone (macOS; reads a flag, never opens the mic). */
  micActive(): Promise<boolean>;
  /** Names of the apps using the microphone / camera now (Windows); nulls elsewhere. */
  inUse(): Promise<InUse>;
  /** Free space on the main drive in GB, or null where the OS layer cannot say. */
  diskFree(): Promise<number | null>;
  /** Voice memos: plain files in Isle's data folder (browser demo: kept in memory). Never uploaded. */
  memoSave(ext: string, bytes: Uint8Array): Promise<string>;
  memoList(): Promise<MemoFile[]>;
  memoRead(name: string): Promise<Uint8Array | null>;
  memoDelete(name: string): Promise<boolean>;
  /** The colour under the pointer as #rrggbb (macOS; needs Screen Recording permission). Null: not available. */
  pickColour(): Promise<string | null>;
  /** Other apps' notifications, newest first. `ask` may show the system's permission prompt. Null: not allowed or not available. */
  notifications(ask: boolean): Promise<SysNotice[] | null>;
  /** Trackpad haptics where the OS has them (macOS). A no-op elsewhere; the UI draws visual stand-ins. */
  haptic(kind: "tick" | "snap" | "success"): void;
  /** The hardware notch of the current screen (real measurements, not a guess). */
  notch(): Promise<Notch>;
  onNotch(cb: (n: Notch) => void): void;
  /** A new text item was copied anywhere on the system (never password-manager items). */
  onClipboard(cb: (text: string) => void): void;
  /** A picture was copied (Mac and Windows), as a data URL. `shot`: it is a screenshot. */
  onClipboardImage(cb: (picture: Blob, shot: boolean) => void): void;
  copy(text: string): void;
  /** Files are being dragged over the island (where the pointer is, in the page), or no longer; or were dropped on it. */
  onDrag(cb: (at: [number, number] | null) => void): void;
  onDrop(cb: (paths: string[], at: [number, number]) => void): void;
  /** The system's own window for choosing files. */
  chooseFiles(): Promise<string[]>;
  /** Files on the shelf and what the tools make of them (src-tauri/src/shelf.rs). */
  shelf: ShelfLink;
  reveal(path: string): void;
  open(path: string): void;
  share: ShareLink;
  /** The tray menu or the global shortcut asked to open or close the island. */
  onToggle(cb: () => void): void;
  /** Words and pictures for the people who make Isle. `send` rejects with what went wrong, in plain words. */
  feedback: { onAsk(cb: () => void): void; picture(path: string): Promise<string>; send(note: FeedbackNote): Promise<void> };
}
/** `pictures`: base64 JPEG. Which Isle and which system is added in Rust. */
export interface FeedbackNote { kind: string; text: string; email: string; pictures: string[] }

/** Made-up events around now, for the browser demo. */
function demoDay(): CalEvent[] {
  const at = (min: number) => Math.round(Date.now() / 6e4) * 6e4 + min * 6e4, e = (id: string, title: string, from: number, len: number, colour: string, more: Partial<CalEvent> = {}): CalEvent => ({ id, title, start: at(from), end: at(from + len), allDay: false, place: null, calendar: "Work", colour, join: null, ...more });
  return [e("1", "Design review", 25, 45, "#0A84FF", { join: "https://meet.example.com/design" }), e("2", "Lunch with Maya", 110, 60, "#30D158", { place: "Corner cafe" }), e("3", "Focus time", 200, 90, "#BF5AF2")];
}
const demoMemos = new Map<string, { bytes: Uint8Array; at: number }>();
const demo = new URLSearchParams(location.search).has("demo");
const isTauri = "__TAURI_INTERNALS__" in window;

export const STAGE = { w: 820, h: 470 } as const;

const DEMO_ART = "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#b4472f"/><circle cx="70" cy="34" r="20" fill="#f0b44c"/><path d="M0 100 L0 70 L30 48 L55 72 L80 56 L100 74 L100 100Z" fill="#3a1d1a"/></svg>');

// Original sample lines for the browser demo (not a real song's text).
const DEMO_LYRICS = ["[00:04.00]Streetlights hum a quiet tune", "[00:13.00]I count the windows, one by one", "[00:23.00]The night is long and I am awake", "[00:34.00]Chasing the last of the sun", "[00:46.00]Hold the line, keep it low", "[00:58.00]Nobody needs to know where we go", "[01:10.00]Midnight run, midnight run", "[01:22.00]We leave the city and the noise behind", "[01:36.00]Midnight run, midnight run", "[01:50.00]Everything we want is on the way"].join("\n");

const demoModes: { shuffle: boolean; repeat: Repeat } = { shuffle: false, repeat: "off" };
const demoVol = { level: 62, muted: false };
let demoAwake: AwakeState = { on: false, untilMs: null, supported: true };

function browserBridge(): Bridge {
  let pos = 23, playing = true, last = performance.now();
  const askCbs: Array<(a: AgentAsk) => void> = [], doneCbs: Array<(id: string) => void> = [];
  const answers = new Map<string, (a: "allow" | "deny") => void>();
  if (demo) setTimeout(() => askCbs.forEach((f) => f({ id: "h:demo:1", session: "demo", cwd: "~/Developer/isle", tool: "Bash", summary: "bun test src && git push origin main" })), 9000);
  return {
    assist: demoAssist(),
    paste: demoPaste(),
    onVoiceKey(cb) { addEventListener("keydown", (e: KeyboardEvent) => { if (e.ctrlKey && e.altKey && !e.repeat) { if (e.code === "KeyV") cb("tap"); else if (e.code === "KeyM") cb("mute"); } }); },
    asks: {
      onAsk: (f) => askCbs.push(f), onDone: (f) => doneCbs.push(f),
      answer: (id, allow) => { doneCbs.forEach((f) => f(id)); answers.get(id)?.(allow ? "allow" : "deny"); answers.delete(id); },
      test: () => new Promise((res) => { const id = `h:demo:${Date.now()}`; answers.set(id, res); askCbs.forEach((f) => f({ id, session: "test", cwd: "Test question", tool: "Bash", summary: "echo hello from Isle" })); }),
      info: async () => ({ listening: true, connected: false, command: '"/Applications/Isle.app/Contents/MacOS/isle" --isle-hook', exe: "/Applications/Isle.app/Contents/MacOS/isle" }),
    },
    uses: demoUses(),
    tools: null,
    belayd: null,
    native: false,
    capabilities: async () => ({ hardwareNotch: false, haptics: false, media: demo, blur: false, docked: new URLSearchParams(location.search).has("docked"), taskbar: false, screenshots: demo, notifications: demo, glyphs: "own", push: false }),
    symbols: async () => ({}),
    taskbarLyrics: async () => false,
    onPointer(cb) {
      const stage = document.getElementById("stage")!;
      const emit = (e: MouseEvent) => {
        const r = stage.getBoundingClientRect();
        const k = r.width / STAGE.w || 1; // the stage may be scaled down in the embedded demo
        cb({ x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k, inside: e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom });
      };
      document.addEventListener("mousemove", emit);
      document.documentElement.addEventListener("mouseleave", () => cb({ x: -1, y: -1, inside: false }));
    },
    haptic() {},
    onOutside(cb) {
      const down = (e: PointerEvent) => { if (!(e.target as Element).closest?.(".float")) cb(); };
      document.addEventListener("pointerdown", down); return () => document.removeEventListener("pointerdown", down);
    },
    setHitRect() {},
    async media() {
      if (!demo) return null;
      const now = performance.now();
      if (playing) pos = (pos + (now - last) / 1000) % 221;
      last = now;
      return { title: "Midnight Run", artist: "The Paper Kites", playing, position: pos, duration: 221, app: "Spotify", art: DEMO_ART, shuffle: demoModes.shuffle, repeat: demoModes.repeat };
    },
    onMediaChange() {},
    onSystem(cb) { addEventListener("isle-demo-system", (e) => cb((e as CustomEvent<SystemEvent>).detail)); },
    async calendar() { return demo ? demoDay() : null; }, onCalendarChange() {},
    displays: async () => (demo ? [{ id: "1", name: "Built-in display", main: true, builtin: true }] : []), setPlacement() {}, onCovered() {},
    calendarAdd: async () => null, rates: async () => (demo ? { base: "EUR", date: "2026-12-29", rates: { USD: 1.17, GBP: 0.87, INR: 105, JPY: 183 } } : null), shortcuts: async () => [], async runShortcut() {}, setDownloads() {}, onDownload(cb) { addEventListener("isle-demo-download", (e) => cb((e as CustomEvent<{ name: string; path: string }>).detail)); },
    async weather() { return null; }, async places(n) { return demo ? [{ name: n, where: "Sample", lat: 0, lon: 0 }] : []; },
    async lyrics() { return demo ? { synced: DEMO_LYRICS, plain: null } : null; },
    mediaCommand(c) {
      if (c === "playpause") playing = !playing;
      else if (typeof c === "object") pos = c.seek;
      else if (c === "shuffle") demoModes.shuffle = !demoModes.shuffle;
      else if (c === "repeat") demoModes.repeat = demoModes.repeat === "off" ? "all" : "off";
    },
    memoryApps: async () => (demo ? [["Arc", 4.1], ["Figma", 2.6], ["Cursor", 1.9]].map(([name, g]) => ({ name: name as string, bytes: (g as number) * 1024 ** 3 })) : []),
    stats: async () => (demo ? { cpu: 14 + Math.random() * 8, ramUsed: 14.4, ramTotal: 24, netDown: 2.4e3, netUp: 2.6e3 } : null),
    battery: async () => (demo ? { percent: 100, charging: true, health: 0.91, cycles: 214 } : null),
    setAwake: async (on, secs) => { if (!demo) return { on: false, untilMs: null, supported: false }; demoAwake = on ? { on: true, untilMs: secs ? Date.now() + secs * 1000 : null, supported: true } : { on: false, untilMs: null, supported: true }; return demoAwake; },
    awake: async () => { if (!demo) return { on: false, untilMs: null, supported: false }; if (demoAwake.untilMs && demoAwake.untilMs < Date.now()) demoAwake = { on: false, untilMs: null, supported: true }; return demoAwake; },
    disk: async () => (demo ? { total: 494, free: 182 } : null),
    clean: demoClean(),
    agentScan: async () => (demo ? [{ pid: 4101, harness: "claude", name: "Claude Code", cwd: "/Users/you/Developer/isle", cpu: 14, runSecs: 1260, background: false }, { pid: 4188, harness: "codex", name: "Codex", cwd: "/Users/you/Developer/api", cpu: 0.4, runSecs: 5400, background: false }] : []),
    quit() {},
    onUpdate(cb) {
      const q = new URLSearchParams(location.search).get("update"); // ?update=major or ?update=minor shows the demo
      if (q === null) return;
      const major = q !== "minor"; const base = { version: major ? "0.2.0" : "0.1.6", current: "0.1.5", kind: major ? "major" as const : "minor" as const, notes: "- Windows support: media, clipboard images, volume and taskbar lyrics\n- Right-click anywhere to open Customise\n- Pin clipboard items from every tab\n- Fixed the island staying open in some cases" };
      setTimeout(() => cb({ ...base, stage: "available" }), 2500);
    },
    checkUpdate: async () => false,
    updateNow: async () => {},
    setAutoUpdate() {},
    async usagePing() { return false; }, // the demo never sends anything
    setScreenshots() {}, onShot() {}, shotCorner: async (on = true) => on,
    version: async () => "0.1.0",
    share: shareDemo(demo),
    chooseFiles: async () => (demo ? ["~/Movies/Goa trip.mov", "~/Pictures/Sunset.jpg"] : []),
    onToggle() { /* no tray in a browser */ },
    feedback: { onAsk() {}, picture: async () => DEMO_ART, send: async () => { await new Promise((r) => setTimeout(r, 700)); } }, // the demo never sends anything
    glass() {},
    onBeat() {},
    beatListen: async () => false,
    diskFree: async () => (demo ? 182.4 : null),
    memoSave: async (ext, bytes) => { const name = `memo-${Date.now()}.${ext}`; demoMemos.set(name, { bytes, at: Math.floor(Date.now() / 1000) }); return name; },
    memoList: async () => [...demoMemos].map(([name, m]) => ({ name, size: m.bytes.length, at: m.at })).sort((a, b) => b.at - a.at || (a.name < b.name ? 1 : -1)),
    memoRead: async (name) => demoMemos.get(name)?.bytes ?? null,
    memoDelete: async (name) => demoMemos.delete(name),
    pickColour: async () => null,
    inUse: async () => (demo ? { mic: "Discord", camera: null } : { mic: null, camera: null }),
    notifications: async () => (demo ? [{ id: 1, app: "Discord", title: "Maya", text: "Are we still on for six? I can bring the long cable if you need it", at: Date.now() - 2e5 }, { id: 2, app: "Outlook", title: "Invoice 204", text: "Thanks, received.", at: Date.now() - 4e6 }] : null),
    volume: async () => (demo ? { level: demoVol.level, muted: demoVol.muted } : null),
    setVolume(level, muted) { demoVol.level = level; demoVol.muted = muted; },
    micActive: async () => new URLSearchParams(location.search).has("mic"),
    notch: async () => ({ has: new URLSearchParams(location.search).has("notch"), width: 200, height: 37 }),
    onNotch() {},
    onClipboard(cb) {
      document.addEventListener("copy", () => { const t = String(getSelection() ?? "").trim(); if (t) cb(t); });
      if (demo) setTimeout(() => cb("https://example.com/launch-notes"), 800);
    },
    onClipboardImage(cb) {
      document.addEventListener("paste", (e) => { const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/")); if (f) cb(f, false); });
      if (demo) setTimeout(() => { const c = document.createElement("canvas"); c.width = 480; c.height = 300; const g = c.getContext("2d")!; const gr = g.createLinearGradient(0, 0, 480, 300); gr.addColorStop(0, "#f2994a"); gr.addColorStop(1, "#5b2aa6"); g.fillStyle = gr; g.fillRect(0, 0, 480, 300); g.fillStyle = "rgba(255,255,255,.85)"; g.beginPath(); g.arc(340, 90, 38, 0, 7); g.fill(); g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.moveTo(0, 300); g.lineTo(150, 150); g.lineTo(300, 300); g.fill(); c.toBlob((b) => { if (b) cb(b, false); }); }, 1200);
    },
    copy(text) { navigator.clipboard?.writeText(text).catch(() => {}); },
    onDrag(cb) { addEventListener("dragover", (e: DragEvent) => { e.preventDefault(); cb([e.clientX, e.clientY]); }); addEventListener("dragleave", (e: DragEvent) => { if (!e.relatedTarget) cb(null); }); addEventListener("drop", () => setTimeout(() => cb(null))); },
    onDrop(cb) { addEventListener("drop", (e: DragEvent) => { e.preventDefault(); cb([...(e.dataTransfer?.files ?? [])].map((f) => f.name), [e.clientX, e.clientY]); }); },
    reveal() {}, open() {}, shelf: shelfDemo(),
  };
}

function tauriBridge(): Bridge {
  const call = async <T>(cmd: string, args?: Record<string, unknown>): Promise<T> => {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<T>(cmd, args);
  };
  // The microphone answer is remembered: where the OS layer says when it changes, asking again is free. A real look every
  // 30 s covers a missed message.
  let mic: Promise<boolean> | null = null, micAt = 0;
  const caps = call<Capabilities>("capabilities");
  caps.catch(() => {});
  let n = 0;
  const msgs: Array<(m: { type: string; [k: string]: unknown }) => void> = [], sts: Array<(c: boolean) => void> = [];
  import("@tauri-apps/api/event").then(({ listen }) => {
    listen<string>("isle://belayd", (e) => { try { const m = JSON.parse(e.payload); if (m && m.v === 1 && typeof m.type === "string") msgs.forEach((f) => f({ ...(m.data ?? {}), type: m.type })); } catch { /* not a protocol line */ } });
    listen<boolean>("isle://mic", (e) => { mic = Promise.resolve(e.payload); micAt = performance.now(); });
    listen<boolean>("isle://belayd-status", (e) => sts.forEach((f) => f(e.payload)));
  });
  return {
    assist: nativeAssist(call),
    paste: nativePaste(call),
    onVoiceKey(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen<VoiceKey>("isle://voice", (e) => cb(e.payload))); },
    asks: {
      onAsk: (f) => { import("@tauri-apps/api/event").then(({ listen }) => listen<AgentAsk>("isle://ask", (e) => f(e.payload))); },
      onDone: (f) => { import("@tauri-apps/api/event").then(({ listen }) => listen<string>("isle://ask-done", (e) => f(e.payload))); },
      answer: (id, allow) => { call("ask_answer", { id, allow }).catch(() => {}); },
      info: () => call("hook_info"),
      test: () => call("hook_test"),
    },
    uses: { onUse: (f) => { import("@tauri-apps/api/event").then(({ listen }) => listen<AgentUse>("isle://agent-use", (e) => f(e.payload))); }, claude: () => call("claude_use"), codex: () => call("codex_use"), tokens: (starts) => call("agent_tokens", { starts }), forgetTokens: () => call("agent_tokens_forget") },
    tools: {
      onCall: (f) => { import("@tauri-apps/api/event").then(({ listen }) => listen<Visit>("isle://tool", (e) => f(e.payload))); },
      onGone: (f) => { import("@tauri-apps/api/event").then(({ listen }) => listen<string>("isle://tool-gone", (e) => f(e.payload))); },
      answer: (id, reply) => { call("tool_answer", { id, reply }).catch(() => {}); },
    },
    belayd: {
      send: (type, data = {}) => { call("belayd_send", { line: JSON.stringify({ v: 1, id: `i${++n}`, type, data }) }).catch(() => {}); },
      onMessage: (f) => msgs.push(f),
      onStatus: (f) => { sts.push(f); call<boolean>("belayd_connected").then(f).catch(() => {}); },
    },
    native: true,
    capabilities: () => caps,
    symbols: (names) => call("symbols", { names }),
    onOutside(cb) {
      let stop = () => {}, over = false; const linux = /linux/i.test(navigator.platform); // no way to ask for the buttons there: a press elsewhere takes the keyboard away
      call("watch_outside", { on: true }).catch(() => {}); if (linux) addEventListener("blur", cb);
      import("@tauri-apps/api/event").then(({ listen }) => listen("isle://outside", () => cb())).then((off) => { if (over) off(); else stop = off; });
      return () => { over = true; stop(); removeEventListener("blur", cb); call("watch_outside", { on: false }).catch(() => {}); };
    },
    onPointer(cb) {
      import("@tauri-apps/api/event").then(({ listen }) => listen<Pointer>("isle://pointer", (e) => cb(e.payload)));
    },
    setHitRect(r) { call("set_hit_rect", { rect: r }).catch(() => {}); },
    media: () => call<Media | null>("media").catch(() => null),
    onMediaChange(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen("isle://media", () => cb())); },
    mediaCommand(c) { call("media_command", { command: c }).catch(() => {}); },
    onSystem(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen<SystemEvent>("isle://system", (e) => cb(e.payload))); },
    calendar: (ask) => call<CalEvent[] | null>("calendar", { ask }).catch(() => null),
    onCalendarChange(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen("isle://calendar", () => cb())); },
    onCovered(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen<boolean>("isle://covered", (e) => cb(e.payload))); },
    displays: () => call<Display[]>("displays").catch(() => []),
    setPlacement(display, hideFull) { call("set_placement", { display, hideFull }).catch(() => {}); },
    calendarAdd: (e) => call<"ok" | "no" | null>("calendar_add", e).catch(() => null), rates: () => call<unknown>("rates"), shortcuts: () => call<string[]>("shortcuts").catch(() => []), runShortcut: (name) => call<void>("run_shortcut", { name }), setDownloads(on) { call("set_downloads", { on }).catch(() => {}); },
    onDownload(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen<{ name: string; path: string }>("isle://download", (e) => cb(e.payload))); },
    weather: (at) => call<unknown>("weather", at), places: (name) => call("places", { name }),
    lyrics: (m) => call<Lyrics | null>("lyrics", m),
    taskbarLyrics: (on) => call<boolean>("taskbar_lyrics", { on }).catch(() => false),
    memoryApps: () => call<{ name: string; bytes: number }[]>("memory_apps").catch(() => []),
    stats: () => call<Stats | null>("stats").catch(() => null),
    battery: () => call<Battery | null>("battery").catch(() => null),
    disk: () => call<Disk | null>("disk").catch(() => null),
    clean: { scan: () => call("clean_scan"), run: (ids) => call("clean_run", { ids }), trash: () => call("clean_trash") },
    setAwake: (on, secs) => call<AwakeState>("keep_awake", { on, secs: secs ?? null }).catch(() => ({ on: false, untilMs: null, supported: false })),
    awake: () => call<AwakeState>("keep_awake_status").catch(() => ({ on: false, untilMs: null, supported: false })),
    agentScan: () => call<AgentProc[]>("agent_scan").catch(() => []),
    quit() { call("quit").catch(() => {}); },
    onUpdate(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen<UpdateInfo>("isle://update", (e) => cb(e.payload))); },
    checkUpdate: () => call<boolean>("check_update"),
    updateNow: () => call<void>("update_now"),
    setAutoUpdate(on) { call("set_auto_update", { on }).catch(() => {}); },
    usagePing: (id) => call<boolean>("usage_ping", { id }).catch(() => false),
    setScreenshots(copy, show) { call("set_screenshots", { copy, show }).catch(() => {}); },
    onShot(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen<string>("isle://shot", (e) => cb(e.payload))); },
    shotCorner: (on) => call<boolean>("shot_corner", { on: on ?? null }).catch(() => true),
    version: () => call<string>("app_version").catch(() => ""),
    share: {
      view: () => call<ShareView>("share_view"), onView(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen<ShareView>("isle://share", (e) => cb(e.payload))); },
      invite: (own) => call<ShareTicket>("share_invite", { own }), close() { call("share_close").catch(() => {}); },
      enter: (text, which) => call("share_enter", { text, which: which ?? null }), send: (peer, paths) => call<void>("share_send", { peer, paths }), text: (peer, text) => call<void>("share_text", { peer, text }),
      onGiven(cb) { const ask = () => void call<string[]>("share_given").then((p) => { if (p.length) cb(p); }).catch(() => {}); import("@tauri-apps/api/event").then(({ listen }) => listen("isle://given", ask)).then(ask); },
      answer(id, yes) { call("share_answer", { id, yes }).catch(() => {}); }, stop(id) { call("share_stop", { id }).catch(() => {}); }, clear() { call("share_clear").catch(() => {}); },
      forget(id) { call("share_forget", { id }).catch(() => {}); }, ask(on) { call("share_ask", { on }).catch(() => {}); },
    },
    chooseFiles: () => call<string[]>("choose_files").catch(() => []),
    onToggle(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen("isle://toggle", () => cb())); },
    feedback: { onAsk(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen("isle://feedback", () => cb())); }, picture: (path) => call<string>("feedback_picture", { path }), send: (note) => call<void>("feedback_send", { note }) },
    glass(rect, radius, roundTop) { call("glass", { rect, radius, roundTop }).catch(() => {}); },
    onBeat(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen<BeatPacket>("isle://beat", (e) => cb(e.payload))); },
    beatListen: (player) => call<boolean>("beat_listen", { player }).catch(() => false),
    async micActive() {
      const { push } = await caps;
      if (!mic || !push || performance.now() - micAt > 30_000) { micAt = performance.now(); mic = call<boolean>("mic_active").catch(() => false); }
      return mic;
    },
    diskFree: () => call<number | null>("disk_free").catch(() => null),
    memoSave: (ext, bytes) => call<string>("memo_save", { ext, bytes: Array.from(bytes) }),
    memoList: () => call<MemoFile[]>("memo_list").catch(() => []),
    memoRead: (name) => call<number[] | null>("memo_read", { name }).then((b) => (b ? new Uint8Array(b) : null)).catch(() => null),
    memoDelete: (name) => call<boolean>("memo_delete", { name }).catch(() => false),
    pickColour: () => call<string | null>("pick_colour").catch(() => null),
    inUse: () => call<InUse>("in_use").catch(() => ({ mic: null, camera: null })),
    notifications: (ask) => call<SysNotice[] | null>("notifications", { ask }).catch(() => null),
    volume: () => call<Volume | null>("volume").catch(() => null),
    setVolume: (level, muted) => { call("set_volume", { level: Math.round(level), muted }).catch(() => {}); },
    haptic(kind) { call("haptic", { kind }).catch(() => {}); },
    notch: () => call<Notch>("notch").catch(() => ({ has: false, width: 0, height: 0 })),
    onNotch(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen<Notch>("isle://notch", (e) => cb(e.payload))); },
    onClipboardImage(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen<{ shot: boolean }>("isle://clipimage", (e) => { void call<ArrayBuffer>("clip_picture").then((b) => cb(new Blob([b], { type: "image/png" }), e.payload.shot), () => {}); })); }, // gone already: another copy came right after it
    onClipboard(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen<{ text: string }>("isle://clipboard", (e) => cb(e.payload.text))); },
    copy(text) { call("copy_text", { text }).catch(() => {}); },
    onDrag(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen<[number, number] | null>("isle://drag", (e) => cb(e.payload))); },
    onDrop(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen<{ paths: string[]; at: [number, number] }>("isle://drop", (e) => cb(e.payload.paths, e.payload.at))); },
    shelf: {
      look: (paths) => call<Look[]>("shelf_look", { paths }).catch(() => []),
      thumb: (path, side) => call<{ url: string; shows: boolean } | null>("shelf_thumb", { path, side }).catch(() => null),
      picture: (path) => call<ArrayBuffer>("shelf_picture", { path }).catch((e) => { throw new Error(String(e)); }),
      keep: (name, data, beside) => call<string>("shelf_keep", { name, data, beside: beside ?? null }).catch((e) => { throw new Error(String(e)); }),
      carry: (paths) => call<void>("shelf_carry", { paths }),
      onCarried(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen<boolean>("isle://carried", (e) => cb(e.payload))); },
      selected: () => call<string[]>("shelf_selected").catch(() => []),
      make: (what, paths) => call<string[]>("shelf_make", { what, paths }).catch((e) => { throw new Error(String(e)); }),
      flickSend: (action, paths) => call<number | null>("flick_send", { action, paths }).catch((e) => { throw new Error(String(e)); }),
      flickWeb: (paths) => call<string>("flick_web", { paths }).catch((e) => { throw new Error(String(e)); }),
      flickStop(id) { call("flick_stop", { id }).catch(() => {}); },
      onFlick(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen<{ id: number; paths: string[]; over: boolean }>("isle://flick", (e) => cb(e.payload))); },
    },
    reveal(path) { call("reveal", { path }).catch(() => {}); },
    open(path) { call("open_path", { path }).catch(() => {}); },
  };
}

export const bridge: Bridge = isTauri ? tauriBridge() : browserBridge();
