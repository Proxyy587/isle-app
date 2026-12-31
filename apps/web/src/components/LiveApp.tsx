"use client";
import { useEffect, useRef, useState } from "react";
import { APP } from "@/lib/config";

/** As wide as the page its picture was taken on, so both are the same size, and how high it stands with its tabs on its first page. */
const WIDE = 860, REST = 302;

/** The app is a page of its own and costs as much memory as one, so a picture of it stands here until somebody reaches for it
 *  (pointer, tap or keyboard). Then the real one takes its place, and it goes again once it is scrolled out of sight.
 *  What stands below makes room when a page of it is taller. */
export function LiveApp() {
  const [want, setWant] = useState(false), [ready, setReady] = useState(false);
  const box = useRef<HTMLDivElement>(null), frame = useRef<HTMLIFrameElement>(null), rest = useRef<ReturnType<typeof setTimeout>>(undefined);
  const soon = () => { clearTimeout(rest.current); rest.current = setTimeout(() => setWant(true), 120); }; // not for a pointer on its way past
  useEffect(() => () => clearTimeout(rest.current), []);
  // On a narrow screen all of it is drawn smaller.
  useEffect(() => { const el = box.current!, fit = () => el.parentElement!.style.setProperty("--fit", String(Math.min(1, el.clientWidth / 572))); fit(); const ro = new ResizeObserver(fit); ro.observe(el); return () => ro.disconnect(); }, []);
  useEffect(() => {
    if (!want) return;
    const el = box.current!, room = (h: number) => el.parentElement!.style.setProperty("--app", `${Math.round(h)}px`);
    let show: ReturnType<typeof setTimeout>, away: ReturnType<typeof setTimeout>, ro: ResizeObserver | null = null;
    const look = setInterval(() => {
      try {
        const w = frame.current?.contentWindow as (Window & { isle?: unknown }) | null | undefined, sheet = w?.document.querySelector<HTMLElement>(".sheet"); if (!w?.isle || !sheet) return;
        clearInterval(look); show = setTimeout(() => setReady(true), 500); ro = new ResizeObserver(() => room(Math.max(REST, sheet.getBoundingClientRect().height + 86))); ro.observe(sheet);
      } catch { /* not there yet */ }
    }, 100);
    const io = new IntersectionObserver((es) => { clearTimeout(away); if (!es[es.length - 1]!.isIntersecting) away = setTimeout(() => { setReady(false); setWant(false); }, 2000); }); io.observe(el);
    return () => { clearInterval(look); clearTimeout(show); clearTimeout(away); ro?.disconnect(); io.disconnect(); el.parentElement?.style.removeProperty("--app"); };
  }, [want]);
  return (
    <div className="live" ref={box}><div style={{ width: WIDE }}>
      {want && <iframe ref={frame} data-isle title="Isle, running live with sample data" src={`${APP}?demo&embed&fill&notch&theme=midnight&page=home`} />}
      {!ready && <button type="button" aria-label="Try Isle here" aria-busy={want} onPointerEnter={(e) => { if (e.pointerType === "mouse") soon(); }} onPointerLeave={() => clearTimeout(rest.current)} onClick={() => setWant(true)}>
        <img src="/assets/isle/hero.webp" width={1120} height={620} alt="Isle open under the notch, playing a song, with its tabs below" fetchPriority="high" decoding="async" /></button>}
    </div></div>
  );
}
