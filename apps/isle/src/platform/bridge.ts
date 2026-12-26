// The only file that knows whether we run inside Tauri or a plain browser (dev, tests, screenshots).
// Everything OS-specific is behind Rust commands; the UI asks for capabilities, never for the OS name.

import { demoAssist, nativeAssist, type AssistLink } from "./assist";
import type { Reply, Visit } from "../voice/guest";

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

export interface DropDevice { fp: string; name: string; online: boolean; addr: string | null }
export interface DropPolicy { ask: boolean; autoMb: number; maxMb: number }
export interface DropState { name: string; fp: string; port: number; recvDir: string; devices: DropDevice[]; policy: DropPolicy }
export interface Xfer { id: string; dir: "send" | "recv"; peer: string; name: string; done: number; total: number; bps: number; state: "ask" | "active" | "done" | "failed"; path: string | null; why: string | null }

/** A coding agent asking permission, relayed by the hook that Isle itself hosts (docs/isle/approvals.md). */
export interface AgentAsk { id: string; session: string; cwd: string; tool: string; summary: string }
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
  /** Hearing, speaking, models, and acting in other apps (assist.ts). */
  assist: AssistLink;
  asks: AskLink;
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
  battery(): Promise<Battery | null>;
  /** Keep the computer awake: `secs` for a timed hold, null until switched off. */
  setAwake(on: boolean, secs?: number | null): Promise<AwakeState>;
  awake(): Promise<AwakeState>;
  /** Main disk size and free space in GB. */
  disk(): Promise<Disk | null>;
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
  /** macOS: copy each new screenshot to the clipboard. */
  setScreenshotCopy(on: boolean): void;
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
  onClipboardImage(cb: (dataUrl: string, shot: boolean) => void): void;
  copy(text: string): void;
  /** Files are being dragged over the island / were dropped on it. */
  onDrag(cb: (over: boolean) => void): void;
  onDrop(cb: (paths: string[]) => void): void;
  reveal(path: string): void;
  open(path: string): void;
  /** Isle Drop: pair once with a QR code, then send files between your devices. */
  dropState(): Promise<DropState | null>;
  dropPairQr(): Promise<{ url: string; svg: string } | null>;
  dropPair(url: string): Promise<DropDevice>;
  dropForget(fp: string): Promise<void>;
  dropSend(fp: string, paths: string[]): Promise<number>;
  dropAnswer(key: string, accept: boolean): Promise<boolean>;
  dropSetPolicy(p: DropPolicy): Promise<void>;
  /** The tray menu or the global shortcut asked to open or close the island. */
  onToggle(cb: () => void): void;
  onXfer(cb: (x: Xfer) => void): void;
  onPeers(cb: () => void): void;
}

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
    onVoiceKey(cb) { addEventListener("keydown", (e: KeyboardEvent) => { if (e.ctrlKey && e.altKey && !e.repeat) { if (e.code === "KeyV") cb("tap"); else if (e.code === "KeyM") cb("mute"); } }); },
    asks: {
      onAsk: (f) => askCbs.push(f), onDone: (f) => doneCbs.push(f),
      answer: (id, allow) => { doneCbs.forEach((f) => f(id)); answers.get(id)?.(allow ? "allow" : "deny"); answers.delete(id); },
      test: () => new Promise((res) => { const id = `h:demo:${Date.now()}`; answers.set(id, res); askCbs.forEach((f) => f({ id, session: "test", cwd: "Test question", tool: "Bash", summary: "echo hello from Isle" })); }),
      info: async () => ({ listening: true, connected: false, command: '"/Applications/Isle.app/Contents/MacOS/isle" --isle-hook', exe: "/Applications/Isle.app/Contents/MacOS/isle" }),
    },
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
    async weather() { return null; }, async places(n) { return demo ? [{ name: n, where: "Sample", lat: 0, lon: 0 }] : []; },
    async lyrics() { return demo ? { synced: DEMO_LYRICS, plain: null } : null; },
    mediaCommand(c) {
      if (c === "playpause") playing = !playing;
      else if (typeof c === "object") pos = c.seek;
      else if (c === "shuffle") demoModes.shuffle = !demoModes.shuffle;
      else if (c === "repeat") demoModes.repeat = demoModes.repeat === "off" ? "all" : "off";
    },
    stats: async () => (demo ? { cpu: 14 + Math.random() * 8, ramUsed: 14.4, ramTotal: 24, netDown: 2.4e3, netUp: 2.6e3 } : null),
    battery: async () => (demo ? { percent: 100, charging: true, health: 0.91, cycles: 214 } : null),
    setAwake: async (on, secs) => { if (!demo) return { on: false, untilMs: null, supported: false }; demoAwake = on ? { on: true, untilMs: secs ? Date.now() + secs * 1000 : null, supported: true } : { on: false, untilMs: null, supported: true }; return demoAwake; },
    awake: async () => { if (!demo) return { on: false, untilMs: null, supported: false }; if (demoAwake.untilMs && demoAwake.untilMs < Date.now()) demoAwake = { on: false, untilMs: null, supported: true }; return demoAwake; },
    disk: async () => (demo ? { total: 494, free: 182 } : null),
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
    setScreenshotCopy() {},
    version: async () => "0.1.0",
    ...dropDemo(demo),
    onToggle() { /* no tray in a browser */ },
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
      document.addEventListener("paste", (e) => { const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/")); if (f) { const r = new FileReader(); r.onload = () => cb(String(r.result), false); r.readAsDataURL(f); } });
      if (demo) setTimeout(() => { const c = document.createElement("canvas"); c.width = 480; c.height = 300; const g = c.getContext("2d")!; const gr = g.createLinearGradient(0, 0, 480, 300); gr.addColorStop(0, "#f2994a"); gr.addColorStop(1, "#5b2aa6"); g.fillStyle = gr; g.fillRect(0, 0, 480, 300); g.fillStyle = "rgba(255,255,255,.85)"; g.beginPath(); g.arc(340, 90, 38, 0, 7); g.fill(); g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.moveTo(0, 300); g.lineTo(150, 150); g.lineTo(300, 300); g.fill(); cb(c.toDataURL("image/png"), false); }, 1200);
    },
    copy(text) { navigator.clipboard?.writeText(text).catch(() => {}); },
    onDrag(cb) { addEventListener("dragover", (e: DragEvent) => { e.preventDefault(); cb(true); }); addEventListener("dragleave", () => cb(false)); },
    onDrop(cb) { addEventListener("drop", (e: DragEvent) => { e.preventDefault(); cb([...(e.dataTransfer?.files ?? [])].map((f) => f.name)); }); },
    reveal() {}, open() {},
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
    onVoiceKey(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen<VoiceKey>("isle://voice", (e) => cb(e.payload))); },
    asks: {
      onAsk: (f) => { import("@tauri-apps/api/event").then(({ listen }) => listen<AgentAsk>("isle://ask", (e) => f(e.payload))); },
      onDone: (f) => { import("@tauri-apps/api/event").then(({ listen }) => listen<string>("isle://ask-done", (e) => f(e.payload))); },
      answer: (id, allow) => { call("ask_answer", { id, allow }).catch(() => {}); },
      info: () => call("hook_info"),
      test: () => call("hook_test"),
    },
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
    weather: (at) => call<unknown>("weather", at), places: (name) => call("places", { name }),
    lyrics: (m) => call<Lyrics | null>("lyrics", m),
    taskbarLyrics: (on) => call<boolean>("taskbar_lyrics", { on }).catch(() => false),
    stats: () => call<Stats | null>("stats").catch(() => null),
    battery: () => call<Battery | null>("battery").catch(() => null),
    disk: () => call<Disk | null>("disk").catch(() => null),
    setAwake: (on, secs) => call<AwakeState>("keep_awake", { on, secs: secs ?? null }).catch(() => ({ on: false, untilMs: null, supported: false })),
    awake: () => call<AwakeState>("keep_awake_status").catch(() => ({ on: false, untilMs: null, supported: false })),
    agentScan: () => call<AgentProc[]>("agent_scan").catch(() => []),
    quit() { call("quit").catch(() => {}); },
    onUpdate(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen<UpdateInfo>("isle://update", (e) => cb(e.payload))); },
    checkUpdate: () => call<boolean>("check_update"),
    updateNow: () => call<void>("update_now"),
    setAutoUpdate(on) { call("set_auto_update", { on }).catch(() => {}); },
    usagePing: (id) => call<boolean>("usage_ping", { id }).catch(() => false),
    setScreenshotCopy(on) { call("set_screenshot_copy", { on }).catch(() => {}); },
    version: () => call<string>("app_version").catch(() => ""),
    dropState: () => call<DropState>("drop_state").catch(() => null),
    dropPairQr: () => call<{ url: string; svg: string }>("drop_pair_qr").catch(() => null),
    dropPair: (url) => call<DropDevice>("drop_pair", { url }),
    dropForget: (fp) => call<void>("drop_forget", { fp }).catch(() => {}),
    dropSend: (fp, paths) => call<number>("drop_send", { fp, paths }),
    dropAnswer: (key, accept) => call<boolean>("drop_answer", { key, accept }).catch(() => false),
    dropSetPolicy: (p) => call<void>("drop_set_policy", { ask: p.ask, autoMb: p.autoMb, maxMb: p.maxMb }).catch(() => {}),
    onToggle(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen("isle://toggle", () => cb())); },
    onXfer(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen<Xfer>("isle://xfer", (e) => cb(e.payload))); },
    onPeers(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen("isle://peers", () => cb())); },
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
    onClipboardImage(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen<{ png: string; shot: boolean }>("isle://clipimage", (e) => cb(`data:image/png;base64,${e.payload.png}`, e.payload.shot))); },
    onClipboard(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen<{ text: string }>("isle://clipboard", (e) => cb(e.payload.text))); },
    copy(text) { call("copy_text", { text }).catch(() => {}); },
    onDrag(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen<boolean>("isle://drag", (e) => cb(e.payload))); },
    onDrop(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen<string[]>("isle://drop", (e) => cb(e.payload))); },
    reveal(path) { call("reveal", { path }).catch(() => {}); },
    open(path) { call("open_path", { path }).catch(() => {}); },
  };
}

