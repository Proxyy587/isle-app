import Link from "next/link";
import { COFFEE_URL, DOWNLOADS, GH } from "@/lib/config";
import { Badges } from "./Badges";
import { FeedbackLink } from "./Feedback";
import { icons } from "./Icons";
import { Bar } from "./Bar";
import { ThemeButton } from "./Theme";

const LINKS = [["Features", "/#features"], ["Voice", "/#voice"], ["Setup", "/setup"], ["Changelog", "/changelog"]] as const;

const Logo = () => <Link className="logo" href="/" aria-label="Isle home"><img src="/assets/logo.webp" alt="" width="30" height="30" />isle</Link>;

/** One quiet bar, the same on every page: the name, the pages in the middle, the download. */
export function Nav({ current }: { current?: string }) {
  return (
    <Bar>
      <Logo />
      <div className="links">
        {LINKS.map(([n, h]) => <Link key={n} href={h} aria-current={n === current ? "page" : undefined}>{n}</Link>)}
        <FeedbackLink />
      </div>
      <div className="nav-end"><ThemeButton /><Link className="btn sm" href="/download">Download</Link></div>
    </Bar>
  );
}

/** `coffee`: show the Buy me a coffee line. Only the landing, pricing, setup and download pages ask. */
export function Footer({ coffee = false }: { coffee?: boolean }) {
  return (
    <footer className="foot"><div className="wrap">
      {coffee && (
        <div className="coffee"><div><h2>Made by one person.</h2><p>If Isle earned a place on your screen, a coffee keeps it going. It never unlocks anything.</p></div>
          <a className="btn" href={COFFEE_URL} target="_blank" rel="noopener noreferrer"><span className="bi">{icons.coffee}</span>Buy me a coffee</a></div>
      )}
      <div className="foot-grid">
        <div className="foot-id"><Logo /><p>The notch, finally doing something.</p>
          <Badges /></div>
        <div><h3>Product</h3><ul><li><Link href="/#features">Features</Link></li><li><Link href="/setup">Setup</Link></li><li><Link href="/changelog">Changelog</Link></li><li><Link href="/pricing">Pricing</Link></li><li><Link href="/#faq">Questions</Link></li></ul></div>
        <div><h3>Download</h3><ul><li><Link href="/download#mac">Mac</Link></li><li><Link href="/download#windows">Windows</Link></li><li><Link href="/download#linux">Linux</Link></li></ul></div>
        <div><h3>Project</h3><ul><li><a href={DOWNLOADS} target="_blank" rel="noopener noreferrer">GitHub</a></li><li><FeedbackLink /></li><li><a href={COFFEE_URL} target="_blank" rel="noopener noreferrer">Buy me a coffee</a></li><li><Link href="/privacy">Privacy</Link></li><li><Link href="/terms">Terms</Link></li><li><Link href="/code-signing">Code signing policy</Link></li></ul></div>
      </div>
      <p className="legal">© 2026-2027 Isle. Free to use, <a href={`${GH}/blob/main/LICENSE.md`} target="_blank" rel="noopener noreferrer">not to copy</a>. The demos on this site use sample data. Isle is not affiliated with Apple.</p>
    </div></footer>
  );
}
