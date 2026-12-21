// The card family: one radius, a 1px inner stroke, a faint top-lit gradient, one big-number style and a thin sparkline.
// The look lives in style.css (.kcard and the existing widget cards share it); this file builds the pieces that need
// numbers: the sparkline path and a stat card's markup. Pure, so it is tested.
import { esc } from "./ui";

/**
 * SVG path data for a sparkline: `line` is the stroke, `area` closes it down to the baseline for a faint fill.
 * Values are scaled to the range of the data (or to `min`..`max` when given), so a flat series draws a flat line.
 */
export function sparkPath(values: number[], w = 100, h = 24, min?: number, max?: number): { line: string; area: string } {
  const v = values.filter((x) => Number.isFinite(x));
  if (v.length < 2) return { line: "", area: "" };
  const lo = min ?? Math.min(...v), hi = max ?? Math.max(...v), span = hi - lo || 1, pad = 1.5;
  const pts = v.map((x, i) => [+((i / (v.length - 1)) * w).toFixed(2), +(h - pad - ((Math.min(hi, Math.max(lo, x)) - lo) / span) * (h - 2 * pad)).toFixed(2)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join(" ");
  return { line, area: `${line} L${w} ${h} L0 ${h} Z` };
}

export const sparkSvg = (values: number[], min?: number, max?: number): string => {
  const p = sparkPath(values, 100, 24, min, max);
  return p.line ? `<svg class="k-spark" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true"><path class="fill" d="${p.area}"/><path d="${p.line}"/></svg>` : "";
};

export interface StatCard { label: string; value: string; unit?: string; sub?: string; spark?: number[]; hot?: boolean }
/** A card with a small label, a big number and an optional thin sparkline under it. */
export function statCard(c: StatCard): string {
  return `<div class="kcard${c.hot ? " hot" : ""}"><span class="k-label">${esc(c.label)}</span><div class="k-big tnum">${esc(c.value)}${c.unit ? `<small>${esc(c.unit)}</small>` : ""}</div>${c.spark ? sparkSvg(c.spark, 0) : ""}${c.sub ? `<span class="k-sub">${esc(c.sub)}</span>` : ""}</div>`;
}
