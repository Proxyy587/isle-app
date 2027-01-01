// The picture that is being dressed up, and the newest screenshot waiting for it.
import { bridge } from "../platform/bridge";
import { nameOf } from "../flick/moves";
import type { Pic } from "./draw";
import { ownColours, type Mark } from "./look";

/** Where a picture comes from: a file, or one that was copied. */
export interface From { path?: string; url?: string; blob?: Blob }
let cur: Pic | null = null, latest: From | null = null, fresh = false, turn = 0;
export const marks: Mark[] = [];
const subs = new Set<() => void>(), tell = () => subs.forEach((f) => f());
export const shot = { get: () => cur, newest: () => latest, /** One was asked for, so nothing else should be opened by itself. */ asked: () => turn > 0, on(f: () => void) { subs.add(f); return () => { subs.delete(f); }; } };
/** A new screenshot. Nothing is opened until somebody wants it. */
export function setNewest(f: From) { latest = f; fresh = true; tell(); }

async function read(f: From): Promise<{ src: CanvasImageSource; w: number; h: number }> {
  if (f.path || f.blob) { const b = f.blob ?? new Blob([await bridge.shelf.picture(f.path!)]); const i = await createImageBitmap(b); return { src: i, w: i.width, h: i.height }; }
  const i = new Image(); i.src = f.url!; await i.decode(); return { src: i, w: i.naturalWidth, h: i.naturalHeight };
}
export async function openShot(f: From): Promise<void> {
  const mine = ++turn; fresh = false; const { src, w, h } = await read(f); if (mine !== turn) return; if (!w || !h) throw new Error("That picture cannot be opened");
  const c = document.createElement("canvas"); c.width = c.height = 32; const g = c.getContext("2d", { willReadFrequently: true })!; g.drawImage(src, 0, 0, 32, 32);
  if (cur && "close" in cur.src) (cur.src as ImageBitmap).close(); marks.length = 0;
  cur = { src, w, h, path: f.path, name: f.path ? nameOf(f.path) : "Screenshot.png", own: ownColours(g.getImageData(0, 0, 32, 32).data) }; tell();
}
/** The newest screenshot, if nothing was opened since. `now`: also when there are marks on the one already here. */
export async function openNewest(now = false) { if (latest && fresh && (now || !marks.length)) await openShot(latest); }
