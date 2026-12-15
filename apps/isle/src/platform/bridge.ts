// The only file that knows whether we run inside Tauri or a plain browser (dev, tests, screenshots).
// Everything OS-specific is behind Rust commands; the UI asks for capabilities, never for the OS name.

export interface Pointer { x: number; y: number; inside: boolean; down?: boolean }
export interface Media { title: string; artist: string; album?: string; playing: boolean; position: number; duration: number; art?: string; app?: string }
export interface Stats { cpu: number; ramUsed: number; ramTotal: number; netDown: number; netUp: number }
export interface AgentProc { pid: number; harness: string; name: string; cwd: string | null; cpu: number; runSecs: number; background: boolean }
export interface Battery { percent: number; charging: boolean }
export interface Notch { has: boolean; width: number; height: number }
export interface Capabilities { hardwareNotch: boolean; haptics: boolean; media: boolean; blur: boolean }
export type MediaCommand = "playpause" | "next" | "prev" | { seek: number };

export interface Belayd { send(type: string, data?: object): void; onMessage(cb: (m: { type: string; [k: string]: unknown }) => void): void; onStatus(cb: (connected: boolean) => void): void }

export interface Bridge {
  /** Line transport to belayd (Belay's engine), when this shell can reach it. */
  belayd: Belayd | null;
  native: boolean;
  capabilities(): Promise<Capabilities>;
  onPointer(cb: (p: Pointer) => void): void;
  setHitRect(r: { x: number; y: number; w: number; h: number } | null): void;
  media(): Promise<Media | null>;
  mediaCommand(c: MediaCommand): void;
  stats(): Promise<Stats | null>;
  battery(): Promise<Battery | null>;
  /** AI harnesses running on this computer (a process-list scan; never reads their files). */
  agentScan(): Promise<AgentProc[]>;
  quit(): void;
  /** Trackpad haptics where the OS has them (macOS). A no-op elsewhere; the UI draws visual stand-ins. */
  haptic(kind: "tick" | "snap" | "success"): void;
  /** The hardware notch of the current screen (real measurements, not a guess). */
  notch(): Promise<Notch>;
  onNotch(cb: (n: Notch) => void): void;
  /** A new text item was copied anywhere on the system (never password-manager items). */
  onClipboard(cb: (text: string) => void): void;
  copy(text: string): void;
  /** Files are being dragged over the island / were dropped on it. */
  onDrag(cb: (over: boolean) => void): void;
  onDrop(cb: (paths: string[]) => void): void;
  reveal(path: string): void;
  open(path: string): void;
}

const demo = new URLSearchParams(location.search).has("demo");
const isTauri = "__TAURI_INTERNALS__" in window;

export const STAGE = { w: 820, h: 470 } as const;

const DEMO_ART = "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#b4472f"/><circle cx="70" cy="34" r="20" fill="#f0b44c"/><path d="M0 100 L0 70 L30 48 L55 72 L80 56 L100 74 L100 100Z" fill="#3a1d1a"/></svg>');

