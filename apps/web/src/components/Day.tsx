"use client";
import { useEffect, useRef, useState } from "react";
import { SUN, lightAt, mix, paletteAt } from "@/lib/harbour/sky";
import { Scene, paint } from "@/lib/harbour/scene";
import { Showing, type Moment } from "./Moments";
import { still } from "./Harbour";

/* The hour each stop holds, what the island has then, and why. */
const STOPS: { h: number; what: Moment; title: string; text: string }[] = [
  { h: 8.5, what: "morning", title: "Morning", text: "Meetings, reminders and to-dos." },
  { h: 13, what: "agents", title: "Afternoon", text: "Code gets written while you do something else." },
  { h: 18.75, what: "music", title: "Evening", text: "The song that is on, with its words." },
  { h: 22.5, what: "night", title: "Night", text: "Say it from bed. The lighthouse is on." },
];
const DOT = 3, last = STOPS.length - 1;
/** Scrolling is the clock: it rests at each stop and runs between them. */
function hourAt(p: number) { const x = Math.min(0.9999, Math.max(0, p)) * STOPS.length, i = Math.floor(x), k = Math.max(0, (x - i - 0.55) / 0.45); return i >= last ? STOPS[last]!.h : mix(STOPS[i]!.h, STOPS[i + 1]!.h, k * k * (3 - 2 * k)); }

export function Day() {
  const track = useRef<HTMLDivElement>(null), view = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), time = useRef<HTMLDivElement>(null), [i, setI] = useState(0);
  useEffect(() => {
    const el = track.current!, box = view.current!, c = cv.current!, g = c.getContext("2d"); if (!g) return;
    let p = 0, stick = 0, near = false, raf = 0, wait: ReturnType<typeof setTimeout>, drawn = 0, s: Scene | null = null, img: ImageData | null = null; const calm = still(), began = performance.now();
    const read = () => { const r = el.getBoundingClientRect(); stick ||= parseFloat(getComputedStyle(box).top); p = Math.min(1, Math.max(0, (stick - r.top) / Math.max(1, r.height - box.offsetHeight))); };
    const draw = (now: number) => {
      raf = 0; drawn = now; const h = hourAt(p), w = Math.round(c.clientWidth / DOT), hh = Math.round(c.clientHeight / DOT); if (w < 40 || hh < 40) return;
      if (!s || !img || s.w !== w || s.h !== hh) { c.width = w; c.height = hh; s = new Scene(w, hh, w < 170 ? 0.8 : 0.86, 0.12, 0.1, true); img = g.createImageData(w, hh); }
      s.sunAt = mix(0.1, w < 170 ? 0.3 : 0.24, p); s.boatAt = mix(0.06, w < 170 ? 0.5 : 0.62, p); // the boat crosses as the day does
      const light = lightAt(SUN, h); paint(s.draw({ t: 4 + (calm ? 0 : (now - began) / 1000) + p * 40, hour: h, ...SUN, light, snow: 0 }), paletteAt(light), img.data); g.putImageData(img, 0, 0);
      const m = Math.round((h * 60) / 5) * 5; time.current!.textContent = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
      const at = (p * STOPS.length) % 1, off = p > 0.98 || p < 0.01 ? 0 : at - 0.4; box.style.setProperty("--d", calm ? "0" : String(off)); // how far through this stop: the layers move by it, each at its own speed
      if (!calm && near) { clearTimeout(wait); wait = setTimeout(() => { raf ||= requestAnimationFrame(draw); }, 166); }
    };
    // While the page moves, at most thirty pictures a second; at rest, six.
    const go = () => { if (!near) return; read(); setI(Math.min(last, Math.floor(p * STOPS.length + 0.12))); clearTimeout(wait); wait = setTimeout(() => { raf ||= requestAnimationFrame(draw); }, Math.max(0, 33 - (performance.now() - drawn))); };
    const again = () => { stick = 0; go(); };
    const io = new IntersectionObserver((es) => { near = es[es.length - 1]!.isIntersecting; if (near) go(); else clearTimeout(wait); }); io.observe(box);
    addEventListener("scroll", go, { passive: true }); addEventListener("resize", again);
    return () => { io.disconnect(); clearTimeout(wait); cancelAnimationFrame(raf); removeEventListener("scroll", go); removeEventListener("resize", again); };
  }, []);
  const m = STOPS[i]!;
  return (
    <section id="day"><div className="wrap"><div className="head"><h2>With you from sunrise to lights out.</h2></div></div>
      <div className="day" ref={track} style={{ height: `${STOPS.length * 75 + 60}vh` }}><div className="day-view" ref={view}>
        <canvas ref={cv} className="harbour" aria-hidden="true" />
        <Showing what={m.what} />
        <div className="day-say"><div className="day-time" ref={time}>8:30</div><div className="day-text" key={i}><h3>{m.title}</h3><p>{m.text}</p></div></div>
        <div className="day-dots" aria-hidden="true">{STOPS.map((x, k) => <i key={x.h} className={k === i ? "on" : ""} />)}</div>
      </div></div>
    </section>
  );
}
