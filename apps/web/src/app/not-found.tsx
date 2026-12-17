import type { Metadata } from "next";
import Link from "next/link";
import { Footer, Nav } from "@/components/Chrome";

export const metadata: Metadata = { title: "Page not found", robots: { index: false, follow: false } };

const GO: [string, string, string][] = [["/", "Home", "What Isle does, running live."], ["/download/", "Download", "Mac, Windows and Linux."], ["/setup/", "Setup", "Five steps from download to your first agent."], ["/pricing/", "Free", "Every feature, no account."]];

export default function NotFound() {
  return (
    <>
      <Nav />
      <main id="top"><div className="wrap">
        <header className="hero2 nf">
          <div className="nf-island" aria-hidden="true"><i /><b>404</b></div>
          <h1>Nothing here.</h1>
          <p className="lead">This page does not exist, or it moved. The island is still at the top of your screen, though.</p>
        </header>
        <div className="rlist nf-list">{GO.map(([href, t, d]) => <Link key={href} className="rl" href={href}><div><b>{t}</b><span>{d}</span></div><em>&rarr;</em></Link>)}</div>
      </div></main>
      <Footer />
    </>
  );
}
