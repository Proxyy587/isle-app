import Link from "next/link";
import { COFFEE_URL, GH } from "@/lib/config";
import { icons } from "./Icons";

const LINKS = [["Voice", "/#voice"], ["Features", "/#pages"], ["Packs", "/#packs"], ["Changelog", "/changelog"], ["Setup", "/setup"]] as const;

const Logo = () => <Link className="logo" href="/" aria-label="Isle home"><img src="/assets/icon.png" alt="" width="34" height="34" />isle</Link>;

export function Nav({ current }: { current?: string }) {
  return (
    <>
      <div className="announce">Isle is free and open source. <a href={GH} target="_blank" rel="noopener noreferrer">Star it on GitHub</a></div>
      <nav className="nav" aria-label="Main"><div className="wrap"><Logo />
        <div className="links">
          {LINKS.map(([n, h]) => <Link key={n} href={h} aria-current={n === current ? "page" : undefined}>{n}</Link>)}
          <a className="ico" href={GH} aria-label="Isle on GitHub" target="_blank" rel="noopener noreferrer">{icons.github}</a>
          <Link className="go" href="/download">Download</Link>
        </div>
      </div></nav>
    </>
  );
}

/** `coffee`: show the Buy me a coffee line. Only the landing, pricing, setup and download pages ask. */
export function Footer({ coffee = false }: { coffee?: boolean }) {
  return (
    <footer className="foot"><div className="wrap">
      {coffee && (
        <div className="coffee"><div><h2>Made by one person, and free.</h2><p>If Isle earned a place on your screen, a coffee keeps it going. It never unlocks anything.</p></div>
          <a className="btn light" href={COFFEE_URL} target="_blank" rel="noopener noreferrer"><span className="bi">{icons.coffee}</span>Buy me a coffee</a></div>
      )}
      <div className="foot-grid">
        <div className="foot-id"><Logo /><p>The notch, finally doing something.</p>
          <a className="ph-badge" href="https://www.producthunt.com/products/isle-2?embed=true&utm_source=badge-featured&utm_medium=badge&utm_campaign=badge-isle-2" target="_blank" rel="noopener noreferrer"><img alt="Isle - Music, timers and AI agents in one small notch | Product Hunt" width="250" height="54" loading="lazy" src="https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=1367968&theme=dark&t=1797533297883" /></a></div>
        <div><h3>Product</h3><ul><li><Link href="/#pages">Features</Link></li><li><Link href="/setup">Setup</Link></li><li><Link href="/changelog">Changelog</Link></li><li><Link href="/pricing">Pricing</Link></li><li><Link href="/#faq">Questions</Link></li></ul></div>
        <div><h3>Download</h3><ul><li><Link href="/download#mac">Mac</Link></li><li><Link href="/download#windows">Windows</Link></li><li><Link href="/download#linux">Linux</Link></li></ul></div>
        <div><h3>Project</h3><ul><li><a href={GH} target="_blank" rel="noopener noreferrer">GitHub</a></li><li><Link href="/privacy">Privacy</Link></li><li><Link href="/terms">Terms</Link></li><li><Link href="/code-signing">Code signing policy</Link></li></ul></div>
      </div>
      <p className="legal">The demos on this site use sample data. Isle is not affiliated with Apple.</p>
    </div></footer>
  );
}
