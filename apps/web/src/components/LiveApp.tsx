"use client";
import { useEffect, useRef, useState } from "react";
import { APP } from "@/lib/config";

/** The app is a page of its own and costs as much memory as one, so a picture of it stands here until somebody reaches for it
 *  (pointer, tap or keyboard). Then the real one takes its place, and it goes again once it is scrolled out of sight. */
export function LiveApp() {
  const [want, setWant] = useState(false), [ready, setReady] = useState(false);
  const box = useRef<HTMLDivElement>(null), frame = useRef<HTMLIFrameElement>(null), rest = useRef<ReturnType<typeof setTimeout>>(undefined);
  const soon = () => { clearTimeout(rest.current); rest.current = setTimeout(() => setWant(true), 120); }; // not for a pointer on its way past
  useEffect(() => () => clearTimeout(rest.current), []);
  useEffect(() => {
    if (!want) return;
    const has = () => { try { return !!(frame.current?.contentWindow as (Window & { isle?: unknown }) | null | undefined)?.isle; } catch { return false; } };
    const look = setInterval(() => { if (has()) { clearInterval(look); show = setTimeout(() => setReady(true), 500); } }, 100); let show: ReturnType<typeof setTimeout>, away: ReturnType<typeof setTimeout>;
    const io = new IntersectionObserver((es) => { clearTimeout(away); if (!es[es.length - 1]!.isIntersecting) away = setTimeout(() => { setReady(false); setWant(false); }, 2000); }); io.observe(box.current!);
    return () => { clearInterval(look); clearTimeout(show); clearTimeout(away); io.disconnect(); };
  }, [want]);
  return (
    <div className="live" ref={box}>
      {want && <iframe ref={frame} data-isle title="Isle, running live with sample data" src={`${APP}?demo&embed&fill&notch&theme=midnight&page=home`} />}
      {!ready && <button type="button" aria-label="Try Isle here" aria-busy={want} onPointerEnter={(e) => { if (e.pointerType === "mouse") soon(); }} onPointerLeave={() => clearTimeout(rest.current)} onClick={() => setWant(true)}>
        <img src="/assets/isle/hero.webp" width={1200} height={600} alt="Isle open under the notch, playing a song, with its tabs below" fetchPriority="high" decoding="async" /></button>}
    </div>
  );
}
