// One conversation with the notch, from the key going down to the last thing done. Hearing is native and streams words
// while you speak; what is said goes to the instant router first and to a model only when that cannot place it. The island
// only draws `View`.
import type { AssistLink, BrainEvent, Provider, SpeechEvent, SpeechSupport, Turn } from "../platform/assist";
import type { VoiceKey } from "../platform/bridge";
import { instant } from "./instant";
import { LineReader, type Call, type Line } from "./lines";
import { releaseOutcome } from "./hold";
import { state, system, type Mode } from "./prompt";
import { Recorder } from "./recorder";
import { dictation, stripWake } from "./router";
import { FILLERS } from "./spoken";
import { TOOLS, isTool, snapshot, type Done, type Env, type Stage } from "./tools";
import { encodeWav, hasSpeech, toBase64 } from "./wav";

export interface Act { text: string; state: "run" | "ok" | "bad" }
export interface View {
  k: "idle" | "listening" | "thinking" | "working" | "confirm" | "done";
  /** Listening on between requests with nothing to show: only the orb beside the camera. */
  rest: boolean;
  /** "dictate": what is said is typed, nothing else. */
  dictate: boolean;
  handsFree: boolean;
  heard: string;
  say: string;
  acts: Act[];
  /** The question of a "confirm": its two buttons. */
  ask: { text: string; yes: string; no: string } | null;
  ok: boolean;
}
const IDLE: View = { k: "idle", rest: false, dictate: false, handsFree: false, heard: "", say: "", acts: [], ask: null, ok: true };

