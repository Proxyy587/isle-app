// One conversation with the notch, from the key going down to the last thing done. Hearing is native and streams words
// while you speak; what is said goes to the instant router first and to a model only when that cannot place it. The island
// only draws `View`.
import { SAFE } from "../day/rules";
import type { AssistLink, BrainEvent, PrivateSpot, Provider, Sight, SpeechEvent, SpeechSupport, Turn } from "../platform/assist";
import { isoDay } from "../platform/assist";
import type { VoiceKey } from "../platform/bridge";
import { aboutScreen, closed, hangs, nearly, ripe, sameWords, type Early } from "./ahead";
import { instant as local, type Known } from "./instant";
import { left, lead, soon, type Early as Begun } from "./reflex";
import { Typist, messy, ready } from "./live";
import { LineReader, type Call, type Line } from "./lines";
import { releaseOutcome } from "./hold";
import { known as recall } from "./memory";
import { Diary } from "./diary";
import { about, inside, linkNamed, refreshLinks } from "./links";
import { named as routine, routines, type Did } from "./routines";
import { LEAD, effort, quickFirst } from "./effort";
import { asking, big } from "./goals";
import { early, jobSystem, state, system, tips, type Mode } from "./prompt";
import { Recorder } from "./recorder";
import { micFix } from "./micfix";
import { bridge } from "../platform/bridge";
import { pointerFill } from "../hand/pointers";
import { load, save } from "../shell/store";
import { POLISH, plainEnough, question, same, tidy } from "./polish";
import { named, write as nicely } from "./write";
import { dictation, stripWake } from "./router";
import { parseDuration } from "./spoken";
import { CALLS, SPELL, kindOf, order, spelled, veil } from "./secret";
import { meant, over, tokens, verdict } from "./turns";
import { forgetGames } from "./games";
import { Stopped, type Lender, type Loan, type Reply } from "./guest";
import { LABEL, LASTING, area, beside, byEye, Lift, Looks, outside, say, shorten, shows, slim, step, tooLong, type Part } from "./steps";
import { MAX, Swarm, named as who, type HelperView } from "./swarm";
import { TERMINAL, TOOLS, isTool, looked, numbered, signed, snapshot, write, type Done, type Env, type Stage, type Task } from "./tools";
import { encodeWav, hasSpeech, toBase64 } from "./wav";

export interface Act { text: string; state: "run" | "ok" | "bad"; /** Still being written. */ draft?: boolean }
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
  /** Working its way through an app, step by step, until the thing is done or the person stops it. */
  job: boolean;
  /** Its words matter now, also in the middle of a job. */
  tell: boolean;
  /** The microphone is still opening (wireless headphones need a moment): words said now would be lost. */
  opening: boolean;
  /** The microphone is open while it thinks, talks, asks or works: speaking is enough to be heard. */
  open: boolean;
  /** The person turned the microphone off: nothing opens it but them. */
  muted: boolean;
  /** It only waits for its name. What else is said is dropped at once and goes nowhere. */
  waits: boolean;
  /** Something private is being said: only dots are shown, and it goes nowhere but into the field. */
  secret: boolean;
  /** It is reading something aloud right now. */
  aloud: boolean;
  /** The helpers that are at work, or have just finished. */
  helpers: HelperView[];
  /** The agent from outside that is using Isle right now, or that is telling the person something. */
  by: string;
}
const IDLE: View = { k: "idle", rest: false, dictate: false, handsFree: false, heard: "", say: "", acts: [], ask: null, ok: true, job: false, tell: false, opening: false, open: false, muted: false, waits: false, secret: false, aloud: false, helpers: [], by: "" };

