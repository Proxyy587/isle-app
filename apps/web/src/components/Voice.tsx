"use client";
import { useEffect, useRef, useState } from "react";
import { still } from "./Harbour";

/* What you say, piece by piece, and what each piece did. The wording is the app's own (apps/isle/src/voice/tools.ts). A sample: nothing is recorded or run. */
const SAID: { name: string; q: [string, string][]; say: string }[] = [
  { name: "Three things", q: [["Open Notes,", "Opened Notes"], ["set a timer for ten minutes", "Timer for 10 minutes"], ["and turn the volume down.", "Volume 38%"]], say: "Done." },
  { name: "A reminder", q: [["Remind me to call Sam at five.", "At 5:00 PM: Call Sam"]], say: "Done." },
  { name: "A rule", q: [["When my battery hits thirty percent, tell me to plug in.", "From now on: When my battery hits 30%, tell me to plug in"]], say: "Done." },
  { name: "Coding", q: [["Ask Claude to fix the login page in my shop.", "Claude is working in shop"]], say: "It has the task, in your terminal." },
];

export function Voice() {
  const [i, setI] = useState(0), [t, setT] = useState(99), [h, setH] = useState<number>(); // words heard so far; whole until somebody presses one, so the page reads by itself
  const body = useRef<HTMLDivElement>(null), m = SAID[i]!;
  const words = m.q.flatMap(([q], k) => q.split(" ").map((w) => ({ w, k }))), end = words.length + 3, hearing = t < words.length;
  // A piece is done once the next one has begun, or a moment after the last word.
  const did = m.q.filter((_, k) => { const next = words.findIndex((x) => x.k > k); return t >= (next < 0 ? words.length + 1 : next + 2); });
  // The island takes the height of what it says.
  useEffect(() => { const ro = new ResizeObserver(() => setH(body.current?.offsetHeight)); ro.observe(body.current!); return () => ro.disconnect(); }, []);
  useEffect(() => { if (t >= end) return; const id = setTimeout(() => setT(t + 1), t === 0 ? 350 : t < words.length ? 190 : 280); return () => clearTimeout(id); }, [t, end, words.length]);
  const pick = (k: number) => { setI(k); setT(still() ? 99 : 0); };
  return (
    <section id="voice"><div className="wrap">
      <div className="head"><h2>It starts before you finish.</h2><p>Hold <kbd>Control</kbd> <kbd>Option</kbd> <kbd>V</kbd> and say what you want. The first part is done while you are still on the second.</p></div>
      <div className="show">
        <div className="pills" role="group" aria-label="Watch a request">{SAID.map((x, k) => <button key={x.name} type="button" aria-pressed={k === i} onClick={() => pick(k)}>{x.name}</button>)}</div>
        <div className="panel low">
          <div className="say" style={{ height: h }}>
            <div className="say-in" ref={body}>
              <div className="say-top" aria-hidden="true"><span className="orb" /><span className={`say-wave${hearing ? "" : " off"}`}><i /><i /><i /><i /></span></div>
              <p className={`say-q${hearing ? "" : " sent"}`}>{t ? words.slice(0, t).map((x, k) => <span key={`${i}-${k}`}>{x.w} </span>) : "Listening"}</p>
              {did.length > 0 && <ul>{did.map(([, d]) => <li key={d}>{d}</li>)}</ul>}
              {t >= end && <p className="say-a">{m.say}</p>}
            </div>
          </div>
        </div>
        <p className="show-line">It writes for you too. Hold <kbd>Control</kbd> <kbd>Option</kbd> <kbd>D</kbd> in any app and talk.</p>
      </div>
    </div></section>
  );
}
