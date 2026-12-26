// What Isle draws on the screen: the shape of each stroke. Pure, so it is tested without a window. Drawn as by a steady
// hand: lines are not perfectly straight and a ring closes past its start, but nothing wobbles.
export type InkKind = "circle" | "box" | "underline" | "cross" | "arrow" | "line" | "point" | "note" | "tag";
/** `at`: x, y, width and height; for an arrow or a line its two ends; a place without a size has 0 by 0. */
export interface InkMark { kind: InkKind; at: [number, number, number, number]; text?: string; colour?: string }
export interface Box { x: number; y: number; w: number; h: number }

export const INKS: Record<string, string> = { red: "#FF3B30", orange: "#FF8A00", yellow: "#FFCC00", green: "#30C552", blue: "#1E86FF", purple: "#A855F7", white: "#FFFFFF", black: "#111113" };
export const ink = (name: string | undefined, or: string) => INKS[(name ?? "").toLowerCase().trim()] ?? or;
/** Needs a dark edge to be seen on white; the others get a light one. */
export const bright = (hex: string) => { const v = parseInt(hex.slice(1), 16); return ((v >> 16) * 0.3 + ((v >> 8) & 255) * 0.59 + (v & 255) * 0.11) / 255 > 0.72; };

const n = (v: number) => v.toFixed(1);
/** The same mark always looks the same: how far it strays comes from where it is. */
const stray = (a: number, b: number, k: number, most: number) => (Math.abs(Math.sin(a * 12.9898 + b * 78.233 + k * 37.719) * 43758.5453) % 1) * 2 * most - most;

function stroke(x1: number, y1: number, x2: number, y2: number, bend = 0): string {
  const d = Math.hypot(x2 - x1, y2 - y1) || 1, off = bend || stray(x1, y2, 1, Math.min(5, d * 0.018)), mx = (x1 + x2) / 2 - ((y2 - y1) / d) * off, my = (y1 + y2) / 2 + ((x2 - x1) / d) * off;
  return `M${n(x1)} ${n(y1)}Q${n(mx)} ${n(my)} ${n(x2)} ${n(y2)}`;
}
function arrow(x1: number, y1: number, x2: number, y2: number): string[] {
  const d = Math.hypot(x2 - x1, y2 - y1), bend = Math.min(26, d * 0.13) * (x2 >= x1 ? -1 : 1), head = Math.min(17, Math.max(9, d * 0.2));
  // The tip follows the end of the bend, not the straight way.
  const mx = (x1 + x2) / 2 - ((y2 - y1) / (d || 1)) * bend, my = (y1 + y2) / 2 + ((x2 - x1) / (d || 1)) * bend, a = Math.atan2(y2 - my, x2 - mx), wing = (s: number) => `${n(x2 - head * Math.cos(a + s))} ${n(y2 - head * Math.sin(a + s))}`;
  return [stroke(x1, y1, x2, y2, bend), `M${wing(0.5)}L${n(x2)} ${n(y2)}L${wing(-0.5)}`];
}
/** Where an arrow that only has a target comes from: the side with the most room, never off the screen. */
export function from(b: Box, w: number, h: number, long = 96): [number, number, number, number] {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2, side = cx > w / 2 ? -1 : 1, up = cy > h / 2 ? -1 : 1, clamp = (v: number, max: number) => Math.min(max - 14, Math.max(14, v));
  const ty = up < 0 ? b.y - 5 : b.y + b.h + 5, tx = cx + side * Math.min(b.w * 0.2, 30);
  return [clamp(tx + side * long * 0.72, w), clamp(ty + up * long * 0.7, h), tx, ty];
}

