// For the tests: a game of 2048 as a page would draw it. Not a picture of any real one: plain squares with a few bars for a number.
import type { Grey } from "./board";
import { open, slide, type Grid, type Way } from "./slide";

export class FakeSlide {
  grid: Grid; moves = 0; /** Something lies over it. */ cover = false; deaf = false; private seed: number;
  constructor(seed = 7, readonly at = { x: 200, y: 120, size: 480 }, grid?: Grid) { this.seed = seed; this.grid = grid ?? Array(16).fill(0); if (!grid) { this.add(); this.add(); } }
  private rnd() { return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647; }
  private add() { const f = this.grid.flatMap((v, i) => (v ? [] : [i])); if (f.length) this.grid[f[Math.floor(this.rnd() * f.length)]!] = this.rnd() < 0.9 ? 1 : 2; }
  push(w: Way) { if (this.deaf || this.cover || !open(this.grid).includes(w)) return; this.grid = slide(this.grid, w); this.add(); this.moves++; }
  private shade(x: number, y: number): number {
    const { x: X, y: Y, size } = this.at, c = size / 4, u = (x - X) / c, v = (y - Y) / c; if (u < -0.05 || v < -0.05 || u > 4.05 || v > 4.05) return 248; if (this.cover && v > 1 && v < 3) return 90;
    const col = Math.floor(u), row = Math.floor(v), a = u - col, b = v - row; if (a < 0.05 || b < 0.05 || a > 0.95 || b > 0.95 || col < 0 || row < 0 || col > 3 || row > 3) return 140;
    const t = this.grid[row * 4 + col]!; if (!t) return 175; const dark = t < 3, back = [236, 219, 190, 172, 158, 146, 205, 200, 195, 190, 186][t - 1] ?? 60;
    // The "number": one of seven bars each for the bits of t, like the segments of a clock.
    const bar = Math.floor((a - 0.3) / 0.1), on = a > 0.3 && a < 0.7 && b > 0.32 && b < 0.68 && ((t >> bar) & 1) === 1 && (a - 0.3) % 0.1 < 0.07; return on ? (dark ? 110 : 250) : back;
  }
  see(x: number, y: number, size: number, n = 320): Grey { const px = new Uint8Array(n * n), k = size / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) px[j * n + i] = this.shade(x + (i + 0.5) * k, y + (j + 0.5) * k); return { px, n }; }
}
