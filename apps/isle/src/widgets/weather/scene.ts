// The harbour: a lighthouse on a cliff, a sailing boat, the sea and the grass of a dune, drawn in four colours with an
// ordered dither. Everything is worked out from numbers, there are no pictures. Each pixel gets a height between 0 (the
// darkest colour) and 3 (the lightest); the dither turns what lies between two colours into dots.
import { ease, mix, type Light, type Mark, type Mood, type Palette } from "./sky";

export interface Strip { /** 0 to 1 for each of the 24 hours */ bars: number[]; wet: boolean[]; /** the hour shown, with a fraction */ at: number; now: number; mark: Mark; /** left edge, width, base line and height, in pixels */ x: number; w: number; y: number; h: number }
export interface Shot {
  /** Seconds, for what moves. Stand still by never changing it. */
  t: number; hour: number; rise: number; set: number; mood: Mood; light: Light;
  /** The big number at the top right, how far it has appeared (0 to 1), and where. */
  digits?: { text: string; from: string; /** F or C, small, beside the degree sign */ unit?: string; k: number; x: number; y: number; s: number };
  strip?: Strip;
  /** Height of the dark ground at the bottom, in pixels. */
  ground: number;
  /** No lightning for people who asked for less motion. */
  calm?: boolean;
}

const BAYER = (() => { const b = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21]; return Float32Array.from(b, (v) => (v + 0.5) / 64); })();
/** The same number for the same place, between 0 and 1. */
export const hash = (x: number, y = 0) => { let n = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const noise = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return mix(mix(hash(i, j), hash(i + 1, j), a), mix(hash(i, j + 1), hash(i + 1, j + 1), a), b); };
const fbm = (x: number, y: number) => noise(x, y) * 0.55 + noise(x * 2.1 + 7, y * 2.1 + 3) * 0.3 + noise(x * 4.3 + 1, y * 4.3 + 9) * 0.15;

/** Strokes on a 10 by 16 field, drawn with a round brush: a number of Isle's own, soft and heavy. */
export const STROKES: Record<string, number[][]> = {
  "0": [[3, 1, 7, 1, 9, 4, 9, 12, 7, 15, 3, 15, 1, 12, 1, 4, 3, 1]], "1": [[2, 4, 5, 1, 5, 15], [2, 15, 8, 15]], "2": [[1, 4, 3, 1, 7, 1, 9, 4, 9, 6, 1, 15, 9, 15]],
  "3": [[1, 1, 9, 1, 5, 6.5, 8, 8, 9, 11, 7, 15, 3, 15, 1, 13]], "4": [[6.5, 1, 1, 10.5, 9, 10.5], [7, 7, 7, 15]], "5": [[9, 1, 2, 1, 1.5, 7, 6, 6.5, 9, 9, 9, 12, 6.5, 15, 3, 15, 1, 13.5]],
  "6": [[8, 1, 4, 3, 1, 8, 1, 12, 3, 15, 7, 15, 9, 12, 9, 10, 7, 7.5, 3, 7.5, 1, 10]], "7": [[1, 1, 9, 1, 4, 15]], "8": [[3, 1, 7, 1, 8.6, 3, 8.6, 5.4, 6.6, 7.6, 3.4, 7.6, 1.4, 5.4, 1.4, 3, 3, 1], [3.4, 7.6, 1, 10, 1, 13, 3, 15, 7, 15, 9, 13, 9, 10, 6.6, 7.6]],
  "9": [[9, 6, 7, 8.5, 3, 8.5, 1, 6, 1, 4, 3, 1, 7, 1, 9, 4, 9, 8, 6, 13, 2, 15]], "-": [[1, 8.5, 6, 8.5]], F: [[1, 15, 1, 1, 8, 1], [1, 7.5, 6.5, 7.5]], C: [[9, 4, 7, 1, 3, 1, 1, 4, 1, 12, 3, 15, 7, 15, 9, 12]],
  "°": [[2.4, 1, 4.2, 1, 5.4, 2.4, 5.4, 4, 4.2, 5.4, 2.4, 5.4, 1.2, 4, 1.2, 2.4, 2.4, 1]],
};
const ADV: Record<string, number> = { "1": 11, "-": 9, "°": 7 };
export const digitsWidth = (t: string, s: number) => [...t].reduce((n, c) => n + (ADV[c] ?? 12.5), 0) * s;
/** How wide the small F or C is beside the degree sign, with the space before it. */
export const unitWidth = (u: string, s: number) => (u === "C" ? 6.9 : 5.7) * s;
/** The pixels of a number, as a mask of its own size. */
export function letters(text: string, s: number, brush = 1.28): { w: number; h: number; on: Uint8Array } {
  const pad = Math.ceil(s * 1.6) + 1, w = Math.ceil(digitsWidth(text, s)) + pad * 2, h = Math.ceil(16 * s) + pad * 2, on = new Uint8Array(w * h), r = s * brush; let x0 = pad;
  for (const c of text) {
    for (const l of STROKES[c] ?? []) for (let i = 0; i + 3 < l.length; i += 2) {
      const ax = x0 + l[i]! * s, ay = pad + l[i + 1]! * s, bx = x0 + l[i + 2]! * s, by = pad + l[i + 3]! * s, dx = bx - ax, dy = by - ay, q = dx * dx + dy * dy || 1;
      for (let y = Math.max(0, Math.floor(Math.min(ay, by) - r)); y <= Math.min(h - 1, Math.max(ay, by) + r); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - r)); x <= Math.min(w - 1, Math.max(ax, bx) + r); x++) {
        const k = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / q)), ex = x - ax - dx * k, ey = y - ay - dy * k; if (ex * ex + ey * ey <= r * r) on[y * w + x] = 1;
      }
    }
    x0 += (ADV[c] ?? 12.5) * s;
  }
  return { w, h, on };
}

