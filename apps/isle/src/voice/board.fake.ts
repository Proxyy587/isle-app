// For the tests: a chess board as a site would draw it.
import type { Fit, Grey } from "./board";
import type { Position } from "./chess";

/** A board as a chess site draws it: light and dark squares, a lit last move, outlined white pieces, names in the corners. */
export function draw(p: Position, fit: Fit, n = 176, flip = false, lit: number[] = []): Grey {
  const px = new Uint8Array(n * n).fill(30), c = fit.size / 8;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x - fit.x) / c, v = (y - fit.y) / c; if (u < 0 || v < 0 || u >= 8 || v >= 8) continue;
    const col = Math.floor(u), row = Math.floor(v), s = flip ? 63 - (row * 8 + col) : row * 8 + col, k = p.b[s]!, dark = (col + row) % 2, fu = u - col - 0.5, fv = v - row - 0.55, r = Math.hypot(fu, fv);
    let g = lit.includes(s) ? (dark ? 170 : 235) : dark ? 120 : 225; if (fu < -0.34 && fv < -0.38) g = dark ? 225 : 120;
    const big = { p: 0.24, n: 0.32, b: 0.31, r: 0.31, q: 0.36, k: 0.35 }[k.toLowerCase()] ?? 0; if (r < big) g = k < "a" ? (r > big - 0.05 ? 50 : 248) : r > big - 0.04 ? 25 : 70;
    px[y * n + x] = g;
  }
  return { px, n };
}
