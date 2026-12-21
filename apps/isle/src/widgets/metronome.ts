import { load, save } from "../shell/store";
import { MAX_BPM, MIN_BPM, clampBpm, dueBeats, pushTap, tapBpm, tempoWord } from "./metronome-model";
import { register } from "./registry";
import "./tools-extra.css";

// Metronome: a WebAudio click scheduled ahead on the audio clock (so it does not drift with the page's timers),
// a louder, higher click on beat 1, and tap tempo. Only the tempo and beats per bar are remembered.
const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 20h6l-1.6-14h-2.8z"/><path d="M12 15.5L16 8"/></svg>';
const BARS = [2, 3, 4, 6];

register({
  id: "metronome", name: "Metronome", tint: "#4a4a9a", size: "wide", icon: ICON,
  mount(el, ctx) {
    let bpm = clampBpm(load<number>("metronome.bpm", 100)), perBar = BARS.includes(load<number>("metronome.bar", 4)) ? load<number>("metronome.bar", 4) : 4;
    el.innerHTML = `<div class="w-top"><span class="w-head">Metronome</span><button class="wlink" data-bar title="Beats per bar"></button></div>
      <div class="mt-main"><button class="ibtn" data-m aria-label="Slower">−</button><div class="mt-num"><b class="tnum" data-n></b><span data-w></span></div><button class="ibtn" data-p aria-label="Faster">+</button></div>
      <input type="range" min="${MIN_BPM}" max="${MAX_BPM}" data-r aria-label="Tempo">
      <div class="mt-foot"><div class="mt-dots" data-d></div><div class="mt-btns"><button class="chip sm" data-tap>Tap</button><button class="chip sm pri" data-go>Start</button></div></div>`;
    const q = <T extends HTMLElement>(x: string) => el.querySelector<T>(x)!, r = q<HTMLInputElement>("[data-r]"), dots = q("[data-d]"), go = q("[data-go]");
    let ac: AudioContext | null = null, timer = 0, next = 0, idx = 0, playing = false, taps: number[] = [], rel: (() => void) | null = null, alive = true;
    const lit: number[] = [];

    const drawDots = () => { dots.innerHTML = Array.from({ length: perBar }, (_, i) => `<i class="${i === 0 ? "a" : ""}"></i>`).join(""); };
    const draw = () => {
      q("[data-n]").textContent = String(bpm); q("[data-w]").textContent = tempoWord(bpm); r.value = String(bpm);
      r.style.setProperty("--v", `${((bpm - MIN_BPM) / (MAX_BPM - MIN_BPM)) * 100}%`);
      q("[data-bar]").textContent = `${perBar} beats`; go.textContent = playing ? "Stop" : "Start";
    };
    const set = (n: number) => { bpm = clampBpm(n); save("metronome.bpm", bpm); draw(); };

    const click = (at: number, accent: boolean) => {
      const o = ac!.createOscillator(), g = ac!.createGain();
      o.type = "square"; o.frequency.value = accent ? 1568 : 1046;
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(accent ? 0.5 : 0.28, at + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
      o.connect(g).connect(ac!.destination); o.start(at); o.stop(at + 0.06);
    };
    const flash = (i: number, at: number) => {
      lit.push(window.setTimeout(() => { if (!alive) return; const d = dots.children; for (const c of d) c.classList.remove("on"); d[i]?.classList.add("on"); }, Math.max(0, (at - ac!.currentTime) * 1000)));
      if (lit.length > 32) lit.splice(0, 16);
    };
    const pump = () => {
      const w = dueBeats(next, idx, ac!.currentTime + 0.15, bpm, perBar);
      for (const b of w.beats) { click(b.at, b.accent); flash(b.index, b.at); }
      next = w.next; idx = w.index;
    };
    const start = async () => {
      ac ??= new AudioContext(); await ac.resume();
      next = ac.currentTime + 0.06; idx = 0; playing = true; pump(); timer = window.setInterval(pump, 40); rel = ctx.hold(); draw();
    };
    const stop = () => {
      playing = false; clearInterval(timer); lit.forEach(clearTimeout); lit.length = 0; rel?.(); rel = null;
      for (const c of dots.children) c.classList.remove("on"); if (alive) draw();
    };

    go.addEventListener("click", () => { if (playing) stop(); else void start(); });
    q("[data-m]").addEventListener("click", () => set(bpm - 1)); q("[data-p]").addEventListener("click", () => set(bpm + 1));
    r.addEventListener("input", () => set(Number(r.value)));
    q("[data-tap]").addEventListener("click", () => { taps = pushTap(taps, performance.now()); const t = tapBpm(taps); if (t) set(t); });
    q("[data-bar]").addEventListener("click", () => { perBar = BARS[(BARS.indexOf(perBar) + 1) % BARS.length]!; save("metronome.bar", perBar); idx = 0; drawDots(); draw(); });
    drawDots(); draw();
    return () => { alive = false; stop(); void ac?.close(); ac = null; };
  },
});
