"use client";
import { useEffect, useRef, useState } from "react";
import { THEMES, embedSrc, sendAll } from "@/lib/config";
import { Clouds } from "./Bits";

type IsleWin = Window & { isle?: { toggle(): void; ctx: { update(p: object): void } } };
const win = (el: HTMLIFrameElement | null) => { try { const w = el?.contentWindow as IsleWin | null; return w?.isle ? w : null; } catch { return null; } };
const loaded = (el: HTMLIFrameElement | null, fn: () => void) => { if (!el) return () => {}; const h = () => setTimeout(fn, 700); el.addEventListener("load", h); return () => el.removeEventListener("load", h); };

/** The features bento. Every tile is the real Isle app, driven from here (same origin). */
export function Bento() {
  const timeRef = useRef<HTMLIFrameElement>(null);
  const keyRef = useRef<HTMLIFrameElement>(null);
  const keysRef = useRef<HTMLDivElement>(null);
  const [theme, setTheme] = useState("Midnight");

  useEffect(() => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const cleanups: (() => void)[] = [];
    // timer: start a minute, restart when it ends
    cleanups.push(loaded(timeRef.current, () => {
      const w = win(timeRef.current); if (!w) return; const d = w.document;
      const go = d.querySelector<HTMLElement>("[data-go=timer]"), rs = d.querySelector<HTMLElement>("[data-reset=timer]"), s = d.querySelector<HTMLElement>('[data-s="60"]');
      if (!go) return; const run = () => { try { rs?.click(); s?.click(); go.click(); } catch {} }; run();
      const iv = setInterval(run, 58000); cleanups.push(() => clearInterval(iv));
    }));
    // shortcut: the real island opens and closes with the keys
    if (!reduce) cleanups.push(loaded(keyRef.current, () => {
      const w = win(keyRef.current); if (!w) return; try { w.isle!.ctx.update({ pinned: false }); } catch {}
      const flip = () => { const ww = win(keyRef.current); if (!ww) return; keysRef.current?.classList.add("press"); setTimeout(() => { keysRef.current?.classList.remove("press"); try { ww.isle!.toggle(); } catch {} }, 350); };
      const t = setTimeout(() => { flip(); const iv = setInterval(flip, 3600); cleanups.push(() => clearInterval(iv)); }, 1800);
      cleanups.push(() => clearTimeout(t));
    }));
    // themes cycle in the real settings page
    if (!reduce) { let i = 0; const ids = Object.keys(THEMES); const iv = setInterval(() => { const id = ids[i++ % ids.length]; sendAll({ isle: "theme", id }, "bt-theme"); setTheme(id[0].toUpperCase() + id.slice(1)); }, 1800); cleanups.push(() => clearInterval(iv)); }
    return () => cleanups.forEach((c) => c());
  }, []);

  return (
    <section id="features"><div className="wrap">
      <div className="sec-head rv"><h2>Small things, all moving.</h2><p className="lead">This is the real app, running in each tile.</p></div>
      <div className="bx">
        <article className="bt b-big rv"><h3>Make it <i>yours.</i></h3><p>Eight themes, then width, speed, typeface and page order.</p>
          <div className="art"><div className="scene s-ridge"><iframe id="bt-theme" data-isle title="Isle settings" loading="lazy" src={embedSrc("settings")} /><div className="tname" aria-live="off">{theme}</div></div></div></article>
        <article className="bt b-time rv"><h3>Set it. <i>Forget it.</i></h3><p>Timers, a stopwatch and alarms. It sits in the closed notch and opens when it rings.</p>
          <div className="art"><div className="scene s-night"><iframe ref={timeRef} id="bt-time" data-isle title="Isle timer" loading="lazy" src={embedSrc("timer")} /></div></div></article>
        <article className="bt b-agent rv"><h3>Agents work. <i>You watch.</i></h3><p>Which AI coding agent is running, and which is waiting on you.</p>
          <div className="art"><div className="scene s-dawn"><iframe id="bt-agent" data-isle title="Isle agents" loading="lazy" src={embedSrc("agents")} /></div></div></article>
        <article className="bt b-file rv"><h3>Drop a file. <i>Pick it up later.</i></h3><p>Drag a file onto the island and it waits on your shelf until you need it somewhere else.</p>
          <div className="art"><div className="scene s-day"><Clouds n={2} /><iframe id="bt-file" data-isle title="Isle shelf" loading="lazy" src={embedSrc("shelf")} /></div></div></article>
        <article className="bt b-key rv"><h3>One <i>shortcut.</i> Opens the real thing.</h3><p>On a Mac, show or hide it from anywhere. Watch the island open and close.</p>
          <div className="art"><div className="scene s-dunes"><iframe ref={keyRef} id="bt-key" data-isle title="Isle opening and closing" loading="lazy" src={embedSrc("home")} />
            <div className="kbar" aria-hidden="true"><div className="keys" ref={keysRef}><kbd>Control</kbd><kbd>Option</kbd><kbd>Space</kbd></div></div></div></div></article>
        <article className="bt b-sm rv"><h3>Copied once. <i>Still there.</i></h3><p>Everything you copy lands here, searchable and ready to paste. Pin what you reuse. Password manager copies are never saved.</p>
          <div className="art"><div className="scene s-dusk"><Clouds n={2} /><iframe id="bt-clip" data-isle title="Isle clipboard" loading="lazy" src={embedSrc("clipboard")} /></div></div></article>
        <article className="bt b-local rv"><div className="lt"><h3>Stays <i>on your computer.</i></h3><p>No account, no analytics. Only lyrics, if you allow them, look a song up.</p></div>
          <div className="art"><div className="lart" aria-hidden="true"><svg viewBox="0 0 300 140" preserveAspectRatio="xMidYMid meet"><rect x="14" y="20" width="132" height="100" rx="16" fill="#262626" stroke="rgba(245,245,243,.2)" /><text x="80" y="108" textAnchor="middle" fontSize="11" fill="#9a9a96" fontFamily="Schibsted Grotesk,sans-serif">your Mac</text><line x1="196" y1="14" x2="196" y2="126" stroke="rgba(245,245,243,.3)" strokeWidth="2" strokeDasharray="4 6" />
            {[["0s", 46, "#6fa8ff"], ["-1.1s", 64, "#f5c26b"], ["-2.2s", 82, "#6fc29a"]].map(([dl, cy, f]) => <g key={dl as string} className="try" style={{ ["--dl" as string]: dl as string }}><circle cx="70" cy={cy as number} r="6" fill={f as string} /></g>)}</svg><span className="lcount">0 requests sent</span></div></div></article>
      </div>
    </div></section>
  );
}
