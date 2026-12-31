// The part of the bridge that hears, speaks, thinks and acts (src-tauri/src/assist.rs and brain.rs). bridge.ts hands it out
// as `bridge.assist`; nothing else imports the native side. In a plain browser a stand-in answers, so the voice code can be
// developed and tested without a microphone or a model.

import type { HandLook } from "./hand";
import type { InkKind } from "../hand/ink";
import { speaker, type Natural } from "./natural";
import { demoLinks, nativeLinks, type Links } from "./links";

export interface SpeechSupport { available: boolean; onDevice: boolean; /** Can hear without sending the sound anywhere: all of it, or on Windows a fixed list of words. */ here?: boolean; sharp?: boolean; permission: "granted" | "denied" | "ask"; hint: string }
export type SpeechEvent = { t: "ready"; clean?: boolean } | { t: "partial"; text: string; /** The beginning of it that will hardly change any more. */ firm?: string; /** All that was said is in it, last word included. */ whole?: boolean } | { t: "final"; text: string; other?: string } | { t: "level"; level: number } | { t: "error"; text: string };
export interface ScreenItem { n: number; role: string; name: string; value?: string; at?: [number, number] }
export interface ScreenRead { app: string; title: string; selection: string; elements: ScreenItem[] }
/** One look at the app in front: its numbered list, and the name of a picture when Isle may take one. */
export interface Sight extends ScreenRead { image: string; width: number; height: number; changed: boolean }
export interface PrivateSpot { app: string; title: string; /** "github.com", empty when it is no web page. */ site: string; name: string; secure: boolean }
export interface Spot { app: string; title: string; role: string; name: string; secure: boolean }
export interface Provider { id: string; name: string; kind: "cli" | "local" | "key"; ready: boolean; models: string[]; hint: string; sees?: boolean }
export interface Turn { role: "user" | "assistant"; text: string; image?: string }
export interface Ask { id: string; provider: string; model: string; system: string; turns: Turn[]; max_tokens: number; /** For the count of what was used: the purpose, and the day here. */ what?: "ask" | "job" | "dictate"; day?: string; hour?: number }
/** What one model used for one purpose on one day. `input` includes `cached`; `about`: answers whose numbers are estimated. */
export interface UsedRow { provider: string; model: string; what: "ask" | "job" | "dictate"; answers: number; input: number; cached: number; output: number; about: number; /** Tokens by hour of the day; days counted by older versions have none. */ hours?: Record<string, number> }
export interface UsedBook { days: Record<string, UsedRow[]> }
/** What the system lets Isle do. `reopen`: something was allowed that counts only once Isle has started again. */
export interface Access { touch: boolean; see: boolean; reopen: boolean }
export interface FileItem { path: string; folder: boolean; bytes: number }
/** One sheet of an Excel file. `looks`: "date", "%", a currency sign or nothing, for each column. */
export interface Sheet { name: string; head: string[]; looks: string[]; rows: (string | number | boolean)[][]; total: boolean }
/** Files, always inside the person's own folders; nothing is overwritten and "trash" can be undone (src-tauri/src/files.rs). */
export interface Files {
  write(folder: string, name: string, text: string): Promise<string>;
  pdf(folder: string, name: string, html: string): Promise<string>;
  sheet(folder: string, name: string, sheets: Sheet[]): Promise<string>;
  /** Smaller or other copies beside the first ones. `path` may be "selected". `width` and `kb`: 0 for no wish. */
  image(path: string, how: { to: string; width: number; kb: number }): Promise<{ path: string; was: number; now: number }[]>;
  find(name: string): Promise<FileItem[]>;
  list(folder: string): Promise<FileItem[]>;
  read(path: string): Promise<string>;
  move(from: string, to: string, copy: boolean): Promise<string>;
  trash(path: string): Promise<string>;
  folder(path: string): Promise<string>;
  open(path: string, show: boolean): Promise<string>;
}
export type BrainEvent = { t: "delta"; id: string; text: string } | { t: "done"; id: string; /** What this answer took. */ used?: { model: string; input: number; cached: number; output: number } | null } | { t: "error"; id: string; text: string };

