"use client";
import { useEffect, useRef, useState } from "react";
import { Dock } from "./Dock";
import { still } from "./Island";
import { Land } from "./Land";
import { Showing, type Moment } from "./Moments";
import { SplitButton } from "./Site";

const SHOW = [["music", "music", "Music"], ["meetings", "cal", "Meetings"], ["timers", "clock", "Timers"], ["files", "folder", "Files"], ["agents", "agent", "AI agents"]] as const satisfies readonly (readonly [Moment, string, string])[];
type Shown = (typeof SHOW)[number][0];

/** What it is in five words, and the thing itself over the sea at sunset. The dock changes what the island shows. */
export function Hero() {
  const [on, setOn] = useState<Shown>("music"), [mine, setMine] = useState(false), scr = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (mine || still()) return; let id: ReturnType<typeof setInterval>;
    const io = new IntersectionObserver((es) => { clearInterval(id); if (es[es.length - 1]!.isIntersecting) id = setInterval(() => setOn((x) => SHOW[(SHOW.findIndex(([k]) => k === x) + 1) % SHOW.length]![0]), 4200); }, { threshold: 0.2 }); io.observe(scr.current!);
    return () => { clearInterval(id); io.disconnect(); };
  }, [mine]);
  return (
    <section className="hero"><div className="wrap">
      <h1>Your notch is an island.</h1>
      <p className="lead">Isle turns the black bar at the top of your screen into a place for your day. Look up, and it is there. Speak, and it gets to work.</p>
      <SplitButton />
      <p className="fine">Free and open source, for Mac, Windows and Linux</p>
      <div className="scene tall" ref={scr}><Land light="dusk" /><Showing what={on} /><Dock of={SHOW} on={on} pick={(k) => { setOn(k); setMine(true); }} label="What the island shows" /></div>
      <p className="with">Already knows <b>Spotify</b>, <b>Apple Music</b>, <b>Google Meet</b>, <b>Zoom</b>, <b>Teams</b>, <b>Claude Code</b>, <b>Codex</b> and <b>Gemini CLI</b>.</p>
    </div></section>
  );
}
