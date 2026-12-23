"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { APP, THEMES, type ThemeId } from "@/lib/config";
import { clock, minuteAt } from "@/lib/day";
import { Island, type Part, type Said } from "@/lib/island";
import { SplitButton } from "./Site";
import { Sky, paint } from "./Sky";

/** The landing page's day: the real app hangs from the top while the sun crosses, and each part of the page is something it does. */
const TIMES: Record<Part, number> = { home: 402, voice: 440, copy: 630, shelf: 790, agent: 945, timer: 1135, packs: 1290 };
const PARTS = Object.keys(TIMES) as Part[];

/* What you can ask. The steps are worded as the app words them (apps/isle/src/voice/tools.ts). */
const SAID: Said[] = [
  { q: "Physics exam tomorrow. Set me up.", did: ["New screen Study", "Added 3 tasks", "Alarm for 7:00"], say: "Your Study screen is ready. Good luck tomorrow." },
  { q: "Tell Priya I am running late.", did: ["Draft ready. You send it"], say: "", ask: { text: "Press “Send”?", yes: "Yes", no: "No" }, after: { yes: "In the app, that sends it. Nothing is sent from this page.", no: "Kept as a draft." } },
  { q: "Get Claude to fix the login page.", did: ["Claude is working in shop"], say: "It has the task, in your terminal." },
  { q: "Open Safari and time 10 minutes.", did: ["Opened Safari", "Timer for 10 minutes"], say: "Done." },
];

/* Same data as the app (apps/isle/src/shell/packs.ts). */
const PACKS: { name: string; blurb: string; theme: ThemeId; accent: string; pages: string[] }[] = [
  { name: "Everyday", blurb: "A bit of everything. Music, clipboard, shelf, timer.", theme: "midnight", accent: "#2F7BF2", pages: ["home", "clipboard", "shelf", "timer", "agents", "tools"] },
  { name: "Builder", blurb: "Coding agents and the clipboard come first.", theme: "graphite", accent: "#30D158", pages: ["agents", "home", "clipboard", "timer", "tools"] },
  { name: "Scholar", blurb: "Timer, tasks and a notepad. Quiet, for long stretches of work.", theme: "dusk", accent: "#FF9F0A", pages: ["timer", "home", "clipboard", "tools"] },
  { name: "Studio", blurb: "Shelf and clipboard up front, for moving images and files around.", theme: "smoke", accent: "#BF5AF2", pages: ["shelf", "clipboard", "home", "tools", "timer"] },
  { name: "Listener", blurb: "The player and a clock. Nothing else in the way.", theme: "soft", accent: "#FF375F", pages: ["home", "timer", "tools"] },
];

function Beat({ id, part, children }: { id?: string; part: Part; children: ReactNode }) {
  return <section id={id} className="beat" data-part={part}><div className="beat-in"><div className="wrap">{children}</div></div></section>;
}

