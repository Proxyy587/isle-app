"use client";
import { useEffect, useRef, useState } from "react";
import { THEMES, embedSrc, sendAll, type ThemeId } from "@/lib/config";
import { icons, type IconName } from "./Icons";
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

/* Open: one real Isle, and a row of its pages. */
const PAGES: { id: string; name: string; scene: SceneId; text: string }[] = [
  { id: "home", name: "Home", scene: "dawn", text: "What is playing, what is waiting, and cards you arrange yourself." },
  { id: "clipboard", name: "Clipboard", scene: "dusk", text: "Everything you copied, searchable. Password manager copies are never saved." },
  { id: "shelf", name: "Shelf", scene: "day", text: "Drag a file onto the island and it waits there until you need it." },
  { id: "timer", name: "Timer", scene: "night", text: "Timers, a stopwatch and alarms. It keeps counting in the closed notch." },
  { id: "agents", name: "Agents", scene: "dunes", text: "When Claude Code needs permission, press Allow or Deny here and stay in your editor." },
  { id: "tools", name: "Tools", scene: "ridge", text: "Audio, camera, colours, keep awake and more, in your order." },
];
export function Pages() {
  const [page, setPage] = useState("clipboard");
  const [ref, near] = useNear<HTMLDivElement>();
  const frame = useRef<HTMLIFrameElement>(null);
  const go = (id: string) => { setPage(id); sendAll({ isle: "page", id }, "tour-f"); };
  // The island has its own dock: when someone uses that, the row follows.
  const follow = () => {
    try {
      const d = frame.current?.contentDocument;
      // Captured, because the dock keeps its clicks to itself. Pages can hold tabs of their own; the dock comes last.
      d?.addEventListener("click", () => setTimeout(() => { const id = [...d.querySelectorAll<HTMLElement>('[role=tab][data-id][aria-selected="true"]')].map((e) => e.dataset.id).filter((x) => PAGES.some((p) => p.id === x)).pop(); if (id) setPage(id); }, 60), true);
    } catch {}
  };
  const p = PAGES.find((x) => x.id === page)!;
  return (
    <section id="pages"><div className="wrap" ref={ref}>
      <div className="head"><h2>Six pages, one notch.</h2><p>This is the real app with sample data. Go ahead and use it.</p></div>
      <div className="row" role="group" aria-label="Pages">{PAGES.map((x) => <button key={x.id} type="button" aria-pressed={x.id === page} onClick={() => go(x.id)}>{x.name}</button>)}</div>
      <div className="lid"><Scene scene={p.scene} className="screen">{near && <iframe ref={frame} onLoad={follow} id="tour-f" data-isle title="Isle, running live with sample data" src={embedSrc("clipboard")} />}</Scene></div>
      <p className="under" aria-live="polite">{p.text}</p>
    </div></section>
  );
}

/* Packs: same data as the app (apps/isle/src/shell/packs.ts). Choosing one really applies it to the island. */
const PACKS: { name: string; blurb: string; theme: ThemeId; accent: string; pages: string[] }[] = [
  { name: "Everyday", blurb: "A bit of everything. Music, clipboard, shelf, timer.", theme: "midnight", accent: "#2F7BF2", pages: ["home", "clipboard", "shelf", "timer", "agents", "tools"] },
  { name: "Builder", blurb: "Coding agents and the clipboard come first.", theme: "graphite", accent: "#30D158", pages: ["agents", "home", "clipboard", "timer", "tools"] },
  { name: "Scholar", blurb: "Timer, tasks and a notepad. Quiet, for long stretches of work.", theme: "dusk", accent: "#FF9F0A", pages: ["timer", "home", "clipboard", "tools"] },
  { name: "Studio", blurb: "Shelf and clipboard up front, for moving images and files around.", theme: "smoke", accent: "#BF5AF2", pages: ["shelf", "clipboard", "home", "tools", "timer"] },
  { name: "Listener", blurb: "The player and a clock. Nothing else in the way.", theme: "soft", accent: "#FF375F", pages: ["home", "timer", "tools"] },
];
export function Packs() {
  const [i, setI] = useState(2);
  const [theme, setTheme] = useState<ThemeId>("dusk");
  const [ref, near] = useNear<HTMLDivElement>();
  const frame = useRef<HTMLIFrameElement>(null);
  const wear = (id: ThemeId) => { setTheme(id); sendAll({ isle: "theme", id }, "pack-f"); };
  const apply = (k: number) => {
    const p = PACKS[k];
    setI(k); wear(p.theme);
    try { (frame.current?.contentWindow as IsleWin | null)?.isle?.ctx.update({ accent: p.accent, pages: p.pages }); } catch {}
    sendAll({ isle: "page", id: p.pages[0] }, "pack-f");
  };
  // The island starts in the chosen pack, as soon as it is up.
  const first = () => { if ((frame.current?.contentWindow as IsleWin | null)?.isle) apply(i); else setTimeout(first, 120); };
  return (
    <section id="packs"><div className="wrap" ref={ref}>
      <div className="head"><h2>Pick a pack. Start there.</h2><p>One choice sets your tabs, widgets and colours. Change it whenever you like.</p></div>
      <div className="row" role="group" aria-label="Packs">{PACKS.map((x, k) => <button key={x.name} type="button" aria-pressed={k === i} onClick={() => apply(k)}>{x.name}</button>)}</div>
      <div className="lid"><Scene scene={THEMES[theme].scene} className="screen">{near && <iframe ref={frame} onLoad={first} id="pack-f" data-isle title="Isle with the chosen pack" src={embedSrc("timer", "", "dusk")} />}</Scene></div>
      <p className="under" aria-live="polite">{PACKS[i].blurb}</p>
      <div className="themes" role="group" aria-label="Try a theme">
        {(Object.keys(THEMES) as ThemeId[]).map((id) => <button key={id} type="button" aria-pressed={theme === id} aria-label={THEMES[id].name} title={THEMES[id].name} style={{ background: THEMES[id].swatch }} onClick={() => wear(id)} />)}
        <b aria-live="polite">{THEMES[theme].name}</b>
      </div>
    </div></section>
  );
}

/* Tools: every one, with the icon it has in the app. */
const TOOLS: [string, IconName][] = [["Timer", "timer"], ["Keep awake", "awake"], ["Prompter", "prompter"], ["Ready check", "ready"], ["Colour", "colour"], ["Voice memo", "mic"], ["Notepad", "list"], ["Tasks", "check"], ["Transform", "transform"], ["Generate", "generate"], ["Clipboard", "clip"], ["Now playing", "music"], ["Metronome", "metronome"], ["Tuner", "tuner"], ["This Mac", "thismac"], ["Agents", "agent"], ["Shelf", "shelf"]];
export function Tools() {
  return (
    <section id="tools"><div className="wrap">
      <div className="head"><h2>{TOOLS.length} small tools.</h2><p>One search finds them all.</p></div>
      <ul className="names">{TOOLS.map(([n, ic]) => <li key={n}><span className="bi">{icons[ic]}</span>{n}</li>)}</ul>
    </div></section>
  );
}

/* Privacy: the short version of /privacy. */
export function Privacy() {
  return (
    <section id="privacy"><div className="wrap">
      <div className="head"><h2>Quiet about your data.</h2><p>No account and nothing to sign in to. What you copy, drop and write stays on your computer. Voice reaches an AI model only after you pick one. <a href="/privacy">See everything Isle can send</a>.</p></div>
    </div></section>
  );
}
