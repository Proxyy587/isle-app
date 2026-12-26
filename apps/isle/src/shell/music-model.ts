// The parts of the music that need no player: what a button does to the state, and when a new song is worth a look.
import type { Media, MediaCommand, Repeat } from "../platform/bridge";

export const songKey = (m: Pick<Media, "title" | "artist"> | null) => (m ? `${m.title}|${m.artist}` : "");
const NEXT: Record<Repeat, Repeat> = { off: "all", all: "one", one: "off" };

/** What the state will be once the player has done it, so a button answers at once. Unchanged where the player cannot do it,
 *  or where only the player knows what comes next. */
export function after(m: Media, c: MediaCommand): Media {
  if (c === "playpause") return { ...m, playing: !m.playing };
  if (c === "shuffle" && m.shuffle != null) return { ...m, shuffle: !m.shuffle };
  if (c === "love" && m.loved != null) return { ...m, loved: !m.loved };
  if (c === "repeat" && m.repeat && !(m.app === "Spotify" && m.repeat === "all")) return { ...m, repeat: NEXT[m.repeat] }; // Spotify has no "one" on every system
  return m;
}
export const REPEAT_WORDS: Record<Repeat, string> = { off: "Repeat is off", all: "Repeating all", one: "Repeating this song" };
/** A page that can be opened and shared, never anything else a player may put there. */
export const pageOf = (m: Media | null) => (m?.url && /^https?:\/\//i.test(m.url) ? m.url : "");

const QUIET_MS = 350, COVER_MS = 1200;
/** Decides when to show a new song: not the one playing at the start, not the same one again, only the last of many skips,
 *  and with its own cover when that comes soon enough. */
export class Peek {
  private pending = ""; private at = 0;
  constructor(private last: string) {}
  /** "show", or how many ms to wait before asking again, or null when there is nothing to do. */
  look(now: number, key: string, playing: boolean, cover: boolean): "show" | number | null {
    if (!key || !playing || key === this.last) { this.pending = ""; return null; }
    if (key !== this.pending) { this.pending = key; this.at = now; }
    const left = this.at + (cover ? QUIET_MS : COVER_MS) - now;
    if (left > 0) return left;
    this.last = key; this.pending = ""; return "show";
  }
}