/** Commands that need no model. What is to be done in a connection is never one of them. */
const instant: typeof local = (t, k, now) => (inside(t) ? null : local(t, k, now));
/** Only for requests that never look at the screen; a job goes on until it is done. */
const STEPS: Record<Mode, number> = { fast: 4, normal: 14 }, TOKENS: Record<Mode, number> = { fast: 900, normal: 3000 }, ROOM = 16_000;
/** How long somebody may think about a question before the microphone goes, and pause in the middle of the answer. */
const ANSWER_MS = 40_000, SPELL_MS = 2400;
/** Something that takes many looks at the screen. It has no limit on steps: it ends when it is done, or when the person ends it. */
interface Job {
  run: number; since: number;
  /** The person is speaking: nothing happens until they have finished. */
  held: boolean;
  /** What they added while it was going on. */
  notes: string[];
  /** Questions answered with yes for all of it. */
  granted: Set<string>;
  /** Its cursor has come out. */
  shown?: boolean;
  looks: Looks;
  /** Done so far, for when the conversation has to be cut short. */
  log: string[];
}
const HALT = /^(?:(?:ok(?:ay)?|please|isle|now|just|hey),? )*(?:stop|cancel|quit|enough|abort|halt|forget (?:it|that)|never ?mind|that'?s (?:enough|all|it)|stop (?:it|that|this|now|there|playing|working|everything))(?:,? (?:isle|now|please|thanks|it))*[\s.!]*$/i;
/** Requests in which it is easy to stop too early. */
const LONG_JOB = /\b(?:until|till|play|game|all|every|each|everything|finish|complete)\b/i;
/** A conversation is forgotten after this long without a word. */
const FORGET_MS = 3 * 60_000;
const QUIET = /^(?:(?:ok(?:ay)?|please|isle|now|just),? )*(?:cancel|stop(?: it| that)?|never ?mind|forget it|thank you|thanks|that'?s all|that will be all|dismiss|close|shut (?:down|up)|go away|be quiet|quiet)(?:,? (?:isle|now|please|thanks))*[\s.!]*$/i;
/** Asked for by name: the microphone goes off, whatever Settings say. */
const BYE = /^(?:(?:ok(?:ay)?|please|isle|now),? )*(?:stop listening|go to sleep|sleep|bye(?: bye)?|good ?bye)(?:,? (?:isle|now|please|thanks))*[\s.!]*$/i;
/** The model's way of saying that it only overheard this. */
const OVERHEARD = /^\s*\(?not for me/i;
/** Without a word, listening on after an answer ends this long after the answer has gone. */
const FOLLOW_MS = 6000;
/** What Isle said can still come back out of the recogniser this long after it fell silent. */
const ECHO_MS = 900;
/** In a long job without a word from anybody the microphone closes; the key opens it again. */
const DEAF_MS = 8 * 60_000;
/** What was done while the person was still speaking (reflex.ts). `stuck`: something did not work, so the rest waits for the end. */
interface Ledger { done: Begun[]; said: Done[]; busy: Promise<void> | null; stuck: boolean }
const OPENS = /^(?:app|url|search|play|window)$/;
const ledger = (): Ledger => ({ done: [], said: [], busy: null, stuck: false });
/** An open microphone while Isle is busy with something else. */
interface Ear { /** Words so far that are Isle's own, or were not meant for it. */ base: number; at: number; heardAt: number; /** The system takes the sound of this computer out of it. */ clean: boolean; count: number }
type Ask = "act" | "system" | "stuck";
/** What the panel's buttons say. */
export type Press = "yes" | "no" | "stop" | "mic" | "allow" | `stop:${number}`;
interface Model { id: string; name: string; model: string; sees: boolean }
/** Everything the model needs for its first answer. `looks`: the request is about the screen, so the first look goes along. */
interface Plan { p: Model; mode: Mode; sys: string; lift: Lift; ask: string; turns: Turn[]; looks: Looks | null; see: Sight | null }
/** A silence this short is when the model is asked, on the chance that it was the end of the request. */
const LEAN_MS = 240;
/** The last word is written down up to this long after it was said. */
const HUSH_MS = 330;
/** A pause this long ends dictation that was started by a tap. */
const PAUSE_MS = 3000;
/** With an engine whose words are typed at every pause nobody waits for the end, so there is time to think. */
const THINK_MS = 6000;
const CHAT = /^(?:whatsapp|messages|telegram|signal|discord|slack|messenger|wechat)\b/i;
/** "Type what I say": from here on the words go where the cursor is. */
const DICTATE = /^(?:(?:start|begin|take|turn on|switch to)\s+)?(?:dictat(?:e|ing|ion))(?: mode| for me| here| now)?[\s.!]*$|^(?:start |begin )?(?:typ(?:e|ing)|writ(?:e|ing))(?: down)? (?:what|everything|whatever) i(?:'m| am)? (?:say|saying|speak|speaking|tell you|dictate)(?: now| here)?[\s.!]*$/i;

export class VoiceSession implements Lender {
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
  /** The question that is up, and what it is about. */
  private question: { text: string; yes: string; about: Ask } | null = null;
  /** Said instead of yes or no: it goes to whoever asked. */
  private instead = "";
  private ear: Ear | null = null; private earFails = 0;
  /** What is being read aloud, or was a moment ago. */
  private voice = { text: "", on: false, end: 0, turn: 0 };
  /** Words at the start of this recording that are not the person's. */
  private lead = 0;
  /** A request that was cut off before it was answered, in case nothing was said after all. */
  private cutOff = "";
  private phase = 0;
  private brain: ((e: BrainEvent) => void) | null = null; private brainId = "";
  /** Started by a tap, or set to stay: after an answer it listens for the next request. */
  private chat = false; private again = false; private restT = 0; private resumeT = 0; private began = 0; private short = 0;
  /** "always", some time after the last answer: only what begins with "Isle" is for Isle. The rest is dropped here and goes nowhere. */
  private doze = false;
  private away = -1; // the request in which "Not now" was the answer to Accessibility
  private job: Job | null = null;
  /** "Not now" to being seen: not asked again until Isle starts again. */
  private blind = false;
  /** When a voice was last heard, by loudness, and how loud the room is without one. */
  private voiceAt = 0; private room = 0.2;
  /** What the last dictation typed, so "scratch that" can take it back. */
  private typed: { len: number; at: number; text: string } | null = null;
  /** Types the words of a dictation while they are being said. */
  private typist: Typist | null = null; private plainApp = false; private typing = false;
  /** The request that is being worked on, so that it can go on after Isle had to start again. */
  private asked = "";

  /** The head start: the model has been asked although the person may still go on (ahead.ts). */
  private early1: Early<Plan> | null = null; private leanT = 0; private tries = 0; private readied = false;
  /** Acting along: what has been done of this request already, and what the model is told about it. */
  private led = ledger(); private ledT = 0; private part = ""; private full = "";
  /** This request has just opened something: what is on the screen now is not what it is about. */
  private moved = false;
  /** Of the answer that is being written: what the voice has already been given. */
  private talked = "";
  /** Another app has the microphone, as in a call: Isle keeps quiet and only its name counts. */
  private call = false;
  /** What was asked and done in this conversation, and the last thing that was: for routines, and for "again". */
  private trail: Did[] = []; private here: Did | null = null; private lastCall: Call | null = null;
  private diary = new Diary(() => this.stage.settings.voiceDiary);
  /** Something of Isle's is drawn on the screen. */
  private inked = false; private numbers = false; private numberT = 0;

  /** Another agent has Isle's eyes and hands (guest.ts), for as long as `run` lasts: whatever the person begins ends it. */
  private guest: { key: string; by: string; run: number } | null = null; private lent = { by: "", run: -1 }; private homeT = 0;
  private get visiting() { return this.guest?.run === this.run ? this.guest.by : ""; }

  private swarm: Swarm | null = null; private seats = false; private askLine: Promise<void> = Promise.resolve(); private stay = false;

  constructor(private stage: Stage, private link: AssistLink) {
    void link.seats().then((y) => { this.seats = y; }).catch(() => {});
    void refreshLinks(link.links);
    link.onSpeech((e) => this.speech(e));
    link.onBrain((e) => { if (e.t === "done" && e.used && !e.id.startsWith("d")) this.diary.took(e.used); if (e.id === this.early1?.id) this.early1.events.push(e); else if (e.id === this.brainId) this.brain?.(e); else this.swarm?.brain(e); });
    // Nobody talks to a locked computer: the microphone closes and whatever was going on ends. Once it is open again, Isle waits for its name again.
    setInterval(() => { if (this.quietly && this.doze && !this.wakes && this.stage.settings.voiceStay !== "always") return this.quit(); if (this.view.k !== "idle" || this.view.open || this.wakes) void this.link.locked().then((y) => { this.shut = y; if (y) { if (this.view.k !== "idle") this.cancel(); } else if (this.view.k === "idle") this.wait(); }).catch(() => {}); }, 4000);
    setTimeout(() => this.wait(), 1500);
    this.rec.onLevel = (l) => this.lvl.forEach((f) => f(l));
    this.rec.onLimit = () => this.commit();
    // Isle was started again for a permission: carry on with what was asked, once.
    const left = load<{ said: string; at: number } | null>(LEFT, null); if (left) { save(LEFT, null); if (left.said && Date.now() - left.at < 180_000) setTimeout(() => { if (this.view.k === "idle") void this.handle(left.said); }, 1800); }
  }
  onView(f: (v: View) => void) { this.subs.add(f); }
  onLevel(f: (l: number) => void) { this.lvl.add(f); }
  get mode(): Mode { return this.stage.settings.voiceMode; }

  private put(p: Partial<View>) {
    const keys = (v: View) => v.k !== "idle" && !(v.rest && (v.waits || v.muted)), was = keys(this.view); if (p.k === "done" && !p.acts && this.view.acts.some((a) => a.draft)) p = { ...p, acts: this.view.acts.filter((a) => !a.draft) };
    this.view = { ...this.view, ...p, waits: this.doze, muted: p.muted ?? this.off, helpers: p.helpers ?? this.swarm?.views() ?? (p.acts && !p.acts.length ? [] : this.view.helpers) }; // Esc belongs to the other apps again while it only waits for its name
    if (keys(this.view) !== was) this.link.escape(!was);
    if (p.k) { this.phase++; clearTimeout(this.hideT); clearTimeout(this.resumeT); if (p.k === "done") this.resumeT = setTimeout(() => void this.after(this.phase), 60) as unknown as number; }
    this.subs.forEach((f) => f(this.view));
  }
  /** After an answer: once it has been read out, the conversation goes on or the answer leaves after a while. */
  private async after(phase: number) {
    while (phase === this.phase && this.voice.on) await pause(60); if (phase !== this.phase) return;
    if (this.off) { if (!this.view.rest) this.hideT = setTimeout(() => this.fold(), this.linger()) as unknown as number; return; }
    if (this.written) { this.hideT = setTimeout(() => this.idle(), this.theirs ? 3 * ANSWER_MS : 2 * this.linger()) as unknown as number; return; } // there is something to read, and maybe to answer in the box
    if (this.theirs && !this.visiting) this.chat = true; // Isle asked, so it listens for the answer, whatever happens after one
    if (this.chat && !this.view.dictate && this.support?.available) return this.resume();
    if (this.ear) { await pause(700); if (phase !== this.phase) return; this.deaf(); } // a last chance to say something
    this.hideT = setTimeout(() => this.idle(), this.linger()) as unknown as number;
  }
  /** How long what is there now stays in view. */
  private linger() { const s = this.stage.settings.voiceLinger, v = this.view; const text = v.say || v.helpers.map((h) => h.text).join(" "); return text ? Math.min(30_000, (s - 1.8) * 1000 + text.length * 45) : (v.ok ? 0.3 : 0.7) * s * 1000; }
  /** After an answer: the microphone opens again with the answer still there, then only the orb is left. */
  private async resume() {
    if (this.swarm) { this.stay ||= this.chat; return this.idle(); } // while helpers work, its ear is open anyway
    if (this.off) return this.fold();
    const stay = this.stage.settings.voiceStay; if (!this.chat || this.view.k !== "done" || (stay === "once" && !this.theirs)) { if (this.view.k === "done") this.idle(); return; }
    // A recording that ends at once, over and over, means the microphone is not really there.
    this.short = performance.now() - this.began < 1500 ? this.short + 1 : 0; if (this.short > 3) return this.idle();
    const linger = this.theirs ? ANSWER_MS : this.linger(); this.again = true;
    if (this.ear && this.armed) this.adopt(""); else await this.begin(true, false); if (!this.on()) return;
    clearTimeout(this.restT); this.restT = setTimeout(() => this.settle(), linger) as unknown as number;
    if (stay !== "always") { clearTimeout(this.quietT); this.quietT = setTimeout(() => { if (this.view.k === "listening" && !this.view.heard) this.quit(); }, this.theirs ? ANSWER_MS : linger + FOLLOW_MS) as unknown as number; }
    else { clearTimeout(this.dozeT); this.dozeT = setTimeout(() => { if (this.view.k === "listening" && !this.view.heard) { this.doze = true; this.settle(); } }, linger + FOLLOW_MS) as unknown as number; }
  }
  private dozeT = 0; private openT = 0;
  private on() { return this.view.k === "listening"; }
  /** Overheard while waiting for its name: forget it and listen afresh. */
  private async afresh() {
    clearTimeout(this.quietT); this.halt(); if (this.off) return this.fold(); this.view = { ...this.view, k: "done", heard: "" }; this.short = performance.now() - this.began < 1000 ? this.short + 1 : 0; if (this.short > 3) return this.idle();
    this.again = true; await this.begin(true, false, true);
  }
  /** Nothing said yet: fold away to the orb, still listening. */
  private settle() { if (this.view.k === "listening" && !this.view.heard) this.put({ rest: true, say: "", acts: [], ok: true }); }
  /** Heard nothing. A job that was waiting for the words goes on; otherwise there is nothing left to do. */
  private nothing() { if (this.job) this.carryOn(); else this.quit(); }
  private carryOn(note = "") {
    const j = this.job; if (!j) return; clearTimeout(this.quietT); if (this.view.k === "listening") { this.halt(); this.put({ k: "working", heard: "", rest: false }); }
    if (note) { j.notes.push(note); this.link.wake(); } j.held = false; void this.hark(); // whoever waits for the screen wakes up and hears it
  }
  private idle() { this.brief = this.doze && performance.now() - this.waitedAt < 1500 ? this.brief + 1 : 0; this.holdOff = this.brief > 1 ? performance.now() + Math.min(60_000, 1000 * 2 ** this.brief) : 0; this.deaf(); this.phase++; clearTimeout(this.hideT); clearTimeout(this.dozeT); this.doze = false; clearTimeout(this.restT); clearTimeout(this.resumeT); this.chat = false; this.again = false;
    this.view = { ...IDLE }; if (this.swarm) { this.put({ k: "working", job: true }); void this.hark(); return; } // the helpers go on, so they are what there is to see
    this.link.escape(false); this.subs.forEach((f) => f(this.view)); if (this.wakes) { if (this.off) this.fold(); else setTimeout(() => this.wait(), 350); } }

  // ---- the microphone, on and off
  /** Turned off by the person. Work goes on, and so do answers, but nothing opens the microphone until they turn it on. */
  private off = false; private offT = 0;
  /** The computer is locked. */
  private shut = false;
  /** A microphone that closes at once, again and again, is tried less and less often. */
  private holdOff = 0; private waitedAt = 0; private brief = 0;
  private get wakes() { const s = this.stage.settings; return s.voice && s.voiceWake; }
  /** Nothing of Isle's is going on that Escape could stop. */
  get quietly() { const v = this.view; return v.k === "idle" || (v.rest && (v.waits || v.muted)); }
  /** Only the sign beside the camera is left, with the microphone off: a click on it, or the shortcut, goes on listening. */
  private fold() {
    if (!this.wakes) this.chat = true; clearTimeout(this.restT); clearTimeout(this.dozeT); this.doze = false; const chat = this.chat;
    this.view = { ...IDLE, k: "done", muted: true }; this.put({ k: "done", rest: true }); this.chat = chat; this.link.escape(false);
    if (!this.wakes && this.stage.settings.voiceStay !== "always") this.hideT = setTimeout(() => this.idle(), FOLD_MS) as unknown as number;
  }
  /** Hands-free from the start: listens for its name whenever nothing else is going on. */
  private wait() {
    if (!this.wakes || this.off || this.shut || this.view.k !== "idle" || this.swarm || this.job || this.ear) return;
    const now = performance.now(); if (now < this.holdOff || (this.support && !this.support.here)) return; // what is said in the room must not leave the computer
    void (async () => {
      this.support ??= await this.link.speechSupport().catch(() => null); if (!this.support?.here || !this.support.available || this.support.permission === "denied" || this.view.k !== "idle" || !this.wakes || this.off) return;
      this.doze = true; this.again = true; this.chat = this.stage.settings.voiceStay !== "once"; this.waitedAt = performance.now(); await this.begin(true, false, true);
    })();
  }
  /** On or off. `ms`: turns itself on again after that. */
  mute(on = !this.off, ms = 0) {
    clearTimeout(this.offT); const v = this.view;
    if (v.k === "idle" && !this.wakes) { this.off = false; this.view = { ...IDLE }; this.put({ k: "done", say: `The microphone is off. ${TALK()}` }); return; }
    if (on === this.off && !ms) return;
    this.off = on; if (on && ms) this.offT = setTimeout(() => this.unmute(), ms) as unknown as number;
    if (!on) {
      if (v.k === "listening") return; if (v.k === "done") { if (!this.chat && this.wakes) { this.idle(); return; } if (this.stage.settings.voiceStay === "once") { this.view = { ...IDLE, k: "done" }; void this.begin(true, false); return; } this.put({ k: "done" }); return; }
      this.put({}); void this.hark(); return;
    }
    if (v.k !== "listening") { this.deaf(); this.put({}); return; }
    if (v.dictate) { this.off = false; clearTimeout(this.offT); if (v.heard || this.recording) this.commit(); else this.nothing(); return; } // what was said is still written, and that ends it
    if (this.answer) { this.halt(); this.put({ k: "confirm", heard: "" }); return; } if (this.job) return this.carryOn();
    this.diary.close("stopped"); this.here = null; this.run++; this.halt(); this.fold();
  }
  /** Turned off by voice. Whoever has no key to turn it on again gets it back after a while. */
  private deafen(ms: number) {
    const t = ms || (this.wakes ? DEAF_FOR : 0); clearTimeout(this.offT); this.off = true; if (t) this.offT = setTimeout(() => this.unmute(), t) as unknown as number;
    this.deaf(); this.put({ k: "done", say: t ? `The microphone is off for ${long(t)}. After that I wait for “Hey Skipper”` : `The microphone is off. ${TALK()}`, ok: true, acts: [] }); this.aloud(this.view.say);
  }
  /** The time is up: it is on again, but only its name counts, because nobody may remember. */
  private unmute() {
    if (!this.off) return; this.off = false; const v = this.view; if (v.k === "idle") return this.wait(); if (v.k !== "done" || !v.rest) { this.put({}); void this.hark(); return; }
    this.doze = true; this.again = true; void this.begin(true, false, true);
  }
  private end(p: Partial<View> = {}) {
    this.wrote(p.ok !== false, p.say ?? "");
    this.put({ k: "done", ask: null, ok: true, ...p }); const had = this.talked; this.talked = ""; if (!had || !this.view.say.startsWith(had)) return this.aloud(this.view.say);
    const rest = this.view.say.slice(had.length); if (rest.trim()) this.along(rest); // the beginning has been said already
  }
  private fail(text: string) { this.wrote(false, text); this.put({ k: "done", say: text, ok: false, ask: null }); if (this.chat) this.aloud(text); }

  // ---- like on the phone: it talks and listens at the same time, and whoever speaks over it has the word
  /** Read something aloud, if the person wants that, and keep listening meanwhile. */
  private aloud(text: string) {
    if (!text || !this.speaks()) return;
    const turn = this.voice.turn + 1; this.voice = { text: spoken(text), on: true, end: 0, turn }; if (this.ear) this.ear.base = this.ear.count; this.put({ aloud: true });
    this.link.say(this.voice.text, this.stage.settings.voiceVoice); void this.hark();
    void (async () => { for (let i = 0; i < 1500 && this.voice.turn === turn && (await this.link.saying().catch(() => false)); i++) await pause(90); if (this.voice.turn === turn) this.silent(); })();
  }
  /** A request is over: it goes into the history, and what it did can be kept as a routine. */
  private wrote(ok: boolean, said: string) {
    this.diary.close(ok ? "ok" : "bad", said); const h = this.here; this.here = null;
    if (ok && h?.calls.length && !h.calls.every((c) => c.t.startsWith("routine."))) this.trail = [...this.trail, h].slice(-12);
  }
  private speaks() { const s = this.stage.settings; return s.voiceSpeak && !this.written && !this.visiting && !this.view.dictate && !(this.call && s.voiceCalls); }
  /** One more piece of the same answer, right behind what is being said. */
  private along(text: string) { const t = spoken(text); if (!t) return; if (!this.voice.on) return this.aloud(text); if (!this.speaks()) return; this.voice.text = `${this.voice.text} ${t}`.slice(-900); this.link.sayMore(t, this.stage.settings.voiceVoice); }
  /** An answer is read out while it is still being written: every sentence as soon as it is whole. */
  private follow(all: string) {
    if (!this.speaks()) return; if (!all.startsWith(this.talked)) this.talked = ""; const next = all.slice(this.talked.length), end = sentence(next); if (!end || !next.slice(end).trim()) return; // only once more words follow: before a command it was no answer, and the end says the rest
    this.talked += next.slice(0, end); this.along(next.slice(0, end));
  }
  /** Is there a call going on? Not asked while Isle itself records in a way that looks like one. */
  private phone() { if (!this.recording) void this.link.onCall().then((y) => { this.call = y && this.stage.settings.voiceCalls; }).catch(() => { this.call = false; }); }
  private silent() { if (!this.voice.on) return; this.voice.on = false; this.voice.end = performance.now(); if (this.view.aloud) this.put({ aloud: false }); }
  /** Stop talking, now. */
  private shush() { this.voice.turn++; this.link.say("", ""); this.silent(); }
  /** Opens the microphone beside whatever is going on. Nothing is said about it when that does not work: the key still does. */
  private async hark() { if (this.written) return;
    const s = this.stage.settings; if (!s.voiceCut || this.off || this.visiting || this.ear || this.view.dictate || this.recording || this.earFails > 2 || this.view.k === "listening" || this.view.k === "idle") return;
    const run = this.run, now = performance.now(), ear: Ear = { base: 0, at: now, heardAt: now, clean: false, count: 0 }; this.ear = ear; this.armed = false; this.lead = 0;
    try { this.support ??= await this.link.speechSupport(); if (this.ear !== ear) return; if (this.support.permission === "ask") this.support = await this.link.speechSupport(); if (this.ear !== ear) return; if (!this.support.available || this.support.permission !== "granted") { this.ear = null; return; } await this.link.speechStart(s.voiceLang, this.vocab(), true); if (this.off || (this.ear !== ear && run !== this.run && !this.busy())) void this.link.speechCancel().catch(() => {}); }
    catch { if (this.ear === ear) { this.ear = null; this.earFails++; } }
  }
  /** Somebody needs the microphone now. */
  private busy() { return !!this.ear || this.view.k === "listening"; }
  private deaf() { if (!this.ear) return; this.ear = null; void this.link.speechCancel().catch(() => {}); if (this.view.open) this.put({ open: false }); }
  /** The open microphone becomes the one that listens for the next request. */
  private adopt(heard: string) {
    const ear = this.ear; if (!ear) return; this.ear = null; this.fresh(); this.lead = Math.max(this.lead, heard ? 0 : ear.count); this.released = false; this.again = true; this.began = performance.now(); clearTimeout(this.restT); this.partialAt = performance.now();
    this.put({ k: "listening", handsFree: true, dictate: false, opening: false, open: false, heard, rest: false, ...(heard && !this.answer ? { say: "", acts: [], ok: true } : {}) });
  }
  /** Words while Isle is busy: its own voice, somebody else's, or the person who wants something. */
  private overhear(text: string, last: boolean) {
    const ear = this.ear!, all = tokens(text), now = performance.now(); ear.base = Math.min(ear.base, all.length); ear.count = all.length; if (all.length) ear.heardAt = now;
    const rest = all.slice(ear.base), echo = !!this.voice.text && (this.voice.on || now - this.voice.end < ECHO_MS); let from = -1;
    if (echo) { const r = over(this.voice.text, rest, ear.clean ? 2 : 3); if (r.cut >= 0) from = ear.base + r.cut; else if (!this.voice.on) ear.base += r.tail; } else if (meant(rest)) from = ear.base;
    // Among words for somebody else only those from its name on are for Isle.
    if (this.call) { const at = rest.findIndex((w, i) => /^isle$/i.test(w) || (/^(?:aisle|iles?|eyel)$/i.test(w) && /^(?:hey|ok|okay)$/i.test(rest[i - 1] ?? ""))); from = at < 0 || rest.length < at + 2 ? -1 : ear.base + at; }
    if (from >= 0) {
      const said = all.slice(from).join(" "), plain = stripWake(said).rest;
      // Without that help from the system, a film or a song would count as somebody speaking: then only its name or "stop" does.
      // In a call the words are for somebody else, and a yes to them must never be a yes to Isle.
      if (NAMED.test(said) || (!this.call && (ear.clean || this.voice.on || this.answer || HALT.test(plain)))) { this.cutIn(said, from, last); return; }
    }
    if (last) { this.ear = null; if (now - ear.at < 1200) this.earFails++; if (this.view.k !== "done" || this.voice.on) void this.hark(); }
  }
  /** Somebody has the word. */
  private cutIn(said: string, from: number, last: boolean) {
    const talking = this.voice.on, was = this.view; if (talking) this.shush(); this.lead = from; this.earFails = 0;
    if (this.job) this.job.held = true;
    else if (!this.answer) { this.dropped(talking ? was.say : ""); }
    this.adopt(said); if (last) { this.released = false; void this.heard(said); } else this.quiet();
  }
  /** What was going on ends here; the next request is told about it. */
  private dropped(saying: string) {
    this.unlean(); this.diary.close("stopped"); this.here = null;
    const k = this.swarm && this.view.job ? "idle" : this.view.k; this.cutOff = k === "thinking" || k === "working" ? this.asked : "";
    if (this.cutOff) this.since = [...this.since, `"${this.cutOff.slice(0, 300)}" (they spoke before this was finished; what they say now goes with it or replaces it)`].slice(-6); else if (saying) this.since = [...this.since, "(they interrupted your last answer)"].slice(-6);
    this.run++; if (this.brainId) { this.link.cancel(this.brainId); this.brainId = ""; } this.brain?.({ t: "error", id: "", text: "" }); this.brain = null;
  }

  // ---- keys and buttons
  key(k: VoiceKey) {
    if (k === "escape") { this.cancel(); return; }
    if (!this.stage.settings.voice) return;
    if (this.keep) { if (/^(?:dictate-)?(?:down|tap)$/.test(k)) this.keep.press("on"); else if (k === "mute") this.keep.press("mic"); return; }
    if (k === "mute") return this.mute();
    if (/^(?:dictate-)?(?:down|tap)$/.test(k)) { clearTimeout(this.offT); this.off = false; } // whoever presses to talk wants to be heard
    const dictate = k === "dictate-down", v = this.view;
    if (k === "down" || dictate) {
      this.downAt = performance.now();
      if (v.k === "listening" && v.handsFree && !this.doze) this.stopOnUp = true; // a tap that ends hands-free listening
      else { this.again = false; this.chat = !dictate && this.stage.settings.voiceStay === "always"; void this.begin(false, dictate); }
    } else if (k === "up" || k === "dictate-up") {
      if (this.stopOnUp) { this.stopOnUp = false; if (v.heard || this.recording) this.commit(); else this.nothing(); return; }
      if (v.k !== "listening") return;
      if (releaseOutcome(performance.now() - this.downAt) === "commit") this.commit(); else { this.chat = !v.dictate && this.stage.settings.voiceStay !== "once"; this.put({ handsFree: true }); this.quiet(); }
    } else if (v.k === "listening" && !this.doze) { if (v.heard || this.recording) this.commit(); else this.nothing(); } else { const write = k === "dictate-tap"; this.again = false; this.chat = !write && this.stage.settings.voiceStay !== "once"; void this.begin(true, write); } // the tray menu, which has no key-up
  }
  /** The buttons in the panel. */
  press(a: Press) { if (a === "stop") this.cancel(); else if (a === "allow") void this.allow(); else if (this.keep) this.keep.press(a); else if (a === "mic") this.mute(); else if (a.startsWith("stop:")) this.swarm?.stop(Number(a.slice(5))); else this.answer?.(a === "yes"); }
  /** Stop everything: the microphone, the model, what is queued, and every helper. */
  /** Opens the settings page with the switch that is off, and says so once the microphone may be used. */
  private async allow() {
    const fix = micFix(this.view.say); if (!fix) return; this.cancel(); const run = this.run;
    try { await this.link.speechSettings(fix.page); } catch (e) { return this.fail(say(e, "Open your system's sound settings")); }
    for (let i = 0; i < 60 && run === this.run && !this.off; i++) {
      await new Promise((r) => setTimeout(r, 1500)); const s = await this.link.speechSupport().catch(() => null); if (run !== this.run || this.off) return;
      if (s && s.available && s.permission === "granted" && micFix(s.hint)?.page !== fix.page) { this.support = s; this.put({ k: "done", say: "The microphone works now", ok: true, ask: null }); return; }
    }
  }
  cancel() { const sw = this.swarm; this.swarm = null; this.stay = false; sw?.end(); this.quit(); }
  /** What Isle itself was doing ends. Helpers go on. */
  private quit() {
    if (this.job) { this.job = null; this.rest(); } this.cutOff = "";
    this.keep?.end(); this.diary.close("stopped"); this.here = null; this.run++; this.chat = false; this.halt(); this.answer?.(false); this.stopOnUp = false; this.shush();
    if (this.brainId) { this.link.cancel(this.brainId); this.brainId = ""; } this.brain?.({ t: "error", id: "", text: "" }); this.brain = null;
    clearTimeout(this.hideT); if (this.view.k !== "idle") this.idle();
  }
  private fresh() { clearTimeout(this.ledT); this.led = ledger(); this.part = ""; }
  private halt() { clearTimeout(this.ledT); this.lead = 0; this.unhand(); this.unlean(); this.deaf(); clearTimeout(this.quietT); clearTimeout(this.endT); if (this.recording) { this.recording = false; this.rec.cancel(); } else if (this.view.k === "listening" || this.released) void this.link.speechCancel().catch(() => {}); this.released = false; }

  // ---- hearing
  private async begin(handsFree: boolean, dictate: boolean, dozing = false) { this.written = false;
    if (this.off) return;
    clearTimeout(this.dozeT); if (!dozing) this.doze = false; this.ear = null; this.lead = 0; const said = this.voice.on ? this.view.say : ""; this.shush(); this.earFails = 0; const again = this.again;
    const pending = this.answer ?? this.job; // speaking while a question is up answers it, and during a job it adds to the job
    if (this.job) this.job.held = true;
    if (!pending) { if (!again && (this.view.k !== "idle")) this.dropped(said); if (this.view.k !== "idle") this.cancelQuietly(); this.run++; }
    this.tries = 0; this.readied = false; this.phone(); this.fresh();
    const run = this.run, s = this.stage.settings; this.released = false; this.armed = false; this.partialAt = 0; this.began = performance.now();
    clearTimeout(this.restT); clearTimeout(this.resumeT);
    if (pending || again) { this.view = { ...this.view, heard: "", rest: dozing }; } else this.view = { ...IDLE };
    this.put({ k: "listening", handsFree, dictate, opening: false });
    if (!dictate) this.ready(); else {
      this.typing = false; void Promise.all([this.link.allowed(false).catch(() => false), this.link.front().catch(() => "")]).then(([y, app]) => { if (run === this.run) { this.typing = y; this.plainApp = TERMINAL.test(app ?? ""); } });
      if (s.voicePolish) void this.tidier().then((p) => { if (p) this.link.warm(p.id, p.model, POLISH); });
    }
    try {
      this.support ??= await this.link.speechSupport();
      if (run !== this.run || this.off) return;
      if (this.support.available) { clearTimeout(this.openT); if (!again) this.openT = setTimeout(() => { if (run === this.run && this.on() && !this.armed) this.put({ opening: true }); }, 380) as unknown as number; await this.link.speechStart(s.voiceLang, dozing && !this.support.onDevice ? CALLS : this.vocab(), false, dozing && this.support.here !== false); if (this.off) void this.link.speechCancel().catch(() => {}); }
      else { await this.rec.start(); this.recording = true; if (run !== this.run || this.off) this.halt(); }
      if (handsFree && !again) this.quiet();
    } catch (e) { this.support = null; if (this.job && run === this.run) return this.carryOn(); if (run === this.run) this.chat = false; if (run === this.run && again) this.idle(); else if (run === this.run) this.fail(say(e, "Allow the microphone for Isle")); }
  }
  private cancelQuietly() { const v = this.view; this.halt(); if (this.brainId) { this.link.cancel(this.brainId); this.brainId = ""; } this.brain?.({ t: "error", id: "", text: "" }); this.brain = null; this.view = v; }
  /** While the first words are being said: the list of apps, and the model woken up. */
  private ready() {
    if (performance.now() - this.appsAt > 300_000 || !this.apps.length) { this.appsAt = performance.now(); void this.link.apps().then((a) => { this.apps = a; }).catch(() => {}); }
    const s = this.stage.settings; if (!s.voiceBrain || s.voiceBrain === "none") return;
    this.forget(); if (this.turns.length) return; // the one that gave the last answer is still there
    void this.pick("fast").then((p) => { if (p) this.link.warm(p.id, p.model, this.system(), true); }).catch(() => {});
  }
  /** Which model a request begins with (effort.ts). */
  /** Getting somebody ready for an exam, or making a document: from the first question to the finished files this goes to the thinking model, with room to write, whatever mode is on. */
  private brewing = false;
  /** Isle has asked something, so they have the word. */
  private theirs = false;
  private large(said: string) { return !this.visiting && (this.brewing || big(said)); }
  private who(said: string): Mode { return !this.large(said) && quickFirst(said, this.mode === "fast") ? "fast" : "normal"; }
  /** Which of the two has a job, and when they change places. Always the strong one when the quick one cannot see. */
  private lift(said: string, p: Model): Lift { const able = p.sees && !!p.model; return !able ? new Lift(false) : this.who(said) === "fast" ? new Lift(true) : this.large(said) || effort(said) === "hard" ? new Lift(false) : new Lift(false, true, LEAD); }
  private jobs() { return jobSystem(this.stage.settings.voiceHands === "app"); }
  private system(mode: Mode = this.mode) { return system(mode, this.stage.specs(), this.stage.settings.voiceHands === "app", this.seats); }
  /** Names the engine should expect: the person's own first, then what is on the notch, then the apps they have. */
  private vocab() { return [...new Set(["Isle", ...this.stage.settings.voiceVocab.split(",").map((x) => x.trim()).filter(Boolean), "Claude", "Codex", "GitHub", "Wordle", "Spotify", "YouTube", "notch", "widget", "glow", "shelf", ...this.stage.screens().map((x) => x.name), ...this.apps.filter((a) => a.length < 24)])].slice(0, 96); }

  /** Names that may have been misheard: the person's own, their apps, and a few everybody knows. */
  private names() { return [...this.stage.settings.voiceVocab.split(","), ...this.apps, "VS Code", "GitHub", "Spotify", "YouTube", "Codex", "Claude"].map((x) => x.trim()).filter(Boolean); }
  /** Dictation the way it is to be written, by rules on this computer. */
  private pen() { return this.stage.settings.voiceWrite === "exact" ? tidy : nicely; }

  private speech(e: SpeechEvent) {
    if (this.keep) return this.keep.hear(e);
    if (e.t === "level" && this.ear) { if (this.job && performance.now() - this.ear.heardAt > DEAF_MS) { this.earFails = 9; this.deaf(); } return; }
    if (e.t !== "level" && this.ear) {
      if (e.t === "ready") { this.armed = true; this.ear.clean = !!e.clean; this.put({ open: true }); return; } if (!this.armed && e.t !== "error") return;
      if (e.t === "error") { this.ear = null; this.earFails++; if (this.view.open) this.put({ open: false }); return; } return this.overhear(e.text, e.t === "final");
    }
    if (e.t === "ready") { this.armed = true; clearTimeout(this.openT); if (this.view.opening) this.put({ opening: false }); return; }
    if (!this.armed && e.t !== "error") return;
    if (e.t === "level") { const { level } = e;
      // The quiet of the room is learnt as it goes: down at once, up slowly. A voice stands clearly above it.
      this.room += (level - this.room) * (level < this.room ? 0.4 : 0.006); if (level > this.room + 0.17) this.voiceAt = performance.now();
      this.lvl.forEach((f) => f(level)); return; }
    // Isle's own words at the start are left out; the second engine heard them too, so its version is no help.
    if (this.lead && (e.t === "partial" || e.t === "final")) e = { t: e.t, text: tokens(e.text).slice(this.lead).join(" ") };
    if (this.view.k !== "listening") return;
    if (e.t === "error") { if (this.job) return this.carryOn(); this.halt(); this.chat = false; if (this.again) this.idle(); else this.fail(e.text); return; }
    if (this.doze && (e.t === "partial" || e.t === "final")) {
      if (!NAMED.test(e.text.trim())) { if (e.t === "final") void this.afresh(); else if (e.text) { clearTimeout(this.quietT); this.quietT = setTimeout(() => void this.afresh(), 1200) as unknown as number; } return; }
      this.doze = false; this.link.escape(true);
      // Where only its name can be heard on the computer itself, the real microphone opens now.
      if (this.support && !this.support.onDevice) { this.halt(); this.again = true; this.view = { ...this.view, k: "done", heard: "" }; void this.begin(true, false); return; }
    }
    if (e.t === "partial") {
      this.whole = !!e.whole; if (this.view.dictate && e.firm) this.typeAlong(e.firm, this.whole || tokens(e.text).length > tokens(e.firm).length);
      // The same words, only written better: that is no new sign of life, so the silence goes on counting.
      if (e.text !== this.view.heard && this.view.heard && sameWords(e.text, this.view.heard)) { this.put({ heard: e.text }); if (!this.released) this.quiet(true); }
      else if (e.text !== this.view.heard) { this.partialAt = performance.now(); clearTimeout(this.restT); clearTimeout(this.dozeT); this.put({ heard: e.text, rest: false, ...(this.answer ? {} : { say: "", acts: this.led.done.length ? this.view.acts : [], ok: true }) }); this.reflex(); if (!this.released || !this.support?.sharp) this.lean(); if (this.released) this.early(); else this.quiet(); } }
    else if (e.t === "final") { clearTimeout(this.quietT); clearTimeout(this.endT); this.released = false; void this.heard(e.text || this.view.heard, e.other); }
  }
  /** The recogniser has heard everything up to the silence, last word included. From then on silence is counted from the voice, not from when the words arrived. */
  private whole = false;
  private since0() { return this.whole && this.voiceAt ? Math.min(this.partialAt, this.voiceAt + 60) : this.partialAt; }
  /** The words so far, without its name and without what has been done already. */
  private words(heard = this.view.heard) { const t = stripWake(heard).rest.trim() || heard.trim(); return this.led.done.length ? left(t, this.led.done, this.known()).rest : t; }
  /** Does what is clear and harmless while they go on speaking. */
  private reflex() {
    clearTimeout(this.ledT); const l = this.led, v = this.view, s = this.stage.settings;
    if (!s.voiceEarly || s.voiceGuide || l.busy || l.stuck || l.done.length >= 6 || v.k !== "listening" || v.dictate || !v.heard || this.doze || this.answer || this.job || this.swarm || this.recording || this.call || this.visiting) return;
    const n = soon(this.words(), this.known(), !v.handsFree); if (!n) return;
    if (n.wait) { const now = performance.now(), more = Math.max(n.wait - (now - this.since0()), (this.whole ? 0 : HUSH_MS) - (now - this.voiceAt)); if (more > 0) { this.ledT = setTimeout(() => this.reflex(), more + 5) as unknown as number; return; } }
    const run = this.run; l.busy = this.act(n, l, run).catch(() => { l.stuck = true; }).finally(() => { l.busy = null; if (this.led === l && run === this.run) { this.lean(); this.reflex(); } });
  }
  private async act(n: Begun, l: Ledger, run: number) {
    const c = n.call, s = this.stage.settings, env = this.env(); if (ELSEWHERE.has(c.t) && (!s.voiceScreen || !(await this.link.allowed(false).catch(() => false)))) { l.stuck = true; return; } // questions wait for the end
    if (await TOOLS[c.t]!.risk?.(c.a, env, false)) { l.stuck = true; return; } if (run !== this.run || this.view.k !== "listening") return;
    if (!l.done.length) { this.here = null; this.put({ acts: [] }); }
    await this.loaded(l.done[l.done.length - 1]?.call, c); if (run !== this.run || this.view.k !== "listening") return;
    const it: Begun = { text: n.text, call: c }; l.done.push(it); const d = await this.do(c, env, false, true, run, true);
    if (d.ok) l.said.push(d); else { l.done.pop(); l.stuck = true; if (run === this.run) this.put({ acts: this.view.acts.slice(0, -1) }); }
  }
  /** What the model has to know when it only gets the rest of a request. */
  private partly(whole: string, done: Begun[], wrong: Begun[] = []) {
    const list = (l: Begun[]) => l.map((d) => `${d.call.t} ${JSON.stringify(d.call.a)}`).join(", ");
    return `${done.length ? `They said: “${whole.slice(0, 600)}”. The first part is done already, never do it again: ${list(done)}. What follows is only the rest of it\n` : ""}${wrong.length ? `Done too early, they did not mean it: ${list(wrong)}\n` : ""}`;
  }
  private may() { const s = this.stage.settings, v = this.view; return v.k === "listening" && !v.dictate && !!v.heard && !this.doze && !this.answer && !this.job && !this.swarm && !this.recording && !!s.voiceBrain && s.voiceBrain !== "none"; }
  /** New words: a head start that was made without them is worth nothing, and the next silence may bring another. */
  private lean() {
    clearTimeout(this.leanT); if (!this.may()) return; const said = this.words(); if (this.early1 && !sameWords(this.early1.said, said)) this.unlean();
    // It will be about the screen: the model for that starts up while they are still speaking.
    if (!this.readied && aboutScreen(said, !this.turns.length) && this.stage.settings.voiceScreen) { this.readied = true; void this.pick(this.who(said)).then((p) => { if (p && !this.early1) this.link.warm(p.id, p.model, this.jobs()); }).catch(() => {}); }
    if (this.stage.settings.voiceAhead) this.leanT = setTimeout(() => this.guess(), this.whole ? 40 : LEAN_MS) as unknown as number;
  }
  private unlean() { clearTimeout(this.leanT); const e = this.early1; if (!e) return; this.early1 = null; e.off = true; if (e.sent) this.link.cancel(e.id); }
  /** Ask the model now. What it answers waits until the request is over and turns out to be the same (`think`). */
  private guess(over = false) {
    if (!this.may() || this.early1 || (this.theirs && !over)) return; // a syllabus is told with pauses in it
    if (this.led.busy) { this.leanT = setTimeout(() => this.guess(over), 60) as unknown as number; return; } const all = this.words(), begun = this.stage.settings.voiceGuide ? { first: [], rest: all } : lead(all, this.known()), said = begun.rest, loud = performance.now() - this.voiceAt;
    const hush = this.whole ? (closed(said) ? 230 : 380) : HUSH_MS; if (!over && loud < hush) { this.leanT = setTimeout(() => this.guess(), hush + 20 - loud) as unknown as number; return; } // still speaking, the words are late
    // Every wrong guess has cost something: two are enough, and one when it means that a running model has to start again.
    if (this.tries >= (this.turns.length && this.stage.settings.voiceBrain === "claude" ? 1 : 2) || !(over ? tokens(said).length >= 3 : ripe(said)) || HALT.test(said) || QUIET.test(said) || BYE.test(said) || DICTATE.test(said) || instant(all, this.known())) return;
    this.part = this.partly(stripWake(this.view.heard).rest, [...this.led.done, ...begun.first]); this.moved = OPENS.test([...this.led.done, ...begun.first].pop()?.call.t ?? ""); this.tries++; this.forget(); const e: Early<Plan> = { id: `a${this.run}-${Math.random().toString(36).slice(2, 8)}`, said, events: [], sent: false, off: false, plan: Promise.resolve(null) }; this.early1 = e;
    e.plan = (async () => {
      try {
        const [p, front] = await Promise.all([this.pick(this.who(said)), this.link.front().catch(() => null)]); if (!p || e.off) return null;
        const plan = await this.plan(said, "", p, front, true); if (e.off) return null; e.sent = true;
        this.request(e.id, plan.p, plan.sys, plan.turns, plan.mode, !!plan.looks).catch((x) => { e.events.push({ t: "error", id: e.id, text: say(x, "") }); }); return plan;
      } catch { return null; }
    })();
  }
  /** Hands-free: a pause ends it. Short when the words already make a clear command. */
  private quiet(on = false) {
    clearTimeout(this.quietT); const v = this.view; if (v.k !== "listening" || !v.handsFree) return; const fast = this.mode !== "normal", from = performance.now();
    // Short when the words are a clear command or a whole sentence, long when they break off in the middle of one.
    const ms = !v.heard ? (this.theirs ? ANSWER_MS : 9000) : this.theirs && !v.dictate && !this.answer && tokens(v.heard).length > 1 ? SPELL_MS : v.dictate ? (this.support?.sharp ? THINK_MS : PAUSE_MS) : this.sure(v.heard) ? (this.whole ? 480 : fast ? 400 : 550) : closed(v.heard) ? (fast ? 600 : 850) : hangs(v.heard) ? (fast ? 1250 : 1600) : fast ? 700 : 1000;
    const end = () => {
      // The words can lag behind the voice: while somebody is still talking it is not over, unless the noise goes on without words.
      const still = performance.now() - this.voiceAt; if (this.view.heard && still < Math.min(ms, 800) && performance.now() - from < 4500) { this.quietT = setTimeout(end, Math.min(ms, 800) - still + 20) as unknown as number; return; }
      if (this.view.heard || this.recording) this.commit(); else this.nothing();
    };
    this.quietT = setTimeout(end, on && v.heard ? Math.max(0, ms - (from - this.since0())) : this.whole ? Math.max(0, ms - (from - this.since0())) : ms) as unknown as number;
  }
  private sure(text: string) { if (this.answer) return false; const t = this.led.done.length ? this.words(text) : stripWake(text).rest; return (!t && !!this.led.done.length) || QUIET.test(t) || BYE.test(t) || DICTATE.test(t) || muting(t) !== null || !!instant(t, this.known()); }
  /** The key is up. In fast mode a clear command that has been steady for a moment runs now, without waiting for the last word on it. */
  private commit() {
    if (this.view.k !== "listening") return;
    clearTimeout(this.quietT);
    if (this.recording) { void this.fromRecording(); return; }
    this.released = true;
    if (this.early()) return; clearTimeout(this.leanT);
    // The better engine has its last word in a moment: asking now would be asking without it.
    if (this.stage.settings.voiceAhead && !this.support?.sharp) this.guess(true);
    void this.link.speechStop().catch(() => {});
    clearTimeout(this.endT); this.endT = setTimeout(() => { if (this.view.k === "listening") { this.released = false; void this.link.speechCancel().catch(() => {}); void this.heard(this.view.heard); } }, 1600) as unknown as number;
  }
  private early(): boolean {
    const v = this.view; if (this.support?.sharp || this.mode !== "fast" || !v.heard || performance.now() - this.partialAt < 260 || !this.sure(v.heard)) return false;
    clearTimeout(this.endT); this.released = false; void this.link.speechCancel().catch(() => {}); void this.heard(v.heard); return true;
  }
  private async fromRecording() {
    const run = this.run; this.recording = false; const take = await this.rec.stop(); if (run !== this.run) return;
    if (!hasSpeech(take.samples)) return this.fail("Didn't hear anything");
    this.put({ k: "thinking" });
    try { const t = await this.link.transcribe(toBase64(encodeWav(take.samples)), this.stage.settings.voiceLang, this.vocab().join(", ")); if (run === this.run) await this.heard(t); } catch (e) { if (run === this.run) this.fail(say(e, "Could not turn that into words")); }
  }
  /** `other`: the same words as a second engine heard them. */
  private async heard(text: string, other = "") {
    const t = this.view.dictate ? text.trim() : named(text.trim(), other, this.names()); this.lead = 0; const cutOff = this.cutOff; this.cutOff = "";
    if (this.job && !this.answer) { // spoken into a job: it stops, or it takes this along
      if (HALT.test(stripWake(t).rest) || BYE.test(t)) return this.cancel(); return this.carryOn(t);
    }
    if (!t) {
      if (this.answer) { this.put({ k: "confirm" }); void this.hark(); return; }
      if (cutOff) return this.handle(cutOff); // a noise, not a word: carry on with what was asked
      if (this.again && this.stage.settings.voiceStay === "always") { this.view = { ...this.view, k: "done", heard: "" }; await this.resume(); this.settle(); return; } // the system ended a long silence
      return this.again ? this.quit() : this.fail("Didn't hear anything");
    }
    if (this.answer) return this.reply(t);
    if (!this.view.dictate && !this.swarm && ONLY.test(t)) { this.again = true; this.view = { ...this.view, k: "done", heard: "", rest: false }; return this.begin(true, false); } // called, and nothing asked yet
    if (this.swarm && !this.view.dictate) { // "stop" is meant for the helpers, with a name for that one
      const plain = stripWake(t).rest, one = plain.match(/^(?:please )?(?:stop|cancel|end) (?:the )?(.+?)(?: (?:one|helper|agent))?[.!]*$/i), h = one && who(this.swarm.helpers, one[1]!, true);
      if (h) { this.swarm.stop(h.id); return this.idle(); } if (HALT.test(plain)) return this.cancel();
    }
    if (this.view.dictate) return this.dictate(t, other);
    clearTimeout(this.ledT); const l = this.led, run = this.run; if (l.busy) { await l.busy; if (run !== this.run) return; } this.led = ledger();
    return this.handle(t, other, l);
  }
  /** The answer to a question. What is neither yes nor no is something new to go by, and never a yes. */
  private reply(t: string): void {
    const q = this.question, answer = this.answer!, said = stripWake(t).rest.trim() || t, v = verdict(said, q?.text ?? "", q?.yes);
    if (v.is === "yes") { if (v.more) this.job?.notes.push(v.more); answer(true); return void this.hark(); }
    if (v.is === "no") { answer(false); return void this.hark(); }
    if (q?.about === "stuck") { this.job?.notes.push(said); answer(true); return void this.hark(); }
    if (q?.about === "act" && meant(tokens(said))) {
      if (this.job) { this.job.notes.push(said); this.instead = said; answer(false); return void this.hark(); }
      if (this.swarm) { this.instead = said; answer(false); return void this.hark(); }
      this.since = [...this.since, `You asked: ${q.text} They did not say yes, they said what follows, and it was not done`].slice(-6); answer(false); void this.handle(said); return;
    }
    this.put({ k: "confirm", heard: t }); void this.hark();
  }

  // ---- doing
  /** Acting in another app needs the system's permission. Ask here, open the right window, and carry on as soon as it is given. */
  private async access(run: number): Promise<boolean> {
    if (await this.link.allowed(false).catch(() => true)) return true;
    if (this.away === run) return false;
    if (!(await this.confirm("To type and click in other apps, Isle needs Accessibility", "Allow", "Not now", run))) { this.away = run; return false; }
    const got = await this.grant("touch", run); if (!got) this.away = run; return got;
  }
  /** Opens the system's window for a permission and waits until it is there. The native side first clears an entry that an update made worthless, so the switch the person sees is a real one. */
  private async grant(what: "touch" | "see", run: number): Promise<boolean> {
    const ask = (open: boolean) => (what === "touch" ? this.link.allowed(open) : this.link.sight(open)).catch(() => false), again = async () => (await this.link.access().catch(() => null))?.reopen ?? false;
    if (await again()) return this.reopen(run);
    if (await ask(true)) return run === this.run;
    this.put({ k: "working", tell: true, say: "Choose Open System Settings and switch Isle on. I carry on by myself" });
    for (let i = 1; i <= 120 && run === this.run; i++) {
      await new Promise((r) => setTimeout(r, 1000)); if (await ask(false)) { this.put({ say: "", tell: false }); return run === this.run; }
      if (i % 4 === 0 && (await again())) return this.reopen(run);
    }
    if (run === this.run) this.put({ tell: false }); return false;
  }
  /** macOS has the permission down, but this Isle was started before that. */
  private async reopen(run: number): Promise<boolean> {
    if (!(await this.confirm(`Isle is allowed now. It has to open once more for that to count${this.asked ? ", then it carries on" : ""}`, "Reopen", "Not now", run))) return false;
    if (this.asked) save(LEFT, { said: this.asked, at: Date.now() }); this.link.restart(); await new Promise((r) => setTimeout(r, 4000)); return false;
  }
  /** What a rule does while nobody is asking. Only what may happen without a question, and nothing in other people's apps. The answer is what went wrong. */
  async unattended(steps: Call[]): Promise<string> {
    if (!this.apps.length) this.apps = await this.link.apps().catch(() => []); const env = this.env(), bad: string[] = [];
    for (const c of steps) { if (!isTool(c.t) || !(SAFE.test(c.t) || c.t === "computer")) continue; try { const d = await TOOLS[c.t]!.run(c.a, env); if (!d.ok) bad.push(d.text); else if (c.t === "brief") this.stage.reveal("day"); } catch (e) { bad.push(say(e, "That did not work")); } }
    return bad.join(". ");
  }
  private known(): Known { return { prev: this.led.done[this.led.done.length - 1]?.call ?? null, screens: this.stage.screens(), current: this.stage.current(), apps: this.apps, specs: this.stage.specs(), crew: this.crew, ink: this.inked, numbers: numbered(this.link), routines: routines(), last: this.visiting ? null : this.lastCall }; }
  /** Written instead of said: answered in writing too, and the microphone stays closed. */
  private written = false;
  type(text: string) { this.shush(); if (this.ear || this.view.k === "listening") this.deaf(); this.chat = false; this.written = true; return this.handle(text); }
  /** The words are known: decide and act. Also the way in for tests and the browser. */
  async handle(text: string, other = "", led = ledger()) {
    if (this.job) { this.job = null; this.rest(); } this.theirs = false;
    const run = ++this.run, whole = stripWake(text).rest.trim() || text.trim(), before = led.done, known = (): Known => ({ ...this.known(), prev: wanted[wanted.length - 1]?.call ?? null }), gone = before.length ? left(whole, before, { ...this.known(), prev: null }) : { rest: whole, kept: 0 }, wanted = before.slice(0, gone.kept);
    let said = gone.rest; this.asked = said; this.full = before.length ? whole : ""; this.part = this.partly(whole, wanted, before.slice(gone.kept)); this.moved = OPENS.test(before[before.length - 1]?.call.t ?? ""); this.forget();
    this.view = { ...this.view, dictate: false, ask: null, say: "", acts: before.length ? this.view.acts : [], ok: true, helpers: [] };
    if (BYE.test(said) || QUIET.test(said)) this.unlean();
    // "Shut down", "that's all": out of the way, but in a conversation still there for the next thing you say.
    if (BYE.test(said)) return this.idle();
    if (QUIET.test(said)) return this.hush();
    const deaf = this.visiting ? null : muting(said); if (deaf !== null) { this.unlean(); return this.deafen(deaf); }
    if (DICTATE.test(said) && !this.visiting) { this.chat = false; this.again = false; return this.begin(true, true); }
    this.here = { said: whole, calls: before.map((d) => d.call), job: false }; this.diary.open(whole); for (const d of led.said) this.diary.step(d.text, d.ok); if (before.length) this.lastCall = before[before.length - 1]!.call;
    const finished = (last: Done | null, calls: Call[]) => { this.forget(); this.turnsAt = performance.now(); this.since = [...this.since, `"${whole.slice(0, 160)}" (done: ${calls.map((c) => c.t).join(", ")})`].slice(-6); this.showChange(last); return this.end({ say: last?.say ?? (last && !last.ok ? last.text : ""), ok: !!last?.ok }); };
    if (!said && before.length) { this.unlean(); return finished(led.said[led.said.length - 1] ?? null, before.map((d) => d.call)); } // all of it was done while they were speaking
    if (!this.apps.length) this.apps = await this.link.apps().catch(() => []);
    if (run !== this.run) return;
    // Two engines rarely make the same mistake: when the first version is no command, the second may be one.
    const heard2 = stripWake(other).rest.trim(), l2 = before.length && heard2 ? left(heard2, before, { ...this.known(), prev: null }) : null, second = l2 ? (l2.kept === gone.kept ? l2.rest : "") : heard2, now = instant(said, known()) ?? (second ? instant(second, known()) : null);
    if (now) {
      this.unlean(); const kept = now.length === 1 && now[0]!.t === "routine.run" ? routine(routines(), String(now[0]!.a.name)) : null;
      if (kept?.words) return this.think(kept.words, run, "", said); // in their own words, so they are carried out as if said now
      this.put({ k: "working", heard: whole }); const env = this.env(); let last: Done | null = null, edited = false;
      let prev = known().prev; for (const c of now) { await this.loaded(prev, c); if (run !== this.run) return; prev = c; if (TOOLS[c.t]?.edits && !edited) { edited = true; snapshot(this.stage); } last = await this.do(c, env, false, true, run); if (run !== this.run) return; if (!last.ok) break; }
      // Nothing by exactly that name: someone has to look for it.
      if (last && !last.ok && last.data === "miss") { this.put({ acts: [] }); return this.think(said, run, ""); }
      return finished(last, [...before.map((d) => d.call), ...now]);
    }
    // Not clear as a whole. What it begins with may be: that is done now, and the model only gets the rest.
    if (!this.stage.settings.voiceGuide) {
      const l = lead(said, known()), did: Begun[] = []; let edited = false; if (l.first.length) { this.full = whole; this.put({ k: "working", heard: whole }); }
      let prev = known().prev; for (const f of l.first) {
        await this.loaded(prev, f.call); if (run !== this.run) return; prev = f.call;
        if (TOOLS[f.call.t]?.edits && !edited) { edited = true; snapshot(this.stage); } const d = await this.do(f.call, this.env(), false, true, run); if (run !== this.run) return;
        if (!d.ok) { this.put({ acts: this.view.acts.slice(0, -1) }); if (d.text === "You said no") return this.end({ ok: false }); break; } did.push(f);
      }
      if (did.length) { const all = [...wanted, ...did]; said = did.length === l.first.length ? l.rest : left(said, did, known()).rest; this.asked = said; this.part = this.partly(whole, all, before.slice(gone.kept)); this.moved = OPENS.test(all[all.length - 1]!.call.t); return this.think(said, run, ""); }
    }
    await this.think(said, run, plainly(second) === plainly(said) ? "" : second);
  }
  private async hush() {
    if (!this.chat) return this.idle();
    clearTimeout(this.hideT); this.view = { ...IDLE, k: "done" }; await this.resume(); this.settle();
  }
  private env(said = "", run = this.run): Env { const by = this.visiting; return { stage: this.stage, link: this.link, apps: this.apps, said: by ? "" : said, ...(by ? {} : { trail: this.trail }), ...(this.seats && !by ? { swarm: { start: (t, then) => this.helpers(t, then, run), tell: (n, t) => this.swarm?.tell(n, t) ?? { ok: false, text: "No helper is at work" }, stop: (n) => { const h = this.swarm && who(this.swarm.helpers, n); if (!h) return { ok: false, text: "No such helper" }; this.swarm!.stop(h.id); return { ok: true, text: `${h.name} has stopped` }; } } } : {}) }; }
  /** What a tool that goes on by itself needs to know: may it, and how fast. */
  private solo(run: number, fast: boolean): Env["job"] { return { fast, mine: async () => run === this.run && !!this.job && (await this.turnIsMine(run, true)) && !this.job?.notes.length, note: (t) => { if (run === this.run) this.put({ say: t }); this.link.handSay(t); } }; }
  private forget() { if (performance.now() - this.turnsAt > (this.brewing ? 3 * FORGET_MS : FORGET_MS)) { this.brewing = false; this.turns = []; this.since = []; this.tainted = false; this.trail = []; this.lastCall = null; } }
  private showChange(d: Done | null) { if (d?.ok && d.show) this.stage.reveal(d.show); }

  /** Run one call, asking first when it cannot be taken back. `along`: they are still speaking, so it goes on listening. `direct`: the person said exactly this, so their words are the yes. */
  private async do(c: Call, env: Env, tainted: boolean, direct: boolean, run: number, along = false): Promise<Done> {
    const tool = TOOLS[c.t]!, job = this.job; const act: Act = { text: c.t === "mcp" ? `Asking ${linkNamed(String(c.a.to ?? ""))?.name ?? "a connection"}` : LABEL[c.t] ?? "Working", state: "run" }, by = this.visiting;
    if (by && !LEND.has(c.t)) return { ok: false, text: "not done: Isle does not do that for other agents" };
    if (c.t === "routine.run") return this.routine(String(c.a.name ?? ""), env, tainted, direct, run);
    if (this.stage.settings.voiceGuide && TOUCHES.has(c.t)) return { ok: false, text: direct ? "“Only show me how” is on in Settings, Voice, so I do not touch your apps" : "not done: they want to be shown, not have it done. Point at it with show or draw, one step at a time" };
    if (ELSEWHERE.has(c.t) && !this.stage.settings.voiceScreen) return { ok: false, text: "Acting in other apps is off in Settings, Voice" };
    if (ELSEWHERE.has(c.t) && !(await this.access(run))) return { ok: false, text: NEEDS };
    if (c.t === "secret") return along || by ? { ok: false, text: "not done: only the person can start that" } : this.secret(c, run);
    const r = (direct && c.t === "keys") || (by && c.t === "url" && LOCAL.test(String(c.a.url ?? ""))) ? null : ((await tool.risk?.(c.a, env, tainted)) ?? null), once = (r && typeof r === "object" && r.once) || "", q = (r && typeof r === "object" ? r.q : r) || (this.stage.settings.voiceAsk && !direct ? step(this.link, c) : null);
    if (run !== this.run) return { ok: false, text: "Stopped" };
    if (q && !(once && job?.granted.has(once))) {
      if (!(await this.confirm(q, (r && typeof r === "object" && r.yes) || "Yes", (r && typeof r === "object" && r.no) || "No", run, "act"))) { const s = this.instead; this.instead = ""; return { ok: false, text: s ? `not done: instead of yes they said “${s.slice(0, 400)}”` : "You said no" }; }
      if (once) job?.granted.add(once);
    }
    if (run !== this.run) return { ok: false, text: "Stopped" };
    this.put({ ...(along ? {} : { k: "working" as const }), acts: [...this.view.acts.filter((x) => !x.draft), act].slice(-5) }); const out = (OUT.has(c.t) || SEEN.test(String(c.t === "computer" && c.a.do))) && !by && this.point(); if (job || out) this.link.handSay(beside(this.link, c));
    // Isle's own Escape would come straight back to it as "stop".
    const esc = c.t === "keys" && /(?:^|\+)\s*esc(?:ape)?\s*$/i.test(String(c.a.combo ?? "")); if (esc) { this.link.escape(false); await new Promise((r) => setTimeout(r, 50)); }
    let d: Done; try { d = await tool.run(c.a, env); } catch (e) { d = { ok: false, text: say(e, "That did not work") }; }
    if (d.ok && c.t.startsWith("draw")) { this.inked = c.t !== "draw.clear"; this.numbers = c.t === "draw.numbers"; } else if (tool.acts && this.inked) { this.inked = false; this.link.wipe(); } // it is about what was there before
    if (this.numbers && tool.acts && direct && d.ok) { clearTimeout(this.numberT); this.numberT = setTimeout(() => { if (this.numbers && !this.job && !this.swarm) void Promise.resolve(TOOLS["draw.numbers"]!.run({}, this.env())).then((x) => { this.inked = x.ok; }); }, 1100) as unknown as number; } // the next ones, until they say "hide numbers"
    if (esc) setTimeout(() => { if (run === this.run && this.view.k !== "idle") this.link.escape(true); }, 90);
    this.diary.step(d.ok && c.t === "type" ? `Typed ${[...String(c.a.text ?? "")].length} letters` : c.t === "remember" ? "Noted what it found" : d.text, d.ok); if (d.ok && this.here && run === this.run && !by) { this.here.calls.push(c); if (job) this.here.job = true; this.lastCall = c; }
    if (out && d.ok && (OPENS.test(c.t) || c.t === "file.open" || c.t === "computer")) this.link.arrive(); if (out) this.home();
    if (job && run === this.run && !(out && OPENS.test(c.t))) this.link.handSay(""); if (run === this.run) this.put({ acts: this.view.acts.map((x) => (x === act ? { text: d.text, state: d.ok ? "ok" : "bad" } : x)) });
    return d;
  }
  /** What was just opened needs a moment before anything in it can be used. */
  private async loaded(prev: Call | null | undefined, c: Call) { if (prev && OPENS.test(prev.t) && TOOLS[c.t]?.acts) await new Promise((r) => setTimeout(r, /^(?:app|window)$/.test(prev.t) ? 350 : 1400)); }
  /** What was kept under a name, step by step. One that does not work does not stop the rest. */
  private async routine(name: string, env: Env, tainted: boolean, direct: boolean, run: number): Promise<Done> {
    const r = routine(routines(), name); if (!r) return { ok: false, text: "No routine with that name" }; if (!r.steps) return { ok: true, text: r.name, data: `they saved this, do it now: ${r.words}` };
    const bad: string[] = []; if (r.steps.some((c) => TOOLS[c.t]?.edits)) snapshot(this.stage);
    for (const c of r.steps) { if (!isTool(c.t) || c.t.startsWith("routine.")) continue; const d = await this.do(c, env, tainted, direct, run); if (run !== this.run) return { ok: false, text: "Stopped" }; if (!d.ok) bad.push(d.text); }
    return { ok: bad.length < r.steps.length, text: r.name, say: bad.length ? `${r.name}, but not all of it: ${bad.join(". ").slice(0, 200)}` : `${r.name}: done` };
  }
  // ---- something private, said aloud
  /** While it is being said every word goes here and nowhere else: not to a model, the history, the memory or a file. */
  private keep: { hear(e: SpeechEvent): void; press(a: Press | "on"): void; end(): void } | null = null;
  /** What was put into fields that show it, to be taken out of what a model gets to see. Forgotten after a while. */
  private veils: { text: string; at: number }[] = [];
  /** One look, without anything private the person has just put there. */
  private async eye(...a: Parameters<AssistLink["see"]>): Promise<Sight> {
    const see = await this.link.see(...a), now = Date.now(); this.veils = this.veils.filter((v) => now - v.at < VEIL_MS); if (!this.veils.length) return see;
    const all = this.veils.map((v) => v.text); let hit = this.veils.some((v) => now - v.at < 60_000); const over = (t: string) => { const x = veil(t, all); if (x !== t) hit = true; return x; };
    const elements = see.elements.map((e) => ({ ...e, name: over(e.name), ...(e.value ? { value: over(e.value) } : {}) })), selection = over(see.selection), title = over(see.title); return { ...see, elements, selection, title, image: hit ? "" : see.image };
  }
  private async secret(c: Call, run: number): Promise<Done> {
    const kind = kindOf(c.a.what), n = Number.isInteger(c.a.n) ? (c.a.n as number) : null, no = (text: string): Done => ({ ok: false, text });
    let spot: PrivateSpot; try { spot = await this.link.privateSpot(n); } catch (e) { return no(say(e, "That field cannot be filled in")); } if (run !== this.run) return no("Stopped");
    if (kind === "password" && !spot.secure) return no("That is not a password field, so a password would be there for all to read. Look for the right one");
    this.support = await this.link.speechSupport().catch(() => this.support); if (run !== this.run) return no("Stopped");
    if (!this.support?.here || this.support.permission === "denied") return no("not done: this computer cannot hear it without sending the sound away, so Isle does not ask for it. Try the sign-in that is saved in the browser or password manager, or another way to sign in");
    const act: Act = { text: `Your ${kind} for ${spot.site || spot.app}`, state: "run" }, job = this.job; if (job) job.held = true; this.shush(); this.deaf(); this.put({ acts: [...this.view.acts, act].slice(-5) });
    const text = await this.told(kind, spot.site || spot.title || spot.app, run); if (job && job === this.job) job.held = false;
    const end = (d: Done): Done => { if (run === this.run) this.put({ k: "working", ask: null, heard: "", secret: false, open: false, tell: false, acts: this.view.acts.map((x) => (x === act ? { text: d.text, state: d.ok ? "ok" : "bad" } : x)) }); this.diary.step(d.text, d.ok); if (run === this.run) void this.hark(); return d; };
    if (run !== this.run) return no("Stopped"); if (text === null) return end(no("You said no"));
    if (!text) return end({ ok: true, text: "They filled it in themselves" });
    if (!spot.secure) this.veils.push({ text, at: Date.now() });
    if (job) job.since = performance.now(); this.point();
    try { await this.link.privateFill(n, spot.site, text); signed(this.link); return end({ ok: true, text: `Filled in the ${kind}` }); } catch (e) { return end(no(say(e, "It could not be filled in"))); }
  }
  /** Asks for it and listens. The words, "" when they have typed it themselves, or null when they would rather not. */
  private told(kind: string, where: string, run: number): Promise<string | null> {
    const s = this.stage.settings, k = kindOf(kind); return new Promise((done) => {
      let all: string[] = [], now = "", open = false, off = false, shown = false, fails = 0, over = false, turn = 0, pauseT = 0; const whole = () => all.join("") + now;
      const last = setTimeout(() => end(null), 5 * 60_000), end = (t: string | null) => { if (over) return; over = true; clearTimeout(last); clearTimeout(pauseT); this.keep = null; void this.link.speechCancel().catch(() => {}); if (this.speaks()) this.link.say("", ""); all = []; now = ""; done(t); };
      const draw = () => { const t = whole(); this.put({ k: "confirm", secret: true, tell: true, open, muted: off, say: "", heard: shown ? t.replace(/ /g, "␣") : "•".repeat([...t].length), ask: { text: t ? `${[...t].length} characters for ${where}. Fill it in?` : `Say your ${kind} for ${where}`, yes: t ? "Fill in" : "I typed it", no: "Cancel" } }); };
      const listen = async () => { if (over || off) return; const mine = ++turn; open = false; try { await this.link.speechStart(s.voiceLang, SPELL, false, true); if (over || off || mine !== turn) void this.link.speechCancel().catch(() => {}); } catch (e) { wrong(say(e, "The microphone did not open")); } };
      const wrong = (why: string) => { if (over) return; if (++fails > 3) { this.put({ say: why }); off = true; open = false; draw(); return; } setTimeout(() => void listen(), 400); };
      const take = (text: string) => {
        now = ""; const o = order(text, !!whole());
        if (o === "cancel") return end(null); if (o === "yes") return end(whole());
        if (o === "again") all = []; else if (o === "back") { const t = [...whole()].slice(0, -1).join(""); all = t ? [t] : []; } else if (o === "show") shown = !shown; else { const t = spelled(text, k); if (t) all.push(t); }
        draw(); void listen();
      };
      this.keep = {
        end: () => end(null),
        press: (a) => { if (a === "yes") return end(whole()); if (a === "no") return end(null); if (a === "on" ? !off : a !== "mic") return; off = a === "mic" ? !off : false; clearTimeout(pauseT); now = ""; if (off) { turn++; open = false; void this.link.speechCancel().catch(() => {}); } else { fails = 0; void listen(); } draw(); },
        hear: (e) => {
          if (over || off) return; if (e.t === "level") { this.lvl.forEach((f) => f(e.level)); return; }
          if (e.t === "ready") { open = true; draw(); return; } if (!open) return; if (e.t === "error") { open = false; return wrong(e.text); }
          if (e.t === "partial") { if (!e.text) return; fails = 0; now = order(e.text, !!all.length) ? "" : spelled(e.text, k); draw(); clearTimeout(pauseT); pauseT = setTimeout(() => void this.link.speechStop().catch(() => {}), order(e.text, !!all.length) ? 600 : 1800) as unknown as number; return; }
          clearTimeout(pauseT); open = false; take(e.text);
        },
      };
      draw(); if (!this.speaks()) return void listen();
      this.link.say(`Say your ${kind} for ${where}`, s.voiceVoice); // it must not hear itself, so it waits until that is said
      void (async () => { await pause(300); for (let i = 0; i < 200 && !over && (await this.link.saying().catch(() => false)); i++) await pause(80); if (run === this.run) void listen(); })();
    });
  }
  private confirm(text: string, yes: string, no: string, run: number, about: Ask = "system"): Promise<boolean> {
    if (run !== this.run) return Promise.resolve(false);
    return new Promise((res) => {
      const t = setTimeout(() => done(false), this.job || this.swarm ? 15 * 60_000 : 60_000), done = (y: boolean) => { clearTimeout(t); this.answer = null; this.question = null; if (this.job) this.job.held = false; /* a spoken answer ends here, so the job goes on */ if (this.voice.on) this.shush(); if (this.ear) this.ear.base = this.ear.count; if (run === this.run) this.put({ k: "working", ask: null }); res(y && run === this.run); };
      this.answer = done; this.question = { text, yes, about }; this.put({ k: "confirm", heard: "", ask: { text, yes, no } }); if (this.job) this.link.handSay("Waiting for your yes"); this.aloud(text); void this.hark();
    });
  }

  // ---- lent to another agent
  /** Nobody is using Isle: it rests, or only waits for its name. An answer that is still being read is left to be read. */
  private get spare() { const v = this.view; return !this.answer && !this.job && !this.swarm && !this.voice.on && (v.k === "idle" || (v.k === "done" && !!v.by) || (v.rest && !v.heard && (v.k === "listening" || (v.k === "done" && v.muted)))); }
  async lend<T>(key: string, by: string, wanted: () => boolean, f: (l: Loan) => Promise<T>): Promise<T> {
    for (let i = 0; i < 200 && wanted() && !this.spare; i++) await pause(200);
    if (await this.link.locked().catch(() => false)) throw new Error("The computer is locked, so there is nobody to ask and nothing to see");
    if (!wanted()) throw new Stopped(); if (!this.spare) throw new Error("Isle is busy with the person right now. Try again in a while");
    const chat = this.chat, owner = key.split(":")[0]!, same = this.lent.by === owner && this.lent.run === this.run; clearTimeout(this.homeT); this.halt(); this.idle();
    const run = ++this.run; this.guest = { key, by, run }; this.asked = ""; this.here = null; this.diary.open("", by); this.put({ k: "working", job: true, by, rest: false });
    const alive = () => { if (run !== this.run) throw new Stopped(); };
    const loan: Loan = {
      confirm: async (q, yes, no, open = false) => { this.job = this.loanJob(run); const y = await this.confirm(q, yes, no, run, open ? "act" : "system"), instead = this.instead; this.instead = ""; alive(); this.job = null; if (open) this.diary.step(`Asked “${q.replace(/^.*?: /, "")}”: ${instead ? `“${instead}”` : y ? yes : no}`, true); return { yes: y, instead }; },
      look: async (o) => { const r = await this.lendLook(o, by, run); alive(); return r; },
      act: async (steps, picture, granted) => { const r = await this.lendAct(steps, picture, granted, by, run, same); alive(); return r; },
      errand: async (task) => { await this.errand(task, run); if (run !== this.run) throw new Stopped(); const v = this.view; return { text: v.say || v.acts.map((a) => a.text).join(", ") || "Done", error: !v.ok }; },
      show: async (marks) => { const d = await this.do(marks.length ? { t: "draw", a: { marks } } : { t: "draw.clear", a: {} }, this.env("", run), true, false, run); alive(); return { text: d.text, error: !d.ok }; },
      tell: (text) => { this.diary.step(`Told you: ${text}`, true); this.put({ k: "done", job: false, say: text, acts: [], ok: true }); },
    };
    try { return await f(loan); } finally {
      if (run === this.run) {
        this.diary.close("ok"); this.job = null; this.lent = { by: owner, run }; this.link.handSay(""); if (this.view.k !== "done") { if (chat) this.view = { ...IDLE, k: "done" }; else this.idle(); }
        if (chat) { this.chat = true; void this.resume().then(() => this.settle()); }
        // Its cursor stays out for a moment, because agents come back; then it goes home and the pictures are forgotten.
        this.homeT = setTimeout(() => { if (!this.job && !this.swarm) this.rest(); }, 20_000) as unknown as number;
      }
      if (this.guest?.run === run && run !== this.run) this.guest = null;
    }
  }
  takeBack(key: string) { if (this.visiting && this.guest?.key === key) this.quit(); }
  private loanJob(run: number, granted = new Set<string>()): Job { return { run, since: performance.now(), held: false, notes: [], granted, looks: new Looks(), log: [] }; }
  /** What stands in the way of looking, in words for the agent; empty when nothing does. */
  private async barred(by: string, picture: boolean, run: number): Promise<{ why: string; eyes: boolean }> {
    if (!this.stage.settings.voiceScreen) return { why: "Looking at and acting in other apps is off in Isle, under Settings, Voice", eyes: false };
    if (!(await this.access(run))) return { why: "Isle has no permission for that yet. Ask the person to turn on Accessibility for Isle", eyes: false };
    const front = (await this.link.front().catch(() => "")) ?? ""; if (VAULT.test(front)) return { why: `${front} is in front, and Isle shows no agent what is in there`, eyes: false };
    return { why: "", eyes: picture && (await this.eyes({ name: by, sees: true }, run)) };
  }
  private async lendLook(o: { app: string; picture: boolean; all: boolean; at: unknown }, by: string, run: number): Promise<Reply> {
    if (o.app) { if (VAULT.test(o.app)) return { text: "Isle shows no agent what is in there", error: true }; try { await this.link.openApp(o.app); await pause(500); } catch (e) { return { text: say(e, "Could not open that app"), error: true }; } }
    if (run !== this.run) return { text: "" }; this.put({ acts: [{ text: "Looking", state: "run" }] });
    const b = await this.barred(by, o.picture, run); if (b.why || run !== this.run) return { text: b.why, error: true }; const part = area(o.at);
    let why = ""; for (let i = 0; i < 3; i++) { try { const see = await this.eye(b.eyes, o.all, b.eyes ? part : undefined); looked(this.link, see.elements, see); this.diary.step(`Looked at ${see.app || "the screen"}`, true); const l = new Looks().take(see, "", part, [], 0); return { text: l.text, image: l.image }; } catch (e) { why = say(e, "The screen could not be read"); await pause(350); } if (run !== this.run) break; }
    return { text: why, error: true };
  }
  private async lendAct(steps: Call[], picture: boolean, granted: Set<string>, by: string, run: number, same: boolean): Promise<Reply> {
    if (!same && steps.some((c) => /^(?:click|press|fill|focus|drag|hover)$/.test(c.t))) return { text: "Look first: the numbers and places come from a look, and the last one is no longer yours", error: true };
    const b = await this.barred(by, false, run); if (b.why || run !== this.run) return { text: b.why, error: true };
    const job = (this.job = this.loanJob(run, granted)), env = this.env("", run), out: string[] = []; let failed = false;
    // Whatever they are typing right now is not to be mixed with this.
    for (let i = 0; i < 100 && run === this.run && (await this.link.untouched().catch(() => 1e6)) < 1.5; i++) { if (!i) this.put({ say: "Your hands are on it, so I wait" }); await pause(300); }
    if (run !== this.run) return { text: "" }; this.put({ say: "" }); job.since = performance.now(); this.reach();
    for (const c of steps) {
      if (!isTool(c.t)) { out.push(`${c.t}: failed, there is no such step`); failed = true; break; }
      if (!(await this.turnIsMine(run, !!TOOLS[c.t]!.acts))) { if (run !== this.run) return { text: "" }; out.push("The person used the computer just now, so nothing more of this was done"); failed = true; break; }
      if (job.notes.length) { failed = true; break; }
      const d = await this.do(c, env, true, false, run); if (run !== this.run) return { text: "" };
      out.push(`${c.t}: ${d.ok ? "ok" : "failed"}, ${d.text}${d.data ? `\n${d.outside ? outside(d.data) : d.data}` : ""}`); if (!d.ok) { failed = true; break; }
    }
    if (job.notes.length) out.push(`The person just said to you: “${job.notes.splice(0).join(" ")}”`);
    await pause(250); if (run !== this.run) return { text: "" };
    const l = await this.lendLook({ app: "", picture, all: false, at: null }, by, run); return { text: `${out.join("\n")}\n${l.text}`, ...(l.image ? { image: l.image } : {}), error: failed };
  }
  /** Something to get done, in words. The same way as for the person, except that nothing in it counts as their yes. */
  private async errand(task: string, run: number): Promise<void> {
    this.diary.open(task, this.visiting); this.put({ heard: task.replace(/\s+/g, " ").slice(0, 200) }); if (!this.apps.length) this.apps = await this.link.apps().catch(() => []); if (run !== this.run) return;
    const now = instant(task, this.known()); if (!now || !now.every((c) => LEND.has(c.t))) return this.think(task, run);
    const env = this.env("", run); let last: Done | null = null;
    for (const c of now) { last = await this.do(c, env, true, false, run); if (run !== this.run) return; if (!last.ok) break; }
    if (last?.data === "miss") { this.put({ acts: [] }); return this.think(task, run); }
    this.end({ say: last?.say ?? last?.text ?? "", ok: !!last?.ok });
  }

  // ---- helpers: several at once, each in a window of its own (swarm.ts)
  /** Nothing else is going on, or only an answer that has been read out, so there is room for a question or a result. */
  private crew = false;
  private get calm() { return !this.answer && !this.job && ((this.view.k === "working" && this.view.job) || (this.view.k === "done" && !this.voice.on)); }
  private async helpers(tasks: Task[], then: string, run: number): Promise<Done> {
    const p = await this.pick(); if (!p || run !== this.run) return { ok: false, text: "No AI model is ready" };
    const eyes = await this.eyes(p, run); if (run !== this.run) return { ok: false, text: "Stopped" };
    const s = this.stage.settings, sw = this.swarm ??= new Swarm({
      link: this.link, stage: this.stage, apps: this.apps, specs: this.stage.specs(), quick: this.mode === "fast" || !tasks.some((t) => effort(t.do) === "hard"),
      pick: (quick) => this.pick(quick ? "fast" : "normal").catch(() => null),
      look: s.voiceCursor ? { pointer: s.voicePointer, fill: "", say: s.voicePointerSay, mac: /mac/i.test(globalThis.navigator?.platform ?? "") } : null,
      ask: (h, r) => this.askFor(h, r),
      changed: () => { if (this.swarm === sw) this.put({}); },
      done: () => { if (this.swarm === sw) void this.together(sw); },
    });
    const n = sw.add(tasks, then, eyes); if (n) this.crew = true; return n ? { ok: true, text: n === 1 ? `${tasks[0]!.name} is on it` : `${n} helpers are on it` } : { ok: false, text: `All ${MAX} helpers are busy` };
  }
  /** Only one question is up at a time, and never in the middle of something else. */
  private async askFor(h: { name: string; alive: boolean }, r: { q: string; yes?: string; no?: string }): Promise<{ yes: boolean; instead: string }> {
    const before = this.askLine; let free!: () => void; this.askLine = new Promise((x) => { free = x; }); await before;
    try {
      while (h.alive) {
        if (!this.calm) { await pause(120); continue; }
        const run = this.run, yes = await this.confirm(`${h.name}: ${r.q}`, r.yes || "Yes", r.no || "No", run, "act"), instead = this.instead; this.instead = "";
        if (run === this.run && this.swarm) this.idle();
        if (yes || instead || run === this.run) return { yes, instead }; // otherwise something else came up: ask again later
      }
      return { yes: false, instead: "" };
    } finally { free(); }
  }
  /** All of them have finished: what came of it, or the last step that needed all of them. */
  private async together(sw: Swarm) {
    while (this.swarm === sw && !this.calm) await pause(150); if (this.swarm !== sw || sw.helpers.some((h) => h.alive)) return;
    const views = sw.views(), text = sw.report(); this.swarm = null; this.chat ||= this.stay; this.stay = false; sw.end(); const run = ++this.run;
    if (sw.then && views.some((v) => v.state === "done")) {
      this.tainted = true; this.asked = sw.then; this.view = { ...this.view, job: false, helpers: [], acts: [], say: "" };
      return this.think(`${sw.then}\n\nThe helpers have finished. What they found:\n${outside(text)}`, run, "", sw.then);
    }
    this.since = [...this.since, `helpers finished:\n${outside(text.slice(0, 4000))}`].slice(-6); this.tainted = true; this.turnsAt = performance.now();
    this.put({ k: "done", ask: null, job: false, say: "", acts: [], heard: "", ok: views.some((v) => v.state === "done"), helpers: views }); this.aloud(views.filter((v) => v.state !== "stopped").map((v) => `${v.name}. ${v.text}`).join("\n").slice(0, 900));
  }

  /** The model and provider for this mode, or null when there is none. */
  private async pick(mode: Mode = this.mode): Promise<Model | null> {
    const s = this.stage.settings;
    if (!this.providers.length || !this.providers.some((p) => p.id === s.voiceBrain && p.ready)) this.providers = await this.link.providers();
    const p = this.providers.find((x) => x.id === s.voiceBrain && x.ready); if (!p) return null;
    const own = mode === "fast" ? s.voiceFastModel : s.voiceNormalModel;
    return { id: p.id, name: p.name, model: own || p.models[mode === "fast" ? 0 : 1] || p.models[0] || "", sees: !!p.sees };
  }

  /** The model for dictation: the quick one, and only one the person has already said yes to. */
  private async tidier() { const s = this.stage.settings; return !s.voicePolish || !s.voiceBrain || s.voiceBrain === "none" ? null : this.pick("fast").catch(() => null); }

  /** Puts together what the model is asked. When it is about the screen, and Isle may look, it sees it straight away: that saves asking for it. */
  private async plan(said: string, other: string, p: Model, front: string | null, own: boolean): Promise<Plan> {
    const s = this.stage.settings, by = this.visiting, had = by ? [] : this.turns, wide = (this.wide = this.large(said)), mode: Mode = wide ? "normal" : this.mode, before = `${this.since.length && !by ? `Before this:\n${this.since.join("\n")}\n` : ""}${by ? "" : this.part}`, mine = s.voiceRemember && !by ? recall(front) : "";
    const ask = `<now>\n${state(this.stage, front)}\n${this.swarm ? `helpers at work: ${this.swarm.views().map((v) => `${v.name} (${v.state === "work" ? v.text || "working" : v.state})`).join(", ")}\n` : ""}${mine ? `${mine}\n` : ""}${s.voiceGuide ? "they want to be shown how, never have it done: point and explain with show and draw, one step at a time, and do not click or type yourself\n" : ""}${before}</now>\n${said}${other ? `\n(a second listener heard: ${other})` : ""}`;
    const plain = (): Plan => {
      // What the conversation has been told already need not be told again.
      const told = had.map((t) => t.text).join("\n"), more = (by ? "" : early(`${said} ${other}`, this.stage.specs())).split("\n\n").filter((x) => !x.split("\n").every((l) => told.includes(l))).join("\n\n"), full = more ? `${ask}\n\n${more}` : ask;
      return { p, mode, sys: this.system(mode), lift: new Lift(this.who(said) === "fast"), ask: full, turns: [...had, { role: "user", text: full }], looks: null, see: null };
    };
    if (!own || this.moved || !s.voiceScreen || this.swarm || !aboutScreen(said, !had.length) || about(said).length) return plain(); // a connection needs no picture of the screen
    const eyes = p.sees && !this.blind; // never a question about a permission here: they may still be speaking
    if (!(await Promise.all([this.link.allowed(false), eyes ? this.link.sight(false) : true])).every(Boolean)) return plain();
    let see: Sight; try { see = await this.eye(eyes, false); } catch { return plain(); }
    const lift = this.lift(said, p), q = lift.quick ? p : ((await this.pick("normal").catch(() => null)) ?? p), looks = new Looks(), l = looks.take(see, "", undefined, [], 0);
    const tip = this.tips(said, front), full = tip ? `${ask}\n\n${tip}` : ask;
    return { p: q, mode: "normal", sys: this.jobs(), lift, ask: full, turns: [...had, { role: "user", text: `${full}\n${l.text}`, ...(l.image ? { image: l.image } : {}) }], looks, see };
  }
  /** What this job needs to know beyond the usual. */
  private tips(said: string, front: string | null, told = "") { return tips(this.stage.settings.voiceGuide ? `${said} (show how)` : said, front ?? "", [told.includes("\nFILES\n") ? "files" : "", told.includes("\nCODING AGENTS\n") ? "agents" : "", told.includes("\nCONNECTIONS\n") ? "connections" : ""]); }
  /** The request on its way makes something long. */
  private wide = false;
  private request(id: string, p: Model, sys: string, turns: Turn[], mode: Mode, job: boolean) { return this.link.ask({ id, provider: p.id, model: p.model, system: sys, turns: p.id === "claude" ? turns : slim(turns), max_tokens: this.wide ? ROOM : TOKENS[mode], what: job ? "job" : "ask", day: isoDay(), hour: new Date().getHours() }); }

  private async think(said: string, run: number, other = "", shown = said) {
    const s = this.stage.settings, from = this.partialAt && performance.now() - this.partialAt < 8000 ? this.partialAt : performance.now(); this.talked = ""; this.phone(); this.put({ k: "thinking", heard: (shown === said && this.full) || shown }); void this.hark(); this.link.brisk(this.mode === "fast");
    if (s.voiceBrain === "none") return this.fail("That needs an AI model. Pick one in Settings, Voice");
    let p: Awaited<ReturnType<VoiceSession["pick"]>>; let front: string | null;
    try { [p, front] = await Promise.all([this.pick(this.who(said)), this.link.front().catch(() => null)]); } catch (e) { return this.fail(say(e, "Could not reach a model")); }
    if (run !== this.run) return;
    if (!p) {
      const first = !s.voiceBrain ? this.providers.find((x) => x.ready) : null;
      if (!first) return this.fail(s.voiceBrain ? `${this.providers.find((x) => x.id === s.voiceBrain)?.name ?? "Your model"} is not ready. See Settings, Voice` : "For that Isle needs an AI model. Sign in to Claude Code on this computer, or pick another one in Settings, Voice");
      // Once: nothing said to Isle goes to anyone before the person has agreed to it.
      if (!(await this.confirm(`Use ${first.name} for this? What you say, and what is on your notch, is sent to it`, "Use it", "Not now", run))) return run === this.run ? this.idle() : undefined;
      this.stage.update({ voiceBrain: first.id }); this.put({ k: "thinking" }); p = await this.pick(this.who(said)); if (!p || run !== this.run) return;
    }
    const env = this.env(said, run), visit = !!this.visiting; this.forget();
    // Asked already, with these very words? Then the answer is on its way, or here.
    let head = this.early1 && !this.early1.off && sameWords(this.early1.said, said) && nearly(said, other) ? this.early1 : null; if (!head) this.unlean();
    let plan = head ? await head.plan : null; if (run !== this.run) return; if (!plan || !head || head.off || head.events.some((e) => e.t === "error")) { this.unlean(); head = null; plan = await this.plan(said, other, p, front, shown === said); if (run !== this.run) return; }
    this.part = this.full = ""; this.moved = false; const led = !!head; p = plan.p; let { mode, sys, lift, turns, ask } = plan;
    if (plan.looks) { this.job = { run, since: performance.now(), held: false, notes: [], granted: new Set(), looks: plan.looks, log: [] }; looked(this.link, plan.see!.elements, plan.see); this.tainted = true; env.job = this.solo(run, this.mode === "fast"); }
    const asks = !!plan.looks && ASKS.test(said) && !DOES.test(said); // "where is the send button" must never press it
    let first = 0; const began = () => { if (first) return; first = performance.now() - from; clock({ ms: Math.round(first), ahead: led, screen: !!plan!.looks, at: Date.now() }); };
    let warmed = false, overheard = false, edited = false, last: Done | null = null, words = "", asked = false, idle = 0, was = "", acted = 0, fails = 0, bad = 0;
    for (let step = 0; this.job || step < STEPS[mode]; step++) {
      let sealed = false; const results: string[] = [], cmds: string[] = []; let more = false, see = false, whole = false, picture = false, part: Part, refused = false, eyed = false; const p2 = p; let chain: Promise<void> = Promise.resolve(); words = "";
      const line = (l: Line) => {
        began();
        if (l.k === "say") { if (OVERHEARD.test(l.text)) { overheard = true; return; } words += (words ? "\n" : "") + l.text; if (!this.job?.held) this.put({ say: words }); return; }
        if (l.k === "bad") { results.push(`${l.name}: could not be read, write it on one line`); more = true; return; }
        if (this.job && words) { words = ""; if (!this.job.held) this.put({ say: "" }); } // "I will fill that in now": what counts is what it says afterwards
        // Something is being opened, so a job is likely: the model that will do it starts now, while the page loads.
        if (!this.job && !warmed && lift.quick && /^(?:url|app|window|look)$/.test(l.call.t)) { warmed = true; const w = p2; if (w.sees) this.link.warm(w.id, w.model, this.jobs()); }
        chain = chain.then(async () => {
          if (run !== this.run || refused) return; const c = l.call, tool = TOOLS[c.t]!;
          if (this.job?.notes.length) { results.push("the person said something just now, so nothing more of this was done: go by what they said"); refused = see = more = true; return; }
          if (c.t === "done") { // it says so itself, and what to look for: when that is there now, nobody has to look again
            const t = String(c.a.say ?? "").trim().slice(0, 600), expect = String(c.a.expect ?? "").trim(); if (!this.job) { line({ k: "say", text: t || "Done" }); return; } cmds.push("done"); refused = true;
            if (acted && t && expect && !LONG_JOB.test(said) && !results.some((x) => /^[\w.]+: failed/.test(x)) && (await this.there(expect, run))) { sealed = true; words = t; return; }
            see = more = true; results.push(expect ? `“${expect.slice(0, 80)}” is not to be seen yet, so look: is it done? If it is, say so in one short sentence` : "look whether it is really done"); return;
          }
          if (c.t === "look") { see = more = refused = true; whole = c.a.all === true; part = area(c.a.at); picture = c.a.picture === true; cmds.push(part ? `look ${part.join()}` : "look"); return; } // what follows it was written without having seen anything
          if (this.job && !(await this.turnIsMine(run, !!tool.acts))) { if (run === this.run) { results.push("the person used the computer just now, so nothing more of this was done: look at how it is"); refused = see = more = true; } return; }
          if (asks && TOUCHES.has(c.t)) { cmds.push(c.t); results.push(`${c.t}: failed, not done: they only asked a question. Answer it, and draw if pointing helps`); refused = more = see = true; return; }
          if (tool.edits && !edited) { edited = true; snapshot(this.stage); }
          if (this.job && (c.t === "show" || (tool.acts && !this.stage.settings.voiceGuide))) this.reach();
          if (byEye(c)) eyed = true; const d = await this.do(c, env, this.tainted || visit, false, run); if (d.ok) { last = d.show || !last ? d : { ...d, show: last.show }; }
          if (d.outside) this.tainted = true;
          const w = `${c.t}${tool.acts || tool.deep ? ` ${JSON.stringify(c.a).slice(0, 160)}` : ""}`; cmds.push(w); if (this.job && (!tool.deep || c.t === "remember" || (tool.acts && c.a.n !== undefined))) this.job.log.push(`${d.text}${d.ok ? "" : " (failed)"}`); else if (this.job && tool.acts) this.job.log.push(w);
          results.push(`${c.t}: ${d.ok ? "ok" : "failed"}, ${d.text}${d.data ? `\n${d.outside ? outside(d.data) : d.data}` : ""}`); if (d.data || !d.ok) more = true;
          if (tool.acts) { acted++; if (this.job || tool.deep) see = more = true; if (!d.ok) refused = true; } // what was planned after a step that failed no longer fits
          if (d.text === "You said no" || d.text.startsWith("not done:")) refused = true;
        });
      };
      if (this.job) { await this.free(run); if (run !== this.run) return; }
      let raw: string;
      const early = head; head = null; try { raw = await this.stream(p2, sys, turns, line, run, mode, () => { if (this.view.say) began(); return !cmds.length && (!this.job || !acted); }, early?.id); fails = 0; } catch (e) {
        await chain; if (run !== this.run) return; const why = say(e, "The model did not answer");
        // One bad connection must not end a game that has been going on for an hour.
        if (this.job && !LASTING.test(why) && ++fails <= 6) { this.put({ say: `${why.replace(/\. Try again$/, "")}. Trying again` }); await new Promise((r) => setTimeout(r, Math.min(20_000, 800 * 2 ** fails))); if (run !== this.run) return; this.job?.looks.reset(); turns = shorten(ask, turns, this.job?.log ?? []); see = more = true; if (!(await this.lookInto(turns, results, p, whole, undefined, run, idle))) return; continue; }
        this.finish(); return this.fail(why);
      }
      await chain; if (run !== this.run) return;
      if (sealed) { this.job?.log.push(words); break; }
      turns.push({ role: "assistant", text: raw || "(nothing)" });
      const said_no = (last as Done | null)?.text === "You said no" || results.some((x) => x.endsWith("You said no"));
      if (said_no && !this.job) break;
      if (!more && !this.job?.notes.length) {
        // It says it has finished. After real work it looks once more before that is believed.
        if (!this.job || asked || acted < 3 || (lift.quick && !LONG_JOB.test(said))) break; asked = true; see = true;
        results.push(`Before you stop: is everything that was asked for really done, "${said.slice(0, 300)}"? A game counts as done only when it is over. If it is, or if only the person can go on, say so in one short sentence. If not, carry on with commands`);
      } else if (cmds.some((x) => !x.startsWith("look"))) asked = false;
      if (see && !this.job && this.swarm) { // the front app changes under it while helpers work, so this becomes one of them
        const d = await this.helpers([{ name: said.replace(/[^\p{L}\p{N} ]/gu, "").split(" ").slice(0, 2).join(" ").slice(0, 18) || "Extra", do: said, start: "" }], "", run); if (run !== this.run) return; words = d.ok ? "One more helper is on it" : d.text; break;
      }
      if (see && !this.job) { // the first look: from here on it is a job, with the thinking model and no limit on steps
        this.job = { run, since: performance.now(), held: false, notes: [], granted: new Set(), looks: new Looks(), log: [] }; this.put({ job: true });
        // Fast mode keeps the quick model, as long as that one can see: it only needs to be told how a job goes.
        sys = this.jobs(); mode = "normal"; lift = this.lift(said, p); if (!lift.quick) p = (await this.pick("normal").catch(() => null)) ?? p; if (run !== this.run) return; const tip = this.tips(said, front, ask); if (tip) { results.push(tip); ask = `${ask}\n\n${tip}`; } env.job = this.solo(run, this.mode === "fast");
      }
      if (this.job && (picture || eyed)) this.job.looks.want = true; const again = cmds.join("\n");
      // Stuck: the same thing twice, nothing moving, or one failure after another. The stronger model has it for a while.
      bad = results.some((x) => /^[\w.]+: failed/.test(x)) ? bad + 1 : 0;
      const cut = !!this.job && tooLong(turns), other = !!this.job && lift.step(idle >= 2 || bad >= 2 || (!!again && again === was && !/^(?:look|watch|scroll|keys|wait)/.test(again)));
      if (other) { bad = 0; p = (await this.pick(lift.quick ? "fast" : "normal").catch(() => null)) ?? p; if (run !== this.run) return; }
      if (cut || other) this.job!.looks.reset(); // the older looks go now, so the next one has to be complete
      const same = cmds.join("\n"); if (same && same === was && !cmds.every((x) => x.startsWith("look") || x.startsWith("watch"))) results.push("These are the same commands as last time. If that did not work before, do something else"); was = same;
      if (see) { const r = await this.lookInto(turns, results, p, whole, part, run, idle); if (!r) return; idle = r.changed || cmds.some((x) => x.startsWith("watch")) ? 0 : idle + 1; }
      else turns.push({ role: "user", text: `<results>\n${results.join("\n").slice(0, 18_000)}\n</results>` });
      if (idle >= 9 && this.job) { // nothing has moved for a long time: ask instead of going round in circles or giving up
        if (!(await this.confirm(`I am stuck${words ? `: ${words.slice(0, 90)}` : ""}. Keep trying?`, "Keep trying", "Stop", run, "stuck"))) { if (run !== this.run) return; break; } idle = 0;
      }
      if (this.job && !this.job.held) this.put({ k: "thinking", say: "" }); else if (!this.job) this.put({ k: "thinking", say: "" });
      if (this.job && (cut || other)) turns = shorten(ask, turns, this.job.log);
      // It will soon be cut back, and then another process has the word: that one starts now, so nobody waits for it.
      else if (this.job && p.id === "claude" && turns.filter((t) => t.text.includes("<look>")).length === 3) this.link.warm(p.id, p.model, sys);
    }
    const log = this.job?.log; this.finish();
    // Of a job only what was asked, done and said stays: its looks would be read again with every later question.
    if (log) { turns = [...this.turns, { role: "user", text: log.length ? `${said}\n(a job in other apps; your steps: ${log.slice(-12).join("; ").slice(0, 1500)})` : `${said}\n(about what was on their screen then)` }, { role: "assistant", text: words || "(done)" }]; void this.pick("fast").then((f) => { if (f && !this.swarm) this.link.warm(f.id, f.model, this.system()); }).catch(() => {}); }
    if (visit) { this.showChange(last); return this.end({ say: words, ok: !!words || !this.view.acts.some((a) => a.state === "bad") }); } // what an agent wanted is no part of the person's conversation
    this.since = []; this.turnsAt = performance.now(); this.turns = turns;
    // Oldest first, whole questions at a time, so it never grows past what is useful to send again.
    while (this.turns.length > 10 || this.turns.reduce((n, t) => n + t.text.length, 0) > 9_000) { const next = this.turns.findIndex((t, i) => i > 0 && t.role === "user" && !t.text.startsWith("<results>")); this.turns = next > 0 ? this.turns.slice(next) : []; if (!this.turns.length) break; }
    this.showChange(last);
    if (overheard && !words && !this.view.acts.length) { this.diary.drop(); return this.hush(); }
    const allBad = this.view.acts.length > 0 && this.view.acts.every((a) => a.state === "bad"), made = this.here?.calls.some((c) => /^(?:file\.(?:pdf|sheet|write)|tasks\.add)$/.test(c.t));
    this.brewing = !made && (this.brewing || big(said)) && asking(words); this.theirs = asking(words); // a question of its own: whoever is asked may take a while
    this.end({ say: words || (!this.view.acts.length ? "I did not catch that" : ""), ok: !allBad });
  }

  // ---- a job: look, act, look again
  private finish() { if (this.job) { this.job = null; this.rest(); this.view = { ...this.view, job: false, tell: false }; } }
  /** Its hands come out: from now on it can be seen that it is working in an app. For a question about the screen they never do. */
  private reach() {
    if (!this.job || this.job.shown) return; this.job.shown = true; if (!this.view.job) this.put({ job: true }); this.point();
  }
  /** One rule for Isle's pointer: it is out whenever Isle does something outside the notch, with a model or without. */
  private pointing = false; private homeAt = 0;
  private point(): boolean {
    const s = this.stage.settings; if (!s.voiceCursor || this.swarm) return false; clearTimeout(this.homeAt); if (this.pointing) return true; this.pointing = true;
    this.link.hand({ pointer: s.voicePointer, fill: pointerFill(s.voicePointerColour, s.accent), say: s.voicePointerSay, mac: /mac/i.test(globalThis.navigator?.platform ?? ""), text: "" }); return true;
  }
  /** It goes home when nothing more has come for a moment. A job keeps it until it is over. */
  private home() { clearTimeout(this.homeAt); this.homeAt = setTimeout(() => { if (this.pointing && !this.job && !this.swarm) this.rest(); }, 1900) as unknown as number; }
  private rest() { clearTimeout(this.homeAt); this.pointing = false; this.link.rest(); }
  /** Is what the model said would be there really there? Apps need a moment, so it is looked for a few times. */
  private async there(expect: string, run: number): Promise<boolean> {
    const before = this.job?.looks.lines ?? []; for (let i = 0; i < 7; i++) { const now = await this.link.read().catch(() => null); if (run !== this.run) return false; if (now && shows(before, now, expect)) return true; await pause(220); } return false;
  }
  /** Waits while the person is speaking. */
  private async free(run: number) { while (run === this.run && this.job?.held) await new Promise((r) => setTimeout(r, 80)); }
  /** The computer is the person's first. When they touch it, Isle takes its hands off until they have stopped, and then looks again. */
  private async turnIsMine(run: number, acts: boolean): Promise<boolean> {
    await this.free(run); if (run !== this.run) return false; if (!acts || !this.job) return true;
    const job = this.job, touched = async () => { const s = await this.link.untouched().catch(() => 1e6); return s < 1.1 && s * 1000 < performance.now() - job.since - 500; }; if (!(await touched())) return true;
    this.put({ say: "Your hands are on it, so I wait" }); this.link.handSay("All yours. I wait"); let still = 0;
    while (run === this.run && still < 1.6) { await new Promise((r) => setTimeout(r, 300)); still = await this.link.untouched().catch(() => 1e6); await this.free(run); }
    if (run === this.run) { this.put({ say: "" }); this.link.handSay(""); } return false;
  }
  /** May the model be shown pictures? Asked once, with the name of who gets them. */
  private async eyes(p: { name: string; sees: boolean }, run: number): Promise<boolean> {
    if (!p.sees || this.blind) return false; if (await this.link.sight(false).catch(() => false)) return true;
    if (!(await this.confirm(`To see what is on your screen while it works, Isle needs Screen Recording. The pictures go to ${p.name} and nowhere else`, "Allow", "Not now", run))) { this.blind = true; return false; }
    const got = await this.grant("see", run); if (!got) this.blind = true; return got;
  }
  /** One look, added to the conversation together with what the last commands did. */
  private async lookInto(turns: Turn[], results: string[], p: { name: string; sees: boolean }, whole: boolean, part: Part, run: number, idle: number): Promise<{ changed: boolean } | null> {
    this.link.escape(true); // the key is lent for a while only, so a long job asks for it again
    if (!this.stage.settings.voiceScreen) { this.finish(); this.fail("Looking at and acting in other apps is off in Settings, Voice"); return null; }
    if (!(await this.access(run))) { if (run === this.run) { this.finish(); this.fail(NEEDS); } return null; }
    const eyes = await this.eyes(p, run); if (run !== this.run) return null; if (this.job && !this.job.held) this.put({ k: "working" });
    // Everything it needs is there: now its cursor comes out.
    this.reach();
    let see: Awaited<ReturnType<AssistLink["see"]>> | null = null, why = ""; for (let i = 0; i < 3 && !see; i++) { try { see = await this.eye(eyes, whole, eyes && i === 0 ? part : undefined); } catch (e) { why = say(e, "The screen could not be read"); await new Promise((r) => setTimeout(r, 400)); } if (run !== this.run) return null; }
    const notes = this.job?.notes.splice(0) ?? []; this.tainted = true; looked(this.link, see?.elements ?? [], see);
    const l = (this.job?.looks ?? new Looks()).take(see, why, part, results, idle);
    turns.push({ role: "user", ...(l.image ? { image: l.image } : {}), text: [l.text, ...notes.map((n) => `The person just said: ${n}\n(It changes or adds to what you are doing. If it was plainly not meant for you, take no notice.)`)].join("\n") });
    return { changed: !!see?.changed };
  }

  /** Something long is being written, which takes a while: what it is, and how far it is. */
  private drafting(o: { t: string; text: string } | null, run: number) {
    if (run !== this.run || this.view.k === "confirm" || !o || !/^(?:file\.(?:pdf|write|sheet)|tasks\.add)$/.test(o.t) || o.text.length < 60) return;
    const name = o.text.slice(0, 300).match(/"(?:name|about)"\s*:\s*"([^"]{1,60})"/)?.[1], pages = o.t === "file.pdf" ? Math.floor(o.text.length / 3200) + 1 : 0, text = o.t === "tasks.add" ? "Writing your to-do list" : `Writing ${name ?? "it"}${pages > 1 ? `, page ${pages}` : ""}`, had = this.view.acts.find((x) => x.draft);
    if (had?.text !== text) this.put({ k: "working", acts: [...this.view.acts.filter((x) => !x.draft), { text, state: "run" as const, draft: true }].slice(-5) });
  }
  private stream(p: Model, sys: string, turns: Turn[], line: (l: Line) => void, run: number, mode: Mode, talk: () => boolean = () => false, early = ""): Promise<string> {
    return new Promise((res, rej) => {
      const id = early || `v${run}-${Math.random().toString(36).slice(2, 8)}`, rd = new LineReader(isTool); let raw = "", said = "";
      const stuck = () => setTimeout(() => { this.link.cancel(id); finish(); rej(new Error("The model took too long")); }, 60_000); let t = stuck();
      const finish = () => { clearTimeout(t); if (this.brainId === id) { this.brainId = ""; this.brain = null; } };
      this.brainId = id;
      this.brain = (e) => {
        if (e.t === "delta") {
          clearTimeout(t); t = stuck(); raw += e.text;
          for (const l of rd.push(e.text)) { if (l.k === "say") said += (said ? "\n" : "") + l.text; else if (this.job) said = ""; line(l); }
          this.drafting(rd.open(), run); const tail = rd.tail(); if (tail && !/^\s*\(/.test(tail) && run === this.run && this.view.k !== "confirm" && !this.job?.held) this.put({ say: (said ? `${said}\n` : "") + tail });
          if (run === this.run && this.view.k !== "confirm" && !this.job?.held && talk()) this.follow(!tail || /^\s*\(/.test(tail) ? (said && !/^\s*\(/.test(said) ? `${said}\n` : "") : `${said ? `${said}\n` : ""}${tail}`);
        } else if (e.t === "done") { finish(); rd.end().forEach(line); res(raw); } else { finish(); rej(new Error(e.text)); }
      };
      if (early) { const had = this.early1?.events ?? []; this.early1 = null; had.forEach((e) => this.brain?.(e)); return; } // it has been at it for a while: catch up, then go on as usual
      this.request(id, p, sys, turns, mode, !!this.job).catch((e) => { finish(); rej(e); });
    });
  }

  // ---- dictation: the words go where the cursor is, while they are being said (live.ts)
  /** Words that follow a recent dictation start with a space, as if typed in one go. */
  private hand() { return new Typist({ write: (t) => write(this.link, t), erase: (t) => this.link.erase(t) }, this.gap()); }
  private gap() { const t = this.typed; return t && performance.now() - t.at < 20_000 && !/\s$/.test(t.text) ? " " : ""; }
  private typeAlong(firm: string, more = false) {
    const s = this.stage.settings, v = this.view; if (!this.typing || v.k !== "listening" || this.swarm) return;
    // An engine without punctuation leaves that to the model, which needs all of it. And while the key is held, only a Mac keeps it apart from what is typed.
    if (!this.support?.sharp && (s.voicePolish || !v.handsFree)) return;
    if (s.voicePolish && messy(firm)) return; // they changed their mind: what is there stays until the end, then it is put right
    (this.typist ??= this.hand()).along(ready(firm, !this.plainApp, this.pen(), more));
  }
  /** The typing hand is taken away. What it has written stays, and can still be taken back. */
  private unhand() { const t = this.typist; if (!t) return; this.typist = null; t.stop(); if (t.text) this.typed = { len: [...t.text].length, at: performance.now(), text: t.text }; }
  private async dictate(text: string, other = "") {
    const run = this.run, hand = (this.typist ??= this.hand()); const front = (await this.link.front().catch(() => "")) ?? "", caps = !TERMINAL.test(front); text = named(text, other, this.names()); const d = dictation(tidy(text, caps)); let out = d.scratch ? "" : this.pen()(d.text, caps); this.asked = "";
    if (!(await this.access(run))) { if (run !== this.run) return; this.typist = null; if (!out) return this.fail(NEEDS); bridge.copy(out); return this.fail("Copied instead, so you can paste it. Isle needs Accessibility to type for you"); }
    try {
      if (d.scratch) {
        this.unhand(); if (!this.typed || performance.now() - this.typed.at > 120_000) return this.fail("Nothing to take back");
        await this.link.keys("backspace", this.typed.len); this.typed = null; return this.end({ acts: [{ text: "Taken back", state: "ok" }], heard: "" });
      }
      const near = this.typed && performance.now() - this.typed.at < 60_000 ? this.typed : null, names = this.stage.settings.voiceVocab.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
      // Good words with good marks need no model, so they are there at once. It helps where only sense tells what was meant.
      const help = !this.support?.sharp || messy(out) || names.some((n) => other.toLowerCase().includes(n) && !out.toLowerCase().includes(n));
      if (out && help && this.stage.settings.voicePolish && !plainEnough(out)) { this.put({ k: "thinking", heard: out }); out = await this.tidied(out, text, other, near?.text ?? "", run); if (run !== this.run) return; }
      if (out && caps && this.stage.settings.voiceWrite !== "exact") {
        // It goes on where the last one stopped in the middle of a sentence. And a short line in a chat ends without a full stop.
        if (near && /[\p{L}\p{N},]\s*$/u.test(near.text) && /[.!?]/.test(out) && !/^(?:I\b|\p{Lu}\S*\p{Lu})/u.test(out) && !this.names().some((n) => out.toLowerCase().startsWith(n.toLowerCase()))) out = out[0]!.toLowerCase() + out.slice(1);
        if (CHAT.test(front) && /^[^.!?\n]{1,80}\.$/.test(out)) out = out.slice(0, -1);
      }
      if (out) { const free = await this.swarm?.floor.take(); try { await hand.finish(out); } finally { free?.(); } }
      if (run !== this.run) return; this.unhand(); for (const k of d.keys) await this.link.keys(k, 1);
      if (run === this.run) this.end({ heard: out, acts: [{ text: "Typed", state: "ok" }] });
    } catch (e) {
      this.unhand(); if (run !== this.run) return; const why = say(e, "Could not type"); if (/password/i.test(why)) return this.fail(why);
      bridge.copy(out); this.fail(`${why.replace(/\.$/, "")}. Your words are copied, so you can paste them`); // never lost
    }
  }
  /** The chosen model's version of what was dictated. The version from the rules when there is no model, it takes too long, or it wrote something else. */
  private async tidied(rules: string, heard: string, other: string, before: string, run: number): Promise<string> {
    const p = await this.tidier(); if (!p || run !== this.run) return rules;
    const f = await this.link.focus().catch(() => null); if (f?.secure) return rules;
    const names = this.stage.settings.voiceVocab.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 40);
    const id = `d${run}-${Math.random().toString(36).slice(2, 8)}`; let raw = "";
    const got = await new Promise<boolean>((res) => {
      const done = (ok: boolean) => { clearTimeout(t); if (this.brainId === id) { this.brainId = ""; this.brain = null; } res(ok); }, t = setTimeout(() => { this.link.cancel(id); done(false); }, 4500 + heard.length * 6);
      this.brainId = id; this.brain = (e) => { if (e.t === "delta") raw += e.text; else done(e.t === "done"); };
      this.link.ask({ id, provider: p.id, model: p.model, system: POLISH, turns: [{ role: "user", text: question(heard, other, { app: f?.app ?? "", title: f?.title ?? "", field: f?.name ?? "", before, names }) }], max_tokens: 2000, what: "dictate", day: isoDay(), hour: new Date().getHours() }).catch(() => done(false));
    });
    const out = got ? same([rules, heard, other].filter(Boolean), raw, before) : null; if (!out) return rules;
    const d = dictation(out); return d.keys.length || d.scratch ? rules : out; // the keys were already taken off by the rules
  }
}

const plainly = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** How far a text goes in whole sentences, or 0. Not after "Dr." or "3.", and not for a word or two. */
const sentence = (t: string): number => { let end = 0; for (const m of t.matchAll(/[.!?…]+["”’)]*(?=\s)|\n/g)) { const to = m.index + m[0].length; if (to >= 14 && !/(?:\b(?:dr|mr|mrs|ms|st|vs|no|e\.g|i\.e|etc)|\b\d{1,2}|\b[A-Z])\.$/i.test(t.slice(0, to))) end = to; } return end; };
/** How long people waited for the first sign of an answer, counted from their last word. Only on this computer. */
export interface Wait { ms: number; ahead: boolean; screen: boolean; at: number }
export const waits = (): Wait[] => load<Wait[]>("voice.waits", []);
const clock = (w: Wait) => save("voice.waits", [...waits(), w].slice(-40));
/** Where an unfinished request waits while Isle starts again. */
const LEFT = "voice.left";
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** The same words, for the ear: no quotation marks, addresses or lists. */
const spoken = (t: string) => t.replace(/https?:\/\/(?:www\.)?([^\s/]+)\S*/g, "$1").replace(/[“”"*_`#]/g, "").replace(/\s*\n+\s*/g, ". ").replace(/([.?!])\. /g, "$1 ").trim();
/** How long a conversation with the microphone off can still be picked up. */
/** How long something private that was filled in is looked for on the screen. */
const VEIL_MS = 30 * 60_000;
const FOLD_MS = 10 * 60_000, DEAF_FOR = 10 * 60_000;
const long = (ms: number) => { const m = Math.max(1, Math.round(ms / 60_000)); return m === 1 ? "one minute" : m % 60 ? `${m} minutes` : m === 60 ? "one hour" : `${m / 60} hours`; };
const MUTING = /^(?:(?:ok(?:ay)?|please|isle|now),? )*(?:mute (?:yourself|me|isle|(?:the |your |my )?mic(?:rophone)?)|(?:turn|switch) (?:off |your )?(?:yourself|(?:the |your |my )?(?:mic(?:rophone)?|ears))(?: off)?|(?:stop listening|do(?:n'?t| not) listen)(?= (?:to (?:me|us)|for)\b)(?: to (?:me|us))?|mute(?= for\b))(?: for (.+?)| (?:now|please))*[\s.!]*$/i;
/** "Mute yourself for ten minutes": how long, 0 for until they turn it on, or null when it is about something else. */
export function muting(t: string): number | null {
  const m = t.trim().match(MUTING); if (!m || (/\bon\b/i.test(t) && !/\boff\b/i.test(t))) return null; if (!m[1]) return 0;
  const s = parseDuration(m[1]) ?? (/while|moment|bit/i.test(m[1]) ? 600 : 0); return Math.min(12 * 3600, s) * 1000;
}
const TALK = () => (/mac/i.test(globalThis.navigator?.platform ?? "") ? "Hold ⌃⌥V to talk" : /linux/i.test(globalThis.navigator?.platform ?? "") ? "Isle's menu in the tray opens it" : "Hold Ctrl+Alt+V to talk");
const NEEDS = "Isle needs Accessibility for that. Ask again to turn it on";
/** Its name, as the system tends to write it. A bare "I'll" starts too many sentences to count. */
/** Its name and nothing else. */
const ONLY = /^(?:(?:hey|ok|okay|hi)[\s,]+)(?:isle|aisle|iles?|eyel)[\s.,!?]*$/i;
const NAMED = /^(?:(?:hey|ok|okay)[\s,]+)?(?:isle|aisle|iles?|eyel)\b|^(?:hey|ok|okay)[\s,]+(?:i'll|ill)\b/i;
/** What the "May act in other apps" switch covers. */
/** What can be seen to happen outside the notch. */
const OUT = new Set(["app", "url", "search", "play", "window", "file.open", "email", "post", "event", "tap", "type", "keys", "scroll", "press", "focus", "fill", "click", "drag", "hover", "menu"]);
/** Of the computer itself: not what makes the screen dark, and never in a screenshot. */
const SEEN = /^(?:settings|private|win\.(?:left|right|top|bottom|max|center|full))$/;
const ELSEWHERE = new Set(["secret", "type", "keys", "scroll", "press", "focus", "fill", "click", "drag", "hover", "window", "swarm", "menu", "show", "tap", "draw"]);
/** A question, and one that also wants something done. */
const ASKS = /^(?:(?:and|so|ok|okay|hey|please|wait)[\s,]+)*(?:where|what|why|which|who|whose)\b/i, DOES = /\b(?:and|then|if so)\b.*\b(?:open|click|press|send|write|reply|fill|change|do|pick|choose|select|close|delete|add|type|answer|fix|save|go)\b/i;
/** What another agent may have done. Nothing of the notch, the person's files, notes or clipboard, and no agents of its own. */
const LEND = new Set(["app", "url", "search", "look", "press", "fill", "focus", "menu", "click", "drag", "hover", "scroll", "type", "keys", "watch", "wait", "remember", "window", "show", "draw", "draw.clear", "tap", "play", "done"]);
/** A page of the person's own machine, which is what somebody who builds one wants to see. */
const LOCAL = /^(?:https?:\/\/)?(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?(?:[/?#]\S*)?$/i;
/** Where passwords are kept. */
const VAULT = /^(?:1password|passwords$|keychain access|bitwarden|dashlane|lastpass|keepass|proton pass|nordpass|enpass)/i;
/** What "Only show me how" leaves to the person. */
const TOUCHES = new Set(["secret", "type", "keys", "press", "focus", "fill", "click", "drag", "tap", "menu", "swarm", "chess", "slide", "email", "post", "event", "claude.start", "file.move", "file.trash"]);
