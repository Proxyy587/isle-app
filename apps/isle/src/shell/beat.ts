// Music bars that follow the music. The native side (Core Audio tap on the player, Belay's analyser ported to Rust) pushes
// four band levels and a beat pulse about 30 times a second while it listens. This module eases the bars toward them on
// the screen's own frame clock, writing only `transform` (compositor work, no layout). Where there is no audio tap
// (other OS, permission refused) the bars move from a cheap synthetic wave so they never sit dead while a track plays.
// The frame loop exists only while a track plays and bars are on screen; it stops by itself.
import { bridge } from "../platform/bridge";

const N = 4;
let real = false;            // native levels are arriving
let seen = 0;                // timestamp of the last native packet
let lv = [0, 0, 0, 0], pulse = 0;
const shown = [0.3, 0.3, 0.3, 0.3];
let lift = 0, raf = 0, last = 0, playing = false, wantBars = false, listening: string | null = null, player: string | null = null;

bridge.onBeat((b) => {
  if (b.state === "unavailable") { real = false; listening = null; return; }
  real = true; seen = performance.now(); lv = b.l; pulse = Math.max(pulse * 0.5, b.p);
});

function targets(now: number): number[] {
  if (real && now - seen < 700) return lv.map((v) => 0.2 + 0.8 * v);
  // Synthetic: a slow-moving wave with a soft pulse, different per bar.
  const t = now / 1000;
  return [0, 1, 2, 3].map((i) => 0.42 + 0.34 * Math.sin(t * (3.1 + i * 1.3) + i * 1.9) * Math.sin(t * 1.7 + i));
}

function frame(now: number) {
  // The closed pill's bars are 14 px tall and the levels arrive 30 times a second: drawing them more often shows nothing new.
  if (now - last < 28 && !document.querySelector(".island[data-open]")) { raf = requestAnimationFrame(frame); return; }
  const dt = Math.min(0.05, Math.max(0.004, (now - last) / 1000)); last = now;
  const tg = playing ? targets(now) : [0.22, 0.22, 0.22, 0.22];
  let moving = false;
  for (let i = 0; i < N; i++) {
    const rate = tg[i]! > shown[i]! ? 30 : 10;
    const next = shown[i]! + (tg[i]! - shown[i]!) * Math.min(1, rate * dt);
    if (Math.abs(next - shown[i]!) > 0.002) moving = true;
    shown[i] = next;
  }
  const tl = real && playing ? pulse : 0; pulse *= 0.86 ** (dt * 60);
  lift += (tl - lift) * Math.min(1, 24 * dt);
  const k = 1 + 0.14 * lift;
  // the glow under the closed island breathes with the same levels: one number, written as a CSS variable
  const lvl = Math.min(1, ((shown[0]! + shown[1]! + shown[2]! + shown[3]!) / 4) * k * (playing ? 1.15 : 0.6));
  document.querySelectorAll<HTMLElement>(".aura.beat").forEach((g) => g.style.setProperty("--lvl", lvl.toFixed(3)));
  const els = document.querySelectorAll<HTMLElement>(".bars.on");
  els.forEach((el) => { const s = el.children; for (let i = 0; i < N && i < s.length; i++) (s[i] as HTMLElement).style.transform = `scaleY(${Math.min(1, shown[i]! * k).toFixed(3)})`; });
  raf = playing && wantBars || moving ? requestAnimationFrame(frame) : 0;
}

function kick() { if (!raf && document.querySelector(".bars.on")) { last = performance.now(); raf = requestAnimationFrame(frame); } }

function syncNative() {
  const want = playing && wantBars ? player : null;
  if (want === listening) return;
  listening = want;
  if (!want) real = false;
  bridge.beatListen(want).then((ok) => { if (!ok && listening === want) real = false; }).catch(() => {});
}

export const beat = {
  /** Called by the music poller: what is playing, and in which app. */
  playback(on: boolean, app: string | null) { playing = on; player = app; syncNative(); kick(); },
  /** Called by the island: are any bars on screen right now (closed pill or the Home page)? */
  visible(on: boolean) { wantBars = on; syncNative(); kick(); },
  /** Bars were just drawn; make sure the loop is running. */
  poke() { kick(); },
};
document.addEventListener("visibilitychange", () => { if (!document.hidden) kick(); });
