"use client";
import { useEffect, useRef, useState } from "react";
import { Dock } from "./Dock";
import { Heard, Island, lengthOf, still, type Said } from "./Island";
import { Land } from "./Land";

const SAY: Record<string, Said> = {
  apps: { q: [["Open Notes,", "Opened Notes"], ["set a timer for ten minutes", "Timer for 10 minutes"], ["and turn the volume down.", "Volume 38%"]] },
  file: { q: [["Turn these photos into one PDF", "Made photos.pdf"], ["and remind me to send it at five.", "At 5:00 PM: Send it"]] },
  agent: { q: [["Ask Claude to fix the login page in my shop.", "Claude Code is on it"]] },
  write: { q: [["Write to Noor that the boat leaves at six.", "Written. Shall I send it?"]] },
  night: { q: [["Wake me up at seven.", "Alarm at 7:00 AM"]] },
};
const ASKS = [["apps", "web", "Apps"], ["file", "doc", "Files"], ["agent", "code", "Agents"], ["write", "voice", "Writing"], ["night", "clock", "Alarms"]] as const;
type Ask = (typeof ASKS)[number][0];

/** Talking to it: pick something to say, and the island hears it word by word and does each part as it comes. */
export function Talk() {
  const [[on, t], set] = useState<[Ask, number]>(["apps", 99]), [mine, setMine] = useState(false), [seen, setSeen] = useState(false), box = useRef<HTMLDivElement>(null), n = lengthOf(SAY[on]!);
  useEffect(() => { if (still()) return; const io = new IntersectionObserver((es) => setSeen(es[es.length - 1]!.isIntersecting), { threshold: 0.4 }); io.observe(box.current!); return () => io.disconnect(); }, []);
  useEffect(() => { if (seen) set(([k]) => [k, 0]); }, [seen]);
  useEffect(() => {
    if (!seen || (t > n + 1 && mine)) return;
    const id = setTimeout(() => set(([k, x]) => (x > n + 1 ? [ASKS[(ASKS.findIndex(([a]) => a === k) + 1) % ASKS.length]![0], 0] : [k, x + 1])), t > n + 1 ? 3200 : t ? 210 : 600); return () => clearTimeout(id);
  }, [on, t, n, seen, mine]);
  return <section id="voice"><div className="wrap"><div className="head"><h2>Tell Skipper.</h2><p>Hold a key and talk to the puffin in your notch. The first part is done while you are still saying the second. Before anything is sent or deleted, Skipper asks.</p></div>
    <div className="scene talk" ref={box}><Land light="night" x="30%" /><Island show={on} w={520}><Heard said={SAY[on]!} t={t} /></Island>
      <Dock of={ASKS} on={on} pick={(k) => { setMine(true); set([k, still() ? 99 : 0]); }} label="Things to say" /></div></div></section>;
}
