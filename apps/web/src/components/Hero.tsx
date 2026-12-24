"use client";
import { useEffect, useState } from "react";
import { APP, sendAll } from "@/lib/config";
import { festive } from "@/lib/harbour/sky";
import { Harbour, Settled, Snow } from "./Harbour";
import { SplitButton } from "./Site";

/** The line, what it does, the download, then the real app hanging over its harbour. */
export function Hero() {
  const [xmas, setXmas] = useState(false);
  useEffect(() => setXmas(festive()), []);
  // The app plays its intro and rests as a closed notch, then opens.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const ready = () => { try { return !!(document.getElementById("hero-f") as HTMLIFrameElement & { contentWindow: { isle?: unknown } }).contentWindow.isle; } catch { return false; } };
    const wait = () => { t = ready() ? setTimeout(() => sendAll({ isle: "page", id: "home" }, "hero-f"), 2100) : setTimeout(wait, 150); };
    wait();
    return () => clearTimeout(t);
  }, []);
  return (
    <section className="hero"><Snow /><div className="wrap">
      <h1>The notch, finally doing something.</h1>
      <p className="hero-line">Ask it for something and it gets it done in your apps. It keeps your music, clipboard and timers there too.</p>
      <div className="get-it"><Settled deep={2} seed={3} /><SplitButton /></div>
      <p className="fine">{xmas ? "Merry Christmas. It’s free and open source." : "Free and open source. No account."}</p>
      <div className="shore"><Settled /><div className="screen"><Harbour rock={0.155} sun={0.88} boat={0.8} /><iframe id="hero-f" data-isle title="Isle, running live with sample data" src={`${APP}?demo&embed&fill&intro&notch&theme=harbour&page=home`} /></div></div>
      <p className="under">This is the real app with sample data. Go ahead and use it.</p>
    </div></section>
  );
}
