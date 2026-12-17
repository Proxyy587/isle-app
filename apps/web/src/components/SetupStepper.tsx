"use client";
import { useEffect, useRef, useState } from "react";
import { sendAll } from "@/lib/config";
import { Pet } from "./Pets";

const STEPS: { t: string; p: string; n: string; scene: string; page: string | null }[] = [
  { t: "Download", p: "Grab Isle-mac.zip. It is 2.6 MB and needs no sign-in.", n: "Apple silicon Macs. Windows and Linux are not built yet.", scene: "day", page: null },
  { t: "Open it", p: "Unzip and drag Isle to Applications. The first time, right-click it and choose Open.", n: "macOS asks once because the app is not notarized yet.", scene: "dusk", page: null },
  { t: "Meet the island", p: "Isle has no Dock icon. Hover the notch to open it, or press the shortcut.", n: "On a Mac without a notch it floats at the top as a small pill.", scene: "night", page: "home" },
  { t: "Make it yours", p: "Pick a theme, switch pages on or off and drag them into your order.", n: "Everything is in Settings, and changes apply live.", scene: "dunes", page: "settings" },
  { t: "Send files from your phone", p: "Pair once with a code. After that, files land in your shelf, and big ones wait for your yes.", n: "Start pairing from the Drop page.", scene: "dawn", page: "drop" },
  { t: "Watch your agents", p: "Start an AI coding agent. Isle shows which are working and which need you.", n: "It reads the process list, never their files.", scene: "night", page: "agents" },
];

/** Scroll-driven setup: a turtle walks down the route while the stage on the right follows the step in view. */
export function SetupStepper() {
  const [cur, setCur] = useState(0);
  const stepRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [pos, setPos] = useState({ pet: 0, fill: 0 });

  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    const els = stepRefs.current.filter(Boolean) as HTMLDivElement[];
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) setCur(Number((e.target as HTMLElement).dataset.i)); }), { rootMargin: "-45% 0px -45% 0px" });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const s = stepRefs.current[cur], first = stepRefs.current[0]; if (!s || !first) return;
    const mid = s.offsetTop + s.offsetHeight / 2;
    setPos({ pet: mid - 27, fill: Math.max(0, mid - first.offsetTop - first.offsetHeight / 2) });
    const page = STEPS[cur].page; if (!page) return;
    const t = setTimeout(() => sendAll({ isle: "page", id: page }, "st-f"), 120);
    return () => clearTimeout(t);
  }, [cur]);

  return (
    <div className="setup">
      <div className="timeline"><div className="fill" style={{ height: pos.fill }} />
        <div className="tl-pet" style={{ top: pos.pet }}><Pet kind="turtle" /></div>
        {STEPS.map((s, i) => (
          <div key={s.t} ref={(el) => { stepRefs.current[i] = el; }} data-i={i} className={`stp${i === cur ? " on" : ""}${i < cur ? " done" : ""}`}>
            <span className="dot" /><span className="kick">Stop {i + 1} of {STEPS.length}</span><h3>{s.t}</h3><p>{s.p}</p><p className="note">{s.n}</p>
          </div>
        ))}
      </div>
      <div className="stick"><div className="stage2">
        {STEPS.map((s, i) => <div key={i} className={`scene s-${s.scene} slide${i === cur ? " on" : ""}`} />)}
        <iframe id="st-f" data-isle title="Isle, running live" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0, background: "transparent", colorScheme: "normal", zIndex: 3, opacity: STEPS[cur].page ? 1 : 0, transition: "opacity .5s" }} src="/app/index.html?demo&embed&fill&notch&theme=midnight&page=home" />
        <div className="tray ov" style={{ opacity: cur === 0 ? 1 : 0, transition: "opacity .5s", pointerEvents: "none" }}><div className="filecard"><span className="fi">ZIP</span><div>Isle-mac.zip<small>2.6 MB</small></div></div></div>
        <div className="tray ov" style={{ opacity: cur === 1 ? 1 : 0, transition: "opacity .5s", pointerEvents: "none" }}><div className="ctxmenu"><div>Get Info</div><hr /><div className="sel">Open</div><div>Open With</div><hr /><div>Move to Trash</div></div></div>
        <div className="tray ov" style={{ top: "auto", bottom: "12%", transform: "translateX(-50%)", opacity: cur === 2 ? 1 : 0, transition: "opacity .5s", pointerEvents: "none" }}><div className="keys"><kbd>Control</kbd><kbd>Option</kbd><kbd>Space</kbd></div></div>
      </div></div>
    </div>
  );
}
