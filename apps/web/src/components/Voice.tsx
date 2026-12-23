"use client";
import { useEffect, useRef, useState } from "react";
import { Scene } from "./Scene";

/* Voice: what you say, what it did, what it answers. The wording is the app's own (apps/isle/src/voice/tools.ts). A sample: nothing is recorded or run. */
const SAID: { name: string; q: string; did: string[]; say: string }[] = [
  { name: "Get ready", q: "I have a physics exam tomorrow. Set me up.", did: ["New screen Study", "Added 3 tasks", "Alarm for 7:00"], say: "Your Study screen is ready. Good luck tomorrow." },
  { name: "Write a post", q: "Write a post about our new release.", did: ["Opened X", "Post ready. You send it"], say: "Read it over, and send it when you like." },
  { name: "Ask Claude", q: "Ask Claude to fix the login page in my shop.", did: ["Claude is working in shop"], say: "It has the task, in your terminal." },
  { name: "Two at once", q: "Open Safari and set a timer for 10 minutes.", did: ["Opened Safari", "Timer for 10 minutes"], say: "Done." },
];

export function Voice() {
  const [i, setI] = useState(0);
  const [t, setT] = useState(99); // words heard, then steps, then the answer; starts finished so the page reads without script
  const [live, setLive] = useState(false);
  const [auto, setAuto] = useState(true);
  const [h, setH] = useState<number>();
  const box = useRef<HTMLDivElement>(null), body = useRef<HTMLDivElement>(null);
  const m = SAID[i], words = m.q.split(" "), end = words.length + m.did.length + 1;

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let first = true;
    const io = new IntersectionObserver((es) => { const on = es[0].isIntersecting; setLive(on); if (on && first) { first = false; setT(0); } }, { threshold: 0.35 });
    io.observe(box.current!); return () => io.disconnect();
  }, []);
  // The island takes the height of what it says.
  useEffect(() => { const ro = new ResizeObserver(() => setH(body.current?.offsetHeight)); ro.observe(body.current!); return () => ro.disconnect(); }, []);
  useEffect(() => {
    if (!live) return;
    if (t < end) { const id = setTimeout(() => setT(t + 1), t === 0 ? 500 : t < words.length ? 190 : 780); return () => clearTimeout(id); }
    if (!auto) return;
    const id = setTimeout(() => { setI((i + 1) % SAID.length); setT(0); }, 3600); return () => clearTimeout(id);
  }, [live, auto, t, end, i, words.length]);

  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pick = (k: number) => { setAuto(false); setI(k); setT(still() ? 99 : 0); };
  const hearing = t < words.length;
  return (
    <section id="voice"><div className="wrap">
      <div className="head"><h2>Say it. It gets done.</h2><p>Hold <kbd>Control</kbd> <kbd>Option</kbd> <kbd>V</kbd> and talk. Isle opens apps, clicks and types until the job is finished.</p></div>
      <div className="row" role="group" aria-label="Try a request">{SAID.map((x, k) => <button key={x.name} type="button" aria-pressed={k === i} onClick={() => pick(k)}>{x.name}</button>)}</div>
      <div className="lid"><Scene scene="night" className="screen say-sea">
        <div className={`say-at${live ? " live" : ""}`} ref={box}>
          <div className="say-glow" aria-hidden="true"><i /></div>
          <div className="say" style={{ height: h }}>
            <div className="say-in" ref={body}>
              <div className="say-top" aria-hidden="true"><span className="orb"><i /></span><span className={`say-wave${hearing ? "" : " off"}`}><i /><i /><i /><i /></span></div>
              <p className={`say-q${hearing ? "" : " sent"}`}>{t ? words.slice(0, t).map((w, k) => <span key={`${i}-${k}`}>{w} </span>) : "Listening"}</p>
              {t > words.length && <ul>{m.did.slice(0, t - words.length).map((d) => <li key={d}>{d}</li>)}</ul>}
              {t >= end && <p className="say-a">{m.say}</p>}
            </div>
          </div>
        </div>
      </Scene></div>
      <p className="under">A sample, nothing is recorded here. Isle asks before it sends, pays or deletes anything, and Escape stops it.</p>
    </div>
    </section>
  );
}
