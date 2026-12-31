"use client";
import { useEffect, useRef, useState } from "react";
import { still } from "./Island";
import { Islander, type Name } from "./Islander";
import { Land } from "./Land";
import type { Moment } from "./Moments";
import { ask } from "@/lib/showing";

const STOPS: { h: number; what: Moment; who: Name; text: string }[] = [
  { h: 8.5, what: "morning", who: "rooster", text: "Your day, before the first coffee." }, { h: 13, what: "agents", who: "octopus", text: "Code gets written while you eat." },
  { h: 18.75, what: "music", who: "whale", text: "The song that is on, and its words." }, { h: 22.5, what: "night", who: "skipper", text: "Say it from bed. Good night." },
];
const last = STOPS.length - 1, ease = (a: number, b: number, v: number) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
/** Scrolling is the clock: it rests at each stop and runs between them. */
function hourAt(p: number) { const x = Math.min(0.9999, Math.max(0, p)) * STOPS.length, i = Math.floor(x); return i >= last ? STOPS[last]!.h : STOPS[i]!.h + (STOPS[i + 1]!.h - STOPS[i]!.h) * ease(0.55, 1, x - i); }

/** One day on the island. Scrolling walks along the beach from morning to night: the sand goes by quickly, the island slowly, and the notch of the page opens at each stop. */
export function Day() {
  const track = useRef<HTMLDivElement>(null), view = useRef<HTMLDivElement>(null), time = useRef<HTMLDivElement>(null), [i, setI] = useState(0), [here, setHere] = useState(false);
  useEffect(() => {
    const el = track.current!, box = view.current!, calm = still(); let raf = 0;
    const look = () => { raf = 0; const r = el.getBoundingClientRect(), p = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - box.offsetHeight))), h = hourAt(p), m = Math.round((h * 60) / 5) * 5;
      time.current!.textContent = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`; setI(Math.min(last, Math.floor(p * STOPS.length + 0.12))); setHere(r.top < 90 && r.bottom > innerHeight * 0.62);
      const s = box.style; s.setProperty("--dusk", String(ease(16, 18.5, h))); s.setProperty("--night", String(ease(19.4, 21.6, h))); s.setProperty("--walk", calm ? "0" : String(Math.round(p * 56))); };
    const go = () => { raf ||= requestAnimationFrame(look); }; look(); addEventListener("scroll", go, { passive: true }); addEventListener("resize", go); return () => { cancelAnimationFrame(raf); removeEventListener("scroll", go); removeEventListener("resize", go); ask("day", null); };
  }, []);
  const m = STOPS[i]!; useEffect(() => { ask("day", here ? { what: m.what } : null); }, [here, m]);
  return (
    <section id="day" className="day" ref={track}><div className="day-view" ref={view}>
      <div className="day-far"><Land /><Land light="dusk" /><Land light="night" /></div><div className="day-near"><i className="sand day" /><i className="sand dusk" /><i className="sand night" /></div>
      <div className="day-say"><div className="day-time" ref={time}>8:30</div><p key={i}>{m.text}</p></div>
      <Islander key={m.who} who={m.who} hop={i < last} asleep={i === last} className="walker" />
    </div></section>
  );
}
