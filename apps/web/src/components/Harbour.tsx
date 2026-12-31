"use client";
import { useEffect, useRef } from "react";
import { SUN, hourNow, lightAt, paletteAt } from "@/lib/harbour/sky";
import { Scene, paint } from "@/lib/harbour/scene";

const DOT = 3;
export const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Calls `draw` with the seconds gone by, `fps` times a second and only while `el` can be seen. Once, for people who asked for less motion. */
export function play(el: Element, fps: number, draw: (t: number) => void) {
  // A timer between the frames, not a loop on every one: the browser has nothing to do in between.
  let raf = 0, wait: ReturnType<typeof setTimeout>, near = false; const began = performance.now() - 4000, stop = () => { clearTimeout(wait); cancelAnimationFrame(raf); };
  const step = (n: number) => { draw((n - began) / 1000); wait = setTimeout(() => { raf = requestAnimationFrame(step); }, 1000 / fps); };
  const run = () => { stop(); if (!near) return; if (still()) draw(4); else raf = requestAnimationFrame(step); };
  const io = new IntersectionObserver((es) => { near = es[es.length - 1].isIntersecting; run(); }); io.observe(el);
  const ro = new ResizeObserver(() => { if (near && still()) draw(4); }); ro.observe(el);
  return () => { stop(); io.disconnect(); ro.disconnect(); };
}

/** The harbour of the app's Harbour theme, at the hour it is for the visitor, or always at `hour`. `rock`, `sun` and `boat` say how far across they are. */
export function Harbour({ rock, sun, boat, hour, words }: { rock: number; sun: number; boat: number; hour?: number; words?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!, g = cv.getContext("2d"); if (!g) return; let s: Scene | null = null, img: ImageData | null = null;
    return play(cv, 6, (t) => {
      const w = Math.round(cv.clientWidth / DOT), h = Math.round(cv.clientHeight / DOT); if (w < 40 || h < 40) return;
      if (!s || !img || s.w !== w || s.h !== h) { cv.width = w; cv.height = h; const small = w < 170; s = new Scene(w, h, small ? (rock > 0.5 ? 0.8 : 0.3) : words && w >= 310 && w < 430 ? 0.89 : rock, small ? (sun > 0.5 ? 0.85 : 0.15) : sun, boat, words); img = g.createImageData(w, h); }
      const at = hour ?? hourNow(), light = lightAt(SUN, at), p = paletteAt(light);
      paint(s.draw({ t, hour: at, ...SUN, light, snow: 0 }), p, img.data); g.putImageData(img, 0, 0);
    });
  }, [rock, sun, boat, hour, words]);
  return <canvas ref={ref} className="harbour" aria-hidden="true" />;
}
