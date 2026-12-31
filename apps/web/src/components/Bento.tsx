"use client";
import { useMemo, useState, type ReactNode } from "react";
import { icons } from "./Icons";
import { Heard, Island, Pointer, Tick, lengthOf, useBeat, type Said } from "./Island";
import { Land, type Light } from "./Land";
import { Sheet, Showing, type Moment } from "./Moments";
import { Tile } from "./Tile";

/* Grey cards. In each, a word about one thing and a piece of screen where the island does it. A story runs only while its card can be seen. */
function Card({ of, wide, tile, title, text, light, at, children }: { of?: React.RefObject<HTMLLIElement | null>; wide: number; tile: string; title: string; text: string; light?: Light; at?: string; children: ReactNode }) {
  return <li ref={of} className={`card w${wide}`}><div className="card-say"><h3><Tile of={tile} />{title}</h3><p>{text}</p></div><div className="scene" aria-hidden="true"><Land small light={light} at={at} />{children}</div></li>;
}

const PAGES: [Moment, string, string, string][] = [
  ["music", "music", "music", "the song, its words, and the controls"], ["meetings", "cal", "your day", "meetings with a join button, reminders and to-dos"], ["files", "folder", "shelf", "keep files, turn them into a PDF or a zip, drag them out"],
  ["clipboard", "clip", "clipboard", "everything you copied, ready to paste again"], ["timers", "clock", "timers", "deep work, with notices kept away until it is over"],
];
function Pages() {
  const [on, setOn] = useState<Moment>("music");
  return <li className="card w6 pages"><div><h3>one notch. it all opens.</h3><p>pick one and look.</p>
    <div role="group" aria-label="Pages of the island">{PAGES.map(([k, t, n, d]) => <button key={k} type="button" aria-pressed={k === on} onClick={() => setOn(k)}><Tile of={t} /><span><b>{n}</b><small>{d}</small></span></button>)}</div></div>
    <div className="scene"><Land at="80% 100%" /><Showing what={on} /></div></li>;
}

function Agents() {
  const [ref, t] = useBeat<HTMLLIElement>([1700, 1500, 900, 350, 2600], 1), ask = t > 0 && t < 4;
  return <Card of={ref} wide={3} tile="agent" title="coding agents" text="Claude Code, Codex and others tell you when they need you. say yes from the notch, wherever you are." at="82% 100%">
    <Island show={ask ? "ask" : t ? "yes" : "work"} w={ask ? 360 : 240}>{ask
      ? <div className="ask"><div className="i-who"><i className="bot">{icons.agent}</i><div><h4>Claude Code</h4><p>wants to run <code>bun test</code></p></div></div><div className="i-keys"><span className="i-key dim">Deny</span><span className={`i-key${t === 3 ? " hit" : ""}`}>Allow<Pointer className={t > 1 ? "in" : ""} /></span></div></div>
      : <div className="mini"><i className="bot">{icons.agent}</i><span>{t ? "Tests are running" : "Working"}</span>{t ? <Tick /> : <i className="spin" />}</div>}</Island></Card>;
}
function Shot() {
  const [ref, t] = useBeat<HTMLLIElement>([1500, 1100, 1100, 3200], 3);
  return <Card of={ref} wide={3} tile="shot" title="screenshots" text="give one a background, round corners and an arrow, hide what is private, and paste it." at="20% 60%">
    <Island show={t ? "done" : "new"} w={240}><div className="mini"><span>{t > 2 ? "Copied" : t ? "Beautify" : "New screenshot"}</span>{t > 2 ? <Tick /> : <i className="bi">{icons.generate}</i>}</div></Island>
    <div className={`shot s${t}`}><div><i /><b /><b /><b /><u /><svg viewBox="0 0 60 40"><path pathLength="1" d="M56 4C40 2 22 8 12 30" /><path pathLength="1" d="M8 16l3 16 14-8" /></svg></div></div></Card>;
}
function Drop() {
  const [ref, t] = useBeat<HTMLLIElement>([1100, 1100, 1700, 500, 2400], 2);
  return <Card of={ref} wide={2} tile="folder" title="files" text="drop one on the notch. drag it out into any app, or make it a PDF first." at="78% 100%">
    <Island show={t < 1 ? "shut" : t < 2 ? "open" : "in"} w={t < 1 ? 170 : 270}>{t < 1 ? <div className="mini shut" /> : t < 2 ? <div className="hole">Drop it here</div>
      : <div className="kept"><Sheet kind={t > 3 ? "pdf" : "pic"} name={t > 3 ? "beach.pdf" : "beach.jpg"} /><div className="i-keys col"><span className={`i-key${t === 3 ? " hit" : ""}`}>{t > 3 ? "Drag it out" : "Make a PDF"}</span><span className="i-key dim">Zip</span></div></div>}</Island>
    <div className={`lug s${t}`}><Sheet kind="pic" name="" /><Pointer className="in" /></div></Card>;
}
function Copy() {
  const [ref, t] = useBeat<HTMLLIElement>([900, 900, 500, 2800], 3);
  return <Card of={ref} wide={2} tile="clip" title="clipboard" text="the notch shows what you copied, and keeps every copy for later." at="30% 40%">
    <Island show={t > 2 ? "copied" : "shut"} w={t > 2 ? 280 : 170}>{t > 2 ? <div className="mini wide"><span>Gate B12, 18:40</span><Tick /></div> : <div className="mini shut" />}</Island>
    <div className="note"><p>Hi Sam, we land tonight. <mark className={t ? "on" : ""}>Gate B12, 18:40.</mark></p><div className="caps"><kbd className={t === 2 ? "hit" : ""}>⌘</kbd><kbd className={t === 2 ? "hit" : ""}>C</kbd></div></div></Card>;
}
function Remind() {
  const [ref, t] = useBeat<HTMLLIElement>([1800, 3400, 500], 1);
  return <Card of={ref} wide={2} tile="bell" title="reminders" text="say “remind me to call Sam at five”. it rings, and stays until you answer." light="dusk" at="76% 100%">
    <Island show={t ? "ring" : "shut"} w={t ? 270 : 170}>{t ? <div className="rings"><i className="bi">{icons.bell}</i><h4>Call Sam</h4><div className="i-keys"><span className={`i-key${t === 2 ? " hit" : ""}`}>Done</span><span className="i-key dim">In 10 min</span></div></div> : <div className="mini shut" />}</Island>
    <div className="big-time">{t ? "5:00" : "4:59"}</div></Card>;
}
const WHERE = ["Mac with a notch", "Windows", "Linux", "Any screen"];
function Anywhere() {
  const [ref, t] = useBeat<HTMLLIElement>([2400, 2000, 2000, 2000], 1);
  return <li ref={ref} className="card w6 pages any"><div><h3>no notch? it floats.</h3><p>on Windows, Linux and any other screen, Isle is a small black capsule at the top. point at it and it opens.</p>
    <ul>{WHERE.map((w, k) => <li key={w} className={k === t ? "on" : ""}>{w}</li>)}</ul></div>
    <div className="scene" aria-hidden="true"><Land light="dusk" at="80% 100%" /><Island show={t ? "cap" : "notch"} w={t ? 270 : 230} float={t > 0}><div className="mini"><i className="disc" /><span>{t ? "Midnight Run" : ""}</span><i className="eq"><b /><b /><b /><b /></i></div></Island></div></li>;
}

