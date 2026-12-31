"use client";
import { useEffect, useRef, useState } from "react";
import { Harbour, still } from "./Harbour";
import { MOMENTS, Showing, type Moment } from "./Moments";
import { SplitButton } from "./Site";

const TAGS: Moment[] = ["music", "meetings", "timers", "files", "clipboard", "agents", "voice"];

/** One line, everything it does as a row of tags, and the island doing whichever is lit. It walks through them until somebody picks one. */
export function Hero() {
  const [on, setOn] = useState<Moment>("music"), [mine, setMine] = useState(false), scr = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (mine || still()) return; let id: ReturnType<typeof setInterval>;
    const io = new IntersectionObserver((es) => { clearInterval(id); if (es[es.length - 1]!.isIntersecting) id = setInterval(() => setOn((x) => TAGS[(TAGS.indexOf(x) + 1) % TAGS.length]!), 4200); }, { threshold: 0.3 }); io.observe(scr.current!);
    return () => { clearInterval(id); io.disconnect(); };
  }, [mine]);
  return (
    <section className="hero"><div className="wrap">
      <h1>Your notch can do all this.</h1>
      <p className="hero-line">Isle turns the top of your screen into a small live island. Free for Mac, Windows and Linux.</p>
      <SplitButton />
      <div className="pills tags" role="group" aria-label="What Isle does">{TAGS.map((k) => <button key={k} type="button" aria-pressed={k === on} onClick={() => { setOn(k); setMine(true); }}><i className="bi">{MOMENTS[k].icon}</i>{MOMENTS[k].name}</button>)}</div>
      <div className="screen" ref={scr}><Harbour rock={0.86} sun={0.12} boat={0.27} words /><Showing what={on} /></div>
    </div></section>
  );
}
