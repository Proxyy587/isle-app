"use client";
import { useEffect, useRef, useState } from "react";
import { icons } from "./Icons";
import { still } from "./Island";
import { Land } from "./Land";
import { Showing, type Moment } from "./Moments";
import { SplitButton } from "./Site";
import { Skipper } from "./Skipper";
import { Tile } from "./Tile";

const TAGS: [Moment, string, string][] = [["music", "music", "music"], ["meetings", "cal", "meetings"], ["timers", "clock", "timers"], ["files", "folder", "files"], ["agents", "agent", "AI agents"]];
const KNOWS = ["Spotify", "Apple Music", "Google Meet", "Zoom", "Teams", "Claude Code", "Codex", "Gemini CLI"];

/** The name, what it does in one breath, and the thing itself over the landscape. Every tag in the sentence opens that part of it. */
export function Hero() {
  const [on, setOn] = useState<Moment>("music"), [mine, setMine] = useState(false), scr = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (mine || still()) return; let id: ReturnType<typeof setInterval>;
    const io = new IntersectionObserver((es) => { clearInterval(id); if (es[es.length - 1]!.isIntersecting) id = setInterval(() => setOn((x) => TAGS[(TAGS.findIndex(([k]) => k === x) + 1) % TAGS.length]![0]), 4200); }, { threshold: 0.2 }); io.observe(scr.current!);
    return () => { clearInterval(id); io.disconnect(); };
  }, [mine]);
  const tag = (i: number) => { const [k, t, n] = TAGS[i]!; return <button type="button" className="tag" aria-pressed={k === on} onClick={() => { setOn(k); setMine(true); }}><Tile of={t} />{n}</button>; };
  return (
    <section className="hero"><div className="wrap">
      <p className="runs"><span>runs on</span><b>{icons.mac}mac</b><b>{icons.win}windows</b><b>{icons.lin}linux</b></p>
      <h1>hello, <span className="nb"><img src="/assets/logo.webp" width={414} height={414} alt="" />isle</span></h1>
      <p className="lead">a small island in your notch. your {tag(0)} {tag(1)} {tag(2)} {tag(3)} and {tag(4)} are one glance away. for the rest, just say it.</p>
      <SplitButton><a className="btn ghost" href="#features">see what it does</a></SplitButton>
      <p className="fine">free and open source. no account.</p>
      <div className="scene tall" ref={scr}><Land /><Showing what={on} /><span className="onhill" aria-hidden="true"><Skipper /></span></div>
      <p className="with"><span>gets along with</span>{KNOWS.map((k) => <b key={k}>{k}</b>)}</p>
    </div></section>
  );
}