/** One thing to draw. `n`: an element of the last look; `at`: a place in its picture, or x, y, width and height, or two ends. */
export interface Drawn { kind: InkKind; n?: number; at: number[]; text: string; colour: string }

export interface AssistLink {
  speechSupport(): Promise<SpeechSupport>;
  /** Opens the system's own page where the microphone is allowed, speech is turned on, or a microphone is chosen. */
  speechSettings(which: "mic" | "speech" | "sound"): Promise<void>;
  /** `over`: Isle goes on speaking meanwhile, so what this computer plays is taken out where the system can. */
  /** `here`: only on this computer, or not at all. Where the system cannot do that freely it hears nothing but the words of `vocab`. */
  speechStart(lang: string, vocab: string[], over: boolean, here?: boolean): Promise<void>;
  /** Where something private would go: element `n` of the last look, or where the cursor is. Told by the app itself, never by a model. */
  privateSpot(n: number | null): Promise<PrivateSpot>;
  /** Puts it there, if it is still the same field of the same site. */
  privateFill(n: number | null, site: string, text: string): Promise<void>;
  speechStop(): Promise<void>;
  speechCancel(): Promise<void>;
  onSpeech(cb: (e: SpeechEvent) => void): void;
  /** Read aloud, with the voice of that id or the best one there is. Empty stops it. */
  say(text: string, voice: string): void;
  /** One more sentence after what is being read aloud. */
  sayMore(text: string, voice: string): void;
  /** Is it still speaking? */
  saying(): Promise<boolean>;
  /** The better ear that Isle can fetch (src-tauri/src/ear.rs). */
  ear: Ear;
  /** The natural voice that Isle can fetch. */
  natural: Natural;
  apps(): Promise<string[]>;
  front(): Promise<string | null>;
  openApp(name: string): Promise<string>;
  quitApp(name: string): Promise<string>;
  openUrl(url: string): Promise<void>;
  keys(combo: string, times: number): Promise<void>;
  type(text: string): Promise<void>;
  /** Takes back text that was just typed. False, and nothing done, when that is not what stands before the cursor. */
  erase(text: string): Promise<boolean>;
  scroll(lines: number): Promise<void>;
  read(): Promise<ScreenRead>;
  act(n: number, action: "press" | "focus" | "set", text: string): Promise<string>;
  allowed(ask: boolean): Promise<boolean>;
  access(): Promise<Access>;
  /** Start Isle again. */
  restart(): void;
  /** Isle's own cursor comes out of the island for a job; `rest` sends it home. */
  hand(look: HandLook): void;
  /** A few words beside that cursor; empty shows that it is thinking. */
  handSay(text: string, stay?: boolean): void;
  /** Something about the computer itself (src/voice/computer.ts). Says what it did. */
  computer(what: string, to: number, of: string): Promise<string>;
  /** The pointer goes into the window that was just opened. Nobody has to wait for it. */
  arrive(): void;
  /** Draws on the screen, around things from the last look or at places in its picture. Only a picture: nothing is pressed. */
  draw(marks: Drawn[], add: boolean): Promise<void>;
  wipe(): void;
  /** Is another app using the microphone, as in a call? */
  onCall(): Promise<boolean>;
  /** A command from the menus of the app in front, by its path. */
  menu(path: string[]): Promise<string>;
  /** Is the screen locked? */
  locked(): Promise<boolean>;
  /** Fast mode: shorter ways and pauses. */
  brisk(on: boolean): void;
  files: Files;
  /** May Isle take pictures of the screen? */
  sight(ask: boolean): Promise<boolean>;
  /** `part`: x, y, width and height in the last picture, to see that alone and larger. */
  see(picture: boolean, whole: boolean, part?: [number, number, number, number]): Promise<Sight>;
  /** A square of the last picture as `n` by `n` shades of grey, to read a game board without a model. */
  board(x: number, y: number, size: number, n: number): Promise<Uint8Array>;
  /** click, double, triple, right, move or drag, in the pixels of the last picture. `held`: keys held down meanwhile. */
  point(kind: string, x: number, y: number, x2: number, y2: number, held?: string): Promise<void>;
  under(x: number, y: number): Promise<Spot | null>;
  /** Where typing would go. */
  focus(): Promise<Spot | null>;
  /** Waits for the screen to change, with no model involved. */
  watch(seconds: number): Promise<boolean>;
  /** Whoever waits for the screen to change wakes up. */
  wake(): void;
  /** The job is over: stop waiting, forget the pictures, the cursor goes home. */
  rest(): void;
  /** Seconds since the person last touched the mouse or the keys. */
  untouched(): Promise<number>;
  window(app: string, title: string): Promise<string>;
  projects(): Promise<[string, string][]>;
  agentStart(agent: string, folder: string, prompt: string): Promise<void>;
  providers(): Promise<Provider[]>;
  setKey(provider: string, key: string, base: string): Promise<void>;
  /** `greet`: the person has begun to speak, so its connection is opened too. */
  warm(provider: string, model: string, system: string, greet?: boolean): void;
  ask(a: Ask): Promise<void>;
  cancel(id: string): void;
  /** Tools of other services and programs that the person connected (MCP). */
  links: Links;
  usage(): Promise<UsedBook>;
  clearUsage(): Promise<void>;
  onBrain(cb: (e: BrainEvent) => void): void;
  transcribe(wav: string, lang: string, vocab: string): Promise<string>;
  /** Escape stops Isle from anywhere, only while it is listening or working. */
  escape(on: boolean): void;
  /** Can several helpers work side by side on this computer? */
  seats(): Promise<boolean>;
  /** Closes the windows that helpers opened; how many those were. */
  tidy(): Promise<number>;
  /** The same link for one helper: everything it sees and does is in a window of its own, which it gets with `sit`. */
  seat(n: number): SeatLink;
}
export interface SeatLink extends AssistLink {
  /** An app, or a web page in a new browser window, as place `slot` of `of` on the screen. */
  sit(app: string, url: string, slot: number, of: number): Promise<string>;
  /** Done: its pointer goes home, a window that was the person's goes back to where it was. */
  leave(): void;
}

