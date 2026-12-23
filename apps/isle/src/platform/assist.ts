// The part of the bridge that hears, speaks, thinks and acts (src-tauri/src/assist.rs and brain.rs). bridge.ts hands it out
// as `bridge.assist`; nothing else imports the native side. In a plain browser a stand-in answers, so the voice code can be
// developed and tested without a microphone or a model.

export interface SpeechSupport { available: boolean; onDevice: boolean; sharp?: boolean; permission: "granted" | "denied" | "ask"; hint: string }
export type SpeechEvent = { t: "ready" } | { t: "partial"; text: string } | { t: "final"; text: string; other?: string } | { t: "level"; level: number } | { t: "error"; text: string };
export interface ScreenItem { n: number; role: string; name: string; value?: string; at?: [number, number] }
export interface ScreenRead { app: string; title: string; selection: string; elements: ScreenItem[] }
/** One look at the app in front: its numbered list, and the name of a picture when Isle may take one. */
export interface Sight extends ScreenRead { image: string; width: number; height: number; changed: boolean }
export interface Spot { app: string; title: string; role: string; name: string; secure: boolean }
export interface Provider { id: string; name: string; kind: "cli" | "local" | "key"; ready: boolean; models: string[]; hint: string; sees?: boolean }
export interface Turn { role: "user" | "assistant"; text: string; image?: string }
export interface Ask { id: string; provider: string; model: string; system: string; turns: Turn[]; max_tokens: number }
export type BrainEvent = { t: "delta"; id: string; text: string } | { t: "done"; id: string } | { t: "error"; id: string; text: string };

export interface AssistLink {
  speechSupport(): Promise<SpeechSupport>;
  speechStart(lang: string, vocab: string[]): Promise<void>;
  speechStop(): Promise<void>;
  speechCancel(): Promise<void>;
  onSpeech(cb: (e: SpeechEvent) => void): void;
  /** Read aloud with the system voice. Empty stops it. */
  say(text: string): void;
  apps(): Promise<string[]>;
  front(): Promise<string | null>;
  openApp(name: string): Promise<string>;
  quitApp(name: string): Promise<string>;
  openUrl(url: string): Promise<void>;
  keys(combo: string, times: number): Promise<void>;
  type(text: string): Promise<void>;
  scroll(lines: number): Promise<void>;
  read(): Promise<ScreenRead>;
  act(n: number, action: "press" | "focus" | "set", text: string): Promise<string>;
  allowed(ask: boolean): Promise<boolean>;
  /** May Isle take pictures of the screen? */
  sight(ask: boolean): Promise<boolean>;
  see(picture: boolean, whole: boolean): Promise<Sight>;
  /** click, double, right, move or drag, in the pixels of the last picture. */
  point(kind: string, x: number, y: number, x2: number, y2: number): Promise<void>;
  under(x: number, y: number): Promise<Spot | null>;
  /** Where typing would go. */
  focus(): Promise<Spot | null>;
  /** Waits for the screen to change, with no model involved. */
  watch(seconds: number): Promise<boolean>;
  /** The job is over: stop waiting and forget the pictures. */
  rest(): void;
  /** Seconds since the person last touched the mouse or the keys. */
  untouched(): Promise<number>;
  window(app: string, title: string): Promise<string>;
  projects(): Promise<[string, string][]>;
  agentStart(agent: string, folder: string, prompt: string): Promise<void>;
  providers(): Promise<Provider[]>;
  setKey(provider: string, key: string, base: string): Promise<void>;
  warm(provider: string, model: string, system: string): void;
  ask(a: Ask): Promise<void>;
  cancel(id: string): void;
  onBrain(cb: (e: BrainEvent) => void): void;
  transcribe(wav: string, lang: string, vocab: string): Promise<string>;
  /** Escape stops Isle from anywhere, only while it is listening or working. */
  escape(on: boolean): void;
}

type Call = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
const listenTo = <T>(name: string, cb: (p: T) => void) => { void import("@tauri-apps/api/event").then(({ listen }) => listen<T>(name, (e) => cb(e.payload))); };

