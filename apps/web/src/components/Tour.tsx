"use client";
import { useState, type CSSProperties } from "react";

/** Its pages, each with a picture of the real app (public/assets/isle). */
const PAGES: { id: string; name: string; pic: string; w: number; h: number; text: string; alt: string }[] = [
  { id: "music", name: "Music", pic: "music", w: 1112, h: 415, text: "Spotify, Apple Music and most other players, with the lyrics.", alt: "A song playing, with its cover, progress and buttons" },
  { id: "day", name: "Your day", pic: "day", w: 1184, h: 406, text: "Meetings you can join, reminders and to-dos, in the order they come.", alt: "A list with a design review and a Join button, a reminder to call Sam, and lunch with Maya" },
  { id: "copy", name: "Clipboard", pic: "clipboard", w: 1184, h: 492, text: "Everything you copied, ready to search and paste again.", alt: "Copied links, text and pictures with a search field" },
  { id: "files", name: "Files", pic: "shelf", w: 1184, h: 438, text: "Drop files on the notch. Pick them up later, convert them, or send them to your phone.", alt: "Three files on the shelf" },
  { id: "agents", name: "Agents", pic: "agents", w: 1112, h: 761, text: "See what Claude Code and Codex are doing, and say yes or no from here.", alt: "Claude Code asks to run a command, with Allow and Deny. Codex is at work below it" },
];

export function Tour() {
  const [i, setI] = useState(0), p = PAGES[i]!;
  const go = (n: number) => { const k = (n + PAGES.length) % PAGES.length; setI(k); document.getElementById(`t-${PAGES[k]!.id}`)?.focus(); };
  return (
    <section id="features"><div className="wrap">
      <div className="head"><h2>Everything small, in one place.</h2></div>
      <div className="show">
        <div className="pills" role="tablist" aria-label="Pages of Isle" onKeyDown={(e) => { if (e.key === "ArrowRight") go(i + 1); else if (e.key === "ArrowLeft") go(i - 1); }}>
          {PAGES.map((x, k) => <button key={x.id} id={`t-${x.id}`} type="button" role="tab" aria-selected={k === i} aria-controls="tour" tabIndex={k === i ? 0 : -1} onClick={() => setI(k)}>{x.name}</button>)}
        </div>
        <div className="panel" id="tour" role="tabpanel" aria-labelledby={`t-${p.id}`} style={{ "--tall": p.h / p.w } as CSSProperties}>
          {PAGES.map((x, k) => <img key={x.id} className={k === i ? "on" : ""} src={`/assets/isle/${x.pic}.webp`} width={x.w} height={x.h} alt={k === i ? x.alt : ""} aria-hidden={k !== i} loading="lazy" decoding="async" />)}
        </div>
        <p className="show-line" aria-live="polite">{p.text}</p>
      </div>
    </div></section>
  );
}
