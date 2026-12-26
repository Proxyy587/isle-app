// What is playing, for the whole island (the closed pill and the Home page share it). On macOS the player itself says when
// something changes; elsewhere one poll loop asks, slower while the island is closed.
// Cover art arrives once per track from the native side and is kept here until the track changes.
import { bridge, type Media, type MediaCommand } from "../platform/bridge";
import { beat } from "./beat";
import { after, songKey } from "./music-model";

/** `artKey`: the song the cover belongs to. `firstKey`: what was there at the first look. */
let cur: Media | null = null, art = "", key = "", artKey = "", firstKey: string | null = null, base = 0, baseAt = 0, started = false, getOpen = () => true, can = true;
const subs = new Set<() => void>();
let onLive: (on: boolean, text: string, art: string) => void = () => {};

const ART_WAIT_MS = 900;
let push = false, polledAt = 0, busy: Promise<void> | null = null, again = false, settle = 0, artTimer = 0, told = "";

/** Ask what is playing. One question at a time; a change that arrives meanwhile asks once more afterwards. */
function poll(): Promise<void> {
  if (busy) { again = true; return busy; }
  busy = ask().catch(() => { /* one bad poll must not end the loop */ }).finally(() => { busy = null; if (again) { again = false; void poll(); } });
  return busy;
}
async function ask() {
  const m = await bridge.media();
  polledAt = performance.now();
  const k = songKey(m); firstKey ??= k;
  if (m?.art || k !== key) clearTimeout(artTimer);
  if (m?.art) { art = m.art; artKey = k; }
  else if (k !== key) { // the new cover follows in a moment: keep the old one until then, not an empty square
    if (m && push && art) artTimer = setTimeout(() => { art = ""; publish(); }, ART_WAIT_MS) as unknown as number; else art = "";
  }
  key = k; cur = m;
  if (m) { base = m.position; baseAt = polledAt; }
  publish();
  if (m?.playing) beat.playback(true, m.app ?? null); // the beat sensor gives up on a silent stretch: this starts it again
}
/** Tell the island and the widgets, but only when there is something new to draw. The position is not: it is worked out on demand. */
function publish() {
  const now = cur ? [cur.title, cur.artist, cur.album, cur.playing, cur.duration, cur.app, cur.shuffle, cur.repeat, cur.loved, cur.url, artKey, art.length, art.slice(-64)].join("\n") : "";
  if (now === told) return;
  told = now;
  beat.playback(!!cur?.playing, cur?.app ?? null);
  onLive(!!cur?.playing, cur?.title ?? "", art);
  subs.forEach((f) => f());
}

export function startMusic(isOpen: () => boolean, live: typeof onLive) {
  if (started) return; started = true; getOpen = isOpen; onLive = live;
  // Where the system says when the music changes, the loop is only a safety net. A look right after a change can catch the
  // player half way, so there is a second one a moment later.
  bridge.onMediaChange(() => { void poll(); clearTimeout(settle); settle = setTimeout(poll, 1200) as unknown as number; });
  bridge.capabilities().then((c) => { push = c.push; if (!c.media && bridge.native) { can = false; subs.forEach((f) => f()); } }).catch(() => {});
  const wait = () => (push ? (getOpen() ? 10_000 : cur?.playing ? 20_000 : 60_000) : getOpen() ? 1500 : cur?.playing ? 3000 : 6000);
  const loop = async () => { await poll(); setTimeout(loop, wait()); };
  void loop();
}
/** Somebody is drawing the position while the island is open: keep it honest (the person may have dragged it in the player). */
function freshen() { if (push && !busy && getOpen() && performance.now() - polledAt > (cur?.playing ? 2000 : 5000)) void poll(); }
export const music = {
  /** False where this computer does not let Isle see what is playing. */
  can: () => can,
  get: () => cur,
  art: () => art,
  /** The cover is this song's own, not still the one before it. */
  artReady: () => !!art && artKey === key,
  /** The song at the first look ("" for none), or null before that. */
  first: () => firstKey,
  /** Position now, extrapolated between polls while playing. */
  position: () => (freshen(), cur ? Math.min(cur.duration || Infinity, base + (cur.playing ? (performance.now() - baseAt) / 1000 : 0)) : 0),
  seekedTo(t: number) { base = t; baseAt = performance.now(); },
  command(c: MediaCommand) { bridge.mediaCommand(c); if (cur) { if (c === "playpause") { base = this.position(); baseAt = performance.now(); } cur = after(cur, c); publish(); } setTimeout(poll, 450); },
  subscribe(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },
};