export const nativeAssist = (call: Call): AssistLink => ({
  speechSupport: () => call("speech_support"),
  speechStart: (lang, vocab) => call("speech_start", { lang, vocab }),
  speechStop: () => call("speech_stop"),
  speechCancel: () => call("speech_cancel"),
  onSpeech: (cb) => listenTo<SpeechEvent>("isle://speech", cb),
  say: (text) => { void call("say", { text }).catch(() => {}); },
  apps: () => call("control_apps"),
  front: () => call("control_front"),
  openApp: (name) => call("control_open_app", { name }),
  quitApp: (name) => call("control_quit_app", { name }),
  openUrl: (url) => call("control_open_url", { url }),
  keys: (combo, times) => call("control_keys", { combo, times }),
  type: (text) => call("control_type", { text }),
  scroll: (lines) => call("control_scroll", { lines }),
  read: () => call("control_read"),
  act: (n, action, text) => call("control_act", { n, action, text }),
  allowed: (ask) => call("control_allowed", { ask }),
  sight: (ask) => call("control_sight", { ask }),
  see: (picture, whole) => call("control_see", { picture, whole }),
  point: (kind, x, y, x2, y2) => call("control_point", { kind, x, y, x2, y2 }),
  under: (x, y) => call("control_under", { x, y }),
  focus: () => call("control_focus"),
  watch: (seconds) => call("control_watch", { seconds: Math.round(seconds) }),
  rest: () => { void call("control_rest").catch(() => {}); },
  untouched: () => call("control_untouched"),
  window: (app, title) => call("control_window", { app, title }),
  projects: () => call("projects"),
  agentStart: (agent, folder, prompt) => call("agent_start", { agent, folder, prompt }),
  providers: () => call("brain_providers"),
  setKey: (provider, key, base) => call("brain_set_key", { provider, key, base }),
  warm: (provider, model, system) => { void call("brain_warm", { provider, model, system }).catch(() => {}); },
  ask: (ask) => call("brain_ask", { ask }),
  cancel: (id) => { void call("brain_cancel", { id }).catch(() => {}); },
  onBrain: (cb) => listenTo<BrainEvent>("isle://brain", cb),
  transcribe: (wav, lang, vocab) => call("brain_transcribe", { wav, lang, vocab }),
  escape: (on) => { void call("voice_escape", { on }).catch(() => {}); },
});

/** The browser stand-in keeps a list of what it was asked to do (`did`), which is what the hand tests look at. */
export function demoAssist(): AssistLink & { did: string[]; reply: string[]; hear(e: SpeechEvent): void } {
  const speech: ((e: SpeechEvent) => void)[] = [], brain: ((e: BrainEvent) => void)[] = [], did: string[] = [], dead = new Set<string>();
  const note = async (s: string) => { did.push(s); };
  const link = {
    did, reply: [] as string[], hear: (e: SpeechEvent) => speech.forEach((f) => f(e)),
    speechSupport: async (): Promise<SpeechSupport> => ({ available: true, onDevice: true, permission: "granted", hint: "" }),
    speechStart: async () => { setTimeout(() => link.hear({ t: "ready" }), 20); }, speechStop: async () => {}, speechCancel: async () => {},
    onSpeech: (f: (e: SpeechEvent) => void) => { speech.push(f); },
    say: (t: string) => { if (t) void note(`say ${t}`); },
    apps: async () => ["Safari", "Notes", "Spotify", "Visual Studio Code", "Calendar", "Mail", "Terminal"], front: async () => "Safari",
    openApp: async (n: string) => { await note(`open ${n}`); return n; }, quitApp: async (n: string) => { await note(`quit ${n}`); return n; },
    openUrl: (u: string) => note(`url ${u}`), keys: (c: string, n: number) => note(`keys ${c} ${n}`), type: (t: string) => note(`type ${t}`), scroll: (n: number) => note(`scroll ${n}`),
    read: async (): Promise<ScreenRead> => ({ app: "Safari", title: "Example", selection: "", elements: [{ n: 1, role: "button", name: "Send" }, { n: 2, role: "field", name: "Message" }] }),
    act: async (n: number, a: string, t: string) => { await note(`act ${a} ${n} ${t}`.trim()); return "ok"; }, allowed: async () => true,
    sight: async () => true, see: async (): Promise<Sight> => { did.push("see"); return { ...(await link.read()), image: `p${did.length}`, width: 1280, height: 800, changed: true }; },
    point: (k: string, x: number, y: number, x2: number, y2: number) => note(`${k} ${x},${y}${k === "drag" ? ` ${x2},${y2}` : ""}`), under: async (): Promise<Spot | null> => null, focus: async (): Promise<Spot | null> => ({ app: "Safari", title: "Example", role: "field", name: "Search", secure: false }),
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
      const tick = () => { if (dead.has(a.id)) return; const p = parts[i++]; brain.forEach((f) => f(p === undefined ? { t: "done", id: a.id } : { t: "delta", id: a.id, text: p })); if (p !== undefined) setTimeout(tick, 12); };
      setTimeout(tick, 30);
    },
    onBrain: (f: (e: BrainEvent) => void) => { brain.push(f); },
    transcribe: async () => "what time is it", escape: () => {},
  };
  return link;
}
