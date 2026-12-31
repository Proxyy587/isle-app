"use client";
import { useEffect, useRef, useState } from "react";
import { still } from "./Island";
import { Land } from "./Land";
import { Showing, type Moment } from "./Moments";
import { SplitButton } from "./Site";
import { Tile } from "./Tile";

const TAGS: [Moment, string, string][] = [["music", "music", "music"], ["meetings", "cal", "meetings"], ["timers", "clock", "timers"], ["files", "folder", "files"], ["agents", "agent", "AI agents"]];
const PEEK: [Moment, string, string, string][] = [["music", "music", "Midnight Run", "now playing"], ["meetings", "cal", "Design review", "in 4 minutes"], ["timers", "clock", "Deep work", "24 minutes left"], ["agents", "agent", "Claude Code", "needs your OK"]];
const ROUND: Moment[] = ["music", "meetings", "timers", "files", "agents"];

/** The name, what it does in one breath, and the thing itself over the landscape. Every tag and every card opens that part of it. */
export function Hero() {
  const [on, setOn] = useState<Moment>("music"), [mine, setMine] = useState(false), scr = useRef<HTMLDivElement>(null), pick = (k: Moment) => { setOn(k); setMine(true); };
  useEffect(() => {
    if (mine || still()) return; let id: ReturnType<typeof setInterval>;
    const io = new IntersectionObserver((es) => { clearInterval(id); if (es[es.length - 1]!.isIntersecting) id = setInterval(() => setOn((x) => ROUND[(ROUND.indexOf(x) + 1) % ROUND.length]!), 4200); }, { threshold: 0.2 }); io.observe(scr.current!);
    return () => { clearInterval(id); io.disconnect(); };
  }, [mine]);
  const tag = (i: number) => { const [k, t, n] = TAGS[i]!; return <button type="button" className="tag" aria-pressed={k === on} onClick={() => pick(k)}><Tile of={t} />{n}</button>; };
  return (
    <section className="hero"><div className="wrap">
      <p className="chip">free for Mac, Windows and Linux</p>
      <h1>hello, <span className="nb"><img src="/assets/icon-256.webp" width={256} height={256} alt="" />isle</span></h1>
      <p className="lead">a small island in your notch. your {tag(0)} {tag(1)} {tag(2)} {tag(3)} and {tag(4)} are one glance away. for the rest, just say it.</p>
      <SplitButton />
      <p className="fine">open source, no account, updates itself</p>
      <div className="scene tall" ref={scr}><Land eager /><Showing what={on} />
        <ul className="peek">{PEEK.map(([k, t, a, b]) => <li key={k}><button type="button" aria-pressed={k === on} onClick={() => pick(k)}><Tile of={t} /><span><b>{a}</b><small>{b}</small></span></button></li>)}</ul></div>
      <div className="with"><p>works with</p><ul>{["Spotify", "Apple Music", "Google Meet", "Zoom", "Teams", "Claude Code", "Codex", "Gemini CLI"].map((x) => <li key={x} className="chip">{x}</li>)}</ul></div>
    </div></section>
  );
}
