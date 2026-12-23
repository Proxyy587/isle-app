"use client";
import { useEffect } from "react";
import { APP, sendAll } from "@/lib/config";
import { Scene } from "./Scene";
import { SplitButton } from "./Site";

/** Centred: the line, what it does, the download, then the real app on a screen. */
export function Hero() {
  // The app plays its intro and rests as a closed notch, then opens.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const ready = () => { try { return !!(document.getElementById("hero-f") as HTMLIFrameElement & { contentWindow: { isle?: unknown } }).contentWindow.isle; } catch { return false; } };
    const wait = () => { t = ready() ? setTimeout(() => sendAll({ isle: "page", id: "home" }, "hero-f"), 2100) : setTimeout(wait, 150); };
    wait();
    return () => clearTimeout(t);
  }, []);
  return (
    <section className="hero"><div className="wrap">
      <h1>The notch, finally doing something.</h1>
      <p className="hero-line">Ask it for something and it gets it done in your apps. It keeps your music, clipboard and timers there too.</p>
      <SplitButton />
      <p className="fine">Free and open source. No account.</p>
      <div className="lid"><Scene scene="day" className="screen"><iframe id="hero-f" data-isle title="Isle, running live with sample data" src={`${APP}?demo&embed&fill&intro&notch&theme=midnight&page=home`} /></Scene></div>
    </div></section>
  );
}
