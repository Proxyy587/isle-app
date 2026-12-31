"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Heard } from "./Island";
import { MOMENTS } from "./Moments";
import { useWant } from "@/lib/showing";

/** The menu of this site is Isle itself: a black island at the top of the page. It holds the links, and opens to show what the page is talking about. */
export function Notch({ children }: { children: ReactNode }) {
  const [h, setH] = useState<number>(), [menu, setMenu] = useState(false), body = useRef<HTMLDivElement>(null), want = useWant();
  useEffect(() => { const ro = new ResizeObserver(() => setH(body.current?.offsetHeight)); ro.observe(body.current!); return () => ro.disconnect(); }, []);
  // On a narrow screen the links are inside, under the button.
  useEffect(() => {
    if (!menu) return; const shut = (e: Event) => { if (!(e instanceof KeyboardEvent) || e.key === "Escape") setMenu(false); };
    addEventListener("keydown", shut); addEventListener("scroll", shut, { passive: true }); return () => { removeEventListener("keydown", shut); removeEventListener("scroll", shut); };
  }, [menu]);
  const El = want && "what" in want ? MOMENTS[want.what].el : null;
  return (
    <header className={`notch${menu ? " menu-open" : ""}${want && !menu ? " open" : ""}`}><div className="isl" style={{ "--w": "660px", height: h } as React.CSSProperties}><div className="isl-clip"><div className="notch-all" ref={body}>
      <nav aria-label="Main" onClick={(e) => { if ((e.target as Element).closest("a")) setMenu(false); }}>{children}<button className="menu" type="button" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><i /><i /></button></nav>
      {want && !menu && <div className="isl-in" aria-hidden="true" key={"what" in want ? want.what : want.said.q[0]![0]}>{El ? <El /> : "said" in want && <Heard said={want.said} t={want.t} />}</div>}
    </div></div></div></header>
  );
}
