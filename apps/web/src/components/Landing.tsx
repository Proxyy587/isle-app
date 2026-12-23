"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { THEMES, embedSrc, sendAll, type ThemeId } from "@/lib/config";
import { MARKS } from "@/lib/marks";
import { icons, type IconName } from "./Icons";
import { MoodView, useCountdown, type Mood } from "./Mood";
import { Scene, type SceneId } from "./Scene";

type IsleWin = Window & { isle?: { ctx: { update(p: object): void } } };

/** Loads an embedded Isle only once it is close to the screen. */
function useNear<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const io = new IntersectionObserver((es) => { if (es[0].isIntersecting) { setNear(true); io.disconnect(); } }, { rootMargin: "500px" });
    io.observe(el); return () => io.disconnect();
  }, []);
  return [ref, near] as const;
}

/* Closed: the notch up close, on the edge of a real screen. */
const MOODS: { id: Mood; name: string; text: string; scene: SceneId }[] = [
  { id: "music", name: "A song starts", text: "Cover and levels, for as long as it plays.", scene: "ridge" },
  { id: "timer", name: "A timer runs", text: "It keeps counting there, and rings when it is done.", scene: "dusk" },
  { id: "agent", name: "An agent waits", text: "One amber dot, so you never hunt for the terminal.", scene: "dunes" },
  { id: "copied", name: "You copy something", text: "A short nod that it worked, then it is gone.", scene: "dawn" },
];
export function Closed() {
  const [i, setI] = useState(0);
  const [auto, setAuto] = useState(false);
  const left = useCountdown();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver((es) => setAuto(es[0].isIntersecting), { threshold: 0.4 });
    io.observe(ref.current!); return () => io.disconnect();
  }, []);
  useEffect(() => { if (!auto) return; const t = setTimeout(() => setI((x) => (x + 1) % MOODS.length), 4200); return () => clearTimeout(t); }, [auto, i]);
  const m = MOODS[i];
  return (
    <section id="closed"><div className="wrap" ref={ref}>
      <div className="head"><h2>Closed, it still tells you things.</h2><p>The notch shows the one thing that matters right now, then gets out of the way.</p></div>
      <div className="lid"><Scene scene={m.scene} className="lid-sea"><div className="macro" data-mood={m.id} aria-hidden="true"><span key={m.id}><MoodView mood={m.id} left={left} /></span></div></Scene></div>
      <div className="moods" role="group" aria-label="What is happening">
        {MOODS.map((x, k) => <button key={x.id} type="button" aria-pressed={k === i} className={auto ? "auto" : ""} onClick={() => setI(k)}><b>{x.name}</b><span>{x.text}</span></button>)}
      </div>
    </div></section>
  );
}

/* Open: one real Isle, driven by the list. */
const PAGES: { id: string; name: string; icon: IconName; scene: SceneId; text: string }[] = [
  { id: "home", name: "Home", icon: "home", scene: "dawn", text: "What is playing, what is waiting, and cards you arrange yourself: tasks, notes, the time." },
  { id: "clipboard", name: "Clipboard", icon: "clip", scene: "dusk", text: "Everything you copied, searchable. Pin what you reuse. Password manager copies are never saved." },
  { id: "shelf", name: "Shelf", icon: "shelf", scene: "day", text: "Drag a file onto the island and it waits there until you drop it somewhere else." },
  { id: "timer", name: "Timer", icon: "timer", scene: "night", text: "Timers, a stopwatch and alarms. It counts in the closed notch and opens when it rings." },
  { id: "agents", name: "Agents", icon: "agent", scene: "dunes", text: "Which coding agent is working, and which one is waiting for you." },
  { id: "tools", name: "Tools", icon: "tools", scene: "ridge", text: "Audio, camera, colours, keep awake and more, two to a row, in your order." },
];
export function Pages() {
  const [page, setPage] = useState("home");
  const [ref, near] = useNear<HTMLDivElement>();
  const frame = useRef<HTMLIFrameElement>(null);
  const go = (id: string) => { setPage(id); sendAll({ isle: "page", id }, "tour-f"); };
  // The island has its own dock: when someone uses that, the list follows.
  const follow = () => {
    try {
      const d = frame.current?.contentDocument;
      // Captured, because the dock keeps its clicks to itself. Pages can hold tabs of their own; the dock comes last.
      d?.addEventListener("click", () => setTimeout(() => { const id = [...d.querySelectorAll<HTMLElement>('[role=tab][data-id][aria-selected="true"]')].map((e) => e.dataset.id).filter((x) => PAGES.some((p) => p.id === x)).pop(); if (id) setPage(id); }, 60), true);
    } catch {}
  };
  return (
    <section id="pages"><div className="wrap">
      <div className="head"><h2>Six pages, one notch.</h2><p>This is the real app, running here with sample data. Go ahead and use it.</p></div>
      <div className="tour" ref={ref}>
        <ul className="plist">
          {PAGES.map((p) => <li key={p.id} className={p.id === page ? "on" : ""}><button type="button" aria-expanded={p.id === page} onClick={() => go(p.id)}><span className="bi">{icons[p.icon]}</span>{p.name}</button><div><p>{p.text}</p></div></li>)}
        </ul>
        <Scene scene={PAGES.find((p) => p.id === page)!.scene} className="tour-sea">{near && <iframe ref={frame} onLoad={follow} id="tour-f" data-isle title="Isle, running live with sample data" src={embedSrc("home")} />}</Scene>
      </div>
    </div></section>
  );
}

