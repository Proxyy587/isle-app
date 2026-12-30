import { expect, test } from "bun:test";
import type { Item } from "./clipboard-model";
import { clipStore } from "./clipboard-store";

function disk(room = Infinity) {
  const m = new Map<string, string>(), wrote: string[] = [], size = () => [...m].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return { m, wrote, getItem: (k: string) => m.get(k) ?? null, removeItem: (k: string) => { m.delete(k); }, key: (n: number) => [...m.keys()][n] ?? null, get length() { return m.size; },
    setItem(k: string, v: string) { if (size() - (m.get(k)?.length ?? 0) + v.length > room) throw new Error("full"); m.set(k, v); wrote.push(k); } };
}
const text = (id: string, pinned = false): Item => ({ id, text: id, kind: "text", at: 1, pinned }), pic = (id: string, n = 1000, pinned = false): Item => ({ id, text: "Image", kind: "image", at: 1, pinned, img: id[0]!.repeat(n) });

test("a picture is written once, and everything comes back in order", () => {
  const d = disk(), s = clipStore(() => d), l = [text("t1"), pic("a"), pic("b", 1000, true)]; expect(s.write(l)).toBe(true); d.wrote.length = 0;
  const next = [text("t2"), ...l]; s.write(next); expect(d.wrote).toEqual(["isle.clipboard"]); expect(d.m.get("isle.clipboard")!.length).toBeLessThan(400);
  expect(clipStore(() => d).read()).toEqual(next);
});
test("a removed picture leaves the disk, also one nobody owns", () => {
  const d = disk(), s = clipStore(() => d); s.write([pic("a"), pic("b")]); s.write([pic("b")]); expect([...d.m.keys()].sort()).toEqual(["isle.clipboard", "isle.clipboard.pic.b"]);
  d.m.set("isle.clipboard.pic.ghost", "x"); d.m.set("isle.clipboard.tiles", "true"); clipStore(() => d).read(); expect(d.m.has("isle.clipboard.pic.ghost")).toBe(false); expect(d.m.has("isle.clipboard.tiles")).toBe(true);
});
test("history from an older version moves over whole, even on a nearly full disk", () => {
  const l = [text("t"), pic("a"), pic("b", 1000, true)], d = disk(3000); d.m.set("isle.clipboard", JSON.stringify(l));
  const s = clipStore(() => d), read = s.read(); expect(read).toEqual(l); expect(s.old()).toBe(true); expect(s.write(read)).toBe(true); expect(s.old()).toBe(false); expect(clipStore(() => d).read()).toEqual(l);
});
test("a full disk gives up the oldest unpinned picture, never a pin", () => {
  const d = disk(2600), s = clipStore(() => d); expect(s.write([pic("p", 1000, true), pic("n"), pic("o")])).toBe(true); expect(clipStore(() => d).read().map((i) => i.id)).toEqual(["p", "n"]);
  expect(clipStore(() => disk(500)).write([pic("p", 1000, true)])).toBe(false);
});
test("a broken list or no storage is an empty history", () => {
  const d = disk(); d.m.set("isle.clipboard", "{oops"); expect(clipStore(() => d).read()).toEqual([]); expect(clipStore(() => { throw new Error("private"); }).read()).toEqual([]);
});
