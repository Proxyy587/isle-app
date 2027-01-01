"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { icons } from "./Icons";
import { Island, Pointer, Tick, useBeat } from "./Island";
import { Land, type Light } from "./Land";
import { Sheet } from "./Moments";
import { Tile } from "./Tile";

/* A card says what it is about, and plays it out below. A story runs only while its card can be seen. */
function Card({ of, title, text, light, x, children }: { of?: React.RefObject<HTMLLIElement | null>; title: string; text: string; light?: Light; x?: string; children: ReactNode }) {
  return <li ref={of} className="act"><h3>{title}</h3><p>{text}</p><div className="scene" aria-hidden="true"><Land small light={light} x={x} />{children}</div></li>;
}

function Agents() {
  const [ref, t] = useBeat<HTMLLIElement>([1700, 1500, 900, 350, 2600], 1), ask = t > 0 && t < 4;
  return <Card of={ref} title="your coding agents can reach you" text="Claude Code or Codex is stuck on a question? it comes up in the notch, and you answer it right there." x="64%">
    <Island show={ask ? "ask" : t ? "yes" : "work"} w={ask ? 360 : 240}>{ask
      ? <div className="ask"><div className="i-who"><i className="bot">{icons.agent}</i><div><h4>Claude Code</h4><p>wants to run <code>bun test</code></p></div></div><div className="i-keys"><span className="i-key dim">Deny</span><span className={`i-key${t === 3 ? " hit" : ""}`}>Allow<Pointer className={t > 1 ? "in" : ""} /></span></div></div>
      : <div className="mini"><i className="bot">{icons.agent}</i><span>{t ? "Tests are running" : "Working"}</span>{t ? <Tick /> : <i className="spin" />}</div>}</Island></Card>;
}
function Shot() {
  const [ref, t] = useBeat<HTMLLIElement>([1500, 1100, 1100, 3200], 3);
  return <Card of={ref} title="screenshots worth sending" text="put one on a sunset, point at what matters, and cover what is private." x="12%">
    <Island show={t ? "done" : "new"} w={240}><div className="mini"><span>{t > 2 ? "Copied" : t ? "Beautify" : "New screenshot"}</span>{t > 2 ? <Tick /> : <i className="bi">{icons.generate}</i>}</div></Island>
    <div className={`shot s${t}`}><div><i /><b /><b /><b /><u /><svg viewBox="0 0 60 40"><path pathLength="1" d="M56 4C40 2 22 8 12 30" /><path pathLength="1" d="M8 16l3 16 14-8" /></svg></div></div></Card>;
}
function Drop() {
  const [ref, t] = useBeat<HTMLLIElement>([1100, 1100, 1700, 500, 2400], 2);
  return <Card of={ref} title="a shelf for loose files" text="leave a file in the notch while you look for its place. pick it up as it was, or as a PDF." light="dusk" x="9%">
    <Island show={t < 1 ? "shut" : t < 2 ? "open" : "in"} w={t < 1 ? 170 : 270}>{t < 1 ? <div className="mini shut" /> : t < 2 ? <div className="hole">Drop it here</div>
      : <div className="kept"><Sheet kind={t > 3 ? "pdf" : "pic"} name={t > 3 ? "beach.pdf" : "beach.jpg"} /><div className="i-keys col"><span className={`i-key${t === 3 ? " hit" : ""}`}>{t > 3 ? "Drag it out" : "Make a PDF"}</span><span className="i-key dim">Zip</span></div></div>}</Island>
    <div className={`lug s${t}`}><Sheet kind="pic" name="" /><Pointer className="in" /></div></Card>;
}
function Copy() {
  const [ref, t] = useBeat<HTMLLIElement>([900, 900, 500, 2800], 3);
  return <Card of={ref} title="yesterday’s copy is still here" text="every copy is kept. press ⌥V in a text field, and Isle picks the one that fits." light="deep" x="100%">
    <Island show={t > 2 ? "copied" : "shut"} w={t > 2 ? 280 : 170}>{t > 2 ? <div className="mini wide"><span>Gate B12, 18:40</span><Tick /></div> : <div className="mini shut" />}</Island>
    <div className="note"><p>Hi Noor, we land tonight. <mark className={t ? "on" : ""}>Gate B12, 18:40.</mark></p><div className="caps"><kbd className={t === 2 ? "hit" : ""}>⌘</kbd><kbd className={t === 2 ? "hit" : ""}>C</kbd></div></div></Card>;
}

const BOARD: [string, string, string][] = [
  ["voice", "it types for you", "talk, and the words land in the app you are in, a moment behind your voice."], ["bell", "reminders that wait", "“water the plants at five.” at five it rings, and it stays until you answer."],
  ["share", "across to your phone", "scan a code, and a file crosses over on your own network."], ["gauge", "what is left of your plan", "how much Claude Code and Codex you have left, and when it fills up again."],
  ["clean", "a tidy disk", "old caches, logs and installers. you see the list before anything goes."], ["paint", "make it yours", "nine themes, and packs for coding, study, making things or music."],
];
/** Six small things on a sheet, with the sea floor and its small things behind it. */
export function Board() {
  return <section id="features" className="wrap"><div className="scene onsea"><Land light="deep" x="50%" /><div className="sheet-up"><h2>small things, handled.</h2><p>no window to open, and none to close.</p>
    <ul>{BOARD.map(([t, h, p]) => <li key={h}><Tile of={t} /><div><h3>{h}</h3><p>{p}</p></div></li>)}</ul></div></div></section>;
}

export function Bento() {
  return <section><div className="wrap"><div className="two"><h2>watch the notch work.</h2><p>each card plays one thing out, the way it happens on your screen.</p></div>
    <ul className="acts"><Agents /><Drop /><Copy /><Shot /></ul></div></section>;
}

const Mini = ({ children }: { children: ReactNode }) => <div className="mini">{children}</div>;
/** Where it sits on each kind of computer. */
export function Screens() {
  const at: [string, string, string, Light, ReactNode][] = [
    ["on a mac", "it grows out of the notch. on a screen without one, it floats just below the edge.", "mac", "day", <Island key="m" show="m" w={230}><Mini><i className="disc" /><span /><i className="eq"><b /><b /><b /><b /></i></Mini></Island>],
    ["on windows", "a small black capsule at the top of windows 10 and 11.", "windows", "dusk", <Island key="w" show="w" w={250} float><Mini><i className="bi">{icons.timer}</i><span>Deep work</span><em>24:10</em></Mini></Island>],
    ["on linux", "the same capsule, as an AppImage or a .deb.", "linux", "night", <Island key="l" show="l" w={250} float><Mini><i className="bot">{icons.agent}</i><span>Working</span><i className="spin" /></Mini></Island>],
  ];
  return <section><div className="wrap"><div className="two"><h2>notch or no notch.</h2><p>the same island on every computer you use.</p></div>
    <ul className="screens">{at.map(([h, p, os, light, il]) => <li key={h}><div className="scene" aria-hidden="true"><Land small light={light} x={light === "day" ? "70%" : light === "dusk" ? "14%" : "46%"} />{il}</div><h3>{h}</h3><p>{p}</p><Link href={`/download#${os}`}>get it for {os} <span aria-hidden="true">→</span></Link></li>)}</ul></div></section>;
}
