import type { Metadata } from "next";
import Link from "next/link";
import { Footer, Nav } from "@/components/Chrome";
import { icons } from "@/components/Icons";

export const metadata: Metadata = { title: "Page not found", robots: { index: false, follow: false } };

const GO: [string, string, string][] = [["/", "Home", "What Isle does, running live."], ["/download/", "Download", "Mac, Windows and Linux."], ["/setup/", "Setup", "Five steps from download to your first agent."], ["/pricing/", "Pricing", "Free, with every feature."]];

export default function NotFound() {
  return (
    <>
      <Nav />
      <main id="top"><div className="wrap">
        <header className="phead"><h1>Nothing here.</h1><p>This page does not exist, or it moved. The island is still at the top of your screen, though.</p></header>
        <div className="rlist">{GO.map(([href, t, d]) => <Link key={href} className="rl" href={href}><div><b>{t}</b><span>{d}</span></div><em className="bi">{icons.arrow}</em></Link>)}</div>
      </div></main>
      <Footer />
    </>
  );
}
