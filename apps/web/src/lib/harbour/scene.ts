// The harbour of the app's Harbour theme, for the website: a lighthouse on a rock, a sailing boat and the sea, drawn in four
// colours with an ordered dither. Taken over from apps/isle/src/widgets/weather/scene.ts, without its numbers, hour strip and
// bad weather. Each pixel gets a height between 0 (the darkest colour) and 3 (the lightest); the dither turns what lies
// between two colours into dots. Nothing here is a picture file.
import { ease, mix, type Light, type Palette } from "./sky";

export interface Shot { /** seconds, for what moves */ t: number; hour: number; rise: number; set: number; light: Light; /** 0 to 1 */ snow: number }
const CLOUD = 0.3, WIND = 0.2;

const BAYER = (() => { const b = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21]; return Float32Array.from(b, (v) => (v + 0.5) / 64); })();
/** The same number for the same place, between 0 and 1. */
export const hash = (x: number, y = 0) => { let n = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const noise = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return mix(mix(hash(i, j), hash(i + 1, j), a), mix(hash(i, j + 1), hash(i + 1, j + 1), a), b); };
const fbm = (x: number, y: number) => noise(x, y) * 0.55 + noise(x * 2.1 + 7, y * 2.1 + 3) * 0.3 + noise(x * 4.3 + 1, y * 4.3 + 9) * 0.15;

export class Scene {
  /** Which of the four colours each pixel has. */
  readonly px: Uint8Array;
  readonly hz: number; readonly cliff: Float32Array; private v: Float32Array; private hills: Float32Array; private near: Float32Array;
  /** Size of things: 1 for a scene 150 pixels wide. */
  readonly u: number; readonly lx: number; private ly = 0;
  constructor(readonly w: number, readonly h: number, /** how far across the lighthouse stands, 0 to 1 */ rock: number, /** and the sun or moon, and the boat */ private sunAt: number, private boatAt: number, /** words stand in the sky: it is one flat colour, and everything else stays low or beside them */ private words = false) {
    this.px = new Uint8Array(w * h); this.v = new Float32Array(w * h);
    const open = h, slim = w < 310, u = (this.u = words ? (slim ? Math.min(1.35, w / 150) : Math.min(w / (w < 430 ? 200 : 160), open / 116)) : Math.min(w / 150, open / 96));
    this.hz = Math.round(words ? (slim ? open - 24 * u : open * 0.83) : open * 0.68); const hz = this.hz;
    this.hills = Float32Array.from({ length: w }, (_, x) => hz - u * (words ? 1 - ease(0.16, 0.3, Math.min(x, w - x) / w) : 1) * (6 + 17 * fbm(x / (34 * u), 3) * (0.25 + 0.75 * ease(w * 0.18, w * 0.46, x) * (1 - ease(w * 0.5, w * 0.72, x))) + 3 * noise(x / (7 * u), 8)));
    this.near = Float32Array.from({ length: w }, (_, x) => hz - u * (12 * ease(w * 0.8, w, x) * (0.75 + 0.5 * noise(x / (9 * u), 20)) - 1.5));
    // The cliff rises from the water in steps and is flat on top, where the lighthouse stands.
    this.lx = Math.round(w * (rock || 0.24)); const from = this.lx + 21 * u;
    this.cliff = Float32Array.from({ length: w }, (_, x) => hz + u * 2 - u * (20 * ease(from, from - 13 * u, x - 4 * u * noise(x / (2.6 * u), 40)) * (rock ? ease(this.lx - 40 * u, this.lx - 25 * u, x + 4 * u * noise(x / (2.6 * u), 41)) : 1) + (rock ? 0 : 4) * ease(this.lx - 6 * u, 0, x) + 1.6 * noise(x / (5 * u), 44) - (rock ? 1.6 : 0)));
    this.ly = Math.round(this.cliff[this.lx]!);
  }