/** The strokes of a mark, in the order a hand would draw them. A note has none. */
export function strokes(m: InkMark, w: number, h: number): string[] {
  const [x, y, a, b] = m.at;
  if (m.kind === "line") return [stroke(x, y, a, b)];
  if (m.kind === "arrow") return arrow(x, y, a, b);
  if (m.kind === "point") return arrow(...from({ x, y, w: a, h: b }, w, h));
  if (m.kind === "note" || m.kind === "tag") return [];
  // A place without a size gets one that can be seen.
  const s = a < 8 && b < 8 ? { x: x - 22, y: y - 22, w: 44, h: 44 } : { x, y, w: a, h: b };
  if (m.kind === "underline") return [stroke(s.x, s.y + s.h + 4, s.x + s.w, s.y + s.h + 4 + stray(s.x, s.y, 2, 1.5))];
  if (m.kind === "cross") return [stroke(s.x, s.y, s.x + s.w, s.y + s.h), stroke(s.x + s.w, s.y, s.x, s.y + s.h)];
  const pad = 7, l = s.x - pad, t = s.y - pad, r = s.x + s.w + pad, u = s.y + s.h + pad;
  if (m.kind === "box") { const c = Math.min(9, (u - t) / 3); return [`M${n(l + c)} ${n(t)}L${n(r - c)} ${n(t + stray(l, t, 3, 1))}Q${n(r)} ${n(t)} ${n(r)} ${n(t + c)}L${n(r + stray(r, u, 4, 1))} ${n(u - c)}Q${n(r)} ${n(u)} ${n(r - c)} ${n(u)}L${n(l + c)} ${n(u + stray(l, u, 5, 1))}Q${n(l)} ${n(u)} ${n(l)} ${n(u - c)}L${n(l)} ${n(t + c)}Q${n(l)} ${n(t)} ${n(l + c + 3)} ${n(t)}`]; }
  // A ring: wide things get a flat one that still holds their corners. It goes a little past where it began.
  const cx = (l + r) / 2, cy = (t + u) / 2, rx = Math.min(s.w / 2 * 1.16 + pad, s.w / 2 + 26), ry = Math.min(s.h / 2 * 1.42 + pad, s.h / 2 + 20), pts: [number, number][] = [];
  for (let i = 0; i <= 26; i++) { const v = -2.2 + (i / 24) * Math.PI * 2, grow = 1 + (i / 26) * 0.035; pts.push([cx + Math.cos(v) * rx * grow, cy + Math.sin(v) * ry * grow]); }
  return [pts.map(([px, py], i) => { if (!i) return `M${n(px)} ${n(py)}`; const q = pts[i - 1]!, nx = pts[i + 1] ?? [px, py], p0 = pts[i - 2] ?? q; return `C${n(q[0] + (px - p0[0]) / 6)} ${n(q[1] + (py - p0[1]) / 6)} ${n(px - (nx[0]! - q[0]) / 6)} ${n(py - (nx[1]! - q[1]) / 6)} ${n(px)} ${n(py)}`; }).join("")];
}
/** Words in lines that are short enough to read at a glance. */
export function wrap(text: string, most = 26): string[] {
  const out: string[] = []; for (const w of text.trim().split(/\s+/).filter(Boolean)) { const l = out[out.length - 1]; if (l !== undefined && l.length + w.length < most) out[out.length - 1] = `${l} ${w}`; else out.push(w); } return out.slice(0, 5);
}
/** Where the words of a mark go: beside it, on the side with room, and always on the screen. */
export function place(m: InkMark, w: number, h: number, wide: number, high: number): { x: number; y: number } {
  const [x, y, a, b] = m.at, line = m.kind === "arrow" || m.kind === "line", keep = (v: number, size: number, max: number) => Math.min(max - size - 12, Math.max(12, v));
  if (m.kind === "note") return { x: keep(x, wide, w), y: keep(y, high, h) };
  if (line || m.kind === "point") { const [tx, ty, hx, hy] = line ? [x, y, a, b] : from({ x, y, w: a, h: b }, w, h); return { x: keep(tx + (tx < hx ? -wide - 6 : 8), wide, w), y: keep(ty + (ty < hy ? -high - 2 : 4), high, h) }; }
  const under = y + b + 16 + high < h; return { x: keep(x + a / 2 - wide / 2, wide, w), y: under ? y + b + 18 : keep(y - high - 18, high, h) };
}
