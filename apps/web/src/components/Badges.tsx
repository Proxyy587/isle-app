"use client";
import { useEffect, useState } from "react";

/** Where Isle is listed. One shows at a time; add another here and it joins in. */
const BADGES = [
  { name: "Product Hunt", href: "https://www.producthunt.com/products/isle-2?embed=true&utm_source=badge-featured&utm_medium=badge&utm_campaign=badge-isle-2", src: "https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=1367968&theme=dark&t=1797533297883", alt: "Isle - Music, timers and AI agents in one small notch | Product Hunt", w: 250, h: 54 },
  { name: "TryMacApps", href: "https://www.trymacapps.com", src: "https://www.trymacapps.com/badge.png", alt: "Featured on TryMacApps", w: 200, h: 67, dark: true },
  { name: "CodeHype", href: "https://www.codehype.ai/product/isle?utm_source=codehype_badge", src: "https://www.codehype.ai/badges/isle.svg?variant=find-us&v=20", alt: "Featured on CodeHype", w: 180, h: 65 },
];
const EVERY = 4500;

/** Moves on by itself, waits while it is pointed at or focused, and stops for good once a dot is pressed. */
export function Badges() {
  const [at, setAt] = useState(0), [held, setHeld] = useState(false), [chosen, setChosen] = useState(false);
  useEffect(() => {
    if (held || chosen || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => { if (!document.hidden) setAt((n) => (n + 1) % BADGES.length); }, EVERY);
    return () => clearInterval(t);
  }, [held, chosen]);
  return (
    <div className="badges" role="group" aria-label="Where Isle is featured" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <div className="badges-view"><div className="badges-row" style={{ transform: `translateX(${-100 * at}%)` }}>
        {BADGES.map((b, i) => (
          <a key={b.name} className={b.dark ? "dark" : undefined} href={b.href} target="_blank" rel="noopener" inert={i !== at}><img src={b.src} alt={b.alt} width={b.w} height={b.h} loading="lazy" /></a>
        ))}
      </div></div>
      <div className="badges-dots">{BADGES.map((b, i) => <button key={b.name} type="button" aria-label={`Show ${b.name}`} aria-current={i === at} onClick={() => { setAt(i); setChosen(true); }} />)}</div>
    </div>
  );
}
