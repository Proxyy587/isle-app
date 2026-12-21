"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { embedSrc, sendAll } from "@/lib/config";
import { icons } from "./Icons";

/* Every mock on this page is drawn with sample data and says so. The pages tour uses the real app. */

const Eq = () => <span className="eq" aria-hidden="true"><i /><i /><i /><i /></span>;

/** Closed island: one pill in the notch, chosen the way the app chooses (music, then timer, then agents). */
export function Glance() {
  const [on, setOn] = useState({ timer: true, music: true, agents: true });
  const [left, setLeft] = useState(1498);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const iv = setInterval(() => setLeft((s) => (s <= 1 ? 1500 : s - 1)), 1000);
    return () => clearInterval(iv);
  }, []);
  const mm = String(Math.floor(left / 60)).padStart(2, "0"), ss = String(left % 60).padStart(2, "0");
  const items: [keyof typeof on, string][] = [["timer", "Timer"], ["music", "Music"], ["agents", "Agent"]];
  const center = on.music ? "music" : on.timer ? "timer" : on.agents ? "agents" : null;
  return (
    <section id="glance"><div className="wrap">
      <div className="sec-head rv"><h2>Closed, it still tells you things.</h2><p className="lead">The notch shows what matters right now: your music, your timer, or a coding agent that is waiting for you.</p></div>
      <div className="stage rv" role="group" aria-label="Closed island, sample">
        <div className="glance-bar" aria-hidden="true">
          <div className={`gnotch${center ? " on" : ""}`}>
            {center === "timer" ? <><i className="gring" /><b className="tnum">{mm}:{ss}</b></> : center === "music" ? <><Eq /><b>Now playing</b></> : center === "agents" ? <><i className="gdot" /><b>1 waiting</b></> : null}
          </div>
        </div>
        <p className="stage-note">Sample data. When more than one thing is going on, the island shows the most important one.</p>
      </div>
      <div className="sw-row center" role="group" aria-label="What is happening">
        {items.map(([k, n]) => <button key={k} className="tog" aria-pressed={on[k]} onClick={() => setOn((o) => ({ ...o, [k]: !o[k] }))}>{n}</button>)}
      </div>
      <p className="small center">On a Mac without a notch the island shows the same single pill.</p>
    </div></section>
  );
}

const TABS: [string, string][] = [["home", "Home"], ["clipboard", "Clipboard"], ["shelf", "Shelf"], ["timer", "Timer"], ["agents", "Agents"], ["tools", "Tools"]];
const BLURB: Record<string, string> = {
  home: "Music, system stats, tasks, notes and the time, on cards you can rearrange.",
  clipboard: "Everything you copy, searchable and ready to paste. Pin what you reuse. Password manager copies are never saved.",
  shelf: "Drag a file onto the island and it waits here until you drop it somewhere else.",
  timer: "Timers, a stopwatch and alarms. It sits in the closed notch and opens when it rings.",
  agents: "Which AI coding agent is running and which one is waiting for you.",
  tools: "Small utilities in two slots a row: audio, camera, notifications and more.",
};

/** One real Isle in an iframe, driven by the tabs. It loads when scrolled near, not on page load. */
export function PagesTour() {
  const [tab, setTab] = useState("home");
  const [src, setSrc] = useState<string | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = wrap.current; if (!el) return;
    const io = new IntersectionObserver((es) => { if (es[0].isIntersecting) { setSrc(embedSrc("home")); io.disconnect(); } }, { rootMargin: "400px" });
    io.observe(el); return () => io.disconnect();
  }, []);
  const go = (id: string) => { setTab(id); sendAll({ isle: "page", id }, "tour-f"); };
  return (
    <section id="pages"><div className="wrap">
      <div className="sec-head rv"><h2>Six pages. One notch.</h2><p className="lead">This is the real app running in the page. Pick a tab.</p></div>
      <div className="tour rv">
        <div className="tabs" role="tablist" aria-label="Pages">
          {TABS.map(([id, n]) => <button key={id} role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls="tour-panel" onClick={() => go(id)}>{n}</button>)}
        </div>
        <div className="scene s-dusk tour-scene" id="tour-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} ref={wrap}>
          {src ? <iframe id="tour-f" data-isle title="Isle, running live" src={src} /> : null}
        </div>
        <p className="tour-blurb" aria-live="polite">{BLURB[tab]}</p>
      </div>
    </div></section>
  );
}

