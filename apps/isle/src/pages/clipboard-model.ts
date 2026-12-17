// Clipboard history rules, pure so they are tested without a clipboard: dedupe, pin, cap, classify, filter, search.

export type Kind = "link" | "color" | "code" | "text" | "image";
export interface Item { id: string; text: string; kind: Kind; at: number; pinned: boolean; /** Images: a downscaled data URL. */ img?: string }
export type Filter = "all" | "pinned" | Kind;

export function classify(text: string): Kind {
  const t = text.trim();
  if (/^https?:\/\/\S+$/i.test(t)) return "link";
  if (/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(t) || /^(rgb|hsl)a?\([^)]*\)$/i.test(t)) return "color";
  const lines = t.split("\n");
  const sym = (t.match(/[{};=<>()[\]]/g) ?? []).length;
  if (/^(import|export|const|let|function|class|def|fn|pub|#include|<\w+)/m.test(t) || (lines.length > 1 && sym / t.length > 0.04)) return "code";
  return "text";
}

/** Add a copied text: an identical older item moves to the top (keeping its pin); the unpinned tail is cut at `max`. */
export function add(items: Item[], text: string, max: number, now = Date.now()): Item[] {
  const trimmed = text.replace(/\s+$/g, "");
  if (!trimmed.trim()) return items;
  const old = items.find((i) => i.text === trimmed);
  const head: Item = { id: old?.id ?? `${now}-${Math.random().toString(36).slice(2, 7)}`, text: trimmed, kind: classify(trimmed), at: now, pinned: old?.pinned ?? false };
  const rest = items.filter((i) => i !== old);
  const out = [head, ...rest];
  let unpinned = 0;
  return out.filter((i) => i.pinned || ++unpinned <= max);
}

/** A copied image (already downscaled). The same picture moves to the top; at most `cap` images are kept. */
export function addImage(items: Item[], img: string, max: number, now = Date.now(), cap = 12): Item[] {
  const old = items.find((i) => i.img === img);
  const head: Item = { id: old?.id ?? `${now}-${Math.random().toString(36).slice(2, 7)}`, text: "Image", kind: "image", at: now, pinned: old?.pinned ?? false, img };
  const out = [head, ...items.filter((i) => i !== old)];
  let imgs = 0;
  return add(out.filter((i) => i.kind !== "image" || i.pinned || ++imgs <= cap), "", max);
}

export const togglePin = (items: Item[], id: string) => items.map((i) => (i.id === id ? { ...i, pinned: !i.pinned } : i));
export const remove = (items: Item[], id: string) => items.filter((i) => i.id !== id);
/** Drop unpinned items older than `maxAgeMs` (0 or less keeps everything). */
export const expire = (items: Item[], maxAgeMs: number, now = Date.now()) => (maxAgeMs > 0 ? items.filter((i) => i.pinned || now - i.at < maxAgeMs) : items);

export function view(items: Item[], filter: Filter, query: string): Item[] {
  const q = query.trim().toLowerCase();
  return items
    .filter((i) => (filter === "all" ? true : filter === "pinned" ? i.pinned : i.kind === filter))
    .filter((i) => !q || i.text.toLowerCase().includes(q))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.at - a.at);
}

export const ago = (at: number, now = Date.now()) => {
  const s = Math.max(0, (now - at) / 1000);
  return s < 60 ? "now" : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
};
