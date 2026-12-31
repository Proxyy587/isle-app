"use client";
import { useEffect, useState, type ReactNode } from "react";

/** The bar at the top: wide while the page is at its beginning, an island as soon as it has moved. */
export function Tighten({ over, children }: { over: boolean; children: ReactNode }) {
  const [tight, setTight] = useState(false), [open, setOpen] = useState(false);
  useEffect(() => {
    // Two marks, so it does not flicker when somebody rests right at the edge.
    const look = () => setTight((t) => scrollY > (t ? 24 : 56)); look();
    addEventListener("scroll", look, { passive: true }); return () => removeEventListener("scroll", look);
  }, []);
  // On a narrow screen the links are inside: the island grows to show them.
  useEffect(() => {
    if (!open) return; const shut = (e: Event) => { if (!(e instanceof KeyboardEvent) || e.key === "Escape") setOpen(false); };
    addEventListener("keydown", shut); addEventListener("scroll", shut, { passive: true }); return () => { removeEventListener("keydown", shut); removeEventListener("scroll", shut); };
  }, [open]);
  return <header className={`nav${over ? " over" : ""}${tight || open ? " tight" : ""}${open ? " open" : ""}`}><nav aria-label="Main" onClick={(e) => { if ((e.target as Element).closest("a")) setOpen(false); }}>{children}<button className="menu" type="button" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}><i /><i /></button></nav></header>;
}