/** Same data as the app's packs (apps/isle/src/shell/packs.ts): name, blurb, theme, accent and tab order. */
const PACKS = [
  { id: "everyday", name: "Everyday", blurb: "A bit of everything. Music, clipboard, shelf, timer.", theme: "Midnight", accent: "#2F7BF2", pages: ["Home", "Clipboard", "Shelf", "Timer", "Agents", "Tools"], bg: "#000" },
  { id: "builder", name: "Builder", blurb: "Coding agents and the clipboard come first. Allow or deny without leaving your editor.", theme: "Graphite", accent: "#30D158", pages: ["Agents", "Home", "Clipboard", "Timer", "Tools"], bg: "#121315" },
  { id: "scholar", name: "Scholar", blurb: "Timer, tasks and a notepad. Quiet, for long stretches of work.", theme: "Dusk", accent: "#FF9F0A", pages: ["Timer", "Home", "Clipboard", "Tools"], bg: "#17120f" },
  { id: "studio", name: "Studio", blurb: "Shelf and clipboard up front for moving images and files around. Glass look.", theme: "Smoke", accent: "#BF5AF2", pages: ["Shelf", "Clipboard", "Home", "Tools", "Timer"], bg: "#3b4350" },
  { id: "listener", name: "Listener", blurb: "The player and a clock. Nothing else in the way.", theme: "Soft", accent: "#FF375F", pages: ["Home", "Timer", "Tools"], bg: "#7d7090" },
];

export function Packs() {
  const [id, setId] = useState("everyday");
  const p = PACKS.find((x) => x.id === id)!;
  return (
    <section id="packs"><div className="wrap">
      <div className="sec-head rv"><h2>Pick a pack. Start there.</h2><p className="lead">One choice sets your tabs, widgets, theme and accent. Offered once after first launch. Change or undo it any time in Settings &gt; Packs.</p></div>
      <div className="packs-demo rv" style={{ ["--pa" as string]: p.accent, ["--pbg" as string]: p.bg }}>
        <div className="pk-list" role="radiogroup" aria-label="Packs">
          {PACKS.map((x) => (
            <button key={x.id} role="radio" aria-checked={x.id === id} className="pk" style={{ ["--pa" as string]: x.accent }} onClick={() => setId(x.id)}>
              <i className="pk-dot" /><span><b>{x.name}</b><small>{x.blurb}</small></span>
            </button>
          ))}
        </div>
        <div className="pk-view" aria-live="polite">
          <div className="pk-island" aria-hidden="true">
            <div className="pk-tabs">{p.pages.map((n, i) => <span key={n} className={i === 0 ? "on" : ""}>{n}</span>)}</div>
            <div className="pk-card"><i className="pk-bar" /><i className="pk-bar s" /></div>
          </div>
          <p className="pk-meta"><b>{p.name}</b> opens on <b>{p.pages[0]}</b> with the <b>{p.theme}</b> look. Tabs, in order: {p.pages.join(", ")}.</p>
        </div>
      </div>
    </div></section>
  );
}

/** Allow or Deny from the notch. A sample: nothing here runs a command. */
export function Approve() {
  const [state, setState] = useState<"ask" | "allow" | "deny">("ask");
  const [n, setN] = useState(0);
  const again = () => { setState("ask"); setN((x) => x + 1); };
  return (
    <section id="agents"><div className="wrap two">
      <div className="rv"><h2>Approve from the notch.</h2>
        <p className="lead">When Claude Code needs permission, the question appears in the island. Press Allow or Deny and carry on in your editor.</p>
        <ul className="ticks">
          <li>One snippet, pasted by you into <code>~/.claude/settings.json</code>. Isle never edits your agent's files.</li>
          <li>Only a press in the island can answer. Nothing in the request text can.</li>
          <li>If Isle is closed or slow, Claude Code asks in the terminal as it always did.</li>
          <li>Claude Code, Codex, Gemini CLI, opencode and others show up as running or waiting from the process list.</li>
        </ul></div>
      <div className="rv approve" key={n}>
        <div className="ask" role="group" aria-label="Approval request, sample">
          <div className="ask-top"><span className="ask-mark">C</span><b>Claude Code</b><span className="ask-tag">wants to run</span></div>
          <code className="ask-cmd">npm test -- --watch=false</code>
          {state === "ask" ? <div className="ask-btns"><button className="btn sm ghost" onClick={() => setState("deny")}>Deny</button><button className="btn sm" onClick={() => setState("allow")}>Allow</button></div>
            : <div className="ask-done" role="status"><span className={state}>{state === "allow" ? "Allowed" : "Denied"}</span><button className="link" onClick={again}>Show again</button></div>}
        </div>
        <p className="stage-note">Sample request. Nothing is run.</p>
      </div>
    </div></section>
  );
}

