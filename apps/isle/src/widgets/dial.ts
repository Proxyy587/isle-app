// The dial and the ruler of the timers, and the dots of the memory picture: small drawings made of marks you can count.

/** A ring of ticks. `set` lights the first part of them; the last lit one is longer, like a hand. */
export function dial(ticks = 60): { html: string; set(root: Element, part: number): void } {
  const line = (i: number) => `<line x1="60" y1="${i % 5 ? 7 : 4}" x2="60" y2="13" transform="rotate(${(i * 360) / ticks} 60 60)"/>`;
  return {
    html: `<svg class="dial" viewBox="0 0 120 120" aria-hidden="true">${Array.from({ length: ticks }, (_, i) => line(i)).join("")}</svg>`,
    set(root, part) {
      const svg = root.querySelector<SVGElement>(".dial"); if (!svg) return;
      const n = lit(part, ticks); if (svg.dataset.n === String(n)) return; svg.dataset.n = String(n);
      [...svg.children].forEach((l, i) => { l.classList.toggle("on", i < n); l.classList.toggle("tip", n > 0 && n < ticks && i === n - 1); });
    },
  };
}
/** How many of `ticks` are lit. Something left always shows at least one. */
export const lit = (part: number, ticks: number): number => (part <= 0 || !Number.isFinite(part) ? 0 : Math.min(ticks, Math.max(1, Math.round(part * ticks))));

/** Shares out `cells` over `parts` (each 0..1 of the whole). Never more than there are, and the total is right to within one. */
export function fill(parts: number[], cells: number): number[] {
  let sum = 0, done = 0;
  return parts.map((p) => { sum += Math.max(0, p); const to = Math.min(cells, Math.round(sum * cells)), n = Math.max(0, to - done); done += n; return n; });
}

export interface MemApp { name: string; bytes: number }
const GB = 1024 ** 3;
/** Who has the memory: the biggest apps, then everything else that is in use. Apps can share memory, so together they never count for more than is used. */
export function memoryParts(used: number, total: number, apps: MemApp[], top = 3): { name: string; gb: number; part: number }[] {
  if (total <= 0) return [];
  const l = apps.slice(0, top).map((a) => ({ name: a.name, gb: a.bytes / GB })), sum = l.reduce((a, x) => a + x.gb, 0), k = sum > used && sum > 0 ? used / sum : 1;
  const all = l.map((x) => ({ ...x, gb: x.gb * k })), rest = Math.max(0, used - all.reduce((a, x) => a + x.gb, 0));
  return [...all, { name: apps.length ? "Everything else" : "In use", gb: rest }].map((x) => ({ ...x, part: x.gb / total }));
}
/** The dots: filled column by column, so more memory in use reads as further to the right. */
export function dots(parts: number[], cols: number, rows: number): string {
  const n = fill(parts, cols * rows); let c = 0; const out: string[] = [];
  const last = parts.length - 1;
  n.forEach((k, p) => { for (let i = 0; i < k; i++, c++) out.push(`<rect class="${p === last ? "o" : `a${p}`}" x="${Math.floor(c / rows) * 10 + 1}" y="${(c % rows) * 10 + 1}" width="8" height="8" rx="4"/>`); });
  for (; c < cols * rows; c++) out.push(`<rect x="${Math.floor(c / rows) * 10 + 1}" y="${(c % rows) * 10 + 1}" width="8" height="8" rx="4"/>`);
  return `<svg class="dots" viewBox="0 0 ${cols * 10} ${rows * 10}" aria-hidden="true">${out.join("")}</svg>`;
}
