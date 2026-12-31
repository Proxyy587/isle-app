"use client";
import type { ReactNode } from "react";
import { icons } from "./Icons";
import { Island, Pointer, Tick, useBeat } from "./Island";
import { Islander } from "./Islander";
import { Land, type Light } from "./Land";
import { Sheet } from "./Moments";

/* Each card is a piece of screen where one of the islanders does its work, and a word about it. A story runs only while its card can be seen. */
function Card({ of, wide, title, text, light, x, children }: { of?: React.RefObject<HTMLLIElement | null>; wide: number; title: string; text: string; light?: Light; x?: string; children: ReactNode }) {
  return <li ref={of} className={`card w${wide}`}><div className="scene" aria-hidden="true"><Land light={light} x={x} shore />{children}</div><div className="card-say"><h3>{title}</h3><p>{text}</p></div></li>;
}

function Agents() {
  const [ref, t] = useBeat<HTMLLIElement>([1700, 1500, 900, 350, 2600], 1), asks = t > 0 && t < 4;
  return <Card of={ref} wide={7} title="Your agents can reach you" text="Claude Code, Codex and others tell you when they are done or stuck. Say yes from the notch, wherever you are." x="56%">
    <Island show={asks ? "ask" : t ? "yes" : "work"} w={asks ? 380 : 250}>{asks
      ? <div className="ask"><div className="i-who"><i className="bot">{icons.agent}</i><div><h4>Claude Code</h4><p>wants to run <code>bun test</code></p></div></div><div className="i-keys"><span className="i-key dim">Deny</span><span className={`i-key${t === 3 ? " hit" : ""}`}>Allow<Pointer className={t > 1 ? "in" : ""} /></span></div></div>
      : <div className="mini"><i className="bot">{icons.agent}</i><span>{t ? "Tests are running" : "Working"}</span>{t ? <Tick /> : <i className="spin" />}</div>}</Island>
    <Islander who="octopus" className="stand" hop={t === 4} /></Card>;
}
function Drop() {
  const [ref, t] = useBeat<HTMLLIElement>([1100, 1100, 1700, 500, 2400], 2);
  return <Card of={ref} wide={5} title="Files wait for you" text="Drop one on the notch and it stays. Make it a PDF, zip it, send it to your phone, or drag it into any app." x="30%">
    <Island show={t < 1 ? "shut" : t < 2 ? "open" : "in"} w={t < 1 ? 170 : 290}>{t < 1 ? <div className="mini shut" /> : t < 2 ? <div className="hole">Drop it here</div>
      : <div className="kept"><Sheet kind={t > 3 ? "pdf" : "pic"} name={t > 3 ? "beach.pdf" : "beach.jpg"} /><div className="i-keys col"><span className={`i-key${t === 3 ? " hit" : ""}`}>{t > 3 ? "Drag it out" : "Make a PDF"}</span><span className="i-key dim">Zip</span></div></div>}</Island>
    <div className={`lug s${t}`}><Sheet kind="pic" name="" /></div><Islander who="hermit" className="stand mid" hop={t === 1 || t === 4} /></Card>;
}
function Copy() {
  const [ref, t] = useBeat<HTMLLIElement>([900, 900, 500, 2800], 3);
  return <Card of={ref} wide={4} title="It repeats what you copy" text="Every copy is kept, so the one from an hour ago is still there to paste." x="96%">
    <Island show={t > 2 ? "copied" : "shut"} w={t > 2 ? 270 : 170}>{t > 2 ? <div className="mini wide"><span>Gate B12, 18:40</span><Tick /></div> : <div className="mini shut" />}</Island>
    <div className="note"><Islander who="parrot" hop={t === 3} /><p>Hi Sam, we land tonight. <mark className={t ? "on" : ""}>Gate B12, 18:40.</mark></p><div className="caps"><kbd className={t === 2 ? "hit" : ""}>⌘</kbd><kbd className={t === 2 ? "hit" : ""}>C</kbd></div></div></Card>;
}
function Remind() {
  const [ref, t] = useBeat<HTMLLIElement>([1800, 3400, 500], 1);
  return <Card of={ref} wide={4} title="It won’t let you forget" text="Say “remind me to call Sam at five”. It rings, and stays until you answer." light="dusk" x="20%">
    <Island show={t ? "ring" : "shut"} w={t ? 270 : 170}>{t ? <div className="rings"><i className="bi">{icons.bell}</i><h4>Call Sam</h4><div className="i-keys"><span className={`i-key${t === 2 ? " hit" : ""}`}>Done</span><span className="i-key dim">In 10 min</span></div></div> : <div className="mini shut" />}</Island>
    <Islander who="rooster" className="stand" hop={t === 1} /><div className="dots">{t ? "5:00" : "4:59"}</div></Card>;
}
function Shot() {
  const [ref, t] = useBeat<HTMLLIElement>([1500, 1100, 1100, 3200], 3);
  return <Card of={ref} wide={4} title="Screenshots, dressed up" text="Give one a background and an arrow, hide what is private, and paste it." x="4%">
    <Island show={t ? "done" : "new"} w={240}><div className="mini"><span>{t > 2 ? "Copied" : t ? "Beautify" : "New screenshot"}</span>{t > 2 ? <Tick /> : <i className="bi">{icons.generate}</i>}</div></Island>
    <div className={`shot s${t}`}><div><i /><b /><b /><b /><u /><svg viewBox="0 0 60 40"><path pathLength="1" d="M56 4C40 2 22 8 12 30" /><path pathLength="1" d="M8 16l3 16 14-8" /></svg></div></div></Card>;
}
const WHERE: [string, string, Light][] = [["Mac", "It lives in the notch.", "day"], ["Windows", "A small capsule at the top.", "dusk"], ["Linux", "The same capsule, the same island.", "night"]];
function Anywhere() {
  const [ref, t] = useBeat<HTMLLIElement>([2600, 2600, 2600], 0);
  return <li ref={ref} className="card w12 where"><ul>{WHERE.map(([os, p, light], k) => <li key={os}><div className="scene" aria-hidden="true"><Land light={light} x="61%" px={2} />
    <Island show={k === t ? "on" : "off"} w={k === t ? 230 : 130} float={k > 0}><div className="mini"><i className="disc" /><span>{k === t ? "Midnight Run" : ""}</span><i className="eq"><b /><b /><b /><b /></i></div></Island></div>
    <h3>{os}</h3><p>{p}</p></li>)}</ul></li>;
}

const MORE: [string, string][] = [
  ["Send to your phone", "Scan a code and files go straight across your own network."], ["Plan limits", "How much of your Claude Code and Codex plan is left."], ["Rules", "“When my battery hits 30%, tell me to plug in.” Say it once."],
  ["Smart paste", "Press ⌥V and Isle finds which of your last copies fits."], ["Clean up", "Old caches, logs and installers, gone in one press."], ["Make it yours", "Nine themes, your own widgets, packs for work or music."],
];
export function Bento() {
  return <section id="features"><div className="wrap"><h2 className="loud">Everyone up there has a job.</h2>
    <ul className="bento"><Agents /><Drop /><Copy /><Remind /><Shot /><Anywhere /></ul>
    <dl className="more">{MORE.map(([h, p]) => <div key={h}><dt>{h}</dt><dd>{p}</dd></div>)}</dl></div></section>;
}
