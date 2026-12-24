// The natural voice, page side: it asks for the sound (src-tauri/src/natural.rs) and plays it as it comes. The same on
// every system, because every page can play sound.

export interface NaturalState { ready: boolean; have: string[]; bytes: number }
export interface Natural {
  state(): Promise<NaturalState>;
  /** Downloads what is missing for a voice; `on` hears how far it is, 0 to 1. */
  get(voice: string, on: (part: number) => void): Promise<void>;
  /** Ends a download. */
  stop(): void;
  remove(): Promise<void>;
}
/** The voices to choose from, the first is the one that comes along. Five on purpose. src-tauri/src/natural.rs also knows
 *  alba, fantine, eponine, azelma and caro_davy, so one more is one more entry here. */
export const NATURAL: [string, string][] = [["anna", "Anna"], ["eve", "Eve"], ["mary", "Mary"], ["jane", "Jane"], ["vera", "Vera"]];
/** What a natural voice is called in the settings, next to the ids of the system's voices. */
export const PREFIX = "isle:";
/** What the first download weighs, and one more voice. */
export const FIRST_MB = 78, MORE_MB = 5;

/** The natural voice to speak `text` with, or none: then the system reads it. It only learned English. */
export function pickNatural(text: string, wanted: string, have: string[]): string | null {
  if (!have.length || (wanted && !wanted.startsWith(PREFIX))) return null;
  const letters = text.match(/\p{L}/gu) ?? [], latin = letters.filter((c) => /[A-Za-z\u00C0-\u024F]/.test(c)).length; if (letters.length && latin < letters.length * 0.8) return null;
  const id = wanted.slice(PREFIX.length); return have.includes(id) ? id : NATURAL.find(([v]) => have.includes(v))?.[0] ?? null;
}

const RATE = 24_000;
/** Plays pieces of sound one after another without a gap. */
export class Player {
  private ctx: AudioContext | null = null; private out: GainNode | null = null; private at = 0; private turn = 0; private making = false; private restT = 0;
  /** Still talking, or about to. */
  get busy() { return this.making || (!!this.ctx && this.ctx.state === "running" && this.ctx.currentTime < this.at); }

  /** `make` hands over the sound piece by piece and settles after the last. Fails when nothing could be played. */
  /** `on`: it follows what is playing, without a gap. */
  async play(make: (piece: (b: ArrayBuffer | number[]) => void) => Promise<void>, on = false): Promise<void> {
    on &&= !!this.out; if (!on) this.stop(); const turn = on ? this.turn : ++this.turn; clearTimeout(this.restT); this.making = true;
    try {
      const ctx = (this.ctx ??= new AudioContext({ sampleRate: RATE, latencyHint: "interactive" })); if (ctx.state !== "running") await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 600))]);
      if ((ctx.state as string) !== "running") throw new Error("no sound"); if (turn !== this.turn) return;
      const out = on && this.out ? this.out : (this.out = ctx.createGain()); if (!on) { out.connect(ctx.destination); this.at = 0; }
      await make((b) => {
        if (turn !== this.turn) return; const s = new Int16Array(b instanceof ArrayBuffer ? b : new Uint8Array(b).buffer); if (!s.length) return;
        const buf = ctx.createBuffer(1, s.length, RATE), d = buf.getChannelData(0); for (let i = 0; i < s.length; i++) d[i] = s[i]! / 32768;
        const n = ctx.createBufferSource(); n.buffer = buf; n.connect(out); this.at = Math.max(this.at, ctx.currentTime + 0.05); n.start(this.at); this.at += buf.duration;
      });
    } finally { if (turn === this.turn) { this.making = false; this.rest(); } }
  }
  /** Quiet at once, without a click. */
  stop() {
    this.turn++; this.making = false; const { ctx, out } = this; if (!ctx || !out) return; this.out = null; this.at = 0;
    out.gain.setTargetAtTime(0, ctx.currentTime, 0.012); setTimeout(() => out.disconnect(), 90); this.rest();
  }
  /** An open sound device keeps the computer a little busy: let go of it when nothing follows. */
  private rest() { clearTimeout(this.restT); this.restT = setTimeout(() => { if (this.busy) this.rest(); else { void this.ctx?.close().catch(() => {}); this.ctx = null; this.out = null; } }, 8000) as unknown as number; }
}

type Call = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
/** Speaking and stopping, with the natural voice when there is one and it fits, else with the system's. */
export function speaker(call: Call) {
  const player = new Player(); let have: string[] | null = null;
  const channel = async <T>(on: (m: T) => void) => { const { Channel } = await import("@tauri-apps/api/core"), c = new Channel<T>(); c.onmessage = on; return c; };
  const state = async () => { const s = await call<NaturalState>("natural_state"); have = s.ready ? s.have : []; return s; };
  let last = 0, coming = 0; // coming: asked for, and not yet to be heard
  const system = (text: string, voice: string) => { coming++; return call("say", { text, voice }).catch(() => {}).finally(() => { coming--; }); };
  const say = async (text: string, voice: string) => {
    const me = ++last; player.stop(); void call("natural_stop").catch(() => {}); if (!text.trim()) return void system("", "");
    if (!have) await state().catch(() => { have = []; }); if (me !== last) return;
    const v = pickNatural(text, voice, have ?? []); if (!v) return void system(text, voice);
    void system("", ""); let heard = false;
    await player.play(async (piece) => { const on = await channel<ArrayBuffer | number[]>((b) => { heard = true; piece(b); }); await call("natural_say", { text, voice: v, on }); }).catch(() => { if (me === last && !heard) return system(text, ""); });
  };
  let line: Promise<unknown> = Promise.resolve(); // what is being said, and what comes after it
  /** One more sentence behind the last. */
  const more = async (text: string, voice: string, me: number) => {
    if (me !== last || !text.trim()) return; const v = pickNatural(text, voice, have ?? []);
    while (me === last && ((!v && player.busy) || (await call<boolean>("saying").catch(() => false)))) await new Promise((r) => setTimeout(r, 50)); if (me !== last) return;
    if (!v) return system(text, voice); await player.play(async (piece) => { const on = await channel<ArrayBuffer | number[]>(piece); await call("natural_say", { text, voice: v, on }); }, true).catch(() => {});
  };
  const natural: Natural = {
    state, get: async (voice, on) => { await call("natural_get", { voice, on: await channel<number>(on) }); await state(); }, stop: () => { void call("natural_get_stop").catch(() => {}); },
    remove: async () => { player.stop(); await call("natural_remove"); await state(); },
  };
  return { say: (text: string, voice: string) => { coming++; line = say(text, voice).finally(() => { coming--; }); }, sayMore: (text: string, voice: string) => { coming++; const me = last; line = line.then(() => more(text, voice, me)).catch(() => {}).finally(() => { coming--; }); }, saying: async () => coming > 0 || player.busy || (await call<boolean>("saying")), natural };
}
