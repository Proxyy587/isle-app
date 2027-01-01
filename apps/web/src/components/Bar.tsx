"use client";
import { useEffect, useState, type ReactNode } from "react";

/** The bar at the top. It lies on the page, and lifts off it a little once the page has moved. */
export function Bar({ children }: { children: ReactNode }) {
  const [up, setUp] = useState(false), [open, setOpen] = useState(false);
  useEffect(() => {
    const look = () => setUp(scrollY > 12); look();
    addEventListener("scroll", look, { passive: true }); return () => removeEventListener("scroll", look);
  }, []);
  // On a narrow screen the links are inside: the bar grows to show them.
  useEffect(() => {
    if (!open) return; const shut = (e: Event) => { if (!(e instanceof KeyboardEvent) || e.key === "Escape") setOpen(false); };
    addEventListener("keydown", shut); addEventListener("scroll", shut, { passive: true }); return () => { removeEventListener("keydown", shut); removeEventListener("scroll", shut); };
  }, [open]);
  return <header className={`nav${up || open ? " up" : ""}${open ? " open" : ""}`}><nav aria-label="Main" onClick={(e) => { if ((e.target as Element).closest("a, .links button")) setOpen(false); }}>{children}<button className="menu" type="button" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}><i /><i /></button></nav></header>;
}
