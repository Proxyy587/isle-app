"use client";
import { useEffect, useRef } from "react";
import { SUN, festive, hourNow, lightAt, paletteAt, type Palette } from "@/lib/harbour/sky";
import { Scene, hash, paint } from "@/lib/harbour/scene";

const DOT = 3, BULBS = ["#ff6b5e", "#ffd27a", "#7ee0a1", "#7cc7ff"], SNOW = "#fffdf4";
export const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Calls `draw` with the seconds gone by, `fps` times a second and only while `el` can be seen. Once, for people who asked for less motion. */
export function play(el: Element, fps: number, draw: (t: number) => void) {
  let raf = 0, last = 0, near = false; const began = performance.now() - 4000;
  const loop = (n: number) => { raf = requestAnimationFrame(loop); if (n - last < 1000 / fps) return; last = n; draw((n - began) / 1000); };
  const run = () => { cancelAnimationFrame(raf); if (!near) return; if (still()) draw(4); else raf = requestAnimationFrame(loop); };
  const io = new IntersectionObserver((es) => { near = es[es.length - 1].isIntersecting; run(); }, { rootMargin: "80px" }); io.observe(el);
  const ro = new ResizeObserver(() => { last = 0; if (near && still()) draw(4); }); ro.observe(el);
  return () => { cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); };
}

/** A tree by the lighthouse, lights along the cottage's roof, and now and then somebody in a hurry across the sky. */
function christmas(g: CanvasRenderingContext2D, s: Scene, t: number, p: Palette, high = false) {
  const { u, w, lx } = s, dot = (x: number, y: number, c: string, a = 1, b = 1) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(a)), Math.max(1, Math.round(b))); };
  const on = (i: number) => hash(i, Math.floor(t * 1.4 + hash(i, 9) * 3)) > 0.28;
  const x0 = Math.round(lx + 10.5 * u), foot = Math.round(s.cliff[Math.min(w - 1, x0)] + 1.5 * u), tall = Math.round(15 * u);
  dot(x0 - 0.6 * u, foot - 2 * u, "#3a2a2a", 1.4 * u, 2.4 * u);
  for (let i = 0; i < tall - 2 * u; i++) { const k = i / (tall - 2 * u), tier = (k * 3) % 1, r = (0.35 + tier * 0.75) * (1.3 + k * 3.6) * u, y = foot - tall + i; dot(x0 - r, y, k > 0.1 && tier < 0.2 ? SNOW : "#1d6650", 2 * r + 1); if (!(k > 0.1 && tier < 0.2)) dot(x0 + r * 0.3, y, "#134a3e", r * 0.7); }
  for (let i = 0; i < 9; i++) { const k = 0.2 + i * 0.088, r = (0.3 + ((k * 3) % 1) * 0.7) * (1.3 + k * 3.6) * u * 0.8; if (on(i)) dot(x0 + (hash(i, 3) * 2 - 1) * r, foot - tall + k * (tall - 2 * u), BULBS[i % 4], u > 1.4 ? 2 : 1, u > 1.4 ? 2 : 1); }
  dot(x0 - 1, foot - tall - 1, "#ffd27a", 3, 1); dot(x0, foot - tall - 2, "#ffd27a", 1, 3);
  const hw = 13 * u, hx = lx - 9 * u - hw, hy = Math.min(s.cliff[Math.max(0, Math.round(hx))], s.cliff[Math.max(0, Math.round(hx + hw))]) + 1.5 * u - 5.4 * u;
  for (let i = 0, x = hx - u; x < hx + hw + u; i++, x += Math.max(2, 1.7 * u)) if (on(20 + i)) dot(x, hy + 1, BULBS[i % 4], u > 1.4 ? 2 : 1, u > 1.4 ? 2 : 1);
  const way = (t % 46) / 15; if (way < 1.1) {
    const x = w * (1.05 - way * 1.15), y = s.hz * ((high ? 0.05 : 0.17) + (high ? 0.01 : 0.03) * Math.sin(t * 1.3)), c = `rgb(${p[3].map(Math.round).join(" ")})`;
    dot(x + 14, y, c, 6, 2); dot(x + 19, y - 2, c, 1, 2); dot(x + 13, y + 3, c, 8); dot(x + 15, y - 2, "#ff6b5e", 2, 2);
    for (let i = 0; i < 3; i++) { const rx = x + i * 4, up = Math.sin(t * 9 + i * 2) > 0 ? 0 : 1; dot(rx, y + 1, c, 3); dot(rx - 1, y, c); dot(rx + up, y + 2, c); dot(rx + 2 - up, y + 2, c); } dot(x - 2, y, "#ff6b5e");
  }
}

