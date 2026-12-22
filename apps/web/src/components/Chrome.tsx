import Link from "next/link";
import { COFFEE_URL, GH } from "@/lib/config";
import { icons } from "./Icons";

const LINKS = [["Features", "/#pages"], ["Packs", "/#packs"], ["Changelog", "/changelog"], ["Setup", "/setup"]] as const;

export function Nav({ current }: { current?: string }) {
  return (
    <>
      <div className="announce">Isle is free and open source. <a href={GH} target="_blank" rel="noopener noreferrer">Star it on GitHub</a></div>
      <nav><div className="wrap"><Link className="logo" href="/" aria-label="Isle home"><img src="/assets/icon.png" alt="" />isle</Link>
        <div className="links">
          {LINKS.map(([n, h]) => <Link key={n} href={h} aria-current={n === current ? "page" : undefined}>{n}</Link>)}
          <a className="ico" href={GH} aria-label="Isle on GitHub" target="_blank" rel="noopener noreferrer">{icons.github}</a>
          <Link className="go" href="/download">Download</Link>
        </div></div></nav>
    </>
  );
}

/** `coffee`: show the Buy me a coffee block. Only the landing, pricing, setup and download pages ask. */
export function Footer({ coffee = false }: { coffee?: boolean }) {
  return (
    <div className="wrap">
      {coffee && (
      <div className="coffee-big rv"><div><span className="kick">Optional, and appreciated</span><h2>Buy me a coffee.</h2>
        <p>Isle is made by one person and costs nothing. If it earned a place in your notch, a coffee keeps it going. It never unlocks anything.</p>
        <a className="btn big" href={COFFEE_URL} target="_blank" rel="noopener noreferrer"><span className="bi">{icons.coffee}</span>Buy me a coffee</a></div>
        <svg className="cup" viewBox="0 0 160 160" aria-hidden="true"><g className="stm"><path d="M60 52c-8-10 8-14 0-26M82 52c-8-10 8-14 0-26M104 52c-8-10 8-14 0-26" fill="none" stroke="#2a1c00" strokeWidth="4" strokeLinecap="round" /></g><path d="M34 66h92v34a34 34 0 0 1-34 34H68a34 34 0 0 1-34-34Z" fill="#2a1c00" /><path d="M126 76h10a16 16 0 0 1 0 32h-14" fill="none" stroke="#2a1c00" strokeWidth="9" strokeLinecap="round" /><ellipse cx="80" cy="66" rx="46" ry="7" fill="#7a4b12" /></svg></div>
      )}
      <footer className="site v2">
        <div><Link className="logo" href="/"><img src="/assets/icon.png" alt="" />isle</Link><p>A quiet control surface in the notch. Free, local, no account.</p><a className="ph-badge" href="https://www.producthunt.com/products/isle-2?embed=true&utm_source=badge-featured&utm_medium=badge&utm_campaign=badge-isle-2" target="_blank" rel="noopener noreferrer"><img alt="Isle - Music, timers and AI agents in one small notch | Product Hunt" width="250" height="54" src="https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=1367968&theme=neutral&t=1797533297883" /></a></div>
        <div><h4>Product</h4><ul><li><Link href="/#pages">Features</Link></li><li><Link href="/setup">Setup</Link></li><li><Link href="/changelog">Changelog</Link></li><li><Link href="/pricing">Free</Link></li><li><Link href="/#faq">FAQ</Link></li></ul></div>
        <div><h4>Get it</h4><ul><li><Link href="/download">Download</Link></li><li><Link href="/download#windows">Windows</Link></li><li><Link href="/download#linux">Linux</Link></li></ul></div>
        <div><h4>Project</h4><ul><li><a className="fl" href={GH} target="_blank" rel="noopener noreferrer"><span className="bi">{icons.github}</span>GitHub</a></li>{coffee && <li><a className="fl" href={COFFEE_URL} target="_blank" rel="noopener noreferrer"><span className="bi">{icons.coffee}</span>Buy me a coffee</a></li>}<li><Link href="/privacy">Privacy</Link></li><li><Link href="/terms">Terms</Link></li><li><Link href="/code-signing">Code signing policy</Link></li></ul></div>
      </footer>
      <p className="legal">The demos on this site use sample data. Isle is not affiliated with Apple.</p>
    </div>
  );
}
