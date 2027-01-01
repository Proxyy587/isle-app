"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Skipper } from "./Skipper";

export const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The black shape itself. It hangs from the upper edge of whatever it is in, or floats below it as a capsule, and takes the size of what it shows. */
export function Island({ show, w, float, children }: { /** changes when it shows something else */ show: string; /** its width where there is room */ w: number; float?: boolean; children: ReactNode }) {
  const [h, setH] = useState<number>(), body = useRef<HTMLDivElement>(null), first = useRef(show), moved = useRef(false); if (show !== first.current) moved.current = true;
  useEffect(() => { const ro = new ResizeObserver(() => setH(body.current?.offsetHeight)); ro.observe(body.current!); return () => ro.disconnect(); }, [show]);
  return <div className={`isl${float ? " float" : ""}`} style={{ "--w": `${w}px`, height: h } as React.CSSProperties}><div className="isl-clip"><div className={`isl-in${moved.current ? " new" : ""}`} key={show} ref={body}>{children}</div></div></div>;
}

/** A little story in steps, each as long as its number says, told only while it can be seen. `rest` is the step the page has without scripts, and for people who asked for less motion. */
export function useBeat<T extends HTMLElement>(times: number[], rest: number) {
  const ref = useRef<T>(null), [n, setN] = useState(rest), t = useRef(times);
  useEffect(() => {
    if (still()) return; let id: ReturnType<typeof setTimeout>, i = 0;
    const tick = () => { setN(i); id = setTimeout(() => { i = (i + 1) % t.current.length; tick(); }, t.current[i]); };
    const io = new IntersectionObserver((es) => { clearTimeout(id); if (es[es.length - 1]!.isIntersecting) { i = 0; tick(); } }, { threshold: 0.4 }); io.observe(ref.current!);
    return () => { clearTimeout(id); io.disconnect(); };
  }, []);
  return [ref, n] as const;
}

/** What you say, word by word, and what each piece did. */
export type Said = { q: [string, string][]; say?: string };
export function Heard({ said, t }: { said: Said; t: number }) {
  const words = said.q.flatMap(([q], k) => q.split(" ").map((w) => ({ w, k }))), on = t < words.length;
  const did = said.q.filter((_, k) => { const next = words.findIndex((x) => x.k > k); return t >= (next < 0 ? words.length + 1 : next + 2); });
  return (
    <div className="heard">
      <div className="i-top"><Skipper px={2} /><Bars off={!on} /></div>
      <p className={on ? "" : "sent"}>{words.map((x, k) => <span key={k} className={k < t ? "in" : ""}>{x.w} </span>)}</p>
      <ul>{said.q.map(([, d], k) => <li key={d} className={k < did.length ? "in" : ""}><Tick />{d}</li>)}</ul>
    </div>
  );
}
export const lengthOf = (s: Said) => s.q.reduce((n, [q]) => n + q.split(" ").length, 0);

export const Tick = () => <svg className="tick" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" /><path d="m5.8 10.4 2.8 2.8 5.6-6" /></svg>;
export const Bars = ({ off }: { off?: boolean }) => <i className={`eq${off ? " off" : ""}`} aria-hidden="true"><b /><b /><b /><b /></i>;
export const Pointer = ({ className = "" }) => <svg className={`ptr ${className}`} viewBox="0 0 24 24" aria-hidden="true"><path d="M5 2.5v16.2l4.1-3.9 2.7 6.3 3-1.3-2.7-6.2h5.7z" /></svg>;
