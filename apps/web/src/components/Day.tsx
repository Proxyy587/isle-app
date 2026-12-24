"use client";
import { useEffect, useRef, useState } from "react";
import { APP } from "@/lib/config";
import { SUN, blendTo, dress, ease, hourNow, lightAt, mix, paletteAt, wear } from "@/lib/harbour/sky";
import { Harbour, still } from "./Harbour";

const STOPS: { h: number; page: string; t: string; d: string }[] = [
  { h: 7, page: "timer", t: "Up with the alarm.", d: "Set an alarm or a timer and get on with it. The time left stays in the notch." },
  { h: 12.5, page: "clipboard", t: "Copy all morning.", d: "Everything you copy is there to search, and files wait on a shelf. Copies from password managers are never saved." },
  { h: 19, page: "agents", t: "Claude has a question.", d: "Press Allow or Deny in the notch and stay in your editor. Codex can ask there too." },
  { h: 23, page: "home", t: "Now just the music.", d: "Play, skip and see the cover. Lyrics as well, if you turn them on." },
];
const clock = (h: number) => { const m = Math.round((h * 60) / 5) * 5; return `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
const cut = (v: number) => Math.min(1, Math.max(0, v));
type Frame = HTMLIFrameElement & { contentWindow: Window & { isle?: unknown } };

/** From morning to night: scrolling turns the clock. The sky, the page and the real island in it go along. */
export function Day() {
  const box = useRef<HTMLElement>(null), frame = useRef<HTMLIFrameElement>(null), hour = useRef(STOPS[0]!.h);
  const [cur, setCur] = useState(0), [time, setTime] = useState(clock(STOPS[0]!.h)), [calm, setCalm] = useState(false), [near, setNear] = useState(false);

  useEffect(() => {
    const el = box.current!, quiet = still(); setCalm(quiet); let raf = 0, holding = false;
    const look = () => {
      raf = 0; const r = el.getBoundingClientRect(), vh = innerHeight; if (r.top < vh * 2 && r.bottom > -vh) setNear(true);
      const p = cut(-r.top / Math.max(1, r.height - vh)) * (STOPS.length - 1), i = Math.min(STOPS.length - 2, Math.floor(p)), at = Math.round(p), h = quiet ? STOPS[at]!.h : mix(STOPS[i]!.h, STOPS[i + 1]!.h, ease(0.22, 0.78, p - i));
      hour.current = h; setCur(at); setTime(clock(h));
      // The page takes on the colours of that hour on the way in and gives them back on the way out.
      const k = Math.min(cut(1 - r.top / (vh * 0.6)), cut((r.bottom - vh * 0.25) / (vh * 0.6)));
      if (k > 0) { holding = true; const pal = paletteAt(lightAt(SUN, h)); dress(blendTo(paletteAt(lightAt(SUN, hourNow())), pal, k)); } else if (holding) { holding = false; dress(); }
      if (k > 0) try { // the island, too: it is on our own page, and its clock is the visitor's
        const doc = frame.current?.contentDocument?.documentElement, w = wear(paletteAt(lightAt(SUN, h))); if (doc && (frame.current as Frame).contentWindow.isle) for (const [n, v] of Object.entries({ "--bg": w["--paper"]!, "--ink": w["--ink"]!, "--ink2": w["--ink2"]!, "--ink3": w["--ink3"]!, "--accent": w["--sea"]!, "--t1": w["--card"]!, "--t2": w["--line"]!, "--t3": w["--deep"]!, "--line": w["--line"]!, "--dots": "none" })) doc.style.setProperty(n, v);
      } catch {}
    };
    const ask = () => { raf ||= requestAnimationFrame(look); };
    look(); addEventListener("scroll", ask, { passive: true }); addEventListener("resize", ask);
    return () => { cancelAnimationFrame(raf); removeEventListener("scroll", ask); removeEventListener("resize", ask); if (holding) dress(); };
  }, []);
  // The island opens the page that belongs to the hour, as soon as it is there.
  useEffect(() => {
    if (!near) return; let t: ReturnType<typeof setTimeout>;
    const show = () => { const w = (frame.current as Frame | null)?.contentWindow; let up = false; try { up = !!w?.isle; } catch {} if (up) { const doc = frame.current!.contentDocument!; // the sample permission belongs to the evening, not to the music
      if (!doc.getElementById("quiet")) { const s = doc.createElement("style"); s.id = "quiet"; s.textContent = "[data-hour=home] .askbar{display:none!important}"; doc.head.append(s); }
      doc.documentElement.dataset.hour = STOPS[cur]!.page; w!.postMessage({ isle: "page", id: STOPS[cur]!.page }, "*"); dispatchEvent(new Event("scroll")); } else t = setTimeout(show, 200); };
    show(); return () => clearTimeout(t);
  }, [cur, near]);

  const go = (i: number) => { const el = box.current!, top = el.getBoundingClientRect().top + scrollY; scrollTo({ top: top + ((el.offsetHeight - innerHeight) * i) / (STOPS.length - 1), behavior: still() ? "auto" : "smooth" }); };
  return (
    <section id="features" className="day" ref={box} aria-label="A day with Isle"><div className="day-in">
      <Harbour rock={0.14} sun={0.87} boat={0.72} at={hour} hour={calm ? STOPS[cur]!.h : undefined} />
      {near && <iframe ref={frame} title="Isle through the day, with sample data" tabIndex={-1} inert src={`${APP}?demo&embed&fill&notch&theme=harbour&page=timer`} />}
      <div className="day-card">
        <div className="day-time px tnum" aria-hidden="true">{time}</div>
        <div className="day-words">{STOPS.map((s, i) => <div key={s.page} className={i === cur ? "on" : ""}><h2>{s.t}</h2><p>{s.d}</p></div>)}</div>
        <div className="day-dots">{STOPS.map((s, i) => <button key={s.page} type="button" aria-label={`${clock(s.h)}: ${s.t}`} aria-current={i === cur ? "step" : undefined} onClick={() => go(i)} />)}</div>
      </div>
    </div></section>
  );
}
