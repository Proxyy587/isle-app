import Link from "next/link";
import { COFFEE_URL, GH } from "@/lib/config";
import { icons } from "./Icons";
import { Pets } from "./Pets";

const LINKS = [["What it does", "/#features"], ["Get started", "/setup"], ["Free forever", "/pricing"]] as const;

export function Nav({ current }: { current?: string }) {
  return (
    <>
      <div className="announce">Isle is free and open source. <a href={GH}>Star it on GitHub</a></div>
      <nav><div className="wrap"><Link className="logo" href="/" aria-label="Isle home"><img src="/assets/icon.png" alt="" />isle</Link>
        <div className="links">
          {LINKS.map(([n, h]) => <Link key={n} href={h} aria-current={n === current ? "page" : undefined}>{n}</Link>)}
          <a className="ico" href={GH} aria-label="Isle on GitHub">{icons.github}</a>
          <Link className="go" href="/download">Download</Link>
        </div></div></nav>
    </>
  );
}

export function Footer() {
  return (
    <div className="wrap">
      <div className="shorefoot">
        <div className="sf-text"><b>Isle is free.</b><span>If it earned a place in your notch, a coffee keeps it going.</span>
          <a className="btn" href={COFFEE_URL} target="_blank" rel="noopener"><span className="bi">{icons.coffee}</span>Buy me a coffee</a></div>
        <Pets order={["turtle", "puffin", "crab", "gull"]} />
      </div>
      <footer className="site v2">
        <div><Link className="logo" href="/"><img src="/assets/icon.png" alt="" />isle</Link><p>A quiet control surface in the notch. Free, local, no account.</p></div>
        <div><h4>Product</h4><ul><li><Link href="/#features">What it does</Link></li><li><Link href="/setup">Get started</Link></li><li><Link href="/pricing">Free forever</Link></li><li><Link href="/#faq">FAQ</Link></li></ul></div>
        <div><h4>Get it</h4><ul><li><Link href="/download">Download</Link></li><li><Link href="/download#windows">Windows</Link></li><li><Link href="/download#linux">Linux</Link></li></ul></div>
        <div><h4>Project</h4><ul><li><a className="fl" href={GH}><span className="bi">{icons.github}</span>GitHub</a></li><li><a className="fl" href={COFFEE_URL} target="_blank" rel="noopener"><span className="bi">{icons.coffee}</span>Buy me a coffee</a></li></ul></div>
      </footer>
      <p className="legal">The demos on this site use sample data. Isle is not affiliated with Apple.</p>
    </div>
  );
}
