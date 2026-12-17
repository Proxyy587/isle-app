"use client";
import { useRef } from "react";

const ART = {
  gull: <svg viewBox="0 0 48 48"><path d="M20 38v6M28 38v6M17 44h6M25 44h6" stroke="#f08c3a" strokeWidth="2.4" fill="none" strokeLinecap="round" /><ellipse cx="24" cy="28" rx="15" ry="11" fill="#fff" /><path d="M12 26q12-8 24 2q-8 8-24-2Z" fill="#c9d4e6" /><circle cx="33" cy="17" r="8" fill="#fff" /><path d="M39 16l8 3-8 3Z" fill="#f08c3a" /><circle cx="34" cy="15" r="1.6" fill="#1a2a44" /></svg>,
  crab: <svg viewBox="0 0 48 48"><path d="M10 34q-6-4-6-12M38 34q6-4 6-12" stroke="#c9432d" strokeWidth="3" fill="none" strokeLinecap="round" /><circle cx="5" cy="19" r="5" fill="#e2573f" /><circle cx="43" cy="19" r="5" fill="#e2573f" /><path d="M14 40l-4 5M20 41l-2 5M28 41l2 5M34 40l4 5" stroke="#c9432d" strokeWidth="2.4" strokeLinecap="round" /><ellipse cx="24" cy="32" rx="16" ry="11" fill="#e2573f" /><path d="M19 22v-5M29 22v-5" stroke="#c9432d" strokeWidth="2.4" /><circle cx="19" cy="15" r="3.2" fill="#fff" /><circle cx="29" cy="15" r="3.2" fill="#fff" /><circle cx="19" cy="15" r="1.4" fill="#1a2a44" /><circle cx="29" cy="15" r="1.4" fill="#1a2a44" /></svg>,
  turtle: <svg viewBox="0 0 48 48"><ellipse cx="12" cy="42" rx="5" ry="3.4" fill="#7fbf94" /><ellipse cx="32" cy="42" rx="5" ry="3.4" fill="#7fbf94" /><circle cx="41" cy="30" r="6" fill="#7fbf94" /><circle cx="43" cy="28.5" r="1.4" fill="#1a2a44" /><path d="M4 40a18 18 0 0 1 36 0Z" fill="#4f9d73" /><path d="M14 40q-1-10 6-14M26 40q1-10-5-14M32 40q4-6 2-11" stroke="#3b7d5a" strokeWidth="2" fill="none" /></svg>,
  puffin: <svg viewBox="0 0 48 48"><path d="M19 38v6M29 38v6M16 44h6M26 44h6" stroke="#f08c3a" strokeWidth="2.4" fill="none" strokeLinecap="round" /><ellipse cx="24" cy="27" rx="13" ry="14" fill="#1d2b46" /><ellipse cx="26" cy="30" rx="8" ry="10" fill="#fff" /><circle cx="26" cy="14" r="8" fill="#1d2b46" /><ellipse cx="28" cy="15" rx="4.6" ry="4" fill="#fff" /><path d="M33 12l10 3-10 5Z" fill="#f08c3a" /><path d="M33 17l7-.4-7 3Z" fill="#f5c042" /><circle cx="28" cy="13.4" r="1.4" fill="#1a2a44" /></svg>,
};
export type PetKind = keyof typeof ART;

/** The bare drawing, for inline use. */
export const PetArt = ({ kind }: { kind: PetKind }) => ART[kind];

/** A pet you can click: it hops. */
export function Pet({ kind, delay = 0 }: { kind: PetKind; delay?: number }) {
  const ref = useRef<HTMLButtonElement>(null);
  const hop = () => { const b = ref.current; if (!b) return; b.classList.remove("hop"); void b.offsetWidth; b.classList.add("hop"); };
  return (
    <button ref={ref} className="pet" style={{ ["--dl" as string]: `${delay}s` }} aria-label={`Pet the ${kind}`}
      onClick={hop} onAnimationEnd={(e) => { if (e.animationName === "hop") ref.current?.classList.remove("hop"); }}>
      {ART[kind]}
    </button>
  );
}

export function Pets({ order = ["gull", "crab", "turtle", "puffin"] as PetKind[] }) {
  return <div className="pets">{order.map((k, i) => <Pet key={k} kind={k} delay={i * 0.5} />)}</div>;
}
