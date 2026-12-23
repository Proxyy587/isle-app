"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { THEMES, embedSrc, sendAll, type ThemeId } from "@/lib/config";
import { icons, type IconName } from "./Icons";
import { Scene, type SceneId } from "./Scene";

type IsleWin = Window & { isle?: { ctx: { update(p: object): void }; showAsk(a: object): void } };
/** Calls back once the embedded app is up. The sample question it asks by itself belongs to the first demo only. */
function whenUp(f: HTMLIFrameElement | null, run?: () => void) {
  const w = f?.contentWindow as IsleWin | null;
  if (!w?.isle) { if (f?.isConnected) setTimeout(() => whenUp(f, run), 120); return; }
  w.isle.showAsk = () => {}; run?.();
}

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
  { id: "home", name: "Home", scene: "day", text: "What is playing, what is waiting, and cards you arrange yourself." },
  { id: "clipboard", name: "Clipboard", scene: "dawn", text: "Everything you copied, searchable. Password manager copies are never saved." },
  { id: "shelf", name: "Shelf", scene: "tide", text: "Drag a file onto the island and it waits there until you need it." },
  { id: "timer", name: "Timer", scene: "dusk", text: "Timers, a stopwatch and alarms. It keeps counting in the closed notch." },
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
    whenUp(frame.current);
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
  const [ref, near] = useNear<HTMLDivElement>();
  const frame = useRef<HTMLIFrameElement>(null);
  const p = PACKS[i], theme = THEMES[p.theme];
  const apply = (k: number) => {
    const n = PACKS[k];
    setI(k); sendAll({ isle: "theme", id: n.theme }, "pack-f");
    try { (frame.current?.contentWindow as IsleWin | null)?.isle?.ctx.update({ accent: n.accent, pages: n.pages }); } catch {}
    sendAll({ isle: "page", id: n.pages[0] }, "pack-f");
  };
  return (
    <section id="packs"><div className="wrap" ref={ref}>
      <div className="head"><h2>Pick a pack. Start there.</h2><p>One choice sets your tabs, widgets and colours. Change it whenever you like.</p></div>
      <div className="row" role="group" aria-label="Packs">{PACKS.map((x, k) => <button key={x.name} type="button" aria-pressed={k === i} onClick={() => apply(k)}>{x.name}</button>)}</div>
      <div className="lid" style={{ "--edge": theme.swatch } as CSSProperties}><Scene scene={theme.scene} className="screen">{near && <iframe ref={frame} onLoad={() => whenUp(frame.current, () => apply(i))} id="pack-f" data-isle title="Isle with the chosen pack" src={embedSrc("timer", "", "dusk")} />}</Scene></div>
      <p className="under" aria-live="polite">{p.blurb}</p>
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