type Call = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
const listenTo = <T>(name: string, cb: (p: T) => void) => { void import("@tauri-apps/api/event").then(({ listen }) => listen<T>(name, (e) => cb(e.payload))); };

export function nativeAssist(call: Call): AssistLink {
  const link = nativeLink(call);
  return { ...link, seat: (seat) => ({ ...nativeLink((cmd, args) => call(cmd, SEATED.test(cmd) ? { ...args, seat } : args)),
    sit: (app, url, slot, of) => call("control_sit", { seat, app, url, slot, of }), leave: () => { void call("control_leave", { seat }).catch(() => {}); } }) };
}
/** The commands that can be meant for one helper. */
const SEATED = /^(?:control_(?:keys|type|scroll|read|act|see|point|under|menu|focus|watch|wake|window|front|board)|hand_(?:show|say))$/;
const nativeLink = (call: Call): AssistLink => ({
  speechSupport: () => call("speech_support"), speechSettings: (which) => call("speech_settings", { which }),
  speechStart: (lang, vocab, over, here) => call("speech_start", { lang, vocab, over, here: !!here }),
  privateSpot: (n) => call("control_private_spot", { n }), privateFill: (n, site, text) => call("control_private_fill", { n, site, text }),
  speechStop: () => call("speech_stop"),
  speechCancel: () => call("speech_cancel"),
  onSpeech: (cb) => listenTo<SpeechEvent>("isle://speech", cb),
  ...speaker(call),
  ear: {
    state: () => call<EarState>("ear_state"), stop: () => { void call("ear_get_stop").catch(() => {}); }, remove: () => call("ear_remove"),
    get: async (on) => { const { Channel } = await import("@tauri-apps/api/core"), c = new Channel<number>(); c.onmessage = on; await call("ear_get", { on: c }); },
  },
  apps: () => call("control_apps"),
  front: () => call("control_front"),
  openApp: (name) => call("control_open_app", { name }),
  quitApp: (name) => call("control_quit_app", { name }),
  openUrl: (url) => call("control_open_url", { url }),
  keys: (combo, times) => call("control_keys", { combo, times }),
  type: (text) => call("control_type", { text }), erase: (text) => call<boolean>("control_erase", { text }),
  scroll: (lines) => call("control_scroll", { lines }),
  read: () => call("control_read"),
  act: (n, action, text) => call("control_act", { n, action, text }),
  allowed: (ask) => call("control_allowed", { ask }),
  access: () => call("control_access"),
  restart: () => { void call("restart").catch(() => {}); },
  hand: (look) => { void call("hand_show", { look }).catch(() => {}); },
  computer: (what, to, of) => call<string>("control_computer", { what, to, of }),
  arrive: () => { void call("control_arrive").catch(() => {}); },
  handSay: (text, stay) => { void call("hand_say", { text, stay: !!stay }).catch(() => {}); },
  draw: (marks, add) => call("hand_draw", { marks, add }), wipe: () => { void call("hand_wipe").catch(() => {}); }, onCall: () => call("on_call"),
  menu: (path) => call("control_menu", { path }),
  locked: () => call("control_locked"),
  brisk: (on) => { void call("hand_brisk", { on }).catch(() => {}); },
  files: {
    write: (folder, name, text) => call("file_write", { folder, name, text }), pdf: (folder, name, html) => call("file_pdf", { folder, name, html }),
    sheet: (folder, name, sheets) => call("file_sheet", { folder, name, sheets }), image: (path, how) => call("file_image", { path, how }),
    find: (name) => call("file_find", { name }), list: (folder) => call("file_list", { folder }), read: (path) => call("file_read", { path }),
    move: (from, to, copy) => call("file_move", { from, to, copy }), trash: (path) => call("file_trash", { path }), folder: (path) => call("folder_make", { path }), open: (path, show) => call("file_open", { path, show }),
  },
  sight: (ask) => call("control_sight", { ask }),
  see: (picture, whole, part) => call("control_see", { picture, whole, part: part ?? null }),
  board: async (x, y, size, n) => new Uint8Array(await call<ArrayBuffer>("control_board", { x, y, size, n })),
  point: (kind, x, y, x2, y2, held) => call("control_point", { kind, x, y, x2, y2, held: held ?? "" }),
  under: (x, y) => call("control_under", { x, y }),
  focus: () => call("control_focus"),
  watch: (seconds) => call("control_watch", { seconds: Math.round(seconds) }),
  wake: () => { void call("control_wake").catch(() => {}); },
  rest: () => { void call("control_rest").catch(() => {}); },
  untouched: () => call("control_untouched"),
  window: (app, title) => call("control_window", { app, title }),
  projects: () => call("projects"),
  agentStart: (agent, folder, prompt) => call("agent_start", { agent, folder, prompt }),
  providers: () => call("brain_providers"),
  setKey: (provider, key, base) => call("brain_set_key", { provider, key, base }),
  warm: (provider, model, system, greet = false) => { void call("brain_warm", { provider, model, system, greet }).catch(() => {}); },
  ask: (ask) => call("brain_ask", { ask }),
  cancel: (id) => { void call("brain_cancel", { id }).catch(() => {}); },
  links: nativeLinks(call),
  usage: () => call("brain_usage"),
  clearUsage: () => call("brain_usage_clear"),
  onBrain: (cb) => listenTo<BrainEvent>("isle://brain", cb),
  transcribe: (wav, lang, vocab) => call("brain_transcribe", { wav, lang, vocab }),
  escape: (on) => { void call("voice_escape", { on }).catch(() => {}); },
  seats: () => call("control_seats"),
  tidy: () => call("control_tidy"),
  seat: () => { throw new Error("A helper has one seat"); },
});

