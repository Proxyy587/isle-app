"use client";
import { useEffect, useState } from "react";
import { still } from "./Island";
import { Islander, type Name } from "./Islander";
import { Land } from "./Land";
import type { Moment } from "./Moments";
import { ask } from "@/lib/showing";
import { SplitButton } from "./Site";

const CREW: [Moment, Name, string][] = [["music", "whale", "Music"], ["meetings", "rooster", "Meetings"], ["timers", "turtle", "Timers"], ["files", "hermit", "Files"], ["clipboard", "parrot", "Clipboard"], ["agents", "octopus", "AI agents"], ["voice", "skipper", "Voice"]];

/** The screen of a computer with an island in it. The notch at the top is open; the ones on the beach take turns in it, or come when pressed. */
export function Hero() {
  const [on, setOn] = useState(0), [mine, setMine] = useState(false), [near, setNear] = useState(true);
  useEffect(() => { const look = () => setNear(scrollY < innerHeight * 0.3); look(); addEventListener("scroll", look, { passive: true }); return () => removeEventListener("scroll", look); }, []);
  useEffect(() => { ask("hero", near ? { what: CREW[on]![0] } : null); }, [near, on]);
  useEffect(() => () => ask("hero", null), []);
  useEffect(() => { if (mine || !near || still()) return; const id = setInterval(() => setOn((k) => (k + 1) % CREW.length), 4600); return () => clearInterval(id); }, [mine, near]);
  return (
    <section className="hero onland"><Land light="auto" shore />
      <div className="hero-say">
        <h1>There’s an island in your notch.</h1>
        <p>Your music, meetings, timers, files and AI agents live up there, one glance away. For anything else, just say it.</p>
        <SplitButton />
      </div>
      <ul className="crew">{CREW.map(([k, who, name], i) => <li key={k}><button type="button" aria-pressed={i === on} onClick={() => { setOn(i); setMine(true); }}><Islander who={who} hop={i === on} /><span>{name}</span></button></li>)}</ul>
    </section>
  );
}
