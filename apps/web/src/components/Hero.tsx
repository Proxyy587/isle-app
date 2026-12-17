"use client";
import { useEffect, useState } from "react";
import { THEMES, sendAll } from "@/lib/config";
import { icons } from "./Icons";
import { Clouds } from "./Bits";
import { Pets, PetArt } from "./Pets";
import { SplitButton } from "./Site";

export function Hero() {
  const [theme, setTheme] = useState("midnight");
  useEffect(() => { const t = setTimeout(() => sendAll({ isle: "page", id: "home" }, "hero-f"), 2200); return () => clearTimeout(t); }, []);
  const pick = (id: string) => { setTheme(id); sendAll({ isle: "theme", id }, "hero-f"); };
  return (
    <header className="hero2"><div className="wrap">
      <h1>The notch, finally doing something.</h1>
      <p className="statement hero-st">Isle puts your clipboard <span className="tok" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="6" y="4.5" width="12" height="16" rx="2.5" /><path d="M9 11h6M9 15h4" /></svg>Copied</span> your timers <span className="tok" aria-hidden="true"><i className="ring" />Done</span> and your agents <span className="tok" aria-hidden="true"><PetArt kind="puffin" /><span className="dots"><i /></span></span> in the notch, where a glance is enough.</p><p className="small hero-sub">A small island at the top of your screen, for Mac, Windows and Linux. It shows music, timers, your clipboard, a shelf for dropped files, and coding agents like Claude Code and Codex, with Allow and Deny right there.</p>
      <div className="cta"><div className="btns"><SplitButton /><a className="btn ghost" href="#features">See how it works</a></div><span className="small">Free, open source, no account.</span></div>
      <div className="scene s-day" id="hero-scene"><Clouds n={4} />
        <iframe id="hero-f" data-isle title="Isle, running live" src="/app/index.html?demo&embed&fill&intro&notch&theme=midnight" /><Pets /></div>
      <div className="dock"><p className="dock-label">Try a theme</p>
        <div className="sw-row" role="group" aria-label="Theme">
          {Object.entries(THEMES).map(([id, [bg]]) => {
            const n = id[0].toUpperCase() + id.slice(1);
            return <button key={id} className="sw" aria-pressed={theme === id} aria-label={n} title={n} style={{ ["--sw" as string]: bg }} onClick={() => pick(id)} />;
          })}
        </div>
        <span className="dock-name" aria-live="polite">{theme[0].toUpperCase() + theme.slice(1)}</span></div>
    </div></header>
  );
}