/** The browser stand-in keeps a list of what it was asked to do (`did`), which is what the hand tests look at. */
/** An open speech model on this computer. `can`: it runs here. */
export interface EarState { can: boolean; ready: boolean; bytes: number }
export interface Ear { state(): Promise<EarState>; /** `on` hears how far it is, 0 to 1. At 1 it is still being made ready. */ get(on: (part: number) => void): Promise<void>; stop(): void; remove(): Promise<void> }
const demoEar = (): Ear => { let ready = false; return { state: async () => ({ can: true, ready, bytes: 632e6 }), get: async (on) => { for (let i = 1; i <= 20; i++) { await new Promise((r) => setTimeout(r, 60)); on(i / 20); } ready = true; }, stop: () => {}, remove: async () => { ready = false; } }; };
const demoNatural = (): Natural => { let have: string[] = []; return { state: async () => ({ ready: have.length > 0, have, bytes: have.length ? 78e6 : 0 }), get: async (v, on) => { for (let i = 1; i <= 20; i++) { await new Promise((r) => setTimeout(r, 60)); on(i / 20); } have = [...have, v]; }, stop: () => {}, remove: async () => { have = []; } }; };
const byHour = (n: number, end: number) => { const w = Array.from({ length: end }, (_, h) => (h < Math.min(9, end - 1) ? 0 : Math.abs(Math.sin(h * 1.7 + n)))), sum = w.reduce((a, b) => a + b, 0) || 1; return Object.fromEntries(w.flatMap((x, h) => (x ? [[h, Math.round((n * x) / sum)]] : []))); };
function demoUsage(): UsedBook {
  const days: UsedBook["days"] = {}, t = new Date();
  for (let i = 24; i >= 0; i--) { const d = new Date(t.getFullYear(), t.getMonth(), t.getDate() - i), k = Math.abs(Math.sin(i * 2.3 + 1)) * (i % 7 === 5 ? 0 : 1); if (k < 0.12) continue;
    const row = (model: string, what: UsedRow["what"], n: number, inp: number, out: number): UsedRow => ({ provider: "claude", model, what, answers: Math.ceil(n * k), input: Math.round(inp * k), cached: Math.round(inp * k * 0.82), output: Math.round(out * k), about: 0, hours: byHour(Math.round(inp * k) + Math.round(out * k), i ? 24 : t.getHours() + 1) });
    days[isoDay(d)] = [row("claude-haiku-5-5", "ask", 14, 62_000, 1500), row("claude-haiku-5-5", "job", 40, 410_000, 5200), row("claude-haiku-5-5", "dictate", 6, 5200, 700), ...(i % 3 ? [] : [row("claude-sonnet-5-6", "job", 12, 190_000, 3100)])]; }
  return { days };
}
/** The day where the person is, as 2026-12-24. */
export const isoDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function demoAssist(): AssistLink & { did: string[]; reply: string[]; hear(e: SpeechEvent): void } {
  const speech: ((e: SpeechEvent) => void)[] = [], brain: ((e: BrainEvent) => void)[] = [], did: string[] = [], dead = new Set<string>();
  const book = demoUsage(); const note = async (s: string) => { did.push(s); };
  const link = {
    did, reply: [] as string[], hear: (e: SpeechEvent) => speech.forEach((f) => f(e)),
    speechSettings: async () => {},
    speechSupport: async (): Promise<SpeechSupport> => ({ available: true, onDevice: true, here: true, permission: "granted", hint: "" }),
    privateSpot: async (_n: number | null): Promise<PrivateSpot> => ({ app: "Safari", title: "Sign in", site: "github.com", name: "Password", secure: true }), privateFill: async (n: number | null, site: string, t: string) => { did.push(`private ${n} ${site} ${t}`); },
    speechStart: async (_lang: string, _vocab: string[], over: boolean, _here?: boolean) => { setTimeout(() => link.hear({ t: "ready", clean: over }), 20); }, speechStop: async () => {}, speechCancel: async () => {},
    onSpeech: (f: (e: SpeechEvent) => void) => { speech.push(f); },
    say: (t: string) => { if (t) void note(`say ${t}`); }, sayMore: (t: string) => { void note(`more ${t}`); }, saying: async () => false, natural: demoNatural(), ear: demoEar(),
    apps: async () => ["Safari", "Notes", "Spotify", "Visual Studio Code", "Calendar", "Mail", "Terminal"], front: async () => "Safari",
    openApp: async (n: string) => { await note(`open ${n}`); return n; }, quitApp: async (n: string) => { await note(`quit ${n}`); return n; },
    openUrl: (u: string) => note(`url ${u}`), keys: (c: string, n: number) => note(`keys ${c} ${n}`), type: (t: string) => note(`type ${t}`), erase: async (t: string) => { await note(`erase ${t}`); return true; }, scroll: (n: number) => note(`scroll ${n}`),
    read: async (): Promise<ScreenRead> => ({ app: "Safari", title: "Example", selection: "", elements: [{ n: 1, role: "button", name: "Send" }, { n: 2, role: "field", name: "Message" }] }),
    act: async (n: number, a: string, t: string) => { await note(`act ${a} ${n} ${t}`.trim()); return "ok"; }, allowed: async (_ask: boolean) => true,
    access: async (): Promise<Access> => ({ touch: true, see: true, reopen: false }), restart: () => { did.push("restart"); }, hand: () => {}, arrive: () => {}, computer: async (what: string, to: number, of: string) => { await note(["computer", what, to || "", of].filter(Boolean).join(" ")); return "Done"; }, handSay: (_t: string, _stay?: boolean) => {}, draw: async (m: Drawn[], add: boolean) => { await note(`draw${add ? " more" : ""} ${m.map((x) => `${x.kind} ${x.n ?? x.at.join(",")}${x.text ? ` ${x.text}` : ""}`).join("; ")}`); }, wipe: () => { did.push("wipe"); }, onCall: async () => false,
    menu: async (p: string[]) => { await note(`menu ${p.join(" > ")}`); return p.join(" > "); }, locked: async () => false, brisk: () => {}, board: async (): Promise<Uint8Array> => { throw new Error("no picture"); }, wake: () => {},
    files: {
      write: async (f: string, n: string, _t: string) => { await note(`write ${f}/${n}`); return `~/${f || "Downloads"}/${n}`; }, sheet: async (f: string, n: string, _s: Sheet[]) => { await note(`sheet ${f}/${n}`); return `~/${f || "Downloads"}/${n}.xlsx`; }, image: async (p: string, h: { to: string; width: number; kb: number }) => { await note(`image ${[p, h.to, h.width || "", h.kb || ""].filter(Boolean).join(" ")}`); return [{ path: "~/Desktop/Beach small.jpg", was: 4_200_000, now: 610_000 }]; }, pdf: async (f: string, n: string, _h: string) => { await note(`pdf ${f}/${n}`); return `~/${f || "Downloads"}/${n}.pdf`; },
      find: async (n: string): Promise<FileItem[]> => [{ path: `~/Documents/${n}.pdf`, folder: false, bytes: 48_000 }], list: async (): Promise<FileItem[]> => [], read: async () => "Hello", move: async (a: string, b: string, c: boolean) => { await note(`${c ? "copy" : "move"} ${a} ${b}`); return b; },
      trash: async (p: string) => { await note(`trash ${p}`); return p; }, folder: async (p: string) => { await note(`folder ${p}`); return p; }, open: async (p: string, s: boolean) => { await note(`${s ? "show" : "open"} ${p}`); return p; },
    } as Files,
    sight: async (_ask: boolean) => true, see: async (_picture: boolean, _whole: boolean, _part?: [number, number, number, number]): Promise<Sight> => { did.push("see"); return { ...(await link.read()), image: `p${did.length}`, width: 1280, height: 800, changed: true }; },
    point: (k: string, x: number, y: number, x2: number, y2: number, _held?: string) => note(`${k} ${x},${y}${k === "drag" ? ` ${x2},${y2}` : ""}`), under: async (): Promise<Spot | null> => null, focus: async (): Promise<Spot | null> => ({ app: "Safari", title: "Example", role: "field", name: "Search", secure: false }),
    watch: async () => { did.push("watch"); return true; }, rest: () => {}, untouched: async () => 1e6, window: async (a: string, t: string) => { await note(`window ${a} ${t}`.trim()); return a; },
    projects: async (): Promise<[string, string][]> => [["isle", "/Users/me/Developer/isle"], ["site", "/Users/me/Developer/site"]], agentStart: (a: string, f: string, p: string) => note(`agent ${a} ${f} ${p}`),
    providers: async (): Promise<Provider[]> => [
      { id: "claude", name: "Claude Code", kind: "cli", ready: true, models: ["haiku", "sonnet", "opus"], sees: true, hint: "Uses the Claude plan you are signed in with" },
      { id: "codex", name: "Codex", kind: "cli", ready: false, models: [], hint: "Install Codex and sign in" },
      { id: "gemini", name: "Gemini CLI", kind: "cli", ready: false, models: [], hint: "Install Gemini CLI and sign in" },
      { id: "ollama", name: "Ollama", kind: "local", ready: true, models: ["llama4:8b"], hint: "Runs on this computer. Nothing leaves it" },
      { id: "lmstudio", name: "LM Studio", kind: "local", ready: false, models: [], hint: "Open LM Studio on this computer to use it" },
      { id: "openrouter", name: "OpenRouter", kind: "key", ready: false, models: ["anthropic/claude-haiku-5.5"], hint: "Add a key from openrouter.ai" },
      { id: "openai", name: "OpenAI", kind: "key", ready: false, models: ["gpt-6-luna"], hint: "Add a key from platform.openai.com" },
    ],
    setKey: async () => {}, warm: () => {}, cancel: (id: string) => { dead.add(id); },
    ask: async (a: Ask) => {
      const text = link.reply.shift() ?? "This is the demo. In the app this goes to the model you use.";
      const parts = text.match(/[\s\S]{1,9}/g) ?? []; let i = 0;
      const tick = () => { if (dead.has(a.id)) return; const p = parts[i++]; brain.forEach((f) => f(p === undefined ? { t: "done", id: a.id, used: { model: "claude-haiku-5-5", input: 4200, cached: 3600, output: Math.ceil(text.length / 4) } } : { t: "delta", id: a.id, text: p })); if (p !== undefined) setTimeout(tick, 12); };
      setTimeout(tick, 30);
    },
    onBrain: (f: (e: BrainEvent) => void) => { brain.push(f); },
    links: demoLinks(did), usage: async () => book, clearUsage: async () => { book.days = {}; },
    transcribe: async () => "what time is it", escape: () => {},
    seats: async () => true, tidy: async () => { did.push("tidy"); return 2; },
    seat: (n: number): SeatLink => { const by = <A extends unknown[], T>(f: (...a: A) => Promise<T>) => async (...a: A): Promise<T> => { const at = did.length, out = await f(...a); for (let i = at; i < did.length; i++) if (!/^\d:/.test(did[i]!)) { did[i] = `${n}:${did[i]}`; break; } return out; };
      return { ...link, keys: by(link.keys), type: by(link.type), act: by(link.act), point: by(link.point), see: by(link.see), sit: async (a, u, s, of) => { did.push(`${n}:sit ${a || u} ${s + 1}/${of}`); return a || "Brave Browser"; }, leave: () => { did.push(`${n}:leave`); } }; },
  };
  return link;
}