export const bridge: Bridge = isTauri ? tauriBridge() : browserBridge();

/** Browser/dev stand-in so the Drop page can be designed and tested without the native shell. */
function dropDemo(demo: boolean): Pick<Bridge, "dropState" | "dropPairQr" | "dropPair" | "dropForget" | "dropSend" | "dropAnswer" | "dropSetPolicy" | "onXfer" | "onPeers"> {
  let policy: DropPolicy = { ask: true, autoMb: 25, maxMb: 0 }, asked = false;
  const emitRecv = (state: Xfer["state"], done: number, why: string | null = null) => subs.forEach((f) => f({ id: "demo-in", dir: "recv", peer: "Abhijit's iPhone", name: "IMG_4021.MOV", done, total: 480e6, bps: state === "active" ? 96e6 : 0, state, path: null, why }));
  let devices: DropDevice[] = demo ? [{ fp: "a".repeat(64), name: "Abhijit's iPhone", online: true, addr: "192.168.1.24:47821" }, { fp: "b".repeat(64), name: "Studio PC", online: false, addr: null }] : [];
  const subs: ((x: Xfer) => void)[] = [], peers: (() => void)[] = [];
  const qr = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 25 25" shape-rendering="crispEdges"><rect width="25" height="25" fill="#fff"/>' + Array.from({ length: 625 }, (_, i) => { const x = i % 25, y = (i / 25) | 0, f = (x < 7 && y < 7) || (x > 17 && y < 7) || (x < 7 && y > 17); const edge = (a: number, b: number) => a === 0 || b === 0 || a === 6 || b === 6 || (a > 1 && a < 5 && b > 1 && b < 5); const on = f ? edge(x % 18 === x ? x : x - 18, y % 18 === y ? y : y - 18) : ((x * 7 + y * 13 + x * y) % 5 < 2); return on ? `<rect x="${x}" y="${y}" width="1" height="1"/>` : ""; }).join("") + "</svg>";
  return {
    dropState: async () => {
      // Demo only: a few seconds after Drop opens, the paired phone offers a large video so the Accept prompt can be tried.
      if (demo && !asked) { asked = true; setTimeout(() => emitRecv("ask", 0), 4000); }
      return { name: "This Mac", fp: "c".repeat(64), port: 47821, recvDir: "~/Downloads/Isle", devices, policy };
    },
    dropAnswer: async (_key, accept) => {
      if (!accept) { emitRecv("failed", 0, "declined"); return true; }
      let done = 0; const t = setInterval(() => { done = Math.min(480e6, done + 48e6); emitRecv(done >= 480e6 ? "done" : "active", done); if (done >= 480e6) clearInterval(t); }, 150); return true;
    },
    dropSetPolicy: async (p) => { policy = p; },
    dropPairQr: async () => ({ url: "isledrop://pair?demo", svg: qr }),
    dropPair: async () => { const d = { fp: "d".repeat(64), name: "New device", online: true, addr: null }; devices = [...devices, d]; peers.forEach((f) => f()); return d; },
    dropForget: async (fp) => { devices = devices.filter((d) => d.fp !== fp); peers.forEach((f) => f()); },
    dropSend: async (fp, paths) => {
      const peer = devices.find((d) => d.fp === fp)?.name ?? "";
      paths.forEach((p, k) => { const total = 640e6 * (k + 1), id = `demo-${Date.now()}-${k}`; let done = 0; const t = setInterval(() => { done = Math.min(total, done + 58e6); const state = done >= total ? "done" : "active"; subs.forEach((f) => f({ id, dir: "send", peer, name: p.split(/[\\/]/).pop() ?? p, done, total, bps: 58e6 / 0.12, state, path: null, why: null })); if (state === "done") clearInterval(t); }, 120); });
      return paths.length;
    },
    onXfer(cb) { subs.push(cb); },
    onPeers(cb) { peers.push(cb); },
  };
}