/* Agents: the wallpaper is the state. Amber while it waits, green once you allow it. Nothing here runs a command. */
const STATE = { ask: "dunes", allow: "dawn", deny: "night" } as const;
export function Agents() {
  const [s, setS] = useState<keyof typeof STATE>("ask");
  const claude = MARKS[0];
  return (
    <section id="agents">
      <div className="wrap"><div className="head"><h2>Your agent asks. You answer from the notch.</h2><p>When Claude Code needs permission, the question comes to you. Press Allow or Deny and stay in your editor.</p></div></div>
      <Scene scene={STATE[s]} className={`ask-sea s-${s}`}>
        <div className="ask" role="group" aria-label="Permission request, sample">
          <div className="ask-top"><span>Agents</span><span className={`ask-state s-${s}`}>{s === "ask" ? "Needs you" : s === "allow" ? "Working" : "Stopped"}</span></div>
          <div className={`ask-row s-${s}`}>
            <span className="ask-mark"><svg viewBox="0 0 24 24" aria-hidden="true"><path d={claude.d} /></svg></span>
            <div><b>Claude Code <em>isle</em></b><p><i>Runs a command</i><code>bun test && git push</code></p></div>
            {s === "ask" ? <div className="ask-btns"><button type="button" className="btn light sm" onClick={() => setS("allow")}>Allow</button><button type="button" className="btn dim sm" onClick={() => setS("deny")}>Deny</button></div>
              : <button type="button" className="btn dim sm" onClick={() => setS("ask")}>Ask again</button>}
          </div>
        </div>
        <div className="term">
          <div className="term-bar" aria-hidden="true"><i /><i /><i /><span>isle</span></div>
          <pre aria-live="polite"><span className="t-you">&gt; run the tests, then push</span>{"\n\n"}<span className="t-dot">●</span> Bash(bun test && git push){"\n"}{s === "ask" ? <span className="t-wait">  Waiting for your answer<span className="t-dots" /></span> : s === "allow" ? <><span className="t-ok">  Allowed from Isle</span>{"\n"}  Running tests, then pushing</> : <span className="t-no">  Denied from Isle. Nothing was run.</span>}</pre>
        </div>
        <span className="sample">A sample. Nothing is run.</span>
      </Scene>
      <div className="wrap">
        <div className="facts">
          <div><h3>Only a press can answer</h3><p>Nothing written inside a request can approve it. It takes your click in the island.</p></div>
          <div><h3>It fails safe</h3><p>If Isle is closed or slow, Claude Code asks in the terminal, the way it always did.</p></div>
          <div><h3>You add it yourself</h3><p>One snippet, pasted by you into <code>~/.claude/settings.json</code>. Isle never edits your agent&rsquo;s files.</p></div>
        </div>
        <div className="marks"><p>Isle also spots these while they run.</p><ul>{MARKS.slice(1).map((m) => <li key={m.id}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={m.d} fillRule={m.rule} /></svg>{m.name}</li>)}</ul></div>
      </div>
    </section>
  );
}

/* Packs: same data as the app (apps/isle/src/shell/packs.ts). Opening one really applies it to the island above it. */
const PACKS: { name: string; blurb: string; theme: ThemeId; accent: string; pages: string[] }[] = [
  { name: "Everyday", blurb: "A bit of everything. Music, clipboard, shelf, timer.", theme: "midnight", accent: "#2F7BF2", pages: ["home", "clipboard", "shelf", "timer", "agents", "tools"] },
  { name: "Builder", blurb: "Coding agents and the clipboard come first.", theme: "graphite", accent: "#30D158", pages: ["agents", "home", "clipboard", "timer", "tools"] },
  { name: "Scholar", blurb: "Timer, tasks and a notepad. Quiet, for long stretches of work.", theme: "dusk", accent: "#FF9F0A", pages: ["timer", "home", "clipboard", "tools"] },
  { name: "Studio", blurb: "Shelf and clipboard up front, for moving images and files around.", theme: "smoke", accent: "#BF5AF2", pages: ["shelf", "clipboard", "home", "tools", "timer"] },
  { name: "Listener", blurb: "The player and a clock. Nothing else in the way.", theme: "soft", accent: "#FF375F", pages: ["home", "timer", "tools"] },
];
export function Packs() {
  const [i, setI] = useState(0);
  const [ref, near] = useNear<HTMLDivElement>();
  const frame = useRef<HTMLIFrameElement>(null);
  const apply = (k: number) => {
    setI(k); const p = PACKS[k];
    sendAll({ isle: "theme", id: p.theme }, "pack-f");
    try { (frame.current?.contentWindow as IsleWin | null)?.isle?.ctx.update({ accent: p.accent, pages: p.pages }); } catch {}
    sendAll({ isle: "page", id: p.pages[0] }, "pack-f");
  };
  return (
    <section id="packs"><div className="wrap">
      <div className="head"><h2>Pick a pack. Start there.</h2><p>One choice sets your tabs, widgets, theme and accent. Isle offers it once, and you can change or undo it in Settings.</p></div>
      <div className="packs" ref={ref} style={{ "--i": i, "--n": PACKS.length } as CSSProperties}>
        {PACKS.map((p, k) => (
          <button key={p.name} type="button" className={`pack${k === i ? " on" : ""}`} aria-pressed={k === i} onClick={() => apply(k)}>
            <Scene scene={THEMES[p.theme].scene} className="pack-sea"><span className="pack-nub" /><span className="pack-name">{p.name}</span><span className="pack-text"><b>{p.name}</b><span>{p.blurb}</span></span></Scene>
          </button>
        ))}
        <div className="pack-app">{near && <iframe ref={frame} id="pack-f" data-isle title="Isle with the chosen pack" src={embedSrc("home")} />}</div>
      </div>
    </div></section>
  );
}

