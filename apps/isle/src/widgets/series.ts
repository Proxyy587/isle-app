// Pure helpers for the "This Mac" cards: a fixed-size ring of recent samples, a sparkline path, and plain-language formatting.

/** Keeps the latest `cap` samples; older ones fall off the front. */
export class Ring {
  private buf: number[] = [];
  constructor(readonly cap: number) {}
  push(v: number): void { if (!Number.isFinite(v)) return; this.buf.push(v); if (this.buf.length > this.cap) this.buf.shift(); }
  get values(): number[] { return this.buf.slice(); }
  get last(): number { return this.buf.length ? this.buf[this.buf.length - 1] : 0; }
  get size(): number { return this.buf.length; }
}

/**
 * SVG path for a thin sparkline in a `w` x `h` box. `max` fixes the top of the scale (100 for percentages); without it the
 * scale follows the data, with a floor so a flat line near zero does not look like a spike. Fewer than two samples: "".
 * The newest sample sits at the right edge; a short history is right-aligned to `cap` slots so the line grows in from the right.
 */
export function sparkPath(values: number[], w: number, h: number, opts: { max?: number; cap?: number; pad?: number } = {}): string {
  if (values.length < 2) return "";
  const pad = opts.pad ?? 1, cap = Math.max(opts.cap ?? values.length, values.length);
  const top = opts.max ?? Math.max(1e-9, ...values), floor = 0;
  const step = w / (cap - 1), x0 = w - step * (values.length - 1), inner = h - pad * 2;
  return values.map((v, i) => {
    const t = Math.min(1, Math.max(0, (v - floor) / (top - floor || 1)));
    return `${i ? "L" : "M"}${(x0 + i * step).toFixed(1)} ${(pad + inner * (1 - t)).toFixed(1)}`;
  }).join("");
}

/** Bytes per second as a short readable rate. */
export function rate(b: number): string {
  if (b >= 1e9) return `${(b / 1e9).toFixed(1)} GB/s`;
  if (b >= 1e6) return `${(b / 1e6).toFixed(1)} MB/s`;
  return `${Math.round(b / 1e3)} KB/s`;
}

/** Gigabytes with sensible precision: 0.4 GB, 12 GB, 228 GB, 1.8 TB. */
export function gb(v: number): string {
  if (v >= 1000) return `${(v / 1000).toFixed(1)} TB`;
  return v < 10 ? `${v.toFixed(1)} GB` : `${Math.round(v)} GB`;
}

export interface Disk { total: number; free: number }
/** Used / free shares of a disk (0..1 each, summing to 1). A disk that reports nothing gives zeros. */
export function diskShares(d: Disk): { used: number; free: number } {
  if (!(d.total > 0)) return { used: 0, free: 0 };
  const free = Math.min(1, Math.max(0, d.free / d.total));
  return { used: 1 - free, free };
}

/** Battery health as a percent of design capacity (rounded), or null when the OS does not say. */
export function healthLabel(h: number | null | undefined): string | null {
  if (h == null || !(h > 0)) return null;
  return `${Math.round(Math.min(1, h) * 100)}%`;
}
