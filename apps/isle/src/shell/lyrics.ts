// Lyrics for the track that is playing. The native side looks a song up on LRCLIB (an open lyrics service) and only
// after the owner opted in, because that request carries the title, artist and length. Results are cached per track.
import { bridge, type Media } from "../platform/bridge";
import { parseLrc, plainLines, type Lyr } from "./lrc";
export { activeIndex, parseLrc, plainLines, type Line, type Lyr } from "./lrc";

const cache = new Map<string, Lyr>(), pending = new Map<string, Promise<Lyr>>();
export const trackKey = (m: Pick<Media, "title" | "artist">) => `${m.title}|${m.artist}`;
export const cached = (m: Pick<Media, "title" | "artist">) => cache.get(trackKey(m));

export function fetchLyrics(m: Media): Promise<Lyr> {
  const k = trackKey(m), hit = cache.get(k); if (hit) return Promise.resolve(hit);
  let p = pending.get(k);
  if (!p) {
    p = bridge.lyrics({ title: m.title, artist: m.artist, duration: m.duration }).then((r): Lyr => {
      const synced = r?.synced ? parseLrc(r.synced) : [];
      const res: Lyr = synced.length ? { status: "ok", lines: synced, synced: true } : r?.plain ? { status: "ok", lines: plainLines(r.plain), synced: false } : { status: "none", lines: [], synced: false };
      cache.set(k, res); return res;
    }).catch((): Lyr => ({ status: "error", lines: [], synced: false })) // not cached: offline now is not "no lyrics"
      .finally(() => { pending.delete(k); });
    pending.set(k, p);
  }
  return p;
}