function browserBridge(): Bridge {
  let pos = 23, playing = true, last = performance.now();
  return {
    belayd: null,
    native: false,
    capabilities: async () => ({ hardwareNotch: false, haptics: false, media: demo, blur: false }),
    onPointer(cb) {
      const stage = document.getElementById("stage")!;
      const emit = (e: MouseEvent) => {
        const r = stage.getBoundingClientRect();
        cb({ x: e.clientX - r.left, y: e.clientY - r.top, inside: e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom });
      };
      document.addEventListener("mousemove", emit);
      document.documentElement.addEventListener("mouseleave", () => cb({ x: -1, y: -1, inside: false }));
    },
    haptic() {},
    setHitRect() {},
    async media() {
      if (!demo) return null;
      const now = performance.now();
      if (playing) pos = (pos + (now - last) / 1000) % 221;
      last = now;
      return { title: "Midnight Run", artist: "The Paper Kites", playing, position: pos, duration: 221, app: "Spotify", art: DEMO_ART };
    },
    mediaCommand(c) {
      if (c === "playpause") playing = !playing;
      else if (typeof c === "object") pos = c.seek;
    },
    stats: async () => (demo ? { cpu: 14 + Math.random() * 8, ramUsed: 14.4, ramTotal: 24, netDown: 2.4e3, netUp: 2.6e3 } : null),
    battery: async () => (demo ? { percent: 100, charging: true } : null),
    agentScan: async () => (demo ? [{ pid: 4101, harness: "claude", name: "Claude Code", cwd: "/Users/you/Developer/isle", cpu: 14, runSecs: 1260, background: false }, { pid: 4188, harness: "codex", name: "Codex", cwd: "/Users/you/Developer/api", cpu: 0.4, runSecs: 5400, background: false }] : []),
    quit() {},
    notch: async () => ({ has: new URLSearchParams(location.search).has("notch"), width: 200, height: 37 }),
    onNotch() {},
    onClipboard(cb) {
      document.addEventListener("copy", () => { const t = String(getSelection() ?? "").trim(); if (t) cb(t); });
      if (demo) setTimeout(() => cb("https://example.com/launch-notes"), 800);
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
  let n = 0;
  const msgs: Array<(m: { type: string; [k: string]: unknown }) => void> = [], sts: Array<(c: boolean) => void> = [];
  import("@tauri-apps/api/event").then(({ listen }) => {
    listen<string>("isle://belayd", (e) => { try { const m = JSON.parse(e.payload); if (m && m.v === 1 && typeof m.type === "string") msgs.forEach((f) => f({ ...(m.data ?? {}), type: m.type })); } catch { /* not a protocol line */ } });
    listen<boolean>("isle://belayd-status", (e) => sts.forEach((f) => f(e.payload)));
  });
  return {
    belayd: {
      send: (type, data = {}) => { call("belayd_send", { line: JSON.stringify({ v: 1, id: `i${++n}`, type, data }) }).catch(() => {}); },
      onMessage: (f) => msgs.push(f),
      onStatus: (f) => { sts.push(f); call<boolean>("belayd_connected").then(f).catch(() => {}); },
    },
    native: true,
    capabilities: () => call("capabilities"),
    onPointer(cb) {
      import("@tauri-apps/api/event").then(({ listen }) => listen<Pointer>("isle://pointer", (e) => cb(e.payload)));
    },
    setHitRect(r) { call("set_hit_rect", { rect: r }).catch(() => {}); },
    media: () => call<Media | null>("media").catch(() => null),
    mediaCommand(c) { call("media_command", { command: c }).catch(() => {}); },
    stats: () => call<Stats | null>("stats").catch(() => null),
    battery: () => call<Battery | null>("battery").catch(() => null),
    agentScan: () => call<AgentProc[]>("agent_scan").catch(() => []),
    quit() { call("quit").catch(() => {}); },
    haptic(kind) { call("haptic", { kind }).catch(() => {}); },
    notch: () => call<Notch>("notch").catch(() => ({ has: false, width: 0, height: 0 })),
    onNotch(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen<Notch>("isle://notch", (e) => cb(e.payload))); },
    onClipboard(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen<{ text: string }>("isle://clipboard", (e) => cb(e.payload.text))); },
    copy(text) { call("copy_text", { text }).catch(() => {}); },
    onDrag(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen<boolean>("isle://drag", (e) => cb(e.payload))); },
    onDrop(cb) { import("@tauri-apps/api/event").then(({ listen }) => listen<string[]>("isle://drop", (e) => cb(e.payload))); },
    reveal(path) { call("reveal", { path }).catch(() => {}); },
    open(path) { call("open_path", { path }).catch(() => {}); },
  };
}

export const bridge: Bridge = isTauri ? tauriBridge() : browserBridge();
