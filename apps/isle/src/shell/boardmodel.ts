// The widget board's data rules, kept free of the DOM so they can be tested. A layout is a list of rows; each row has two
// slots (one when the page keeps a fixed lead in the first row, like the music player on Home). "" is an empty slot.
// A widget sits in one slot at most.

export type Layout = string[][];
export const MAX_ROWS = 4;
export const rowLen = (row: number, lead: boolean) => (row === 0 && lead ? 1 : 2);

export function normalizeLayout(raw: unknown, lead: boolean, defaults: Layout, known: (id: string) => boolean): Layout {
  const src = Array.isArray(raw) && raw.length ? raw : defaults;
  const seen = new Set<string>();
  const rows = src.slice(0, MAX_ROWS).map((r, i) => {
    const a = Array.isArray(r) ? r : [];
    return Array.from({ length: rowLen(i, lead) }, (_, c) => {
      const id = a[c];
      if (typeof id !== "string" || !id || !known(id) || seen.has(id)) return "";
      seen.add(id); return id;
    });
  });
  return rows.length ? rows : [Array<string>(rowLen(0, lead)).fill("")];
}

const clone = (l: Layout): Layout => l.map((r) => [...r]);

/** Put a widget in a slot. If it sits elsewhere it moves; if the slot was taken, that widget takes the old place (a swap). */
export function place(l: Layout, id: string, r: number, c: number): Layout {
  const out = clone(l); if (!out[r] || c < 0 || c >= out[r]!.length) return out;
  let from: [number, number] | null = null;
  out.forEach((row, i) => row.forEach((v, j) => { if (v === id) from = [i, j]; }));
  const prev = out[r]![c]!;
  if (from) out[from[0]]![from[1]] = prev;
  out[r]![c] = id;
  return out;
}

export function clear(l: Layout, r: number, c: number): Layout { const out = clone(l); if (out[r]?.[c] !== undefined) out[r]![c] = ""; return out; }

/** First empty slot, scanning rows top to bottom. */
export function firstEmpty(l: Layout): [number, number] | null {
  for (let r = 0; r < l.length; r++) for (let c = 0; c < l[r]!.length; c++) if (!l[r]![c]) return [r, c];
  return null;
}

export function addRow(l: Layout): Layout { return l.length >= MAX_ROWS ? clone(l) : [...clone(l), ["", ""]]; }
/** The first row is never removed. */
export function removeRow(l: Layout, r: number): Layout { return r <= 0 || r >= l.length ? clone(l) : clone(l).filter((_, i) => i !== r); }

/** Drop empty rows at the end (but keep the first), so a saved layout has no blank tail. */
export function trim(l: Layout): Layout { const out = clone(l); while (out.length > 1 && out[out.length - 1]!.every((v) => !v)) out.pop(); return out; }
