// Paints a picture with its look, and the marks on it. The page and the finished file use the same code at another size.
import { BACKS, frame, type Look, type Mark } from "./look";

export interface Pic { src: CanvasImageSource; w: number; h: number; name: string; path?: string; own: string[] }
export const colours = (id: string, own: string[]) => (id === "auto" ? own : BACKS.find((b) => b.id === id)?.c ?? []);

function rounded(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, w / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
/** Large even squares, each the average of what was there: small writing cannot be read back from it. */
function hide(g: CanvasRenderingContext2D, p: Pic, m: Mark) {
  const [a, b] = [m.p[0]!, m.p[m.p.length - 1]!], x = Math.min(a[0], b[0]) * p.w, y = Math.min(a[1], b[1]) * p.h, w = Math.abs(a[0] - b[0]) * p.w, h = Math.abs(a[1] - b[1]) * p.h; if (w < 1 || h < 1) return;
  const dot = Math.max(Math.min(w, h) / 3, Math.max(p.w, p.h) / 60), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w / dot)); c.height = Math.max(1, Math.round(h / dot));
  // Down in halves: one big step would skip most of the dots instead of averaging them.
  let from: CanvasImageSource = p.src, box: [number, number, number, number] = [x, y, w, h];
  for (let cw = Math.ceil(w / 2), ch = Math.ceil(h / 2); cw > c.width * 2 && ch > c.height * 2; cw = Math.ceil(cw / 2), ch = Math.ceil(ch / 2)) { const s = document.createElement("canvas"); s.width = cw; s.height = ch; s.getContext("2d")!.drawImage(from, ...box, 0, 0, cw, ch); from = s; box = [0, 0, cw, ch]; }
  c.getContext("2d")!.drawImage(from, ...box, 0, 0, c.width, c.height);
  g.imageSmoothingEnabled = false; g.drawImage(c, x, y, w, h); g.imageSmoothingEnabled = true;
}
function mark(g: CanvasRenderingContext2D, p: Pic, m: Mark) {
  if (m.t === "hide") return hide(g, p, m);
  const unit = Math.max(p.w, p.h) / 1000, at = m.p.map(([x, y]) => [x * p.w, y * p.h] as const), a = at[0]!, b = at[at.length - 1]!; g.strokeStyle = g.fillStyle = m.c; g.lineCap = g.lineJoin = "round"; g.lineWidth = 6.5 * unit;
  if (m.t === "box") { rounded(g, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), 7 * unit); g.stroke(); }
  else if (m.t === "pen") { g.beginPath(); g.moveTo(...a); for (let i = 1; i < at.length - 1; i++) { const n = at[i + 1]!, q = at[i]!; g.quadraticCurveTo(q[0], q[1], (q[0] + n[0]) / 2, (q[1] + n[1]) / 2); } g.lineTo(...b); g.stroke(); }
  else if (m.t === "arrow") {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d < 1) return; const t = Math.atan2(b[1] - a[1], b[0] - a[0]), head = Math.min(32 * unit, d * 0.6), wing = (x: number) => [b[0] - head * Math.cos(t + x), b[1] - head * Math.sin(t + x)] as const;
    g.beginPath(); g.moveTo(...a); g.lineTo(b[0] - head * 0.6 * Math.cos(t), b[1] - head * 0.6 * Math.sin(t)); g.stroke(); g.beginPath(); g.moveTo(...b); g.lineTo(...wing(0.45)); g.lineTo(...wing(-0.45)); g.closePath(); g.fill(); g.lineWidth = 3 * unit; g.stroke();
  } else { g.font = `600 ${38 * unit}px -apple-system, "Segoe UI", system-ui, sans-serif`; g.textBaseline = "middle"; g.lineWidth = 7 * unit; g.strokeStyle = m.c === "#ffffff" ? "rgba(0,0,0,.65)" : "rgba(255,255,255,.92)"; g.strokeText(m.s ?? "", ...a); g.fillText(m.s ?? "", ...a); }
}

/** Fills a canvas that is `W` wide. */
export function draw(c: HTMLCanvasElement, p: Pic, l: Look, marks: Mark[], W: number) {
  const f = frame(p.w, p.h, l), k = W / f.W; c.width = Math.max(1, Math.round(W)); c.height = Math.max(1, Math.round(f.H * k));
  const g = c.getContext("2d")!; g.imageSmoothingQuality = "high"; g.scale(k, k);
  const cs = colours(l.back, p.own); if (cs.length) { if (cs.length === 1) g.fillStyle = cs[0]!; else { const s = g.createLinearGradient(0, 0, f.W, f.H); cs.forEach((x, i) => s.addColorStop(i / (cs.length - 1), x)); g.fillStyle = s; } g.fillRect(0, 0, f.W, f.H); }
  // A shadow does not follow the scale of the canvas.
  if (f.dark) { g.save(); g.shadowColor = `rgba(8,10,24,${f.dark})`; g.shadowBlur = f.blur * k; g.shadowOffsetY = f.drop * k; g.fillStyle = "#000"; rounded(g, f.x + 1, f.y + 1, p.w - 2, p.h - 2, f.r); g.fill(); g.restore(); }
  g.save(); if (f.dark || f.r) { rounded(g, f.x, f.y, p.w, p.h, f.r); g.clip(); } if (f.dark && !cs.length) g.clearRect(f.x, f.y, p.w, p.h); g.translate(f.x, f.y); g.drawImage(p.src, 0, 0, p.w, p.h);
  for (const m of marks) if (m.t === "hide") mark(g, p, m); for (const m of marks) if (m.t !== "hide") mark(g, p, m); g.restore();
}
/** The finished picture, as large as the original allows. */
export function finished(p: Pic, l: Look, marks: Mark[]): Promise<Blob> {
  const f = frame(p.w, p.h, l), c = document.createElement("canvas"); draw(c, p, l, marks, f.W * Math.min(1, 7000 / Math.max(f.W, f.H)));
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("The picture could not be made"))), "image/png"));
}
