import { detectPitch, inTune, median, noteOf, type Note } from "./pitch";
import { register } from "./registry";
import "./tools-extra.css";

// Tuner: listens to the microphone only while it is on, works out the note on this device (autocorrelation in pitch.ts),
// and shows the note and how many cents sharp or flat. Audio is analysed in memory and never stored or sent.
const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4v7a3 3 0 0 0 6 0V4M9 4v16M16 4v6a2 2 0 0 0 4 0V4"/></svg>';
const RANGE = 50; // cents shown either side of centre

register({
  id: "tuner", name: "Tuner", tint: "#2a6a6a", size: "wide", icon: ICON,
  mount(el, ctx) {
    el.innerHTML = `<div class="w-top"><span class="w-head">Tuner</span><button class="chip sm" data-go>Listen</button></div>
      <div class="tn-main"><b class="tn-note" data-n>–</b><div class="tn-side"><span class="tn-hz tnum" data-hz></span><span class="tn-cents tnum" data-c></span></div></div>
      <div class="tn-meter" data-m aria-hidden="true"><i class="mid"></i><i class="needle" data-needle></i></div>
      <div class="w-sub" data-s>Press Listen, then play a note</div>`;
    const q = <T extends HTMLElement>(x: string) => el.querySelector<T>(x)!, go = q("[data-go]"), status = q("[data-s]"), meter = q("[data-m]");
    let ac: AudioContext | null = null, stream: MediaStream | null = null, an: AnalyserNode | null = null, timer = 0, rel: (() => void) | null = null, alive = true;
    let recent: (number | null)[] = [], lastGood = 0;

    const show = (n: Note | null, hz: number | null) => {
      const tuned = !!n && inTune(n.cents);
      q("[data-n]").textContent = n ? `${n.name}${n.octave}` : "–";
      q("[data-hz]").textContent = n && hz ? `${hz.toFixed(1)} Hz` : "";
      q("[data-c]").textContent = n ? (tuned ? "In tune" : `${n.cents > 0 ? "+" : "−"}${Math.abs(n.cents)} cents ${n.cents > 0 ? "sharp" : "flat"}`) : "";
      meter.classList.toggle("off", !n); meter.classList.toggle("ok", tuned);
      q("[data-needle]").style.left = `${50 + (Math.max(-RANGE, Math.min(RANGE, n?.cents ?? 0)) / RANGE) * 50}%`;
    };
    const tick = () => {
      if (!an || !ac) return;
      const buf = new Float32Array(an.fftSize); an.getFloatTimeDomainData(buf);
      const f = detectPitch(buf, ac.sampleRate);
      recent = [...recent, f].slice(-5);
      const m = median(recent), now = performance.now();
      if (m) { lastGood = now; show(noteOf(m), m); status.textContent = "Listening"; }
      else if (now - lastGood > 700) { show(null, null); status.textContent = "Play a note"; } // clear off state once the sound is gone
    };
    const stop = () => {
      clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); stream = null; an = null; void ac?.close(); ac = null; rel?.(); rel = null; recent = [];
      if (!alive) return; go.textContent = "Listen"; go.setAttribute("aria-pressed", "false"); show(null, null);
    };
    go.addEventListener("click", async () => {
      if (stream) { stop(); status.textContent = "Press Listen, then play a note"; return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video: false });
        if (!alive) { stop(); return; }
        ac = new AudioContext(); await ac.resume();
        an = ac.createAnalyser(); an.fftSize = 4096; ac.createMediaStreamSource(stream).connect(an); // never connected to the speakers
        go.textContent = "Stop"; go.setAttribute("aria-pressed", "true"); status.textContent = "Play a note"; lastGood = performance.now();
        rel = ctx.hold(); timer = window.setInterval(tick, 66);
      } catch (e) {
        const why = (e as DOMException)?.name; stop();
        status.textContent = why === "NotFoundError" ? "No microphone found" : why === "NotReadableError" || why === "AbortError" ? "Another app is using the microphone" : why === "NotAllowedError" ? "Microphone access is blocked in your system's privacy settings" : "The microphone could not start";
      }
    });
    const guard = setInterval(() => { if (!ctx.isOpen() && stream) { stop(); status.textContent = "Press Listen, then play a note"; } }, 1500); // never listen with the island closed
    show(null, null);
    return () => { alive = false; clearInterval(guard); stop(); };
  },
});
