"use client";
import { useState } from "react";
import { Harbour } from "./Harbour";
import { icons } from "./Icons";

/** Its pages, each with a picture of the real app (public/assets/isle) and its own hour in the harbour. */
const PAGES: { id: string; name: string; pic: string; h: number; hour: number; title: string; text: string; alt: string }[] = [
  { id: "music", name: "Music", pic: "music", h: 480, hour: 18.6, title: "What is playing, and the words to it", text: "Spotify, Apple Music and most other players. Skip, seek, and read along with the lyrics.", alt: "A song playing, with its cover, progress and buttons" },
  { id: "copy", name: "Clipboard", pic: "clipboard", h: 492, hour: 7, title: "Everything you copied", text: "Text, links and pictures, ready to search. A new screenshot is copied for you, and can be made pretty first.", alt: "Copied links, text and pictures with a search field" },
  { id: "files", name: "Files", pic: "shelf", h: 438, hour: 11, title: "A shelf that also converts", text: "Drop files on the notch and pick them up where you need them. Or send them to your phone, merge them, or turn them into another kind.", alt: "Three files on the shelf" },
  { id: "timer", name: "Timer", pic: "timer", h: 620, hour: 13.5, title: "Time, where you can see it", text: "Timer, stopwatch and alarm. While one runs, the closed notch counts along.", alt: "A five minute timer with a dial and buttons" },
  { id: "agents", name: "Agents", pic: "agents", h: 828, hour: 21.5, title: "Your coding agents, without the terminal", text: "See what Claude Code, Codex and others are doing. When one needs a yes, only the question comes down. What is left of your plan is there too.", alt: "Claude Code asks to run a command, with Allow and Deny. Codex is at work below it" },
  { id: "clean", name: "Clean up", pic: "clean", h: 482, hour: 6.4, title: "Room on your disk", text: "Finds old caches, logs and installers, shows you what they are, and removes them when you say so.", alt: "Clean up shows the free space on the disk and what can go" },
];
const ICON = { music: icons.music, copy: icons.clip, files: icons.shelf, timer: icons.timer, agents: icons.agent, clean: icons.tools } as Record<string, React.ReactNode>;

export function Tour() {
  const [i, setI] = useState(0), p = PAGES[i]!;
  const go = (n: number) => { const k = (n + PAGES.length) % PAGES.length; setI(k); document.getElementById(`t-${PAGES[k]!.id}`)?.focus(); };
  return (
    <section id="features"><div className="wrap">
      <div className="head"><h2>Everything small, in one place.</h2><p>Hover the notch and it is there. Move away and it is gone.</p></div>
      <div className="tour">
        <div className="pills" role="tablist" aria-label="Pages of Isle" onKeyDown={(e) => { if (e.key === "ArrowRight") go(i + 1); else if (e.key === "ArrowLeft") go(i - 1); }}>
          {PAGES.map((x, k) => <button key={x.id} id={`t-${x.id}`} type="button" role="tab" aria-selected={k === i} aria-controls="tour" tabIndex={k === i ? 0 : -1} onClick={() => setI(k)}><span className="bi">{ICON[x.id]}</span>{x.name}</button>)}
        </div>
        <div className="scene" id="tour" role="tabpanel" aria-labelledby={`t-${p.id}`}><Harbour rock={0.88} sun={0.14} boat={0.3} hour={p.hour} />
          {PAGES.map((x, k) => <img key={x.id} className={k === i ? "on" : ""} src={`/assets/isle/${x.pic}.webp`} width={1184} height={x.h} alt={k === i ? x.alt : ""} aria-hidden={k !== i} loading="lazy" decoding="async" />)}
        </div>
        <div className="tour-say" aria-live="polite"><h3>{p.title}</h3><p>{p.text}</p></div>
      </div>
    </div></section>
  );
}
