"use client";
import type { ReactNode } from "react";
import { icons } from "./Icons";
import { Island, Pointer, Tick, useBeat } from "./Island";
import { Land, type Light } from "./Land";
import { Sheet } from "./Moments";

/* In each card the notch hangs from the card's own edge and does one thing; what that is stands below it. A story runs only while its card can be seen. */
function Card({ of, wide, title, text, light, x, children }: { of?: React.RefObject<HTMLLIElement | null>; wide?: boolean; title: string; text: string; light?: Light; x?: string; children: ReactNode }) {
  return <li ref={of} className={`act${wide ? " wide" : ""}`}><div className="scene" aria-hidden="true"><Land small light={light} x={x} />{children}</div><h3>{title}</h3><p>{text}</p></li>;
}

function Agents() {
  const [ref, t] = useBeat<HTMLLIElement>([1700, 1500, 900, 350, 2600], 1), ask = t > 0 && t < 4;
  return <Card of={ref} wide title="Your coding agents can reach you" text="Claude Code or Codex is stuck on a question? It comes up at the top of the screen, and you answer it right there." x="64%">
    <Island show={ask ? "ask" : t ? "yes" : "work"} w={ask ? 360 : 240}>{ask
      ? <div className="ask"><div className="i-who"><i className="bot">{icons.agent}</i><div><h4>Claude Code</h4><p>wants to run <code>bun test</code></p></div></div><div className="i-keys"><span className="i-key dim">Deny</span><span className={`i-key${t === 3 ? " hit" : ""}`}>Allow<Pointer className={t > 1 ? "in" : ""} /></span></div></div>
      : <div className="mini"><i className="bot">{icons.agent}</i><span>{t ? "Tests are running" : "Working"}</span>{t ? <Tick /> : <i className="spin" />}</div>}</Island></Card>;
}
function Shot() {
  const [ref, t] = useBeat<HTMLLIElement>([1500, 1100, 1100, 3200], 3);
  return <Card of={ref} wide title="Screenshots worth sending" text="Put one on a sunset, point at what matters, and cover what is private." x="8%">
    <Island show={t ? "done" : "new"} w={240}><div className="mini"><span>{t > 2 ? "Copied" : t ? "Beautify" : "New screenshot"}</span>{t > 2 ? <Tick /> : <i className="bi">{icons.generate}</i>}</div></Island>
    <div className={`shot s${t}`}><div><i /><b /><b /><b /><u /><svg viewBox="0 0 60 40"><path pathLength="1" d="M56 4C40 2 22 8 12 30" /><path pathLength="1" d="M8 16l3 16 14-8" /></svg></div></div></Card>;
}
function Drop() {
  const [ref, t] = useBeat<HTMLLIElement>([1100, 1100, 1700, 500, 2400], 2);
  return <Card of={ref} title="A shelf for loose files" text="Leave a file in the notch while you look for its place. Pick it up again as it was, or as a PDF." x="62%">
    <Island show={t < 1 ? "shut" : t < 2 ? "open" : "in"} w={t < 1 ? 170 : 270}>{t < 1 ? <div className="mini shut" /> : t < 2 ? <div className="hole">Drop it here</div>
      : <div className="kept"><Sheet kind={t > 3 ? "pdf" : "pic"} name={t > 3 ? "beach.pdf" : "beach.jpg"} /><div className="i-keys col"><span className={`i-key${t === 3 ? " hit" : ""}`}>{t > 3 ? "Drag it out" : "Make a PDF"}</span><span className="i-key dim">Zip</span></div></div>}</Island>
    <div className={`lug s${t}`}><Sheet kind="pic" name="" /><Pointer className="in" /></div></Card>;
}
function Copy() {
  const [ref, t] = useBeat<HTMLLIElement>([900, 900, 500, 2800], 3);
  return <Card of={ref} title="Yesterday’s copy is still here" text="Every copy is kept. Press ⌥V in a text field, and Isle picks the one that fits." x="22%">
    <Island show={t > 2 ? "copied" : "shut"} w={t > 2 ? 280 : 170}>{t > 2 ? <div className="mini wide"><span>Gate B12, 18:40</span><Tick /></div> : <div className="mini shut" />}</Island>
    <div className="note"><p>Hi Noor, we land tonight. <mark className={t ? "on" : ""}>Gate B12, 18:40.</mark></p><div className="caps"><kbd className={t === 2 ? "hit" : ""}>⌘</kbd><kbd className={t === 2 ? "hit" : ""}>C</kbd></div></div></Card>;
}
function Remind() {
  const [ref, t] = useBeat<HTMLLIElement>([1800, 3400, 500], 1);
  return <Card of={ref} wide title="Reminders that wait for you" text="“Water the plants at five.” At five it rings, and it does not leave before you have answered." light="dusk" x="18%">
    <Island show={t ? "ring" : "shut"} w={t ? 270 : 170}>{t ? <div className="rings"><i className="bi">{icons.bell}</i><h4>Water the plants</h4><div className="i-keys"><span className={`i-key${t === 2 ? " hit" : ""}`}>Done</span><span className="i-key dim">In 10 min</span></div></div> : <div className="mini shut" />}</Island>
    <div className="big-time">{t ? "5:00" : "4:59"}</div></Card>;
}
function Anywhere() {
  const [ref, t] = useBeat<HTMLLIElement>([2400, 3600], 1);
  return <Card of={ref} title="No notch? It floats" text="On Windows, on Linux and on any other screen, Isle is a small black capsule." light="dusk" x="66%">
    <Island show={t ? "cap" : "notch"} w={t ? 270 : 230} float={t > 0}><div className="mini"><i className="disc" /><span>{t ? "Midnight Run" : ""}</span><i className="eq"><b /><b /><b /><b /></i></div></Island></Card>;
}

const ALSO: [string, string][] = [
  ["It types for you", "Talk, and the words appear in the app you are in, a moment behind your voice."], ["Across to your phone", "Scan a code and a file crosses over on your own network."], ["Every weekday at nine", "“Open Slack and Notes.” Tell it once, and it is done every morning."],
  ["What is left of your plan", "How much Claude Code and Codex you have left, and when it fills up again."], ["A tidy disk", "Old caches, logs and installers. You see the list first."], ["Your own island", "Nine themes, and packs for coding, study, making things or music."],
];
export function Bento() {
  return <section id="features"><div className="wrap"><div className="head"><h2>The notch gets a job.</h2><p>Each picture acts out one thing Isle does. The rest of the time it is just a notch.</p></div>
    <ul className="acts"><Agents /><Drop /><Copy /><Shot /><Remind /><Anywhere /></ul>
    <dl className="also">{ALSO.map(([h, p]) => <div key={h}><dt>{h}</dt><dd>{p}</dd></div>)}</dl></div></section>;
}
