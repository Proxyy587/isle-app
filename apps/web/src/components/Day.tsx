"use client";
import { useEffect, useRef, useState } from "react";
import { still } from "./Island";
import { Land } from "./Land";
import { Showing, type Moment } from "./Moments";

const STOPS: { h: number; what: Moment; title: string; text: string }[] = [
  { h: 8.5, what: "morning", title: "Morning", text: "What is ahead, before the first coffee." }, { h: 13, what: "agents", title: "Afternoon", text: "Code gets written while you do something else." },
  { h: 18.75, what: "music", title: "Evening", text: "The song that is on, and its words." }, { h: 22.5, what: "night", title: "Night", text: "Say it from bed, with the lamp off." },
];
const last = STOPS.length - 1, ease = (a: number, b: number, v: number) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
/** Scrolling is the clock: it rests at each stop and runs between them. */
function hourAt(p: number) { const x = Math.min(0.9999, Math.max(0, p)) * STOPS.length, i = Math.floor(x); return i >= last ? STOPS[last]!.h : STOPS[i]!.h + (STOPS[i + 1]!.h - STOPS[i]!.h) * ease(0.55, 1, x - i); }

/** One day on the island, from the first light to the lamp. The picture, the clock and the words move at speeds of their own. */
export function Day() {
  const track = useRef<HTMLDivElement>(null), view = useRef<HTMLDivElement>(null), time = useRef<HTMLDivElement>(null), [i, setI] = useState(0);
  useEffect(() => {
    const el = track.current!, box = view.current!, calm = still(); let raf = 0;
    const look = () => { raf = 0; const r = el.getBoundingClientRect(), stick = parseFloat(getComputedStyle(box).top), p = Math.min(1, Math.max(0, (stick - r.top) / Math.max(1, r.height - box.offsetHeight))), h = hourAt(p), m = Math.round((h * 60) / 5) * 5;
      time.current!.textContent = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`; setI(Math.min(last, Math.floor(p * STOPS.length + 0.12)));
      const s = box.style; s.setProperty("--dusk", String(ease(16, 18.5, h))); s.setProperty("--night", String(ease(19.4, 21.6, h))); s.setProperty("--p", calm ? "0" : String(p)); s.setProperty("--d", calm || p > 0.98 ? "0" : String(Math.max(0, ((p * STOPS.length) % 1) - 0.4))); };
    const go = () => { raf ||= requestAnimationFrame(look); }; look(); addEventListener("scroll", go, { passive: true }); addEventListener("resize", go); return () => { cancelAnimationFrame(raf); removeEventListener("scroll", go); removeEventListener("resize", go); };
  }, []);
  const m = STOPS[i]!;
  return (
    <section id="day"><div className="oneday" ref={track}><div className="day-view" ref={view}>
      <div className="day-land"><Land /><Land light="dusk" /><Land light="night" /></div>
      <Showing what={m.what} />
      <div className="day-say"><div className="day-time" ref={time}>8:30</div><div className="day-text" key={i}><h3>{m.title}</h3><p>{m.text}</p></div></div>
    </div></div></section>
  );
}
