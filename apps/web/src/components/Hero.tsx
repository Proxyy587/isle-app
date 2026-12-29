"use client";
import { useEffect } from "react";
import { APP, sendAll } from "@/lib/config";
import { Harbour } from "./Harbour";
import { SplitButton } from "./Site";

/** What it is, the download, then the real app hanging over its harbour. */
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
      <p className="hero-line">Music, files, timers and your day at the top of your screen. And an assistant that does what you ask, in your own apps.</p>
      <SplitButton />
      <p className="fine">Free and open source. No account. Mac, Windows and Linux.</p>
      <div className="screen"><Harbour rock={0.155} sun={0.88} boat={0.8} /><iframe id="hero-f" data-isle title="Isle, running live with sample data" src={`${APP}?demo&embed&fill&intro&notch&theme=midnight&page=home`} /></div>
      <p className="under">This is the real app with sample data. Try it.</p>
    </div></section>
  );
}
