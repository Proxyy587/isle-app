"use client";
import { useState } from "react";
import Link from "next/link";
import { ART, type Art } from "@/lib/harbour/art";

const TOOLS: [string, string, string][] = [
  ["timer", "Timer", "Counts down in the notch. A stopwatch and an alarm are with it."], ["awake", "Keep awake", "Your computer stays on while you need it to."], ["prompter", "Prompter", "Your script scrolls by, right under the camera."],
  ["readycheck", "Ready check", "A look at your camera and microphone before the call."], ["colour", "Colour", "Take any colour from the screen and copy it."], ["memo", "Voice memo", "Say it before you forget it."],
  ["notes", "Notepad", "One page that is always at hand."], ["tasks", "Tasks", "A short list for the day."], ["transform", "Transform", "Tidies or converts the text you copied, in one tap."],
  ["generate", "Generate", "Passwords, IDs, filler text and the time as a number."], ["clipboard", "Clipboard", "Everything you copied, ready to search."], ["lyrics", "Now playing", "Play, skip and see the cover."],
  ["metronome", "Metronome", "Keeps the beat."], ["tuner", "Tuner", "Listens to a string and tells you which way to turn."], ["thismac", "This Mac", "How your computer is doing."],
  ["agents", "Agents", "Which coding agents are at work, and which need you."], ["shelf", "Shelf", "Drop files on it, pick them up where you need them."],
];
/** One colour of a drawing as a single path, a run of dots at a time. */
const path = (a: Art, c: string) => a.map((r, y) => [...r.matchAll(new RegExp(`${c}+`, "g"))].map((m) => `M${m.index} ${y}h${m[0].length}v1h-${m[0].length}z`).join("")).join("");
const Drawing = ({ art }: { art: Art }) => <g>{["1", "2", "3", "#"].map((c) => { const d = path(art, c); return d && <path key={c} className={`d${c === "#" ? 0 : c}`} d={d} />; })}</g>;

/** The small tools, each as the drawing it has in the Harbour theme. */
export function Tools() {
  const [on, setOn] = useState<string | null>(null), said = TOOLS.find((t) => t[0] === on);
  return (
    <section id="tools"><div className="wrap">
      <div className="head"><h2>{TOOLS.length} small tools.</h2><p className="tools-say" aria-live="polite">{said ? said[2] : "One search finds them all. Point at one to see what it does."}</p></div>
      <ul className="tools" onPointerLeave={() => setOn(null)}>{TOOLS.map(([id, name, does]) => { const [a, b] = ART[id]!, w = Math.max(...a.map((r) => r.length)), h = a.length; return (
        <li key={id}><button type="button" className={on === id ? "on" : ""} aria-label={`${name}: ${does}`} onPointerEnter={() => setOn(id)} onFocus={() => setOn(id)} onClick={() => setOn(id)}>
          <svg viewBox={`0 0 ${w} ${h}`} width={w * 5} height={h * 5} className={b ? "two" : ""} shapeRendering="crispEdges" aria-hidden="true"><Drawing art={a} />{b && <Drawing art={b} />}</svg><span className="px">{name}</span></button></li>); })}</ul>
      <p className="under">There are nine looks to pick from. This page wears Harbour, which follows the time of day. What you copy, drop and write stays on your computer, and voice reaches an AI model only after you pick one. <Link href="/privacy">See everything Isle can send</Link>.</p>
    </div></section>
  );
}
