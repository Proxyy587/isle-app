import { GH } from "@/lib/config";
import { Footer, Nav } from "@/components/Chrome";
import { Faq, Flags } from "@/components/Bits";
import { Platforms, Version } from "@/components/Downloads";
import { Approve, Glance, PagesTour, Packs, Privacy, ToolsExplorer } from "@/components/Landing";
import { Bento } from "@/components/Bento";
import { SplitButton } from "@/components/Site";
import { Hero } from "@/components/Hero";

const FAQ: [string, string][] = [
  ["What is Isle?", "A small app that turns the notch, or a floating pill on a Mac without one, into a quiet control surface for your music, timers, clipboard, dropped files and coding agents (Claude Code, Codex and more), with Allow and Deny from the notch."],
  ["How do I open it?", "Hover the notch, or on a Mac press Control Option Space. Click away or press Escape to close it."],
  ["Does it work without a notch?", "Yes. Without a notch the island floats at the top as a small pill and opens the same way."],
  ["Which systems are supported?", "Macs (Apple silicon and Intel), Windows 10 and 11, and Linux (AppImage). Windows and Linux have no notch, so the island drops down from the top centre of the screen when you point there."],
  ["Does it update itself?", "Yes. When you are online Isle downloads new versions in the background and tells you in the notch when one is ready. You can turn it off in Settings."],
  ["What leaves my computer?", "Almost nothing. If you turn on lyrics, the song title and artist go to lrclib.net and Isle asks first. When you are online it also checks GitHub for new versions. There is no account and no analytics, and Isle reads the process list to spot agents, never their files."],
  ["Why does my system warn me?", "The installer files are not notarized by Apple or code-signed for Windows yet. The one-line command on the download page skips the warning. From a file: on a Mac, press Open Anyway in System Settings, Privacy & Security; on Windows, choose More info, then Run anyway."],
  ["What are Packs?", "Five starting points (Everyday, Builder, Scholar, Studio and Listener). Each sets your tabs and their order, your Home and Tools widgets, a theme and an accent. Isle offers them once after the first launch, and you can switch or undo in Settings."],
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
        <Glance />
        <PagesTour />
        <ToolsExplorer />
        <Packs />
        <Approve />
        <Privacy />
        <section id="get"><div className="wrap">
          <div className="sec-head rv"><h2>Free for Mac, Windows and Linux.</h2><p className="lead"><Version />. Open source, no account. <a href="/changelog">See what changed</a>.</p></div>
          <Platforms />
        </div></section>
        <section id="faq"><div className="wrap"><div className="faqp rv"><h2>Good questions.</h2>
          <div><Faq items={FAQ} /><p className="small" style={{ marginTop: 20 }}>Something else? <a href={`${GH}/issues`} target="_blank" rel="noopener noreferrer">Open an issue on GitHub</a>.</p></div></div></div></section>
        <section><div className="wrap"><div className="close rv"><h2>Put an island on your screen.</h2><p className="lead">Free for Mac, Windows and Linux. Open source.</p><SplitButton /></div></div></section>
      </main>
      <Footer coffee />
    </>
  );
}