/* Tools: every one, with the icon it has in the app. */
const TOOLS: [string, [string, IconName, string][]][] = [
  ["Focus", [["Timer", "timer", "Timers, a stopwatch and alarms."], ["Keep awake", "awake", "Stops your computer sleeping for as long as you say."], ["Prompter", "prompter", "Your script, right under the camera."], ["Ready check", "ready", "Camera, mic and light, before a call."]]],
  ["Make", [["Colour", "colour", "Pick one and copy it as hex, RGB or HSL."], ["Voice memo", "mic", "Record a thought and keep it on your computer."], ["Notepad", "list", "Plain text, one click away."], ["Tasks", "check", "A short list you can finish from the notch."]]],
  ["Text", [["Transform", "transform", "Tidy JSON, decode a token, convert a date."], ["Generate", "generate", "A UUID, a password, a timestamp or filler."], ["Clipboard", "clip", "Everything you copied, searchable."]]],
  ["Music", [["Now playing", "music", "Play, skip and scrub. Lyrics if you want them."], ["Metronome", "metronome", "30 to 300, with tap tempo."], ["Tuner", "tuner", "The note you play, and how far off it is."]]],
  ["System", [["This Mac", "thismac", "Disk, battery, and live CPU and memory."], ["Agents", "agent", "Who is running, who is waiting."], ["Shelf", "shelf", "Set files aside, then drag them out."]]],
];
const COUNT = TOOLS.reduce((n, [, t]) => n + t.length, 0);
export function Tools() {
  const [q, setQ] = useState("");
  const s = q.trim().toLowerCase();
  const hit = (kind: string, n: string, d: string) => !s || `${n} ${d} ${kind}`.toLowerCase().includes(s);
  const hits = TOOLS.reduce((n, [k, ts]) => n + ts.filter(([a, , b]) => hit(k, a, b)).length, 0);
  return (
    <section id="tools"><div className="wrap">
      <div className="head"><h2>{COUNT} tools, one search.</h2>
        <label className="find"><span className="bi">{icons.search}</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Try “password”" aria-label="Search tools" /><span className="find-n" aria-live="polite">{s ? (hits ? `${hits} found` : "None") : <kbd>⌘K</kbd>}</span></label></div>
      <div className="kinds">
        {TOOLS.map(([kind, ts]) => <div key={kind}><h3>{kind}</h3><ul>{ts.map(([n, ic, d]) => <li key={n} className={hit(kind, n, d) ? (s ? "hit" : "") : "miss"}><span className="bi">{icons[ic]}</span><div><b>{n}</b><p>{d}</p></div></li>)}</ul></div>)}
      </div>
    </div></section>
  );
}

/* Privacy: a plain ledger, in line with /privacy. */
const LEDGER: [string, string, string, "stay" | "off" | "on"][] = [
  ["Clipboard, shelf, notes, tasks", "Stays in Isle’s folder on your computer", "Never sent", "stay"],
  ["Your coding agents", "Isle reads process names, never their files or logins", "Never sent", "stay"],
  ["Allow and Deny", "Answered over a local connection with a random token", "Never sent", "stay"],
  ["Voice and AI models", "Your words and what is on screen go to the model you pick", "Off until you pick one", "off"],
  ["Album covers", "For streamed Apple Music songs, title, artist and album go to Apple", "On, only for Apple Music", "on"],
  ["Lyrics", "Song title, artist and length go to lrclib.net", "Off until you say yes", "off"],
  ["Anonymous usage", "A random id, the version and your system, once a day", "Off until you turn it on", "off"],
  ["Updates", "Asks GitHub for the newest version", "On, and you can turn it off", "on"],
];
export function Privacy() {
  return (
    <section id="privacy"><div className="wrap">
      <div className="head"><h2>Quiet about your data.</h2><p>No account and nothing to sign in to. This is everything Isle could send, and when. <a href="/privacy">Read the full policy</a>.</p></div>
      <ul className="ledger">{LEDGER.map(([a, b, c, k]) => <li key={a}><b>{a}</b><span>{b}</span><em className={k}>{c}</em></li>)}</ul>
    </div></section>
  );
}
