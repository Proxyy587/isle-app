// How the clipboard history is kept: a short list, and every picture in an entry of its own that is written once.
// In one piece, each copy would write all the pictures again (megabytes, for one copied word).
import type { Item } from "./clipboard-model";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;
type Row = Omit<Item, "img"> & { img?: string; pic?: true };
const LIST = "isle.clipboard", PIC = "isle.clipboard.pic.";

export function clipStore(store: () => Store) {
  const kept = new Set<string>(); // pictures that have their entry
  let whole = false; // the list as older versions wrote it, pictures inside
  const put = (k: string, v: string) => { try { store().setItem(k, v); return true; } catch { return false; } };
  const drop = (k: string) => { try { store().removeItem(k); } catch { /* no storage: nothing kept either */ } };
  const putPic = (i: Item) => {
    if (kept.has(i.id)) return true;
    let ok = put(PIC + i.id, i.img!);
    if (!ok && whole) { whole = false; drop(LIST); ok = put(PIC + i.id, i.img!); } // the old list holds the same pictures: it makes room for them
    if (ok) kept.add(i.id);
    return ok;
  };
  return {
    read(): Item[] {
      try {
        const s = store(), rows = JSON.parse(s.getItem(LIST) ?? "[]") as Row[]; whole = rows.some((r) => r.img);
        const items = rows.flatMap(({ pic, ...r }): Item[] => { if (!pic) return [r]; const img = s.getItem(PIC + r.id); if (!img) return []; kept.add(r.id); return [{ ...r, img }]; });
        const lost: string[] = []; for (let n = 0; n < s.length; n++) { const k = s.key(n); if (k?.startsWith(PIC) && !kept.has(k.slice(PIC.length))) lost.push(k); }
        lost.forEach(drop); // nobody's picture: it must not stay on the disk
        return items;
      } catch { return []; }
    },
    /** `keep` with the pins first. When storage is full, unpinned pictures give way, oldest first; false when even that is not enough. */
    write(keep: Item[]): boolean {
      const left = [...keep], gone = () => { const on = new Set(left.map((i) => i.id)); for (const id of kept) if (!on.has(id)) { drop(PIC + id); kept.delete(id); } };
      gone();
      for (;;) {
        const ok = left.every((i) => !i.img || putPic(i)) && put(LIST, JSON.stringify(left.map(({ img, ...i }): Row => (img ? { ...i, pic: true } : i))));
        if (ok) { whole = false; return true; }
        const k = left.findLastIndex((i) => !i.pinned && !!i.img); if (k < 0) return false;
        left.splice(k, 1); gone();
      }
    },
    /** Older versions kept everything in one piece. */
    old: () => whole,
  };
}
