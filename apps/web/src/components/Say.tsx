"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { still } from "./Island";
import { Tile } from "./Tile";

const TEXT: (string | ReactNode)[] = [..."point at your notch and it opens. the song".split(" "), <Tile key="a" of="music" />, ..."that is on, the meeting".split(" "), <Tile key="b" of="cal" />, ..."that is next, the file".split(" "), <Tile key="c" of="folder" />, ..."you just dropped. look away, and it folds back into nothing.".split(" ")];
/** What it is like, in one sentence. It is read out by the scrolling: each word darkens as it comes up the screen. */
export function Say() {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const el = ref.current!, w = Array.from(el.children); if (still()) return; el.classList.add("live"); let raf = 0;
    const look = () => { raf = 0; const r = el.getBoundingClientRect(), k = (innerHeight * 0.86 - r.top) / (r.height + innerHeight * 0.36), n = k * w.length; w.forEach((x, i) => x.classList.toggle("in", i < n)); };
    const go = () => { raf ||= requestAnimationFrame(look); }; look(); addEventListener("scroll", go, { passive: true }); return () => { removeEventListener("scroll", go); cancelAnimationFrame(raf); };
  }, []);
  return <section className="wrap"><p className="aloud" ref={ref}>{TEXT.map((x, i) => <span key={i}>{x} </span>)}</p></section>;
}
