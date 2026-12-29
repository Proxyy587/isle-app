// The one sound Isle makes: a soft bell of two notes, made here, so there is no file and nothing to license. An alarm
// repeats it until somebody answers, for a minute at most.
let ctx: AudioContext | null = null, ringing = 0, sleep = 0;
function strike(ac: AudioContext, at: number, hz: number, level: number) {
  for (const [mul, vol, len] of [[1, 1, 1.5], [2, 0.32, 0.9], [3.01, 0.12, 0.45]] as const) {
    const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = hz * mul; o.connect(g).connect(ac.destination);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(level * vol, at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, at + len); o.start(at); o.stop(at + len + 0.05);
  }
}
/** False when the system did not let it play. */
export async function chime(level = 0.16): Promise<boolean> {
  try {
    const ac = (ctx ??= new AudioContext()); clearTimeout(sleep); if (ac.state !== "running") await Promise.race([ac.resume(), new Promise((r) => setTimeout(r, 800))]); if (ac.state !== "running") return false;
    const t = ac.currentTime + 0.03; strike(ac, t, 659.25, level); strike(ac, t + 0.17, 880, level * 0.9);
    sleep = setTimeout(() => { if (!ringing) void ac.suspend(); }, 2600) as unknown as number; return true; // an open audio device costs battery
  } catch { return false; }
}
export const hush = () => { clearInterval(ringing); ringing = 0; };
export function ring(seconds = 60) {
  hush(); void chime(0.22); const end = Date.now() + seconds * 1000;
  ringing = setInterval(() => { if (Date.now() > end) hush(); else void chime(0.22); }, 2400) as unknown as number;
}
