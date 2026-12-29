"use client";
import { useEffect, useRef, useState } from "react";
import { Harbour, still } from "./Harbour";

/* What you say, what it did, what it answers. The wording is the app's own (apps/isle/src/voice/tools.ts). A sample: nothing is recorded or run. */
const SAID: { q: string; did: string[]; say: string }[] = [
  { q: "Remind me to call Sam at 5.", did: ["At 5:00 PM: Call Sam"], say: "Done." },
  { q: "Open Safari and set a timer for 10 minutes.", did: ["Opened Safari", "Timer for 10 minutes"], say: "Done." },
  { q: "When my battery hits 30%, tell me to plug in.", did: ["From now on: When my battery hits 30%, tell me to plug in"], say: "Done." },
  { q: "Write a post about our new release.", did: ["Opened X", "Post ready. You send it"], say: "Read it over, and send it when you like." },
  { q: "Ask Claude to fix the login page in my shop.", did: ["Claude is working in shop"], say: "It has the task, in your terminal." },
];

export function Voice() {
  const [i, setI] = useState(0), [live, setLive] = useState(false), [auto, setAuto] = useState(true), [h, setH] = useState<number>();
  const [t, setT] = useState(99); // words heard, then steps, then the answer; starts finished so the page reads without script
  const box = useRef<HTMLDivElement>(null), body = useRef<HTMLDivElement>(null);
  const m = SAID[i]!, words = m.q.split(" "), end = words.length + m.did.length + 1, hearing = t < words.length;

  useEffect(() => {
    if (still()) return;
    let first = true;
    const io = new IntersectionObserver((es) => { const on = es[0]!.isIntersecting; setLive(on); if (on && first) { first = false; setT(0); } }, { threshold: 0.35 });
    io.observe(box.current!); return () => io.disconnect();
  }, []);
  // The island takes the height of what it says.
  useEffect(() => { const ro = new ResizeObserver(() => setH(body.current?.offsetHeight)); ro.observe(body.current!); return () => ro.disconnect(); }, []);
  useEffect(() => {
    if (!live) return;
    if (t < end) { const id = setTimeout(() => setT(t + 1), t === 0 ? 500 : t < words.length ? 170 : 700); return () => clearTimeout(id); }
    if (!auto) return;
    const id = setTimeout(() => { setI((i + 1) % SAID.length); setT(0); }, 3200); return () => clearTimeout(id);
  }, [live, auto, t, end, i, words.length]);

  const pick = (k: number) => { setAuto(false); setI(k); setT(still() ? 99 : 0); };
  return (
    <section id="voice"><div className="wrap ask">
      <div className="ask-say">
        <h2>Say it. It gets done.</h2>
        <p>Hold <kbd>Control</kbd> <kbd>Option</kbd> <kbd>V</kbd> and talk, or type. Isle opens apps, clicks and types until the job is finished. It asks before it sends, pays or deletes, and Escape stops it.</p>
        <ul aria-label="Try a request">{SAID.map((x, k) => <li key={x.q}><button type="button" aria-pressed={k === i} onClick={() => pick(k)}>{x.q}</button></li>)}</ul>
      </div>
      <div className="ask-pic" ref={box}><Harbour rock={0.82} sun={0.16} boat={0.36} hour={11} />
        <div className="say" style={{ height: h }}>
          <div className="say-in" ref={body}>
            <div className="say-top" aria-hidden="true"><span className="orb" /><span className={`say-wave${hearing && live ? "" : " off"}`}><i /><i /><i /><i /></span></div>
            <p className={`say-q${hearing ? "" : " sent"}`}>{t ? words.slice(0, t).map((w, k) => <span key={`${i}-${k}`}>{w} </span>) : "Listening"}</p>
            {t > words.length && <ul>{m.did.slice(0, t - words.length).map((d) => <li key={d}>{d}</li>)}</ul>}
            {t >= end && <p className="say-a">{m.say}</p>}
          </div>
        </div>
      </div>
    </div></section>
  );
}