export class Scene {
  /** Which of the four colours each pixel has. */
  readonly px: Uint8Array;
  private v: Float32Array; private hz: number; private hills: Float32Array; private near: Float32Array; private cliff: Float32Array; private grass: Float32Array; private cache = new Map<string, ReturnType<typeof letters>>();
  /** Size of things: 1 for a scene 150 pixels wide. */
  private u: number; private lx: number; private ly = 0;
  constructor(readonly w: number, readonly h: number, ground: number, /** the lighthouse stands on a rock of its own, this far across; else on the cliff at the left */ rock = 0, /** the corner that carries words, in pixels: the sky is darker there */ private words: [number, number] = [0, 0]) {
    this.px = new Uint8Array(w * h); this.v = new Float32Array(w * h);
    const open = h - ground; this.hz = Math.round(open * 0.68); const hz = this.hz, u = (this.u = Math.min(w / 150, open / 96));
    this.hills = Float32Array.from({ length: w }, (_, x) => hz - u * (6 + 17 * fbm(x / (34 * u), 3) * (0.25 + 0.75 * ease(w * 0.18, w * 0.46, x) * (1 - ease(w * 0.5, w * 0.72, x))) + 3 * noise(x / (7 * u), 8)));
    this.near = Float32Array.from({ length: w }, (_, x) => hz - u * (12 * ease(w * 0.8, w, x) * (0.75 + 0.5 * noise(x / (9 * u), 20)) - 1.5));
    // The cliff rises from the water in steps and is flat on top, where the lighthouse stands.
    this.lx = Math.round(w * (rock || 0.24)); const from = this.lx + 21 * u;
    this.cliff = Float32Array.from({ length: w }, (_, x) => hz + u * 2 - u * (20 * ease(from, from - 13 * u, x - 4 * u * noise(x / (2.6 * u), 40)) * (rock ? ease(this.lx - 40 * u, this.lx - 25 * u, x + 4 * u * noise(x / (2.6 * u), 41)) : 1) + (rock ? 0 : 4) * ease(this.lx - 6 * u, 0, x) + 1.6 * noise(x / (5 * u), 44) - (rock ? 1.6 : 0)));
    this.ly = Math.round(this.cliff[this.lx]!);
    this.grass = Float32Array.from({ length: w }, (_, x) => { const e = Math.abs(x / w - 0.52) * 2, blade = hash(x, 5) ** 3; return open - u * (2 + 11 * e * e + (3 + 9 * e) * blade + 2 * noise(x / (11 * u), 60)); });
  }

