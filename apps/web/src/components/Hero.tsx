"use client";
import { useEffect, useState } from "react";
import { APP, THEMES, sendAll, type ThemeId } from "@/lib/config";
import { MARKS } from "@/lib/marks";
import { icons } from "./Icons";
import { Scene } from "./Scene";
import { SplitButton } from "./Site";

/** Centred: the line, what it does, the download, then the real app on a screen. */
export function Hero() {
  const [theme, setTheme] = useState<ThemeId>("midnight");
  // The app plays its intro and rests as a closed notch, then opens.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const ready = () => { try { return !!(document.getElementById("hero-f") as HTMLIFrameElement & { contentWindow: { isle?: unknown } }).contentWindow.isle; } catch { return false; } };
    const wait = () => { t = ready() ? setTimeout(() => sendAll({ isle: "page", id: "home" }, "hero-f"), 2100) : setTimeout(wait, 150); };
    wait();
    return () => clearTimeout(t);
  }, []);
  const pick = (id: ThemeId) => { setTheme(id); sendAll({ isle: "theme", id }, "hero-f"); };
  return (
    <section className="hero"><div className="wrap">
      <h1>The notch, finally doing something.</h1>
      <p className="hero-line">Talk to Isle <span className="tok" aria-hidden="true"><i className="orb"><i /></i>Listening</span> and it gets the job done. It also keeps your clipboard <span className="tok" aria-hidden="true"><i className="m-ok">{icons.check}</i>Copied</span> your timers <span className="tok" aria-hidden="true"><i className="m-ring" />24:58</span> and your agents <span className="tok" aria-hidden="true"><svg viewBox="0 0 24 24"><path d={MARKS[0].d} /></svg><i className="m-dot" /></span> a glance away.</p>
      <div className="hero-cta"><SplitButton /><a className="btn ghost" href="#voice">See how it works</a></div>
      <p className="fine">Free and open source. No account.</p>
      <div className="lid hero-lid"><Scene scene={THEMES[theme].scene} className="hero-scene"><iframe id="hero-f" data-isle title="Isle, running live with sample data" src={`${APP}?demo&embed&fill&intro&notch&theme=midnight&page=home`} /></Scene></div>
      <div className="themes" role="group" aria-label="Try a theme"><span>Try a theme</span>
        {(Object.keys(THEMES) as ThemeId[]).map((id) => <button key={id} type="button" aria-pressed={theme === id} aria-label={THEMES[id].name} title={THEMES[id].name} style={{ background: THEMES[id].swatch }} onClick={() => pick(id)} />)}
        <b aria-live="polite">{THEMES[theme].name}</b>
      </div>
    </div></section>
  );
}