const P: [string, string][] = [
  ["No account, no analytics", "There is nothing to sign in to and Isle sends no usage data."],
  ["Agents: names, not files", "Isle reads the process list to see which agents run. It never opens their sessions or credentials."],
  ["Approvals stay on your machine", "The hook talks to Isle over a local socket with a random token. Nothing goes out."],
  ["Clipboard stays local", "History lives on your computer. Copies from password managers are never saved."],
  ["Lyrics are opt-in", "Only if you turn them on, the song title and artist go to lrclib.net, and Isle asks first."],
  ["Updates", "When online, Isle fetches new versions from GitHub in the background. You can turn that off."],
];
export function Privacy() {
  return (
    <section id="privacy"><div className="wrap">
      <div className="sec-head rv"><h2>Quiet about your data.</h2><p className="lead">What Isle does, and what it does not.</p></div>
      <div className="small4 priv">{P.map(([t, d]) => <div className="rv" key={t}><h4>{t}</h4><p>{d}</p></div>)}</div>
      <p className="small center">The source is on GitHub, so every line above can be checked.</p>
    </div></section>
  );
}

export const Center = ({ children }: { children: ReactNode }) => <div className="center">{children}</div>;
export { icons };

const TOOLS: Record<string, [string, string][]> = {
  Focus: [["Timer", "Timers, a stopwatch and alarms. Rings in the closed notch."], ["Keep awake", "Stops your computer sleeping for 15 minutes, an hour or until you turn it off."], ["Prompter", "Your script under the camera, with a speed you set."], ["Ready check", "Camera, microphone and a glance at yourself before a call."]],
  Make: [["Colour", "Pick a colour and copy it as hex, RGB or HSL."], ["Voice memo", "Record from the microphone and keep it on your computer."], ["Notepad", "A plain-text scratchpad, one click away."], ["Tasks", "A short list you can finish from the notch."]],
  Text: [["Transform", "Turn what you copied into pretty JSON, a decoded token, a date and more."], ["Generate", "A new UUID, a timestamp, a password or filler text, copied for you."], ["Clipboard", "Everything you copied, searchable. Pin what you reuse."]],
  Music: [["Now playing", "Play, pause, skip and scrub. Lyrics when you want them."], ["Metronome", "Tempo from 30 to 300, tap tempo and a beat at the notch."], ["Tuner", "The note you play and how far off it is."]],
  System: [["This Mac", "Disk space, battery and live CPU and memory."], ["Agents", "Which coding agent is running, and which is waiting on you."], ["Shelf", "Set files aside, then drag them out where they go."]],
};

/** Every tool, browsable by kind. Same idea as the app's Tools page. */
export function ToolsExplorer() {
  const kinds = Object.keys(TOOLS);
  const [k, setK] = useState(kinds[0]);
  const n = Object.values(TOOLS).flat().length;
  return (
    <section id="tools"><div className="wrap">
      <div className="sec-head rv"><h2>{n} tools. One search.</h2><p className="lead">Press Command K on any page and type what you need. Pick a kind to see what is inside.</p></div>
      <div className="sw-row center rv" role="tablist" aria-label="Kinds of tool">
        {kinds.map((x) => <button key={x} role="tab" className="tog" style={{ textDecoration: "none" }} aria-selected={x === k} aria-pressed={x === k} onClick={() => setK(x)}>{x}</button>)}
      </div>
      <div className="tool-grid rv" role="tabpanel">
        {TOOLS[k].map(([name, what]) => <article key={name} className="tool-card"><h3>{name}</h3><p>{what}</p></article>)}
      </div>
      <p className="small center">One app instead of a clipboard manager, a keep-awake app, a colour picker and a teleprompter.</p>
    </div></section>
  );
}
