// What is playing, for the whole island (the closed pill and the Home page share it). One poll loop, slower while the
// island is closed. Cover art arrives once per track from the native side and is kept here until the track changes.
import { bridge, type Media, type MediaCommand } from "../platform/bridge";
import { beat } from "./beat";

let cur: Media | null = null, art = "", key = "", base = 0, baseAt = 0, started = false, getOpen = () => true;
const subs = new Set<() => void>();
let onLive: (on: boolean, text: string, art: string) => void = () => {};

async function poll() {
  const m = await bridge.media();
  if (m) {
    const k = `${m.title}|${m.artist}`;
    if (k !== key) { key = k; art = ""; }
    if (m.art) art = m.art;
    base = m.position; baseAt = performance.now();
  } else { key = ""; art = ""; }
  cur = m;
  beat.playback(!!m?.playing, m?.app ?? null);
  onLive(!!m?.playing, m?.title ?? "", art);
  subs.forEach((f) => f());
}

export function startMusic(isOpen: () => boolean, live: typeof onLive) {
  if (started) return; started = true; getOpen = isOpen; onLive = live;
  const loop = async () => { try { await poll(); } catch { /* one bad poll must not end the loop */ } setTimeout(loop, getOpen() ? 1500 : cur?.playing ? 3000 : 6000); };
  void loop();
}
export const music = {
  get: () => cur,
  art: () => art,
  /** Position now, extrapolated between polls while playing. */
  position: () => (cur ? Math.min(cur.duration || Infinity, base + (cur.playing ? (performance.now() - baseAt) / 1000 : 0)) : 0),
  seekedTo(t: number) { base = t; baseAt = performance.now(); },
  command(c: MediaCommand) { bridge.mediaCommand(c); if (typeof c === "string" && cur && c === "playpause") { cur = { ...cur, playing: !cur.playing }; base = this.position(); baseAt = performance.now(); beat.playback(!!cur.playing, cur.app ?? null); subs.forEach((f) => f()); } setTimeout(poll, 450); },
  subscribe(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },
};