export function Day() {
  const root = useRef<HTMLDivElement>(null), sky = useRef<HTMLDivElement>(null), face = useRef<HTMLSpanElement>(null), frame = useRef<HTMLIFrameElement>(null);
  const isle = useRef<Island | null>(null), now = useRef<Part>("home");
  const [said, setSaid] = useState(0);
  const [answer, setAnswer] = useState<"allow" | "deny" | null>(null);
  const [pack, setPack] = useState(0);
  const [theme, setTheme] = useState<ThemeId>("midnight");
  const wish = useRef(0);

  // The scroll is the clock: it moves the sky, the time and, at each new part of the day, the island.
  useEffect(() => {
    const el = root.current!, beats = [...el.querySelectorAll<HTMLElement>(".beat")], stage = el.querySelector<HTMLElement>(".stage")!;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    let starts: number[] = [], top = 0, tall = 0, vh = 0, raf = 0, text = "", dead = false, up = false;
    const measure = () => { top = parseFloat(getComputedStyle(stage).top) || 0; tall = stage.offsetHeight; vh = innerHeight; const y = scrollY; starts = beats.map((b) => b.getBoundingClientRect().top + y - top); draw(); };
    const draw = () => {
      raf = 0;
      const y = scrollY - starts[0], s = starts.map((v) => v - starts[0]);
      if (y > s[s.length - 1] + tall * 2.2) return;
      let k = 0; s.forEach((v, n) => { if (y > v - vh * 0.45) k = n; });
      const t = calm.matches ? TIMES[PARTS[k]] : minuteAt(y, s, PARTS.map((p) => TIMES[p]));
      paint(sky.current!, t);
      const c = clock(t); if (c !== text) { text = c; face.current!.textContent = c; }
      stage.classList.toggle("ticking", y > vh * 0.35);
      beats.forEach((b, n) => { const over = Math.max(0, y - (s[n] + b.offsetHeight - tall)); (b.firstElementChild as HTMLElement).style.setProperty("--in", Math.max(0, 1 - over / (vh * 0.42)).toFixed(3)); });
      if (PARTS[k] !== now.current) { now.current = PARTS[k]; if (up) void isle.current?.show(PARTS[k], SAID[wish.current]); }
    };
    const ask = () => { raf ||= requestAnimationFrame(draw); };
    measure(); addEventListener("scroll", ask, { passive: true }); addEventListener("resize", measure);
    const ro = new ResizeObserver(measure); ro.observe(document.body);

    const i = isle.current = new Island(() => frame.current);
    i.onAnswer = setAnswer;
    void i.ready().then(async () => { if (dead) return; if (now.current === "home") await new Promise((r) => setTimeout(r, 2100)); if (dead) return; up = true; void i.show(now.current, SAID[wish.current]); });
    // A file dropped anywhere on the day lands on the Shelf, instead of the browser opening it.
    const over = (e: DragEvent) => e.preventDefault(), drop = (e: DragEvent) => { e.preventDefault(); const names = [...(e.dataTransfer?.files ?? [])].map((f) => f.name); if (names.length) { void i.show("shelf"); i.drop(names); } };
    el.addEventListener("dragover", over); el.addEventListener("drop", drop);
    return () => { dead = true; cancelAnimationFrame(raf); ro.disconnect(); removeEventListener("scroll", ask); removeEventListener("resize", measure); el.removeEventListener("dragover", over); el.removeEventListener("drop", drop); };
  }, []);

  const say = useCallback((k: number) => { wish.current = k; setSaid(k); void isle.current?.show("voice", SAID[k]); }, []);
  const choose = (k: number) => { setPack(k); setTheme(PACKS[k].theme); isle.current?.look(PACKS[k]); };
  const wear = (id: ThemeId) => { setTheme(id); isle.current?.look({ theme: id }); };

  return (
    <div className="day" ref={root}>
      <div className="stage">
        <Sky t={TIMES.home} ref={sky}>
          <iframe ref={frame} id="isle-f" data-isle title="Isle, running live with sample data" src={`${APP}?demo&embed&fill&intro&notch&theme=midnight&page=home`} />
          <div className="wrap clock" aria-hidden="true"><span ref={face}>{clock(TIMES.home)}</span></div>
        </Sky>
      </div>
      <div className="beats">
        <Beat part="home">
          <div className="open"><h1>The notch, finally doing something.</h1>
            <div className="open-go"><p>Ask the notch for something, and it gets it done in your apps.</p><SplitButton /><p className="fine">Free and open source. No account.</p></div></div>
        </Beat>
        <Beat part="voice" id="voice">
          <h2>Ask for it out loud.</h2>
          <p>Hold <kbd>Control</kbd> <kbd>Option</kbd> <kbd>V</kbd> and talk. Isle opens apps, clicks and types until the job is finished.</p>
          <div className="picks" role="group" aria-label="Ask the island">{SAID.map((s, k) => <button key={s.q} type="button" aria-pressed={k === said} onClick={() => say(k)}>{s.q}</button>)}</div>
        </Beat>
        <Beat part="copy" id="pages">
          <h2>Everything you copied today.</h2>
          <p>It nods when a copy worked, then keeps it. Search, and pin what you reuse. Password manager copies are never saved.</p>
        </Beat>
        <Beat part="shelf">
          <h2>Files wait on the shelf.</h2>
          <p>Drag one up to the island, and drop it somewhere else later. Try it with a file of yours: only its name is read here.</p>
        </Beat>
        <Beat part="agent" id="agents">
          <h2>Your agent asks up here.</h2>
          <p>When Claude Code needs permission, press Allow or Deny and stay in your editor.</p>
          <div className="picks" role="status">{answer ? <><span>{answer === "allow" ? "Allowed. Claude Code carries on." : "Denied. Nothing was run."}</span><button type="button" onClick={() => void isle.current?.show("agent")}>Ask me again</button></> : <span>It is waiting for you now.</span>}</div>
        </Beat>
        <Beat part="timer">
          <h2>It counts while you work.</h2>
          <p>Timers, a stopwatch and alarms. Close the island and the time stays in the notch, until it rings.</p>
        </Beat>
        <Beat part="packs" id="packs">
          <h2>Make it yours by bedtime.</h2>
          <p>{PACKS[pack].blurb} You can change or undo it in Settings.</p>
          <div className="picks big" role="group" aria-label="Choose a pack">{PACKS.map((p, k) => <button key={p.name} type="button" aria-pressed={k === pack} onClick={() => choose(k)}>{p.name}</button>)}</div>
          <div className="themes" role="group" aria-label="Try a theme">{(Object.keys(THEMES) as ThemeId[]).map((id) => <button key={id} type="button" aria-pressed={theme === id} aria-label={THEMES[id].name} title={THEMES[id].name} style={{ background: THEMES[id].swatch }} onClick={() => wear(id)} />)}<b aria-live="polite">{THEMES[theme].name}</b></div>
        </Beat>
      </div>
    </div>
  );
}
