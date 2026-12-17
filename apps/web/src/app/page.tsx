import { GH } from "@/lib/config";
import { Footer, Nav } from "@/components/Chrome";
import { Faq, Flags, Ticket } from "@/components/Bits";
import { SplitButton } from "@/components/Site";
import { Hero } from "@/components/Hero";
import { Bento } from "@/components/Bento";

const FAQ: [string, string][] = [
  ["What is Isle?", "A small app that turns the notch, or a floating pill on a Mac without one, into a quiet control surface for your music, timers, clipboard, dropped files and coding agents (Claude Code, Codex and more), with Allow and Deny from the notch."],
  ["How do I open it?", "Hover the notch, or on a Mac press Control Option Space. Click away or press Escape to close it."],
  ["Does it work without a notch?", "Yes. Without a notch the island floats at the top as a small pill and opens the same way."],
  ["Which systems are supported?", "Macs (Apple silicon and Intel), Windows 10 and 11, and Linux (AppImage). Windows and Linux have no notch, so the island drops down from the top centre of the screen when you point there."],
  ["Does it update itself?", "Yes. When you are online Isle downloads new versions in the background and tells you in the notch when one is ready. You can turn it off in Settings."],
  ["What leaves my Mac?", "Nothing, unless you turn on lyrics: then the song title and artist go to lrclib.net, an open lyrics service, and Isle asks first. There is no account and no analytics, and Isle reads the process list to spot agents, never their files."],
  ["Why does my system warn me?", "The app is not signed or notarized yet. On a Mac, right-click it and choose Open. On Windows, choose More info, then Run anyway. You only do this once."],
  ["Is it really free?", "Yes. It is open source, with no account and no locked features."],
];

export default function Home() {
  return (
    <>
      <Nav current="Features" />
      <main id="top">
        <Hero />
        <Flags />
        <Bento />
        <section id="pricing"><div className="wrap">
          <Ticket kick="Boarding pass · One way" title={<>Dock to notch.<br />No fare.</>} route={[["From", "Your Dock"], ["To", "Your notch"], ["Class", "Open source"]]} fare="$0" />
        </div></section>
        <section id="faq"><div className="wrap"><div className="faqp rv"><h2>Good questions.</h2>
          <div><Faq items={FAQ} /><p className="small" style={{ marginTop: 20 }}>Something else? <a href={`${GH}/issues`} target="_blank" rel="noopener noreferrer">Open an issue on GitHub</a>.</p></div></div></div></section>
        <section><div className="wrap"><div className="close rv"><h2>Put an island on your screen.</h2><p className="lead">Free for Mac, Windows and Linux. Open source.</p><SplitButton /></div></div></section>
      </main>
      <Footer />
    </>
  );
}
