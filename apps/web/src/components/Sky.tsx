import type { CSSProperties, ReactNode } from "react";
import { SKIES, look } from "@/lib/day";

/** One place, from sunrise to night. The colours are the site's own wallpapers; `paint` moves an existing one to another minute. */
export function vars(t: number): Record<string, string> {
  const l = look(t), v: Record<string, string> = { "--sx": l.sun[0].toFixed(4), "--sy": l.sun[1].toFixed(4), "--mx": l.moon[0].toFixed(4), "--my": l.moon[1].toFixed(4), "--stars": l.stars.toFixed(3), "--low": l.low.toFixed(3), "--lamp": String(l.lamp), "--boat": l.boat.toFixed(4) };
  SKIES.forEach((s, k) => { v[`--${s}`] = l.sky[k].toFixed(3); });
  return v;
}
export function paint(el: HTMLElement, t: number) { for (const [k, x] of Object.entries(vars(t))) el.style.setProperty(k, x); }

const STARS = "M75 95h.1M190 190h.1M300 70h.1M410 250h.1M500 130h.1M600 60h.1M655 280h.1M885 95h.1M960 225h.1M140 300h.1M360 330h.1M860 310h.1M935 350h.1M250 140h.1M560 330h.1M700 160h.1M790 50h.1M30 230h.1";
const LEFT = "M0 60V26q38-26 82-9t70 21q34 6 58 22Z", RIGHT = "M0 60q30-30 66-24 22-28 60-16t48-4q34 8 66 6V60Z";

export function Sky({ t, className = "", children, ref }: { t: number; className?: string; children?: ReactNode; ref?: React.Ref<HTMLDivElement> }) {
  return (
    <div className={`sky ${className}`} style={vars(t) as CSSProperties} ref={ref}>
      <div className="view" aria-hidden="true">
        {SKIES.map((s) => <i key={s} className={`air ${s}`} style={{ opacity: `var(--${s})` }} />)}
        <svg className="stars" viewBox="0 0 1000 400" preserveAspectRatio="xMidYMin slice"><path d={STARS} /></svg>
        <i className="orbit sun" /><i className="orbit moon" />
        {SKIES.map((s) => (
          <div key={s} className={`sea ${s}`} style={{ opacity: `var(--${s})` }}>
            <svg className="land l" viewBox="0 0 210 60"><path d={LEFT} /></svg>
            <svg className="land r" viewBox="0 0 240 60"><path d={RIGHT} /></svg>
          </div>
        ))}
        <svg className="lamp" viewBox="0 0 32 100"><path d="M10 100V28h12v72ZM5 28h22l-4-13H9Z" /><circle cx="16" cy="8" r="5" /></svg>
        <svg className="glint" viewBox="0 0 200 60"><path d="M10 8h180M46 28h108M74 48h52" /></svg>
        <svg className="boat" viewBox="0 0 60 78"><path className="hull" d="M0 60h60l-10 14H10z" /><path d="M31 56V0l22 56z" /><path d="M27 56V16L9 56z" opacity=".8" /></svg>
      </div>
      {children}
    </div>
  );
}