const STEPS: Record<Mode, number> = { fast: 3, normal: 14 }, TOKENS: Record<Mode, number> = { fast: 900, normal: 3000 };
/** A conversation is forgotten after this long without a word. */
const FORGET_MS = 3 * 60_000;
const YES = /^(?:yes|yeah|yep|yup|sure|ok|okay|do it|go ahead|confirm|please do|use it|go for it)\b/i, NO = /^(?:no|nope|nah|don'?t|cancel|stop|never ?mind|not now)\b/i;
const QUIET = /^(?:(?:ok(?:ay)?|please|isle|now|just),? )*(?:cancel|stop(?: it| that)?|never ?mind|forget it|thank you|thanks|that'?s all|that will be all|dismiss|close|shut (?:down|up)|go away|be quiet|quiet)(?:,? (?:isle|now|please|thanks))*[\s.!]*$/i;
/** Asked for by name: the microphone goes off, whatever Settings say. */
const BYE = /^(?:(?:ok(?:ay)?|please|isle|now),? )*(?:stop listening|go to sleep|sleep|bye(?: bye)?|good ?bye)(?:,? (?:isle|now|please|thanks))*[\s.!]*$/i;
/** The model's way of saying that it only overheard this. */
const OVERHEARD = /^\s*\(?not for me/i;
/** Without a word, listening on after an answer ends this long after the answer has gone. */
const FOLLOW_MS = 6000;

export class VoiceSession {
  view: View = IDLE;
  private subs = new Set<(v: View) => void>();
  private lvl = new Set<(l: number) => void>();
  private run = 0; // goes up whenever what was going on no longer counts
  private support: SpeechSupport | null = null;
  private rec = new Recorder();
  private recording = false;
  /** Set by "ready": what arrives before it still belongs to the recording that was just stopped. */
  private armed = false;
  private downAt = 0; private stopOnUp = false; private released = false;
  private quietT = 0; private endT = 0; private hideT = 0; private partialAt = 0;
  private apps: string[] = []; private appsAt = 0;
  /** The conversation word for word: a model that is still running carries on from it instead of starting again. */
  private turns: Turn[] = []; private turnsAt = 0;
  /** What was done without the model since its last answer; it hears about it with the next question. */
  private since: string[] = [];
  /** Text from another app is in the conversation, so everything risky is asked about until it is forgotten. */
  private tainted = false;
  private providers: Provider[] = [];
  private answer: ((yes: boolean) => void) | null = null;
  private brain: ((e: BrainEvent) => void) | null = null; private brainId = "";
  /** Started by a tap, or set to stay: after an answer it listens for the next request. */
  private chat = false; private again = false; private restT = 0; private resumeT = 0; private began = 0; private short = 0;
  /** "always", some time after the last answer: only what begins with "Isle" is for Isle. The rest is dropped here and goes nowhere. */
  private doze = false;
  private away = -1; // the request in which "Not now" was the answer to Accessibility
  /** What the last dictation typed, so "scratch that" can take it back. */
  private typed: { len: number; at: number } | null = null;

  constructor(private stage: Stage, private link: AssistLink) {
    link.onSpeech((e) => this.speech(e));
    link.onBrain((e) => { if (e.id === this.brainId) this.brain?.(e); });
    this.rec.onLevel = (l) => this.lvl.forEach((f) => f(l));
    this.rec.onLimit = () => this.commit();
  }
  onView(f: (v: View) => void) { this.subs.add(f); }
  onLevel(f: (l: number) => void) { this.lvl.add(f); }
  get mode(): Mode { return this.stage.settings.voiceMode; }

  private put(p: Partial<View>) {
    const keys = (v: View) => v.k !== "idle" && !(v.rest && this.doze), was = keys(this.view); this.view = { ...this.view, ...p }; // Esc belongs to the other apps again while it only waits for its name
    if (keys(this.view) !== was) this.link.escape(!was);
    clearTimeout(this.hideT); clearTimeout(this.resumeT);
    if (this.view.k === "done") {
      if (this.chat && !this.view.dictate && this.support?.available) this.resumeT = setTimeout(() => void this.resume(), this.stage.settings.voiceSpeak && this.view.say ? 500 + this.view.say.length * 62 : 60) as unknown as number;
      else this.hideT = setTimeout(() => this.idle(), this.linger()) as unknown as number;
    }
    this.subs.forEach((f) => f(this.view));
  }
  /** How long what is there now stays in view. */
  private linger() { const s = this.stage.settings.voiceLinger, v = this.view; return v.say ? Math.min(30_000, (s - 1.8) * 1000 + v.say.length * 45) : (v.ok ? 0.3 : 0.7) * s * 1000; }
  /** After an answer: the microphone opens again with the answer still there, then only the orb is left. */
  private async resume() {
    const stay = this.stage.settings.voiceStay; if (!this.chat || this.view.k !== "done" || stay === "once") { if (this.view.k === "done") this.idle(); return; }
    // A recording that ends at once, over and over, means the microphone is not really there.
    this.short = performance.now() - this.began < 1500 ? this.short + 1 : 0; if (this.short > 3) return this.idle();
    const linger = this.linger(); this.again = true;
    await this.begin(true, false); if (!this.on()) return;
    clearTimeout(this.restT); this.restT = setTimeout(() => this.settle(), linger) as unknown as number;
    if (stay === "follow") { clearTimeout(this.quietT); this.quietT = setTimeout(() => { if (this.view.k === "listening" && !this.view.heard) this.cancel(); }, linger + FOLLOW_MS) as unknown as number; }
    else { clearTimeout(this.dozeT); this.dozeT = setTimeout(() => { if (this.view.k === "listening" && !this.view.heard) { this.doze = true; this.settle(); } }, linger + FOLLOW_MS) as unknown as number; }
  }
  private dozeT = 0;
  private on() { return this.view.k === "listening"; }
  /** Overheard while waiting for its name: forget it and listen afresh. */
  private async afresh() {
    clearTimeout(this.quietT); this.halt(); this.view = { ...this.view, k: "done", heard: "" }; this.short = performance.now() - this.began < 1000 ? this.short + 1 : 0; if (this.short > 3) return this.idle();
    this.again = true; await this.begin(true, false, true);
  }
  /** Nothing said yet: fold away to the orb, still listening. */
  private settle() { if (this.view.k === "listening" && !this.view.heard) this.put({ rest: true, say: "", acts: [], ok: true }); }
  private idle() { clearTimeout(this.dozeT); this.doze = false; clearTimeout(this.restT); clearTimeout(this.resumeT); this.chat = false; this.again = false; this.view = { ...IDLE }; this.link.escape(false); this.subs.forEach((f) => f(this.view)); }
  private end(p: Partial<View> = {}) { this.put({ k: "done", ask: null, ok: true, ...p }); if (this.view.say && this.stage.settings.voiceSpeak) this.link.say(this.view.say); }
  private fail(text: string) { this.put({ k: "done", say: text, ok: false, ask: null }); }

  // ---- keys and buttons
  key(k: VoiceKey) {
    if (k === "escape") { this.cancel(); return; }
    if (!this.stage.settings.voice) return;
    const dictate = k === "dictate-down", v = this.view;
    if (k === "down" || dictate) {
      this.downAt = performance.now();
      if (v.k === "listening" && v.handsFree && !this.doze) this.stopOnUp = true; // a tap that ends hands-free listening
      else { this.again = false; this.chat = !dictate && this.stage.settings.voiceStay === "always"; void this.begin(false, dictate); }
    } else if (k === "up" || k === "dictate-up") {
      if (this.stopOnUp) { this.stopOnUp = false; if (v.heard || this.recording) this.commit(); else this.cancel(); return; }
      if (v.k !== "listening") return;
      if (releaseOutcome(performance.now() - this.downAt) === "commit") this.commit(); else { this.chat = !v.dictate && this.stage.settings.voiceStay !== "once"; this.put({ handsFree: true }); this.quiet(); }
    } else if (v.k === "listening" && !this.doze) { if (v.heard || this.recording) this.commit(); else this.cancel(); } else { this.again = false; this.chat = this.stage.settings.voiceStay !== "once"; void this.begin(true, false); } // "tap": the tray menu, which has no key-up
  }
  /** The buttons in the panel. */
  press(a: "yes" | "no" | "stop") { if (a === "stop") this.cancel(); else this.answer?.(a === "yes"); }
  /** Stop everything: the microphone, the model, what is queued. */
  cancel() {
    this.run++; this.chat = false; this.halt(); this.answer?.(false); this.stopOnUp = false;
    if (this.brainId) { this.link.cancel(this.brainId); this.brainId = ""; } this.brain?.({ t: "error", id: "", text: "" }); this.brain = null;
    this.link.say(""); clearTimeout(this.hideT); if (this.view.k !== "idle") this.idle();
  }
  private halt() { clearTimeout(this.quietT); clearTimeout(this.endT); if (this.recording) { this.recording = false; this.rec.cancel(); } else if (this.view.k === "listening" || this.released) void this.link.speechCancel().catch(() => {}); this.released = false; }

  // ---- hearing
  private async begin(handsFree: boolean, dictate: boolean, dozing = false) {
    clearTimeout(this.dozeT); if (!dozing) this.doze = false;
    const pending = this.answer; // speaking while a question is up answers it
    if (!pending) { if (this.view.k !== "idle") this.cancelQuietly(); this.run++; }
    const run = this.run, s = this.stage.settings, again = this.again; this.released = false; this.armed = false; this.partialAt = 0; this.began = performance.now();
    clearTimeout(this.restT); clearTimeout(this.resumeT);
    if (pending || again) { this.view = { ...this.view, heard: "", rest: dozing }; } else this.view = { ...IDLE };
    this.put({ k: "listening", handsFree, dictate });
    if (!dictate) this.ready();
    try {
      this.support ??= await this.link.speechSupport();
      if (run !== this.run) return;
      if (this.support.available) await this.link.speechStart(s.voiceLang, this.vocab());
      else { await this.rec.start(); this.recording = true; if (run !== this.run) this.halt(); }
      if (handsFree && !again) this.quiet();
    } catch (e) { this.support = null; if (run === this.run) this.chat = false; if (run === this.run && again) this.idle(); else if (run === this.run) this.fail(say(e, "Allow the microphone for Isle")); }
  }
  private cancelQuietly() { const v = this.view; this.halt(); if (this.brainId) { this.link.cancel(this.brainId); this.brainId = ""; } this.brain?.({ t: "error", id: "", text: "" }); this.brain = null; this.link.say(""); this.view = v; }
  /** While the first words are being said: the list of apps, and the model woken up. */
  private ready() {
    if (performance.now() - this.appsAt > 300_000 || !this.apps.length) { this.appsAt = performance.now(); void this.link.apps().then((a) => { this.apps = a; }).catch(() => {}); }
    const s = this.stage.settings; if (!s.voiceBrain || s.voiceBrain === "none") return;
    this.forget(); if (this.turns.length) return; // the one that gave the last answer is still there
    void this.pick().then((p) => { if (p) this.link.warm(p.id, p.model, system(this.mode, this.stage.specs())); }).catch(() => {});
  }
  private vocab() { return [...new Set(["Isle", ...this.stage.settings.voiceVocab.split(",").map((x) => x.trim()).filter(Boolean), "Spotify", "YouTube"])].slice(0, 80); }

  private speech(e: SpeechEvent) {
    if (e.t === "ready") { this.armed = true; return; }
    if (!this.armed && e.t !== "error") return;
    if (e.t === "level") { this.lvl.forEach((f) => f(e.level)); return; }
    if (this.view.k !== "listening") return;
    if (e.t === "error") { this.halt(); this.chat = false; if (this.again) this.idle(); else this.fail(e.text); return; }
    if (this.doze && (e.t === "partial" || e.t === "final")) {
      if (!NAMED.test(e.text.trim())) { if (e.t === "final") void this.afresh(); else if (e.text) { clearTimeout(this.quietT); this.quietT = setTimeout(() => void this.afresh(), 1200) as unknown as number; } return; }
      this.doze = false; this.link.escape(true);
    }
    if (e.t === "partial") { if (e.text !== this.view.heard) { this.partialAt = performance.now(); clearTimeout(this.restT); clearTimeout(this.dozeT); this.put({ heard: e.text, rest: false, ...(this.answer ? {} : { say: "", acts: [], ok: true }) }); if (this.released) this.early(); else this.quiet(); } }
    else if (e.t === "final") { clearTimeout(this.quietT); clearTimeout(this.endT); this.released = false; void this.heard(e.text || this.view.heard); }
  }
  /** Hands-free: a pause ends it. Short when the words already make a clear command. */
  private quiet() {
    clearTimeout(this.quietT); const v = this.view; if (v.k !== "listening" || !v.handsFree || v.dictate) return;
    const ms = !v.heard ? 9000 : this.mode === "normal" ? 1500 : this.sure(v.heard) ? 550 : 1000;
    this.quietT = setTimeout(() => (this.view.heard || this.recording ? this.commit() : this.cancel()), ms) as unknown as number;
  }
  private sure(text: string) { if (this.answer) return false; const t = stripWake(text).rest; return QUIET.test(t) || BYE.test(t) || !!instant(t, this.known()); }
  /** The key is up. In fast mode a clear command that has been steady for a moment runs now, without waiting for the last word on it. */
  private commit() {
    if (this.view.k !== "listening") return;
    clearTimeout(this.quietT);
    if (this.recording) { void this.fromRecording(); return; }
    this.released = true;
    if (this.early()) return;
    void this.link.speechStop().catch(() => {});
    clearTimeout(this.endT); this.endT = setTimeout(() => { if (this.view.k === "listening") { this.released = false; void this.link.speechCancel().catch(() => {}); void this.heard(this.view.heard); } }, 1600) as unknown as number;
  }
  private early(): boolean {
    const v = this.view; if (this.mode !== "fast" || v.dictate || !v.heard || performance.now() - this.partialAt < 260 || !this.sure(v.heard)) return false;
    clearTimeout(this.endT); this.released = false; void this.link.speechCancel().catch(() => {}); void this.heard(v.heard); return true;
  }
  private async fromRecording() {
    const run = this.run; this.recording = false; const take = await this.rec.stop(); if (run !== this.run) return;
    if (!hasSpeech(take.samples)) return this.fail("Didn't hear anything");
    this.put({ k: "thinking" });
    try { const t = await this.link.transcribe(toBase64(encodeWav(take.samples)), this.stage.settings.voiceLang, this.vocab().join(", ")); if (run === this.run) await this.heard(t); } catch (e) { if (run === this.run) this.fail(say(e, "Could not turn that into words")); }
  }
  private async heard(text: string) {
    const t = text.trim();
    if (!t) {
      if (this.answer) { this.put({ k: "confirm" }); return; }
      if (this.again && this.stage.settings.voiceStay === "always") { this.view = { ...this.view, k: "done", heard: "" }; await this.resume(); this.settle(); return; } // the system ended a long silence
      return this.again ? this.cancel() : this.fail("Didn't hear anything");
    }
    if (this.answer) { if (YES.test(t)) this.answer(true); else if (NO.test(t)) this.answer(false); else this.put({ k: "confirm", heard: t }); return; }
    if (this.view.dictate) return this.dictate(t);
    return this.handle(t);
  }

  // ---- doing
  /** Acting in another app needs the system's permission. Ask here, open the right window, and carry on as soon as it is given. */
  private async access(run: number): Promise<boolean> {
    if (await this.link.allowed(false).catch(() => true)) return true;
    if (this.away === run) return false;
    if (!(await this.confirm("To type and click in other apps, Isle needs Accessibility", "Allow", "Not now", run))) { this.away = run; return false; }
    void this.link.allowed(true).catch(() => {}); this.put({ k: "working", say: "Switch Isle on in the window that opened, and I carry on by myself. Already on? Switch it off and on again" });
    for (let i = 0; i < 90 && run === this.run; i++) { await new Promise((res) => setTimeout(res, 1000)); if (await this.link.allowed(false).catch(() => false)) { this.put({ say: "" }); return run === this.run; } }
    return false;
  }
  private known() { return { screens: this.stage.screens(), current: this.stage.current(), apps: this.apps, specs: this.stage.specs() }; }
  /** The words are known: decide and act. Also the way in for tests and the browser. */
  async handle(text: string) {
    const run = ++this.run, said = stripWake(text).rest.trim() || text.trim();
    this.view = { ...this.view, dictate: false, ask: null, say: "", acts: [], ok: true };
    // "Shut down", "that's all": out of the way, but in a conversation still there for the next thing you say.
    if (BYE.test(said)) return this.idle();
    if (QUIET.test(said)) return this.hush();
    if (!this.apps.length) this.apps = await this.link.apps().catch(() => []);
    if (run !== this.run) return;
    const now = instant(said, this.known());
    if (now) {
      this.put({ k: "working", heard: said }); const env = this.env(); let last: Done | null = null, edited = false;
      for (const c of now) { if (TOOLS[c.t]?.edits && !edited) { edited = true; snapshot(this.stage); } last = await this.do(c, env, false, true, run); if (run !== this.run) return; if (!last.ok) break; }
      this.forget(); this.turnsAt = performance.now(); this.since = [...this.since, `"${said.slice(0, 160)}" (done: ${now.map((c) => c.t).join(", ")})`].slice(-6); this.showChange(last);
      return this.end({ say: last?.say ?? (last && !last.ok ? last.text : ""), ok: !!last?.ok });
    }
    await this.think(said, run);
  }
  private async hush() {
    if (!this.chat) return this.idle();
    clearTimeout(this.hideT); this.view = { ...IDLE, k: "done" }; await this.resume(); this.settle();
  }
  private env(): Env { return { stage: this.stage, link: this.link, apps: this.apps }; }
  private forget() { if (performance.now() - this.turnsAt > FORGET_MS) { this.turns = []; this.since = []; this.tainted = false; } }
  private showChange(d: Done | null) { if (d?.ok && d.show) this.stage.reveal(d.show); }

  /** Run one call, asking first when it cannot be taken back. `direct`: the person said exactly this, so their words are the yes. */
  private async do(c: Call, env: Env, tainted: boolean, direct: boolean, run: number): Promise<Done> {
    const tool = TOOLS[c.t]!; const act: Act = { text: LABEL[c.t] ?? "Working", state: "run" };
    if (ELSEWHERE.has(c.t) && !this.stage.settings.voiceScreen) return { ok: false, text: "Acting in other apps is off in Settings, Voice" };
    if (ELSEWHERE.has(c.t) && !(await this.access(run))) return { ok: false, text: NEEDS };
    const q = direct && c.t === "keys" ? null : ((await tool.risk?.(c.a, env, tainted)) ?? null);
    if (run !== this.run) return { ok: false, text: "Stopped" };
    if (q && !(await this.confirm(q, "Yes", "No", run))) return { ok: false, text: "You said no" };
    if (run !== this.run) return { ok: false, text: "Stopped" };
    this.put({ k: "working", acts: [...this.view.acts, act].slice(-5) });
    let d: Done; try { d = await tool.run(c.a, env); } catch (e) { d = { ok: false, text: say(e, "That did not work") }; }
    if (run === this.run) this.put({ acts: this.view.acts.map((x) => (x === act ? { text: d.text, state: d.ok ? "ok" : "bad" } : x)) });
    return d;
  }
  private confirm(text: string, yes: string, no: string, run: number): Promise<boolean> {
    if (run !== this.run) return Promise.resolve(false);
    return new Promise((res) => {
      const t = setTimeout(() => done(false), 60_000), done = (y: boolean) => { clearTimeout(t); this.answer = null; if (run === this.run) this.put({ k: "working", ask: null }); res(y && run === this.run); };
      this.answer = done; this.put({ k: "confirm", ask: { text, yes, no } });
    });
  }

  /** The model and provider for this mode, or null when there is none. */
  private async pick(): Promise<{ id: string; name: string; model: string } | null> {
    const s = this.stage.settings;
    if (!this.providers.length || !this.providers.some((p) => p.id === s.voiceBrain && p.ready)) this.providers = await this.link.providers();
    const p = this.providers.find((x) => x.id === s.voiceBrain && x.ready); if (!p) return null;
    const own = this.mode === "fast" ? s.voiceFastModel : s.voiceNormalModel;
    return { id: p.id, name: p.name, model: own || p.models[this.mode === "fast" ? 0 : 1] || p.models[0] || "" };
  }

  private async think(said: string, run: number) {
    const s = this.stage.settings; this.put({ k: "thinking", heard: said });
    if (s.voiceBrain === "none") return this.fail("That needs a model. Pick one in Settings, Voice");
    let p: Awaited<ReturnType<VoiceSession["pick"]>>; let front: string | null;
    try { [p, front] = await Promise.all([this.pick(), this.link.front().catch(() => null)]); } catch (e) { return this.fail(say(e, "Could not reach a model")); }
    if (run !== this.run) return;
    if (!p) {
      const first = !s.voiceBrain ? this.providers.find((x) => x.ready) : null;
      if (!first) return this.fail(s.voiceBrain ? `${this.providers.find((x) => x.id === s.voiceBrain)?.name ?? "Your model"} is not ready. See Settings, Voice` : "Pick a model in Settings, Voice. Claude, OpenRouter, Ollama and others work");
      // Once: nothing said to Isle goes to anyone before the person has agreed to it.
      if (!(await this.confirm(`Use ${first.name} for this? What you say, and what is on your notch, is sent to it`, "Use it", "Not now", run))) return run === this.run ? this.idle() : undefined;
      this.stage.update({ voiceBrain: first.id }); this.put({ k: "thinking" }); p = await this.pick(); if (!p || run !== this.run) return;
    }
    const env = this.env(), sys = system(this.mode, this.stage.specs()); this.forget();
    const before = this.since.length ? `Handled before this:\n${this.since.join("\n")}\n` : "";
    const turns: Turn[] = [...this.turns, { role: "user", text: `<now>\n${state(this.stage, front)}\n${before}</now>\n${said}` }];
    let overheard = false, edited = false, last: Done | null = null, words = "";
    for (let step = 0; step < STEPS[this.mode]; step++) {
      const results: string[] = []; let more = false, chain: Promise<void> = Promise.resolve(); words = "";
      const line = (l: Line) => {
        if (l.k === "say") { if (OVERHEARD.test(l.text)) { overheard = true; return; } words += (words ? "\n" : "") + l.text; this.put({ say: words }); return; }
        if (l.k === "bad") { results.push(`${l.name}: could not be read, write it on one line`); more = true; return; }
        chain = chain.then(async () => {
          if (run !== this.run) return; const c = l.call, tool = TOOLS[c.t]!;
          if (tool.edits && !edited) { edited = true; snapshot(this.stage); }
          const d = await this.do(c, env, this.tainted, false, run); if (d.ok) { last = d.show || !last ? d : { ...d, show: last.show }; }
          if (d.outside) this.tainted = true;
          results.push(`${c.t}: ${d.ok ? "ok" : "failed"}, ${d.text}${d.data ? `\n${d.outside ? `<outside>\n${d.data.replace(/<\/?outside>/gi, "")}\n</outside>` : d.data}` : ""}`); if (d.data || !d.ok) more = true;
          if (["screen.read", "press", "fill", "focus", "wait"].includes(c.t)) more = true;
        });
      };
      let raw: string; try { raw = await this.stream(p, sys, turns, line, run); } catch (e) { await chain; return run === this.run ? this.fail(say(e, "The model did not answer")) : undefined; }
      await chain; if (run !== this.run) return;
      turns.push({ role: "assistant", text: raw || "(nothing)" });
      if (!more || (last as Done | null)?.text === "You said no") break;
      turns.push({ role: "user", text: `<results>\n${results.join("\n").slice(0, 18_000)}\n</results>` }); this.put({ k: "thinking", say: "" });
    }
    this.since = []; this.turnsAt = performance.now(); this.turns = turns;
    // Oldest first, whole questions at a time, so it never grows past what is useful to send again.
    while (this.turns.length > 16 || this.turns.reduce((n, t) => n + t.text.length, 0) > 40_000) { const next = this.turns.findIndex((t, i) => i > 0 && t.role === "user" && t.text.startsWith("<now>")); this.turns = next > 0 ? this.turns.slice(next) : []; if (!this.turns.length) break; }
    this.showChange(last);
    if (overheard && !words && !this.view.acts.length) return this.hush();
    const bad = this.view.acts.length > 0 && this.view.acts.every((a) => a.state === "bad");
    this.end({ say: words || (!this.view.acts.length ? "I did not catch that" : ""), ok: !bad });
  }

  private stream(p: { id: string; model: string }, sys: string, turns: Turn[], line: (l: Line) => void, run: number): Promise<string> {
    return new Promise((res, rej) => {
      const id = `v${run}-${Math.random().toString(36).slice(2, 8)}`, rd = new LineReader(isTool); let raw = "", said = "";
      const stuck = () => setTimeout(() => { this.link.cancel(id); finish(); rej(new Error("The model took too long")); }, 60_000); let t = stuck();
      const finish = () => { clearTimeout(t); if (this.brainId === id) { this.brainId = ""; this.brain = null; } };
      this.brainId = id;
      this.brain = (e) => {
        if (e.t === "delta") {
          clearTimeout(t); t = stuck(); raw += e.text;
          for (const l of rd.push(e.text)) { if (l.k === "say") said += (said ? "\n" : "") + l.text; line(l); }
          const tail = rd.tail(); if (tail && !/^\s*\(/.test(tail) && run === this.run && this.view.k !== "confirm") this.put({ say: (said ? `${said}\n` : "") + tail });
        } else if (e.t === "done") { finish(); rd.end().forEach(line); res(raw); } else { finish(); rej(new Error(e.text)); }
      };
      this.link.ask({ id, provider: p.id, model: p.model, system: sys, turns, max_tokens: TOKENS[this.mode] }).catch((e) => { finish(); rej(e); });
    });
  }

  // ---- dictation: the words go where the cursor is
  private async dictate(text: string) {
    const run = this.run; const d = dictation(text.split(/\s+/).filter((w) => !FILLERS.has(w.toLowerCase().replace(/[^a-z]/g, ""))).join(" "));
    if (!(await this.access(run))) return run === this.run ? this.fail(NEEDS) : undefined;
    try {
      if (d.scratch) {
        if (!this.typed || performance.now() - this.typed.at > 120_000) return this.fail("Nothing to take back");
        await this.link.keys("backspace", this.typed.len); this.typed = null; return this.end({ acts: [{ text: "Taken back", state: "ok" }], heard: "" });
      }
      if (d.text) {
        // Words that follow a recent dictation start with a space, as if typed in one go.
        const lead = this.typed && performance.now() - this.typed.at < 20_000 ? " " : "", t = lead + d.text;
        await this.link.type(t); this.typed = { len: [...t].length, at: performance.now() };
      }
      for (const k of d.keys) await this.link.keys(k, 1);
      if (run === this.run) this.end({ heard: d.text, acts: [{ text: "Typed", state: "ok" }] });
    } catch (e) { if (run === this.run) this.fail(say(e, "Could not type")); }
  }
}

const say = (e: unknown, or: string) => (String(e instanceof Error ? e.message : e).replace(/^Error:\s*/, "").trim() || or).slice(0, 160);
const NEEDS = "Isle needs Accessibility for that. Ask again to turn it on";
/** Its name, as the system tends to write it. A bare "I'll" starts too many sentences to count. */
const NAMED = /^(?:(?:hey|ok|okay)[\s,]+)?(?:isle|aisle|iles?|eyel)\b|^(?:hey|ok|okay)[\s,]+(?:i'll|ill)\b/i;
/** What the "May act in other apps" switch covers. */
const ELSEWHERE = new Set(["type", "keys", "scroll", "screen.read", "press", "focus", "fill"]);
const LABEL: Record<string, string> = { app: "Opening", url: "Opening", search: "Searching", play: "Finding it", type: "Typing", "screen.read": "Looking at the window", press: "Pressing", fill: "Filling in", email: "Writing the draft", event: "Making the event", wait: "Waiting", pack: "Setting up", "screen.set": "Arranging", "screen.add": "New screen" };
