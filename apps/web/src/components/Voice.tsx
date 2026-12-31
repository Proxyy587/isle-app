"use client";
import { useEffect, useRef, useState } from "react";
import { lengthOf, still, type Said } from "./Island";
import { Islander } from "./Islander";
import { Land } from "./Land";
import { ask } from "@/lib/showing";

const SAYS: Said[] = [
  { q: [["Open Notes,", "Opened Notes"], ["set a timer for ten minutes", "Timer for 10 minutes"], ["and turn the volume down.", "Volume 38%"]] },
  { q: [["Turn these photos into one PDF", "Made photos.pdf"], ["and remind me to send it at five.", "At 5:00 PM: Send it"]] },
  { q: [["Open Slack and put it on the left.", "Slack is on the left"]] },
  { q: [["Ask Claude to fix the login page in my shop.", "Claude Code is working on it"]] },
  { q: [["When my battery hits 30%, tell me to plug in.", "New rule: battery at 30%"]] },
];
/** Things to say to Skipper. The line that is on is heard by the notch at the top of this page, word by word. */
export function Voice() {
  const ref = useRef<HTMLElement>(null), [on, setOn] = useState(0), [t, setT] = useState(99), [here, setHere] = useState(false), [mine, setMine] = useState(false);
  useEffect(() => { const look = () => { const r = ref.current!.getBoundingClientRect(); setHere(r.top < 140 && r.bottom > 430 && (innerWidth > 800 || r.top > -120)); }; look(); addEventListener("scroll", look, { passive: true }); return () => { removeEventListener("scroll", look); ask("voice", null); }; }, []);
  useEffect(() => {
    if (!here || still()) return; setT(0); const n = lengthOf(SAYS[on]!); let k = 0, end: ReturnType<typeof setTimeout>;
    const id = setInterval(() => { setT(++k); if (k > n + 2) { clearInterval(id); if (!mine) end = setTimeout(() => setOn((x) => (x + 1) % SAYS.length), 3000); } }, 210);
    return () => { clearInterval(id); clearTimeout(end); };
  }, [here, on, mine]);
  useEffect(() => { ask("voice", here ? { said: SAYS[on]!, t } : null); }, [here, on, t]);
  return (
    <section id="voice" className="voice" ref={ref}><div className="wrap">
      <div className="voice-say"><h2>Just tell Skipper.</h2><p>Hold a key and talk. It starts before you finish, uses the AI you already have, and asks before it sends or deletes anything.</p><div className="scene" aria-hidden="true"><Land shore x="8%" /><Islander who="skipper" hop={t < lengthOf(SAYS[on]!)} /></div></div>
      <ul>{SAYS.map((s, k) => <li key={k}><button type="button" aria-pressed={k === on} onClick={() => { setMine(true); if (k !== on) setOn(k); }}>“{s.q.map(([q]) => q).join(" ")}”</button></li>)}</ul>
    </div></section>
  );
}