const MORE: [string, string, string][] = [
  ["share", "send to your phone", "scan a code and files go straight across, over your own network. nothing in between."], ["gauge", "plan limits", "how much of your Claude Code and Codex plan is left, and when it resets."], ["rule", "rules", "“when my battery hits 30%, tell me to plug in.” say it once."],
  ["paste", "smart paste", "press ⌥V and Isle finds which of your last copies belongs in that field."], ["clean", "clean up", "old caches, logs and installers, gone in one press. it shows you first."], ["paint", "make it yours", "nine themes, your own widgets, and packs for work, study or music."],
];
export function Bento() {
  return <section id="features"><div className="wrap"><div className="two"><h2>your whole day,<br />up there.</h2><p>light on your battery, and out of the way until there is something worth a look.</p></div>
    <ul className="bento"><Pages /><Agents /><Shot /><Drop /><Copy /><Remind /><Anywhere /></ul>
    <ul className="more">{MORE.map(([t, h, p]) => <li key={h}><Tile of={t} /><div><h3>{h}</h3><p>{p}</p></div></li>)}</ul></div></section>;
}

const SAID: Said = { q: [["Open Notes,", "Opened Notes"], ["set a timer for ten minutes", "Timer for 10 minutes"], ["and turn the volume down.", "Volume 38%"]] };
const CAN: [string, string, string][] = [
  ["web", "runs your apps", "“open Slack and put it on the left.” it clicks and types for you too."], ["doc", "makes real files", "“turn these photos into one PDF”, or a spreadsheet of your expenses."], ["day", "knows your day", "“brief me” in the morning, “recap my day” at the end of it."],
  ["code", "hands work to your agents", "“ask Claude to fix the login page in my shop.”"], ["voice", "writes what you say", "in any app, a moment behind your voice."], ["lock", "asks first", "before it sends or deletes anything, it stops and asks you."],
];
/** Talking to it: the island hears a sentence over an evening sea, and what it can do stands on a sheet of glass. */
export function Talk() {
  const n = lengthOf(SAID), beats = useMemo(() => [700, ...Array<number>(n).fill(210), 350, 3400], [n]), [ref, t] = useBeat<HTMLDivElement>(beats, n + 2);
  return <section id="voice"><div className="wrap"><div className="talk"><Land light="night" at="60% 100%" /><div ref={ref} className="talk-top" aria-hidden="true"><Island show="talk" w={500}><Heard said={SAID} t={t} /></Island></div>
    <div className="glass"><h2>say it. it starts before you finish.</h2><p>hold a key and talk to Skipper, the assistant in your notch. Notes is open while you are still asking for the timer.</p>
      <ul>{CAN.map(([k, h, p]) => <li key={h}><Tile of={k} /><div><h3>{h}</h3><p>{p}</p></div></li>)}</ul></div></div></div></section>;
}