  private set(x: number, y: number, v: number) { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.v[y * this.w + x] = v; }
  private box(x: number, y: number, w: number, h: number, v: number) { for (let j = Math.round(y); j < Math.round(y + h); j++) for (let i = Math.round(x); i < Math.round(x + w); i++) this.set(i, j, v); }
  private line(ax: number, ay: number, bx: number, by: number, v: number, r = 0) { const n = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)))); for (let i = 0; i <= n; i++) { const x = mix(ax, bx, i / n), y = mix(ay, by, i / n); for (let k = -r; k <= r; k++) this.set(x + k, y, v); } }

  /** Where the sun or the moon is. */
  private body(s: Shot) {
    const day = s.hour >= s.rise - 0.5 && s.hour <= s.set + 0.5, k = day ? (s.hour - s.rise) / (s.set - s.rise) : (((s.hour - s.set + 24) % 24) / (24 - s.set + s.rise));
    return { day, x: this.w * mix(0.42, 0.76, k), y: this.hz - 4 * this.u + (day ? 26 * this.u * Math.max(ease(s.set, s.set + 0.5, s.hour), 1 - ease(s.rise - 0.5, s.rise, s.hour)) : 0) - Math.sin(Math.PI * Math.min(1.04, Math.max(-0.04, k))) * this.hz * (day ? 0.52 : 0.5), r: this.u * (day ? 9 + 3 * (s.light.dawn + s.light.dusk) : 7.4) };
  }

  draw(s: Shot): Uint8Array {
    const { w, h, v, hz, u } = this, m = s.mood, l = s.light, up = 1 - l.night, t = s.t, low = l.dawn + l.dusk, b = this.body(s), fine = 1 - ease(0.55, 0.95, m.cloud), W = 0.25 + m.wind;
    const top = mix(0.12, 1.02, up) + m.cloud * 0.25 * up, bot = mix(1.25, 2.15, up) - m.rain * 0.35;
    const bolt = m.storm > 0.4 && !s.calm ? this.bolt(t) : null, flash = bolt ? bolt.power * 0.8 : 0, open = h - s.ground;

    // Sky, with the light around the sun, and the clouds in it.
    const glow = fine * (b.day ? mix(1, 1.25, low) : 0.85), gr = u * (b.day ? mix(20, 34, low) : 19), sky = new Float32Array(hz);
    for (let y = 0; y < hz; y++) sky[y] = mix(top, bot, (y / hz) ** 1.35) + flash;
    const cx = t * (0.35 + m.wind * 2.4), over = ease(0.55, 0.95, m.cloud);
    for (let y = 0; y < hz; y++) for (let x = 0, o = y * w; x < w; x++, o++) {
      const d = Math.hypot(x - b.x, (y - b.y) * 1.08); let c = sky[y]! + glow * Math.exp(-Math.max(0, d - b.r) / gr);
      if (over > 0) { const n = fbm((x + cx) / (30 * u), y / (11 * u)), n2 = fbm((x + cx) / (30 * u) + 0.05, (y - 3 * u) / (11 * u)); c = mix(c, mix(0.5, 1.45, up) + (n - 0.5) * 2.3 + (n - n2) * 4 + flash - m.storm * 0.35, over); }
      v[o] = c;
    }
    if (l.night > 0.3 && fine > 0.2) for (let i = 0; i < 70; i++) {
      const x = hash(i, 1) * w, y = hash(i, 2) * hz * 0.86, on = Math.sin(t * (0.6 + hash(i, 3) * 1.6) + i * 2.1); if (hash(i, 4) > fine * l.night || on < -0.55) continue;
      this.set(x, y, i % 9 ? (i % 3 ? 2 : 3) : 3); if (i % 9 === 0 && on > 0.25) { this.set(x - 1, y, 2); this.set(x + 1, y, 2); this.set(x, y - 1, 2); this.set(x, y + 1, 2); }
    }
    if (fine > 0.12) this.disc(b.x, b.y, b.r, b.day);
    this.puffs(m, cx, up, flash);
    if (up > 0.6 && m.rain < 0.1 && m.snow < 0.1 && m.fog < 0.5) this.gulls(t);
    if (bolt && bolt.power > 0.25) this.strike(bolt.seed);

    // Far hills, lighter the further away they are, then the nearer shore on the left.
    for (let x = 0; x < w; x++) {
      for (let y = Math.max(0, Math.round(this.hills[x]!)); y < hz; y++) v[y * w + x] = mix(0.75, 1.45, up) + (y - this.hills[x]!) / (26 * u) + (noise(x / (4 * u), y / (3 * u)) - 0.5) * 0.7 + flash * 0.5;
      for (let y = Math.max(0, Math.round(this.near[x]!)); y < hz; y++) v[y * w + x] = mix(0.25, 0.62, up) + (hash(x >> 1, y >> 1) - 0.5) * 0.7;
    }
    this.sea(s, b, sky, fine, W, flash);
    this.land(s, up, flash);
    this.boat(s);
    const [ww, wh] = this.words; for (let y = 0; y < Math.min(wh * 1.4, open); y++) for (let x = 0; x < ww * 1.35; x++) { const k = (1 - ease(ww * 0.7, ww * 1.35, x)) * (1 - ease(wh * 0.75, wh * 1.4, y)); v[y * w + x]! -= k * mix(0.35, 1.05, up); }
    if (m.fog > 0.02) for (let y = 0; y < open; y++) { const band = Math.exp(-(((y - hz * 0.92) / (hz * 0.5)) ** 2)); for (let x = 0, o = y * w; x < w; x++, o++) { const n = fbm((x + t * 2.2) / (40 * u), y / (9 * u)); v[o] = mix(v[o]!, mix(1.05, 2.3, up), m.fog * band * (0.45 + 0.75 * n)); } }
    if (m.rain > 0.02) this.rain(s, open);
    if (m.snow > 0.02) this.snow(s, open);
    this.dune(s, open, up);
    if (s.strip) this.strip(s.strip);
    if (s.digits) this.number(s.digits);
    // From heights to the four colours. Flat parts stay flat: only what lies clearly between two colours gets dots.
    for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o++) { const c = Math.min(3, Math.max(0, v[o]!)), f = Math.floor(c), e = (c - f - 0.12) / 0.76; this.px[o] = Math.min(3, f + (e > BAYER[(y & 7) * 8 + (x & 7)]! ? 1 : 0)); }
    return this.px;
  }

  private disc(cx: number, cy: number, r: number, sun: boolean) {
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      if (y >= this.hz || Math.hypot(x - cx, y - cy) > r) continue;
      const p = (dx: number, dy: number, q: number) => Math.hypot(x - cx - dx * r, y - cy - dy * r) < q * r;
      this.set(x, y, !sun && (p(-0.35, -0.3, 0.27) || p(0.32, 0.12, 0.2) || p(-0.12, 0.48, 0.16) || p(0.2, -0.55, 0.12)) ? 2 : 3);
    }
  }
  /** Fair-weather clouds: round on top, flat below. */
  private puffs(m: Mood, cx: number, up: number, flash: number) {
    const many = ease(0.12, 0.4, m.cloud) * (1 - ease(0.7, 0.95, m.cloud)); if (many <= 0.02) return; const { u, w, hz } = this;
    for (let i = 0; i < 4; i++) {
      if (i / 4 > many) break; const span = w + 70 * u, x0 = ((hash(i, 70) * span + i * span * 0.27 + cx * (0.5 + 0.2 * i)) % span) - 35 * u, y0 = hz * (0.42 + 0.13 * i), k = u * (0.75 + 0.25 * hash(i, 71));
      const balls = [[-15, 0, 5], [-8, -4, 8], [1, -7, 10], [10, -3, 8], [17, 0, 5]] as const;
      for (let y = Math.floor(y0 - 18 * k); y <= y0; y++) for (let x = Math.floor(x0 - 23 * k); x <= x0 + 23 * k; x++) {
        let top = 9; for (const [bx, by, r] of balls) { const d = Math.hypot(x - x0 - bx * k, y - y0 - by * k) / (r * k); if (d < 1) top = Math.min(top, (y - (y0 + (by - r) * k)) / (r * 2 * k)); }
        if (top < 9) this.set(x, y, mix(1.55, 3, up) - top * mix(0.9, 1.15, up) + flash);
      }
    }
  }
  private gulls(t: number) {
    const { u, w, hz } = this; for (let i = 0; i < 3; i++) {
      const x = ((t * 3.2 + i * 9 * u) % (w * 1.3)) - w * 0.1, y = hz * (0.5 + 0.06 * i) + Math.sin(t * 0.7 + i) * 3 * u, f = Math.sin(t * 5 + i * 2) > 0 ? 1 : 0, s = Math.max(1, Math.round(1.6 * u));
      for (let k = 1; k <= s + 1; k++) { this.set(x - k, y - (f ? Math.min(k, s) : k > 1 ? 0 : 1) + 1, 0); this.set(x + k, y - (f ? Math.min(k, s) : k > 1 ? 0 : 1) + 1, 0); } this.set(x, y + 1, 0);
    }
  }
  /** Lightning comes in its own time: every few seconds, two quick lights and gone. */
  private bolt(t: number): { power: number; seed: number } | null {
    const every = 6.5, seed = Math.floor(t / every), a = t - seed * every - hash(seed, 80) * 3.5; if (a < 0 || a > 0.75) return null;
    return { seed, power: a < 0.12 ? 1 : a < 0.24 ? 0.35 : a < 0.4 ? 0.9 : 1 - ease(0.4, 0.75, a) };
  }
  private strike(seed: number) {
    const { w, hz, u } = this; let x = w * (0.42 + 0.14 * hash(seed, 81)), y = hz * 0.1; const end = hz - 2 * u;
    for (let i = 0; y < end; i++) {
      const nx = x + (hash(seed, 90 + i) - 0.5) * 17 * u, ny = Math.min(end, y + (4 + 9 * hash(seed, 120 + i)) * u); this.line(x, y, nx, ny, 3, y < hz * 0.6 && u > 0.8 ? 1 : 0);
      if (i % 2 === 1 && y < hz * 0.75) { const sx = hash(seed, 150 + i) > 0.5 ? 1 : -1, mx = nx + sx * 9 * u, my = ny + 6 * u; this.line(nx, ny, mx, my, 3); this.line(mx, my, mx + sx * 3 * u, my + 8 * u, 3); }
      x = nx; y = ny;
    }
  }

  private sea(s: Shot, b: { x: number; y: number; r: number; day: boolean }, sky: Float32Array, fine: number, W: number, flash: number) {
    const { w, hz, v, u } = this, open = this.h - s.ground, t = s.t, up = 1 - s.light.night, height = (hz - b.y) / hz, path = fine * ease(-0.12, 0.05, height);
    for (let y = hz; y < open; y++) {
      const q = (y - hz) / Math.max(1, open - hz), base = sky[Math.max(0, Math.round(hz - 1 - (y - hz) * 1.7))]! - 0.42 - q * mix(0.2, 0.5, up), near = 0.16 + q, half = b.r * (0.55 + q * 1.9);
      for (let x = 0, o = y * w; x < w; x++, o++) {
        // Waves are long and flat far away, shorter and rougher close by.
        const n = noise((x + t * (2 + 7 * W) * near) / (20 * u * near + 3), (y - t * 0.9 * W) / (0.9 + 2.2 * q * u)); let c = base + (n - 0.5) * (0.85 + 1.5 * W * (0.35 + q));
        if (n > 0.86 - 0.16 * W && q > 0.05) c += 0.7 * mix(0.6, 1, up);
        const d = Math.abs(x - b.x + (noise(y * 0.9, t * 1.6) - 0.5) * 7 * u * q); if (path > 0 && d < half) { const g = noise((x + 40 * Math.sin(y)) / (5 * u * near + 1.5), y * 1.7 + t * 1.3); if (g > 0.34 + 0.4 * (d / half) ** 2 + (1 - path) * 0.4) c = 3; }
        v[o] = c + flash * 0.4;
      }
    }
    for (let x = 0; x < w; x++) v[hz * w + x] = Math.max(0, v[hz * w + x]! - 0.9);
  }

  private land(s: Shot, up: number, flash: number) {
    const { w, hz, v, u, lx, ly } = this, white = ease(0.2, 0.9, s.mood.snow), dark = s.light.night, open = this.h - s.ground;
    for (let x = 0; x < w; x++) { const c = Math.round(this.cliff[x]!), foot = hz + Math.round(u * (1.5 + 2.4 * noise(x / (4 * u), 47))); if (c >= hz) continue;
      for (let y = Math.max(0, c); y < Math.min(foot, open); y++) {
        const deep = y - c, rock = noise(x / (3.2 * u), y / (7 * u)) + 0.4 * noise(x / (1.4 * u), y / (2.6 * u)); v[y * w + x] = deep < 2.4 * u ? (white > 0.05 ? mix(0.4, 3, white) : 0.2 + 0.7 * up * hash(x, y)) : mix(0.1, 0.55, up) + (rock - 0.7) * mix(0.8, 2.1, up) + flash * 0.5;
      }
      // What the water gives back of it, broken by the waves.
      for (let y = foot; y < Math.min(open, foot + (hz - c) * 0.8); y++) if (noise((x + s.t * 3) / (6 * u), y * 0.8 - s.t) < 0.66) v[y * w + x] = Math.min(v[y * w + x]!, mix(0.2, 0.75, up));
    }
    // The keeper's cottage.
    const hw = 13 * u, hx = lx - 9 * u - hw, hh = 5.4 * u, hy = Math.min(this.cliff[Math.min(w - 1, Math.round(hx))]!, this.cliff[Math.min(w - 1, Math.round(hx + hw))]!) + 1.5 * u - hh, wall = mix(0.95, 2.85, up);
    this.box(hx, hy, hw, hh, wall); for (let i = 0; i <= 5 * u; i++) this.box(hx - 1.2 * u + i * 0.8, hy - i, hw + 2.4 * u - i * 1.6, 1, white > 0.3 ? 3 : 0.25 + (i % 3 === 1 ? 0.35 * up : 0));
    this.box(hx + hw * 0.72, hy - 7.4 * u, 2 * u, 4 * u, white > 0.3 ? 1 : 0.2);
    const lit = dark > 0.35 || s.mood.storm > 0.5 ? 3 : 0.4, pane = Math.max(1, Math.round(1.9 * u)); this.box(hx + 2 * u, hy + 1.6 * u, pane, pane, lit); this.box(hx + 6 * u, hy + 1.6 * u, pane, pane, lit); this.box(hx + 9.8 * u, hy + 1.6 * u, 1.8 * u, 3.8 * u, 0.2);
    for (let i = 0; i < 9; i++) { const a = i * 1.5 + ((s.t * 2.2) % 1.5); if (hash(i, Math.floor(s.t * 1.5)) > 0.25) this.box(hx + hw * 0.78 + (Math.sin(a * 0.8 + s.t * 0.5) * 1.2 + a * s.mood.wind * 1.8) * u, hy - 8.6 * u - a * u, 1 + a * 0.12, 1, mix(1.6, 2.7, up)); }
    // The lighthouse: narrower towards the top, two dark bands, a gallery and the lamp.
    const H = 23 * u, bot = 4.3 * u, tip = 2.8 * u, y0 = ly + 2 * u;
    for (let i = 0; i < H; i++) { const k = i / H, r = mix(bot, tip, k), y = y0 - i, band = (k > 0.24 && k < 0.44) || (k > 0.66 && k < 0.84); for (let x = -r; x <= r; x++) this.set(lx + x, y, band ? (x > r * 0.35 ? 0 : mix(0.3, 0.9, up)) : (x > r * 0.35 ? mix(0.9, 1.9, up) : mix(1.9, 3, up))); }
    const g = y0 - H; this.box(lx - 4 * u, g - 1.2 * u, 8 * u + 1, 1.4 * u, 0); this.box(lx - 2 * u, g - 5.2 * u, 4 * u + 1, 4.2 * u, 0.2); for (let i = 0; i < 3 * u; i++) this.box(lx - 2.8 * u + i, g - 5.2 * u - i, 5.6 * u + 1 - 2 * i, 1, 0);
    const on = dark > 0.3 || s.mood.fog > 0.5 || s.mood.storm > 0.4 || s.mood.rain > 0.7, ly2 = g - 3 * u; this.box(lx - 1 * u, g - 4.6 * u, 2 * u + 1, 3 * u, on ? 3 : mix(1.2, 2, up)); if (on) this.beam(s, lx, ly2, dark);
  }
  /** Two beams on opposite sides, turning: wide when they point at you, a needle from the side. */
  private beam(s: Shot, x0: number, y0: number, dark: number) {
    const a = s.t * 0.75, { w, u, v, hz } = this, power = (0.55 + 0.75 * dark) * (0.8 + 0.5 * Math.max(s.mood.fog, s.mood.rain * 0.6));
    for (const side of [0, Math.PI]) {
      const c = Math.cos(a + side), f = Math.sin(a + side), len = Math.abs(c) * w * 1.05; if (len < 6 * u) { if (f > 0) for (let y = -6 * u; y <= 6 * u; y++) for (let x = -6 * u; x <= 6 * u; x++) { const d = Math.hypot(x, y) / (6 * u); if (d < 1) { const px = Math.round(x0 + x), py = Math.round(y0 + y); if (px >= 0 && px < w && py >= 0) v[py * w + px]! += (1 - d) * 2.4; } } continue; }
      const dir = Math.sign(c); for (let i = 2 * u; i < len; i++) { const x = Math.round(x0 + dir * i); if (x < 0 || x >= w) break; const r = (0.6 + i * 0.085) * u ** 0.2 * (1 + 0.3 * f), k = (1 - i / len) ** 0.8 * power; for (let y = Math.ceil(-r); y <= r; y++) { const py = Math.round(y0 + y - i * 0.05); if (py >= 0 && py < hz) v[py * w + x]! += k * (1 - (Math.abs(y) / (r + 0.5)) ** 2) * 1.5; } }
    }
  }
  private boat(s: Shot) {
    const { u, w, hz } = this, out = 1 - ease(0.25, 0.6, Math.max(s.mood.rain, s.mood.storm, s.mood.wind - 0.2)); if (out < 0.5) return;
    const x = w * 0.58 + Math.sin(s.t * 0.05 + 1) * w * 0.1, y = hz + 8 * u + Math.sin(s.t * 1.1) * 0.7, lean = Math.sin(s.t * 0.9) * 0.8, up = 1 - s.light.night;
    for (let i = 0; i < 2.6 * u; i++) this.box(x - 7 * u + i * 1.1, y + i, 14 * u - i * 2.4, 1, i < 1 ? mix(2, 3, up) : 0.1);
    for (let i = 0; i < 14 * u; i++) { const k = i / (14 * u), sx = x + lean * k; this.set(sx, y - i, 0); this.box(sx + 1, y - i, (1 - k) * 6.4 * u, i > 1.5 * u ? 1 : 0, mix(1.7, 3, up)); if (k < 0.8) { const jib = (1 - k / 0.8) * 5 * u; this.box(sx - jib, y - i, jib, i > 1.5 * u ? 1 : 0, mix(1.2, 2.2, up)); } }
    if (up < 0.5) this.box(x - 1, y - 14.6 * u, 2, 2, 3);
    for (let i = 1; i < 9 * u; i++) if (noise(i, s.t * 2) > 0.42) this.box(x - 4 * u + Math.sin(i + s.t * 2) * 1.4 * u, y + 2.6 * u + i, 8 * u * (1 - i / (11 * u)), 1, i < 3 * u ? 0.3 : mix(1.4, 2.4, up));
  }

  private rain(s: Shot, open: number) {
    const { w, u } = this, t = s.t, m = s.mood, n = Math.round((w * open) / 210 * m.rain), slant = 0.18 + 0.5 * m.wind;
    for (let i = 0; i < n; i++) { const fall = 78 + 44 * hash(i, 31), len = (3 + 4 * hash(i, 32)) * Math.max(1, u), p = (hash(i, 33) * open + t * fall * u) % (open + len), lane = Math.floor((hash(i, 33) * open + t * fall * u) / (open + len)), x = hash(i, 34 + lane) * w * 1.3 - p * slant; for (let k = 0; k < len; k++) this.set(((x + k * slant) % w + w) % w, p - k, 3); }
    const rings = Math.round(16 * m.rain); for (let i = 0; i < rings; i++) { const life = t * 1.3 + hash(i, 36), g = Math.floor(life), k = life - g, y = this.hz + 4 * u + hash(i + g * 31, 37) * (open - this.hz - 5 * u), r = (1 + 6 * k) * u * (0.4 + (y - this.hz) / (open - this.hz)), x = hash(i + g * 31, 38) * w; if (k > 0.8) continue; for (let a = 0; a < 6.28; a += 0.8 / Math.max(1.5, r)) this.set(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.34, 3); }
  }
  private snow(s: Shot, open: number) {
    const { w, u } = this, n = Math.round((w * open) / 130 * s.mood.snow); for (let i = 0; i < n; i++) { const big = i % 4 === 0, y = (hash(i, 41) * open + s.t * (big ? 13 : 8) * u) % open, x = (((hash(i, 42) * w + Math.sin(s.t * 0.8 + i) * 3 * u - s.t * s.mood.wind * 26 * u) % w) + w) % w; this.set(x, y, 3); if (big) { this.set(x + 1, y, 3); this.set(x, y + 1, 3); this.set(x + 1, y + 1, 3); } }
  }
  private dune(s: Shot, open: number, up: number) {
    const { w, h, u, v } = this, white = ease(0.3, 0.95, s.mood.snow);
    for (let x = 0; x < w; x++) {
      const y0 = this.grass[x]!, tall = open - y0; for (let y = Math.floor(y0); y < open; y++) { const k = (open - y) / tall, sway = Math.round(Math.sin(s.t * (1.4 + s.mood.wind * 3) + x * 0.09) * k * k * (0.8 + 3.4 * s.mood.wind) * u); this.set(x + sway, y, white > 0.05 && k > 0.55 ? 3 * white : 0); }
    }
    for (let y = open; y < h; y++) v.fill(0, y * w, (y + 1) * w);
    // A few long stems with ears stand in front.
    for (const [i, f] of [0.05, 0.1, 0.135, 0.93, 0.965].entries()) { const x = w * f, H = (13 + 9 * hash(i, 51)) * u, y = open - 6 * u; for (let k = 0; k < H; k++) { const q = k / H, sway = Math.sin(s.t * (1.2 + 2 * s.mood.wind) + i) * q * q * (1.2 + 6 * s.mood.wind) * u; this.set(x + sway, y - k, 0); if (q > 0.68 && q < 0.95) { this.set(x + sway - 1, y - k, 0); this.set(x + sway + 1, y - k, 0); } } }
    void up;
  }

  private strip(p: Strip) {
    const step = p.w / 24, bw = Math.max(1, Math.round(step * 0.6)), sel = Math.floor(p.at), big = Math.max(4, Math.round(Math.min(step * 1.05, p.h * 0.44))), cx = Math.round(p.x + (p.at + 0.5) * step - 0.5);
    for (let i = 0; i < 24; i++) { const x = Math.round(p.x + i * step + (step - bw) / 2), H = Math.max(1, Math.round(1 + p.bars[i]! * (p.h - 1))); if (Math.abs(x + bw / 2 - cx) < big + bw / 2 && i !== sel + 99) { this.box(x, p.y - 1, bw, 1, 1); continue; } this.box(x, p.y - H, bw, H, i < p.now ? 2 : p.wet[i] ? 1.46 : 1.0001); if (p.wet[i]) for (let y = p.y - H; y < p.y; y++) for (let k = 0; k < bw; k++) if ((x + k + y) & 1) this.set(x + k, y, 0); }
    this.mark(p.mark, cx, p.y - big - 1, big);
  }
  private mark(m: Mark, cx: number, cy: number, r: number) {
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
      const a = x / r, b = y / r, d = Math.hypot(a, b); let on = false;
      if (m === "sun") on = d <= 1.02; else if (m === "moon") on = d <= 1.02 && Math.hypot(a - 0.5, b + 0.34) > 0.82;
      else if (m === "drop") on = b > 0 ? Math.hypot(a, b - 0.22) <= 0.8 : Math.abs(a) <= (b + 1) * 0.72;
      else if (m === "cloud") on = b < 0.55 && (Math.hypot(a + 0.42, b - 0.18) < 0.46 || Math.hypot(a - 0.02, b + 0.12) < 0.56 || Math.hypot(a - 0.52, b - 0.2) < 0.42 || (b > 0.15 && Math.abs(a) < 0.6));
      else if (m === "bolt") on = b < 0.12 ? a > -0.5 - b * 0.35 && a < 0.25 - b * 0.4 && b > -1 : b < 0.3 ? a > -0.35 && a < 0.6 : a > -0.42 && a < 0.6 - (b - 0.3) * 1.35;
      else on = d <= 1.02 && (Math.abs(a) < 0.13 || Math.abs(b) < 0.13 || Math.abs(Math.abs(a) - Math.abs(b)) < 0.15);
      if (on) this.set(cx + x, cy + y, 3);
    }
  }
  /** One number dissolves into the next, dot by dot. */
  private number(d: NonNullable<Shot["digits"]>) {
    const one = (text: string, k: number, late: boolean) => {
      const key = `${text}/${d.s}`; let g = this.cache.get(key); if (!g) { if (this.cache.size > 60) this.cache.clear(); this.cache.set(key, (g = letters(text, d.s))); }
      const x0 = Math.round(d.x - g.w - (d.unit ? unitWidth(d.unit, d.s) : 0)), y0 = Math.round(d.y), sh = Math.max(1, Math.round(d.s * 0.75)), on = (x: number, y: number) => k >= 1 || (late ? BAYER[(y & 7) * 8 + (x & 7)]! < k : BAYER[(y & 7) * 8 + (x & 7)]! >= 1 - k);
      for (const [dx, val] of [[sh, 0], [0, 3]] as const) for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) if (g.on[y * g.w + x] && on(x, y)) this.set(x0 + x + dx, y0 + y + dx, val);
    };
    if (d.unit) {
      const s = d.s * 0.56, key = `u${d.unit}/${d.s}`; let g = this.cache.get(key); if (!g) this.cache.set(key, (g = letters(d.unit, s, 1.5)));
      const small = Math.ceil(s * 1.6) + 1, pad = Math.ceil(d.s * 1.6) + 1, x0 = Math.round(d.x - pad - unitWidth(d.unit, d.s) + 0.8 * d.s - small), y0 = Math.round(d.y) + pad - small, sh = Math.max(1, Math.round(d.s * 0.5));
      for (const [dx, val] of [[sh, 0], [0, 3]] as const) for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) if (g.on[y * g.w + x]) this.set(x0 + x + dx, y0 + y + dx, val);
    }
    if (d.k < 1 && d.from && d.from !== d.text) one(d.from, 1 - d.k, false); one(d.text, d.from === d.text ? 1 : d.k, true);
  }
}

/** Colour numbers to a picture. */
export function paint(px: Uint8Array, pal: Palette, out: Uint8ClampedArray) {
  const c = pal.map((p) => (255 << 24) | (Math.round(p[2]) << 16) | (Math.round(p[1]) << 8) | Math.round(p[0])), o = new Uint32Array(out.buffer, out.byteOffset, px.length);
  for (let i = 0; i < px.length; i++) o[i] = c[px[i]!]!;
}
