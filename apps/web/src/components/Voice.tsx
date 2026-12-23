"use client";
import { useEffect, useRef, useState } from "react";
import { Scene, type SceneId } from "./Scene";

/* Voice: what you say, what it did, what it answers. The wording is the app's own (apps/isle/src/voice/tools.ts). A sample: nothing is recorded or run. */
const SAID: { q: string; did: string[]; say: string; scene: SceneId }[] = [
  { q: "I have a physics exam tomorrow. Set me up.", did: ["New screen Study", "Added 3 tasks", "Alarm for 7:00"], say: "Your Study screen is ready. Good luck tomorrow.", scene: "night" },
  { q: "Write a post about our new release.", did: ["Opened X", "Post ready. You send it"], say: "Read it over, and send it when you like.", scene: "dusk" },
  { q: "Ask Claude to fix the login page in my shop.", did: ["Claude is working in shop"], say: "It has the task, in your terminal.", scene: "tide" },
  { q: "Open Safari and set a timer for 10 minutes.", did: ["Opened Safari", "Timer for 10 minutes"], say: "Done.", scene: "night" },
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
    <section id="voice">
      <div className="wrap"><div className="head"><h2>Say it. It gets done.</h2><p>Hold <kbd>Control</kbd> <kbd>Option</kbd> <kbd>V</kbd> and talk. Isle opens apps, clicks, types and checks its own work until the job is finished.</p></div></div>
      <Scene scene={m.scene} className="say-sea">
        <div className={`say-at${live ? " live" : ""}`} ref={box}>
          <div className="say-glow" aria-hidden="true"><i /></div>
          <div className="say" style={{ height: h }}>
            <div className="say-in" ref={body}>
              <div className="say-top" aria-hidden="true"><span className="orb"><i /></span><span className={`say-wave${hearing ? "" : " off"}`}><i /><i /><i /><i /></span></div>
              <p className={`say-q${hearing ? "" : " sent"}`}>{words.map((w, k) => <span key={`${i}-${k}`} className={k < t ? "in" : ""}>{w} </span>)}</p>
              {t > words.length && <ul>{m.did.slice(0, t - words.length).map((d) => <li key={d}>{d}</li>)}</ul>}
              {t >= end && <p className="say-a">{m.say}</p>}
            </div>
          </div>
        </div>
        <div className="phrases" role="group" aria-label="Try a request">{SAID.map((x, k) => <button key={x.q} type="button" aria-pressed={k === i} onClick={() => pick(k)}>{x.q}</button>)}</div>
        <span className="sample">A sample. Nothing is recorded.</span>
      </Scene>
      <div className="wrap"><div className="facts">
        <div><h3>You have the last word</h3><p>It asks before it sends, pays, deletes or quits anything. Press Escape and it stops.</p></div>
        <div><h3>Use the AI you already have</h3><p>Claude Code, Codex, Gemini or opencode, a model on your own computer, or your own key. Quick commands need none.</p></div>
        <div><h3>It types for you, too</h3><p>Hold <kbd>Control</kbd> <kbd>Option</kbd> <kbd>D</kbd> and your words appear wherever your cursor is.</p></div>
      </div></div>
    </section>
  );
}
