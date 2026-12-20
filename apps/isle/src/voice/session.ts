// One voice interaction, start to finish: key -> listen -> transcribe -> route -> do. The island only draws `Phase`.
import { bridge, type VoiceKey } from "../platform/bridge";
import type { Settings } from "../shell/settings";
import { assist } from "./assist";
import { runIntent, type Stage } from "./actions";
import { Recorder } from "./recorder";
import { route } from "./router";
import { releaseOutcome } from "./hold";
import { hasSpeech, toBase64, encodeWav } from "./wav";

export type Phase =
  | { k: "idle" }
  | { k: "listening"; handsFree: boolean }
  | { k: "thinking"; text: string }
  /** `say`: an answer to read. `ok: false`: it did not work or was not understood. */
  | { k: "done"; text: string; say: boolean; ok: boolean };

const SHOW_MS = 2600, SAY_MS = 7000;

export class VoiceSession {
  phase: Phase = { k: "idle" };
  private rec = new Recorder();
  private downAt = 0;
  private stopOnUp = false;
  private timer = 0;
  private busy = false;
  /** What the last dictation typed, so "scratch that" can take it back. */
  private typed: { len: number; at: number } | null = null;
  private subs = new Set<(p: Phase) => void>();
  private lvl = new Set<(l: number) => void>();

  constructor(private stage: Stage, private settings: () => Settings) {
    this.rec.onLevel = (l) => this.lvl.forEach((f) => f(l));
    this.rec.onLimit = () => { if (this.phase.k === "listening") void this.commit(); };
    bridge.voice.onKey((k) => this.key(k));
  }
  onPhase(f: (p: Phase) => void) { this.subs.add(f); }
  onLevel(f: (l: number) => void) { this.lvl.add(f); }
  private set(p: Phase) {
    this.phase = p; this.subs.forEach((f) => f(p));
    clearTimeout(this.timer);
    if (p.k === "done") this.timer = setTimeout(() => this.set({ k: "idle" }), p.say ? SAY_MS : SHOW_MS) as unknown as number;
  }
  private fail(text: string) { this.set({ k: "done", text, say: false, ok: false }); }

  key(k: VoiceKey) {
    if (k === "down") {
      this.downAt = performance.now();
      if (this.phase.k === "listening" && this.phase.handsFree) this.stopOnUp = true; // a tap that ends hands-free listening
      else if (this.phase.k === "idle" || this.phase.k === "done") void this.begin(false);
    } else if (k === "up") {
      if (this.stopOnUp) { this.stopOnUp = false; void this.commit(); return; }
      if (this.phase.k !== "listening") return;
      if (releaseOutcome(performance.now() - this.downAt) === "commit") void this.commit();
      else this.set({ k: "listening", handsFree: true });
    } else { // tap: the tray menu, which has no key-up
      if (this.phase.k === "listening") void this.commit();
      else if (this.phase.k === "idle" || this.phase.k === "done") void this.begin(true);
    }
  }

  /** Cancel whatever is going on (Escape). */
  cancel() { if (this.phase.k === "listening") this.rec.cancel(); this.stopOnUp = false; this.set({ k: "idle" }); }

  private async begin(handsFree: boolean) {
    if (this.busy) return;
    const s = this.settings();
    if (!s.voice) return this.fail("Turn on Voice in Settings");
    if (!(await bridge.voice.hasKey())) return this.fail("Add your OpenAI key in Settings");
    this.busy = true;
    try { await this.rec.start(); this.set({ k: "listening", handsFree }); }
    catch { this.fail("Allow the microphone for Isle"); }
    finally { this.busy = false; }
    // The key may have come up while the microphone was starting.
    if (!handsFree && this.phase.k === "listening" && this.stopOnUp) { this.stopOnUp = false; void this.commit(); }
  }

  private async commit() {
    if (this.phase.k !== "listening") return;
    const take = await this.rec.stop();
    if (!hasSpeech(take.samples)) return this.fail("Didn't hear anything");
    this.set({ k: "thinking", text: "" });
    const s = this.settings();
    try {
      const text = await bridge.voice.transcribe(toBase64(encodeWav(take.samples)), { model: s.voiceModel, language: "", prompt: s.voiceVocab.trim() });
      await this.handle(text);
    } catch (e) { this.fail(String(e instanceof Error ? e.message : e).slice(0, 90)); }
  }

  /** The words are known: decide and act. Also the entry point for tests and the browser demo. */
  async handle(text: string) {
    const s = this.settings();
    const r = route(text, s.voiceMode);
    try {
      switch (r.kind) {
        case "empty": return this.set({ k: "idle" });
        case "unknown": return this.fail(`Heard “${r.text.slice(0, 60)}”`);
        case "command": { const o = await runIntent(r.intent, this.stage); return this.set({ k: "done", text: o.text, say: !!o.say, ok: true }); }
        case "ask": {
          if (!s.voiceAssist) return this.fail("Turn on the assistant in Settings to ask questions");
          this.set({ k: "thinking", text: r.query });
          const a = await assist(r.query, s.voiceAssistModel);
          if (a.kind === "do") { const o = await runIntent(a.intent, this.stage); return this.set({ k: "done", text: o.text, say: !!o.say, ok: true }); }
          return this.set({ k: "done", text: a.text, say: true, ok: true });
        }
        case "text": return await this.type(r.text, r.keys, r.scratch);
      }
    } catch (e) { this.fail(String(e instanceof Error ? e.message : e).slice(0, 90)); }
  }

  private async type(text: string, keys: ("enter" | "tab" | "escape")[], scratch: boolean) {
    if (scratch) {
      if (!this.typed || performance.now() - this.typed.at > 120_000) return this.fail("Nothing to take back");
      const r = await bridge.voice.press("backspace", this.typed.len);
      this.typed = null;
      return r.ok ? this.set({ k: "done", text: "Taken back", say: false, ok: true }) : this.fail(r.why ?? "Could not type");
    }
    if (text) {
      // Words that follow a recent dictation start with a space, as if typed in one go.
      const lead = this.typed && performance.now() - this.typed.at < 20_000 ? " " : "";
      const r = await bridge.voice.insert(lead + text);
      if (!r.ok) return this.fail(r.why ?? "Could not type");
      this.typed = { len: [...(lead + text)].length, at: performance.now() };
    }
    for (const k of keys) { const r = await bridge.voice.press(k, 1); if (!r.ok) return this.fail(r.why ?? "Could not press a key"); }
    this.set({ k: "done", text: text ? `Typed “${text.slice(0, 40)}${text.length > 40 ? "…" : ""}”` : "Done", say: false, ok: true });
  }
}