/** The harbour of the app's Harbour theme, at the hour it is for the visitor, always at `hour`, or at the one `at` holds just then. `rock`, `sun` and `boat` say how far across they are. */
export function Harbour({ rock, sun, boat, hour, at: moving, words }: { rock: number; sun: number; boat: number; hour?: number; at?: { current: number }; words?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!, g = cv.getContext("2d"); if (!g) return; let s: Scene | null = null, img: ImageData | null = null; const xmas = festive();
    return play(cv, moving ? 20 : 14, (t) => {
      const w = Math.round(cv.clientWidth / DOT), h = Math.round(cv.clientHeight / DOT); if (w < 40 || h < 40) return;
      if (!s || !img || s.w !== w || s.h !== h) { cv.width = w; cv.height = h; const small = w < 170; s = new Scene(w, h, small ? (rock > 0.5 ? 0.8 : 0.3) : rock, small ? (sun > 0.5 ? 0.85 : 0.15) : sun, boat, words); img = g.createImageData(w, h); }
      const at = hour ?? moving?.current ?? hourNow(), light = lightAt(SUN, at), p = paletteAt(light);
      paint(s.draw({ t, hour: at, ...SUN, light, snow: xmas ? 0.75 : 0 }), p, img.data); g.putImageData(img, 0, 0); if (xmas) christmas(g, s, t, p, words);
    });
  }, [rock, sun, boat, hour, moving, words]);
  return <canvas ref={ref} className="harbour" aria-hidden="true" />;
}

/** Snow behind the words, in the same square dots. Only around Christmas. */
export function Snow() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!, g = cv.getContext("2d"); if (!g || !festive()) return;
    return play(cv, 24, (t) => {
      const w = Math.round(cv.clientWidth / DOT), h = Math.round(cv.clientHeight / DOT); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      g.clearRect(0, 0, w, h); g.fillStyle = SNOW; const n = Math.round((w * h) / 1500);
      for (let i = 0; i < n; i++) { const near = i % 5 === 0, y = (hash(i, 1) * h + t * (near ? 9 : 4 + 3 * hash(i, 2))) % h, x = (((hash(i, 3) * w + Math.sin(t * 0.5 + i) * 3 - t * 1.2) % w) + w) % w; g.globalAlpha = (near ? 0.6 : 0.34) * Math.min(1, (h - y) / 30); g.fillRect(x | 0, y | 0, near ? 2 : 1, near ? 2 : 1); }
    });
  }, []);
  return <canvas ref={ref} className="snow" aria-hidden="true" />;
}

/** Snow that has settled on the upper edge of what it is put into. */
export function Settled({ deep = 4, seed = 1 }: { deep?: number; seed?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!, g = cv.getContext("2d"); if (!g || !festive()) return;
    const draw = () => {
      const w = Math.round(cv.clientWidth / DOT), h = deep + 3; if (!w) return; cv.width = w; cv.height = h; g.fillStyle = SNOW;
      const soft = (x: number, step: number, k: number) => { const i = Math.floor(x / step), f = x / step - i, e = f * f * (3 - 2 * f); return hash(i + seed * 50, k) * (1 - e) + hash(i + 1 + seed * 50, k) * e; };
      for (let x = 0; x < w; x++) { const end = Math.min(1, Math.min(x + 1, w - x) / (deep * 2)), top = Math.round((0.35 + 0.65 * soft(x, 13, 1)) * deep * end), under = soft(x, 5, 2) > 0.62 && end > 0.6 ? 1 + (soft(x, 3, 3) > 0.7 ? 1 : 0) : 0; g.fillRect(x, deep - top, 1, top + 1 + under); }
    };
    const ro = new ResizeObserver(draw); ro.observe(cv); return () => ro.disconnect();
  }, [deep, seed]);
  return <canvas ref={ref} className="settled" style={{ height: (deep + 3) * DOT, top: -deep * DOT }} aria-hidden="true" />;
}