  private set(x: number, y: number, v: number) { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.v[y * this.w + x] = v; }
  private box(x: number, y: number, w: number, h: number, v: number) { for (let j = Math.round(y); j < Math.round(y + h); j++) for (let i = Math.round(x); i < Math.round(x + w); i++) this.set(i, j, v); }
  private line(ax: number, ay: number, bx: number, by: number, v: number, r = 0) { const n = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)))); for (let i = 0; i <= n; i++) { const x = mix(ax, bx, i / n), y = mix(ay, by, i / n); for (let k = -r; k <= r; k++) this.set(x + k, y, v); } }

  /** Where the sun or the moon is. */
  private body(s: Shot) {
    const day = s.hour >= s.rise - 0.5 && s.hour <= s.set + 0.5, k = day ? (s.hour - s.rise) / (s.set - s.rise) : (((s.hour - s.set + 24) % 24) / (24 - s.set + s.rise));
    return { day, x: this.w * (this.sunAt + (k - 0.5) * 0.08), y: this.hz - 4 * this.u + (day ? 26 * this.u * Math.max(ease(s.set, s.set + 0.5, s.hour), 1 - ease(s.rise - 0.5, s.rise, s.hour)) : 0) - Math.sin(Math.PI * Math.min(1.04, Math.max(-0.04, k))) * (this.words ? (this.w < 310 ? 26 : 40) * this.u : this.hz * (day ? 0.52 : 0.5)), r: this.u * (day ? 9 + 3 * (s.light.dawn + s.light.dusk) : 7.4) };
  }

  draw(s: Shot): Uint8Array {
    const { w, h, v, hz, u } = this, l = s.light, up = 1 - l.night, t = s.t, low = l.dawn + l.dusk, b = this.body(s), fine = 1 - ease(0.55, 0.95, CLOUD), W = 0.25 + WIND;
    const top = mix(0.12, 1.02, up) + CLOUD * 0.25 * up, bot = mix(1.25, 2.15, up);
    const open = h;

    // Sky, with the light around the sun, and the clouds in it.
    const glow = fine * (b.day ? mix(1, 1.25, low) : 0.85), gr = u * (this.words ? 7 : b.day ? mix(20, 34, low) : 19), sky = new Float32Array(hz);
    for (let y = 0; y < hz; y++) sky[y] = this.words ? mix(up > 0.5 ? 1 : 0, bot, ease(hz - 3.5 * u, hz + u, y)) : mix(top, bot, (y / hz) ** 1.35);
    const cx = t * (0.35 + WIND * 2.4), over = ease(0.55, 0.95, CLOUD);
    for (let y = 0; y < hz; y++) for (let x = 0, o = y * w; x < w; x++, o++) {
      const d = Math.hypot(x - b.x, (y - b.y) * 1.08); let c = sky[y]! + glow * Math.exp(-Math.max(0, d - b.r) / gr);
      if (over > 0) { const n = fbm((x + cx) / (30 * u), y / (11 * u)), n2 = fbm((x + cx) / (30 * u) + 0.05, (y - 3 * u) / (11 * u)); c = mix(c, mix(0.5, 1.45, up) + (n - 0.5) * 2.3 + (n - n2) * 4, over); }
      v[o] = c;
    }
    if (l.night > 0.3 && fine > 0.2) for (let i = 0; i < 70; i++) {
      const x = hash(i, 1) * w, y = hash(i, 2) * hz * 0.86, on = Math.sin(t * (0.6 + hash(i, 3) * 1.6) + i * 2.1); if (hash(i, 4) > fine * l.night || on < -0.55 || (this.words && (y < 26 || Math.abs(x / w - 0.5) < (w < 310 ? 0.5 : 0.31)))) continue;
      this.set(x, y, i % 9 ? (i % 3 ? 2 : 3) : 3); if (i % 9 === 0 && on > 0.25) { this.set(x - 1, y, 2); this.set(x + 1, y, 2); this.set(x, y - 1, 2); this.set(x, y + 1, 2); }
    }
    if (fine > 0.12) this.disc(b.x, b.y, b.r, b.day);
    if (!this.words) this.puffs(cx, up);
    if (up > 0.6 && s.snow < 0.1) this.gulls(t);

    // Far hills, lighter the further away they are, then the nearer shore on the left.
    for (let x = 0; x < w; x++) {
      for (let y = Math.max(0, Math.round(this.hills[x]!)); y < hz; y++) v[y * w + x] = mix(0.75, 1.45, up) + (y - this.hills[x]!) / (26 * u) + (noise(x / (4 * u), y / (3 * u)) - 0.5) * 0.7;
      for (let y = Math.max(0, Math.round(this.near[x]!)); y < hz; y++) v[y * w + x] = mix(0.25, 0.62, up) + (hash(x >> 1, y >> 1) - 0.5) * 0.7;
    }
    this.sea(s, b, sky, fine, W);
    this.land(s, up);
    this.boat(s);
    if (s.snow > 0.02) this.snow(s, open);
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
  private puffs(cx: number, up: number) {
    const many = ease(0.12, 0.4, CLOUD) * (1 - ease(0.7, 0.95, CLOUD)); if (many <= 0.02) return; const { u, w, hz } = this;
    for (let i = 0; i < 4; i++) {
      if (i / 4 > many) break; const span = w + 70 * u, x0 = ((hash(i, 70) * span + i * span * 0.27 + cx * (0.5 + 0.2 * i)) % span) - 35 * u, y0 = hz * (0.42 + 0.13 * i), k = u * (0.75 + 0.25 * hash(i, 71));
      const balls = [[-15, 0, 5], [-8, -4, 8], [1, -7, 10], [10, -3, 8], [17, 0, 5]] as const;
      for (let y = Math.floor(y0 - 18 * k); y <= y0; y++) for (let x = Math.floor(x0 - 23 * k); x <= x0 + 23 * k; x++) {
        let top = 9; for (const [bx, by, r] of balls) { const d = Math.hypot(x - x0 - bx * k, y - y0 - by * k) / (r * k); if (d < 1) top = Math.min(top, (y - (y0 + (by - r) * k)) / (r * 2 * k)); }
        if (top < 9) this.set(x, y, mix(1.55, 3, up) - top * mix(0.9, 1.15, up));
      }
    }
  }
  private gulls(t: number) {
    const { u, w, hz } = this; for (let i = 0; i < 3; i++) {
      const x = this.words ? w * (0.05 + 0.07 * i) + Math.sin(t * 0.09 + i) * w * 0.03 : ((t * 3.2 + i * 9 * u) % (w * 1.3)) - w * 0.1, y = (this.words ? hz - (18 + 4 * i) * u : hz * (0.5 + 0.06 * i)) + Math.sin(t * 0.7 + i) * 3 * u, f = Math.sin(t * 5 + i * 2) > 0 ? 1 : 0, s = Math.max(1, Math.round(1.6 * u));
      for (let k = 1; k <= s + 1; k++) { this.set(x - k, y - (f ? Math.min(k, s) : k > 1 ? 0 : 1) + 1, 0); this.set(x + k, y - (f ? Math.min(k, s) : k > 1 ? 0 : 1) + 1, 0); } this.set(x, y + 1, 0);
    }
  }
  private sea(s: Shot, b: { x: number; y: number; r: number; day: boolean }, sky: Float32Array, fine: number, W: number) {
    const { w, hz, v, u } = this, open = this.h, t = s.t, up = 1 - s.light.night, height = (hz - b.y) / hz, path = fine * ease(-0.12, 0.05, height);
    for (let y = hz; y < open; y++) {
      const q = (y - hz) / Math.max(1, open - hz), base = sky[Math.max(0, Math.round(hz - 1 - (y - hz) * 1.7))]! - 0.42 - q * mix(0.2, 0.5, up), near = 0.16 + q, half = b.r * (0.55 + q * 1.9);
      for (let x = 0, o = y * w; x < w; x++, o++) {
        // Waves are long and flat far away, shorter and rougher close by.
        const n = noise((x + t * (2 + 7 * W) * near) / (20 * u * near + 3), (y - t * 0.9 * W) / (0.9 + 2.2 * q * u)); let c = base + (n - 0.5) * (0.85 + 1.5 * W * (0.35 + q));
        if (n > 0.86 - 0.16 * W && q > 0.05) c += 0.7 * mix(0.6, 1, up);
        const d = Math.abs(x - b.x + (noise(y * 0.9, t * 1.6) - 0.5) * 7 * u * q); if (path > 0 && d < half) { const g = noise((x + 40 * Math.sin(y)) / (5 * u * near + 1.5), y * 1.7 + t * 1.3); if (g > 0.34 + 0.4 * (d / half) ** 2 + (1 - path) * 0.4) c = 3; }
        v[o] = c;
      }
    }
    for (let x = 0; x < w; x++) v[hz * w + x] = Math.max(0, v[hz * w + x]! - 0.9);
  }

  private land(s: Shot, up: number) {
    const { w, hz, v, u, lx, ly } = this, white = ease(0.2, 0.9, s.snow), dark = s.light.night, open = this.h;
    for (let x = 0; x < w; x++) { const c = Math.round(this.cliff[x]!), foot = hz + Math.round(u * (1.5 + 2.4 * noise(x / (4 * u), 47))); if (c >= hz) continue;
      for (let y = Math.max(0, c); y < Math.min(foot, open); y++) {
        const deep = y - c, rock = noise(x / (3.2 * u), y / (7 * u)) + 0.4 * noise(x / (1.4 * u), y / (2.6 * u)); v[y * w + x] = deep < 2.4 * u ? (white > 0.05 ? mix(0.4, 3, white) : 0.2 + 0.7 * up * hash(x, y)) : mix(0.1, 0.55, up) + (rock - 0.7) * mix(0.8, 2.1, up);
      }
      // What the water gives back of it, broken by the waves.
      for (let y = foot; y < Math.min(open, foot + (hz - c) * 0.8); y++) if (noise((x + s.t * 3) / (6 * u), y * 0.8 - s.t) < 0.66) v[y * w + x] = Math.min(v[y * w + x]!, mix(0.2, 0.75, up));
    }
    // The keeper's cottage.
    const hw = 13 * u, hx = lx - 9 * u - hw, hh = 5.4 * u, hy = Math.min(this.cliff[Math.min(w - 1, Math.round(hx))]!, this.cliff[Math.min(w - 1, Math.round(hx + hw))]!) + 1.5 * u - hh, wall = mix(0.95, 2.85, up);
    this.box(hx, hy, hw, hh, wall); for (let i = 0; i <= 5 * u; i++) this.box(hx - 1.2 * u + i * 0.8, hy - i, hw + 2.4 * u - i * 1.6, 1, white > 0.3 ? 3 : 0.25 + (i % 3 === 1 ? 0.35 * up : 0));
    this.box(hx + hw * 0.72, hy - 7.4 * u, 2 * u, 4 * u, white > 0.3 ? 1 : 0.2);
    const lit = dark > 0.35 ? 3 : 0.4, pane = Math.max(1, Math.round(1.9 * u)); this.box(hx + 2 * u, hy + 1.6 * u, pane, pane, lit); this.box(hx + 6 * u, hy + 1.6 * u, pane, pane, lit); this.box(hx + 9.8 * u, hy + 1.6 * u, 1.8 * u, 3.8 * u, 0.2);
    for (let i = 0; i < 9; i++) { const a = i * 1.5 + ((s.t * 2.2) % 1.5); if (hash(i, Math.floor(s.t * 1.5)) > 0.25) this.box(hx + hw * 0.78 + (Math.sin(a * 0.8 + s.t * 0.5) * 1.2 + a * WIND * 1.8) * u, hy - 8.6 * u - a * u, 1 + a * 0.12, 1, mix(1.6, 2.7, up)); }
    // The lighthouse: narrower towards the top, two dark bands, a gallery and the lamp.
    const H = 23 * u, bot = 4.3 * u, tip = 2.8 * u, y0 = ly + 2 * u;
    for (let i = 0; i < H; i++) { const k = i / H, r = mix(bot, tip, k), y = y0 - i, band = (k > 0.24 && k < 0.44) || (k > 0.66 && k < 0.84); for (let x = -r; x <= r; x++) this.set(lx + x, y, band ? (x > r * 0.35 || (this.words && up > 0.5) ? 0 : mix(0.3, 0.9, up)) : (x > r * 0.35 ? mix(0.9, 1.9, up) : mix(1.9, 3, up))); }
    const g = y0 - H; this.box(lx - 4 * u, g - 1.2 * u, 8 * u + 1, 1.4 * u, 0); this.box(lx - 2 * u, g - 5.2 * u, 4 * u + 1, 4.2 * u, 0.2); for (let i = 0; i < 3 * u; i++) this.box(lx - 2.8 * u + i, g - 5.2 * u - i, 5.6 * u + 1 - 2 * i, 1, 0);
    const on = dark > 0.3, ly2 = g - 3 * u; this.box(lx - 1 * u, g - 4.6 * u, 2 * u + 1, 3 * u, on ? 3 : mix(1.2, 2, up)); if (on) this.beam(s, lx, ly2, dark);
  }
  /** Two beams on opposite sides, turning: wide when they point at you, a needle from the side. */
  private beam(s: Shot, x0: number, y0: number, dark: number) {
    const a = s.t * 0.75, { w, u, v, hz } = this, power = (0.55 + 0.75 * dark) * 0.8;
    for (const side of [0, Math.PI]) {
      const c = Math.cos(a + side), f = Math.sin(a + side), len = Math.abs(c) * w * (this.words ? 0.24 : 1.05); if (len < 6 * u) { if (f > 0) for (let y = -6 * u; y <= 6 * u; y++) for (let x = -6 * u; x <= 6 * u; x++) { const d = Math.hypot(x, y) / (6 * u); if (d < 1) { const px = Math.round(x0 + x), py = Math.round(y0 + y); if (px >= 0 && px < w && py >= 0) v[py * w + px]! += (1 - d) * 2.4; } } continue; }
      const dir = Math.sign(c); for (let i = 2 * u; i < len; i++) { const x = Math.round(x0 + dir * i); if (x < 0 || x >= w) break; const r = (0.6 + i * 0.085) * u ** 0.2 * (1 + 0.3 * f), k = (1 - i / len) ** 0.8 * power; for (let y = Math.ceil(-r); y <= r; y++) { const py = Math.round(y0 + y - i * 0.05); if (py >= 0 && py < hz) v[py * w + x]! += k * (1 - (Math.abs(y) / (r + 0.5)) ** 2) * 1.5; } }
    }
  }
  private boat(s: Shot) {
    const { u, w, hz } = this;
    const x = w * this.boatAt + Math.sin(s.t * 0.05 + 1) * w * 0.04, y = hz + 8 * u + Math.sin(s.t * 1.1) * 0.7, lean = Math.sin(s.t * 0.9) * 0.8, up = 1 - s.light.night;
    for (let i = 0; i < 2.6 * u; i++) this.box(x - 7 * u + i * 1.1, y + i, 14 * u - i * 2.4, 1, i < 1 ? mix(2, 3, up) : 0.1);
    for (let i = 0; i < 14 * u; i++) { const k = i / (14 * u), sx = x + lean * k; this.set(sx, y - i, 0); this.box(sx + 1, y - i, (1 - k) * 6.4 * u, i > 1.5 * u ? 1 : 0, mix(1.7, 3, up)); if (k < 0.8) { const jib = (1 - k / 0.8) * 5 * u; this.box(sx - jib, y - i, jib, i > 1.5 * u ? 1 : 0, mix(1.2, 2.2, up)); } }
    if (up < 0.5) this.box(x - 1, y - 14.6 * u, 2, 2, 3);
    for (let i = 1; i < 9 * u; i++) if (noise(i, s.t * 2) > 0.42) this.box(x - 4 * u + Math.sin(i + s.t * 2) * 1.4 * u, y + 2.6 * u + i, 8 * u * (1 - i / (11 * u)), 1, i < 3 * u ? 0.3 : mix(1.4, 2.4, up));
  }

  private snow(s: Shot, open: number) {
    const { w, u } = this, n = Math.round((w * open) / 130 * s.snow); for (let i = 0; i < n; i++) { const big = i % 4 === 0, y = (hash(i, 41) * open + s.t * (big ? 13 : 8) * u) % open, x = (((hash(i, 42) * w + Math.sin(s.t * 0.8 + i) * 3 * u - s.t * WIND * 26 * u) % w) + w) % w; this.set(x, y, 3); if (big) { this.set(x + 1, y, 3); this.set(x, y + 1, 3); this.set(x + 1, y + 1, 3); } }
  }
}

/** Colour numbers to a picture. */
export function paint(px: Uint8Array, pal: Palette, out: Uint8ClampedArray) {
  const c = pal.map((p) => (255 << 24) | (Math.round(p[2]) << 16) | (Math.round(p[1]) << 8) | Math.round(p[0])), o = new Uint32Array(out.buffer, out.byteOffset, px.length);
  for (let i = 0; i < px.length; i++) o[i] = c[px[i]!]!;
}
