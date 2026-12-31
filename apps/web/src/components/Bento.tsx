"use client";
import { useMemo, type ReactNode } from "react";
import { Harbour } from "./Harbour";
import { icons } from "./Icons";
import { Heard, Island, Pointer, Tick, lengthOf, useBeat, type Said } from "./Island";
import { Sheet } from "./Moments";

/* Seven small screens, each with an island at its top doing one thing. A story runs only while its card can be seen. */
function Card({ of, wide, tone, title, text, id, children }: { of: React.RefObject<HTMLLIElement | null>; wide: number; tone: string; title: string; text: string; id?: string; children: ReactNode }) {
  return <li ref={of} id={id} className={`card ${tone}`} style={{ "--n": wide } as React.CSSProperties}><div className="card-top" aria-hidden="true">{children}</div><div className="card-say"><h3>{title}</h3><p>{text}</p></div></li>;
}

const SAID: Said = { q: [["Open Notes,", "Opened Notes"], ["set a timer for ten minutes", "Timer for 10 minutes"], ["and turn the volume down.", "Volume 38%"]] };
function Talk() {
  const n = lengthOf(SAID), beats = useMemo(() => [700, ...Array<number>(n).fill(210), 350, 3400], [n]), [ref, t] = useBeat<HTMLLIElement>(beats, n + 2);
  return <Card of={ref} id="voice" wide={7} tone="sky" title="It starts before you finish." text="Hold a key and say it. Notes is open while you are still on the timer. No typing, no clicking."><Island show="talk" w={520}><Heard said={SAID} t={t} /></Island></Card>;
}

function Agents() {
  const [ref, t] = useBeat<HTMLLIElement>([1700, 1500, 900, 350, 2600], 1), ask = t > 0 && t < 4;
  return <Card of={ref} wide={5} tone="dusk" title="Your agents ask. You say yes." text="Claude Code, Codex and others tell you when they need you, wherever you are on your computer.">
    <Island show={ask ? "ask" : t ? "yes" : "work"} w={ask ? 380 : 250}>{ask
      ? <div className="ask"><div className="i-who"><i className="bot">{icons.agent}</i><div><h4>Claude Code</h4><p>wants to run <code>bun test</code></p></div></div><div className="i-keys"><span className="i-key dim">Deny</span><span className={`i-key${t === 3 ? " hit" : ""}`}>Allow<Pointer className={t > 1 ? "in" : ""} /></span></div></div>
      : <div className="mini"><i className="bot">{icons.agent}</i><span>{t ? "Tests are running" : "Working"}</span>{t ? <Tick /> : <i className="spin" />}</div>}</Island>
    <div className="term"><p><b>›</b> Fix the login page</p><p>Edited login.ts</p><p className={t > 0 && t < 4 ? "wait" : ""}>{t === 4 ? "✓ 48 tests passed" : t ? "Waiting for you" : "Thinking"}</p></div></Card>;
}

function Drop() {
  const [ref, t] = useBeat<HTMLLIElement>([1100, 1100, 1700, 500, 2400], 2);
  return <Card of={ref} wide={4} tone="sun" title="Drop it. Drag it out anywhere." text="Keep files in the notch, turn them into a PDF or a zip, then drag them into any app.">
    <Island show={t < 1 ? "shut" : t < 2 ? "open" : "in"} w={t < 1 ? 190 : 290}>{t < 1 ? <div className="mini shut" /> : t < 2 ? <div className="hole"><i className="bi">{icons.drop}</i>Drop it here</div>
      : <div className="kept"><Sheet kind={t > 3 ? "pdf" : "pic"} name={t > 3 ? "beach.pdf" : "beach.jpg"} /><div className="i-keys col"><span className={`i-key${t === 3 ? " hit" : ""}`}>{t > 3 ? "Drag it out" : "Make a PDF"}</span><span className="i-key dim">Zip</span></div></div>}</Island>
    <div className={`lug s${t}`}><Sheet kind="pic" name="beach.jpg" /><Pointer className="in" /></div></Card>;
}

function Copy() {
  const [ref, t] = useBeat<HTMLLIElement>([900, 900, 500, 2800], 3);
  return <Card of={ref} wide={4} tone="foam" title="Copied. You saw it." text="The notch opens a little to show what you copied, and keeps every copy for later.">
    <Island show={t > 2 ? "copied" : "shut"} w={t > 2 ? 330 : 190}>{t > 2 ? <div className="mini wide"><span>Gate B12, 18:40</span><Tick /></div> : <div className="mini shut" />}</Island>
    <div className="note"><p>Hi Sam, we land tonight.<br /><mark className={t ? "on" : ""}>Gate B12, 18:40.</mark> See you there.</p><div className="caps"><kbd className={t === 2 ? "hit" : ""}>⌘</kbd><kbd className={t === 2 ? "hit" : ""}>C</kbd></div></div></Card>;
}

function Remind() {
  const [ref, t] = useBeat<HTMLLIElement>([1800, 3400, 500], 1);
  return <Card of={ref} wide={4} tone="dawn" title="It tells you at five." text="Say “remind me to call Sam at five”. It rings, and stays until you answer.">
    <Island show={t ? "ring" : "shut"} w={t ? 310 : 190}>{t ? <div className="rings"><i className="bi">{icons.bell}</i><h4>Call Sam</h4><div className="i-keys"><span className={`i-key${t === 2 ? " hit" : ""}`}>Done</span><span className="i-key dim">In 10 min</span></div></div> : <div className="mini shut" />}</Island>
    <div className="big-time">{t ? "5:00" : "4:59"}</div></Card>;
}

function Shot() {
  const [ref, t] = useBeat<HTMLLIElement>([1500, 1100, 1100, 3200], 3);
  return <Card of={ref} wide={5} tone="night" title="Screenshots worth sending." text="A background, round corners, an arrow. Hide what is private, then paste it.">
    <Island show={t ? "done" : "new"} w={250}><div className="mini"><i className="bi">{icons.generate}</i><span>{t > 2 ? "Copied" : t ? "Beautify" : "New screenshot"}</span>{t > 2 ? <Tick /> : null}</div></Island>
    <div className={`shot s${t}`}><div><i /><i /><i /><b /><b /><b /><u /><svg viewBox="0 0 60 40" aria-hidden="true"><path pathLength="1" d="M56 4C40 2 22 8 12 30" /><path pathLength="1" d="M8 16l3 16 14-8" /></svg></div></div></Card>;
}

const WHERE = ["Mac with a notch", "Windows", "Linux", "Any screen"];
function Anywhere() {
  const [ref, t] = useBeat<HTMLLIElement>([2400, 2000, 2000, 2000], 1);
  return <Card of={ref} wide={7} tone="view" title="No notch? It floats." text="On Windows, Linux and any other screen, Isle is a small black capsule. Point at it and it opens.">
    <Harbour rock={0.84} sun={0.16} boat={0.4} hour={18.9} words /><Island show={t ? "cap" : "notch"} w={t ? 270 : 230} float={t > 0}><div className="mini"><i className="disc" /><span>{t ? "Midnight Run" : ""}</span><i className="eq"><b /><b /><b /><b /></i></div></Island>
    <div className="where">{WHERE.map((w, k) => <span key={w} className={k === t ? "on" : ""}>{w}</span>)}</div></Card>;
}

export function Bento() {
  return <section id="features"><div className="wrap"><div className="head"><h2>Small island. Busy place.</h2></div><ul className="bento"><Talk /><Agents /><Drop /><Copy /><Remind /><Shot /><Anywhere /></ul></div></section>;
}
