"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { still } from "./Island";
import { Skipper } from "./Skipper";
import { Tile } from "./Tile";

const w = (s: string) => s.split(" ");
const TEXT: (string | ReactNode)[] = [...w("look up at the notch"), <><Skipper px={2} />,</>, ...w("and your day is there: the song"), <><Tile of="music" />,</>, ...w("the next meeting"), <><Tile of="cal" />,</>, ...w("the file you parked"), <><Tile of="folder" />.</>, ...w("look back at your work, and it is only a notch.")];
/** What it is like, in one sentence. Each word darkens as it comes up the screen. */
export function Say() {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const el = ref.current!, all = Array.from(el.children); if (still()) return; el.classList.add("live"); let raf = 0;
    const look = () => { raf = 0; const r = el.getBoundingClientRect(), n = (innerHeight * 0.92 - r.top) / (r.height + innerHeight * 0.3) * all.length; all.forEach((x, i) => x.classList.toggle("in", i < n)); };
    const go = () => { raf ||= requestAnimationFrame(look); }; look(); addEventListener("scroll", go, { passive: true }); return () => { removeEventListener("scroll", go); cancelAnimationFrame(raf); };
  }, []);
  return <section className="wrap"><p className="aloud" ref={ref}>{TEXT.map((x, i) => <span key={i}>{x} </span>)}</p></section>;
}
