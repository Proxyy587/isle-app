"use client";
import { useEffect, useState, type ReactNode } from "react";
import { icons } from "./Icons";
import { Bars, Heard, Island, still } from "./Island";
import { Land } from "./Land";

/* What the island shows, drawn large enough to read from across the room. Sample data; the wording is the app's own. */
const Top = ({ icon, name, end }: { icon: ReactNode; name: string; end?: ReactNode }) => <div className="i-top"><span className="i-name"><i className="bi">{icon}</i>{name}</span>{end}</div>;

const LINES = ["Lights on the water", "One by one", "Past the harbour", "Home by dawn"];
function Music() {
  const [n, setN] = useState(1);
  useEffect(() => { if (still()) return; const id = setInterval(() => setN((x) => (x + 1) % LINES.length), 2600); return () => clearInterval(id); }, []);
  return <><Top icon={icons.music} name="Now playing" end={<Bars />} />
    <div className="i-song"><div className="i-art"><Land light="dusk" small at="72% 100%" eager /></div>
      <div><h4>Midnight Run</h4><p>North Pier</p><div className="i-lyr" aria-hidden="true"><div style={{ translate: `0 ${-n * 30}px` }}>{LINES.map((l, k) => <span key={l} className={k === n ? "on" : ""}>{l}</span>)}</div></div></div></div>
    <div className="i-bar"><i /></div></>;
}

const Meetings = () => <><Top icon={icons.cal} name="Your day" end={<time>10:41</time>} />
  <div className="i-lead"><div><h4>Design review</h4><p>Starts in 4 minutes</p></div><span className="i-key">Join</span></div>
  <ul className="i-rows"><li><time>1:00</time>Lunch with Sam</li><li><time>3:30</time>Team call</li><li><time>5:00</time>Send the invoice</li></ul></>;

function Timers() {
  const [s, setS] = useState(1472); useEffect(() => { if (still()) return; const id = setInterval(() => setS((x) => (x > 1 ? x - 1 : 1500)), 1000); return () => clearInterval(id); }, []);
  return <><Top icon={icons.timer} name="Deep work" end={<span className="i-dim">Notices are quiet</span>} />
    <div className="i-time">{String(Math.floor(s / 60)).padStart(2, "0")}:{String(s % 60).padStart(2, "0")}</div>
    <div className="i-ticks" aria-hidden="true">{Array.from({ length: 41 }, (_, k) => <i key={k} className={k <= 40 - s / 37.5 ? "past" : ""} />)}</div>
    <div className="i-keys"><span className="i-key">Pause</span><span className="i-key dim">+5 min</span></div></>;
}

export const Sheet = ({ kind, name }: { kind: "pic" | "pdf" | "xls"; name: string }) => <figure className={`sheet ${kind}`}><div>{kind === "pic" ? <i /> : kind === "pdf" ? <><b /><b /><b /><b /></> : <><u /><u /><u /><u /><u /><u /><u /><u /><u /></>}</div><figcaption>{name}</figcaption></figure>;
const Files = () => <><Top icon={icons.shelf} name="Shelf" end={<span className="i-dim">3 files</span>} />
  <div className="i-files"><Sheet kind="pic" name="beach.jpg" /><Sheet kind="pdf" name="ticket.pdf" /><Sheet kind="xls" name="budget.xlsx" /></div>
  <div className="i-keys"><span className="i-key">Make one PDF</span><span className="i-key dim">Zip</span><span className="i-key dim">Make smaller</span></div></>;

const Clipboard = () => <><Top icon={icons.clip} name="Clipboard" end={<span className="i-dim">Everything you copied</span>} />
  <ul className="i-rows big"><li><i className="bi">{icons.list}</i>Flight lands 18:40, gate B12<em>Now</em></li><li><i className="sw" />#3AA3EA<em>2 min</em></li><li><i className="bi">{icons.code}</i>isleapp.site/setup<em>9 min</em></li></ul></>;

export const Ask = ({ children }: { children?: ReactNode }) => <div className="i-ask"><div className="i-who"><i className="bot">{icons.agent}</i><div><h4>Claude Code</h4><p>wants to run <code>bun test</code></p></div></div><div className="i-keys"><span className="i-key dim">Deny</span><span className="i-key">Allow{children}</span></div></div>;
const Agents = () => <><Top icon={icons.agent} name="Agents" end={<span className="i-dim">1 needs you</span>} /><Ask />
  <ul className="i-rows"><li><i className="bot sub">{icons.agent}</i>Codex<em className="busy">Fixing the login page</em></li></ul></>;

const Voice = () => { const said = { q: [["Turn these photos into one PDF", "Made photos.pdf"], ["and remind me to send it at five.", "At 5:00 PM: Send it"]] as [string, string][] }; const [t, setT] = useState(99);
  useEffect(() => { if (still()) return; let k = 0; setT(0); const id = setInterval(() => { setT(++k); if (k > 20) clearInterval(id); }, 150); return () => clearInterval(id); }, []);
  return <Heard said={said} t={t} />; };

const Morning = () => <><Top icon={icons.cal} name="Your day" end={<span className="i-dim">Good morning</span>} />
  <ul className="i-rows big"><li><time>9:30</time>Standup<span className="i-key">Join</span></li><li><time>1:00</time>Lunch with Sam</li><li><i className="box" />Send the invoice<em>Today</em></li></ul></>;
const Night = () => <Heard said={{ q: [["Wake me up at seven.", "Alarm at 7:00 AM"]] }} t={99} />;

export const MOMENTS = {
  music: { name: "Music", icon: icons.music, w: 620, el: Music }, meetings: { name: "Meetings", icon: icons.cal, w: 560, el: Meetings }, timers: { name: "Timers", icon: icons.timer, w: 500, el: Timers },
  files: { name: "Files", icon: icons.shelf, w: 580, el: Files }, clipboard: { name: "Clipboard", icon: icons.clip, w: 600, el: Clipboard }, agents: { name: "AI agents", icon: icons.agent, w: 640, el: Agents }, voice: { name: "Voice", icon: icons.mic, w: 540, el: Voice },
  morning: { name: "", icon: null, w: 540, el: Morning }, night: { name: "", icon: null, w: 440, el: Night },
};
export type Moment = keyof typeof MOMENTS;
export function Showing({ what }: { what: Moment }) { const m = MOMENTS[what], El = m.el; return <Island show={what} w={m.w}><El /></Island>; }
