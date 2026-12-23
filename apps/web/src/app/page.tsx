import { GH } from "@/lib/config";
import { Footer, Nav } from "@/components/Chrome";
import { Faq } from "@/components/Bits";
import { GetIsle } from "@/components/GetIsle";
import { Hero } from "@/components/Hero";
import { Voice } from "@/components/Voice";
import { Agents, Closed, Packs, Pages, Privacy, Tools } from "@/components/Landing";

const FAQ: [string, string][] = [
  ["What is Isle?", "A small app that turns the notch, or a floating pill on a Mac without one, into a quiet control surface for your music, timers, clipboard, dropped files and coding agents (Claude Code, Codex and more), with Allow and Deny from the notch. You can also talk to it, and it does what you ask in your apps."],
  ["How do I open it?", "Hover the notch, or on a Mac press Control Option Space. Click away or press Escape to close it."],
  ["How do I talk to it?", "Hold Control Option V (Ctrl Alt V on Windows), say what you want and let go. Your system asks once for the microphone, and a Mac also asks before Isle may use other apps. On Linux, voice needs a key for a speech service. Choose a model in Settings, Voice."],
  ["Does it work without a notch?", "Yes. Without a notch the island floats at the top as a small pill and opens the same way."],
  ["Which systems are supported?", "Macs (Apple silicon and Intel), Windows 10 and 11, and Linux (AppImage). Windows and Linux have no notch, so the island drops down from the top centre of the screen when you point there."],
  ["Does it update itself?", "Yes. When you are online Isle downloads new versions in the background and tells you in the notch when one is ready. You can turn it off in Settings."],
  ["What leaves my computer?", "Little, unless you talk to Isle and pick an AI model: then your words, and what is on screen when a task needs it, go to the model you chose. If you turn on lyrics, the song title and artist go to lrclib.net and Isle asks first. When you are online it also checks GitHub for new versions. There is no account, and anonymous usage sharing stays off unless you turn it on. Isle reads the process list to spot agents, never their files."],
  ["Why does my system warn me?", "The installer files are not notarized by Apple or code-signed for Windows yet. The one-line command on the download page skips the warning. From a file: on a Mac, press Open Anyway in System Settings, Privacy & Security; on Windows, choose More info, then Run anyway."],
  ["What are Packs?", "Five starting points (Everyday, Builder, Scholar, Studio and Listener). Each sets your tabs and their order, your Home and Tools widgets, a theme and an accent. Isle offers them once after the first launch, and you can switch or undo in Settings."],
  ["Is it really free?", "Yes. It is open source, with no account and no locked features."],
];

export default function Home() {
  return (
    <>
      <Nav />
      <main id="top">
        <Hero />
        <Voice />
        <Closed />
        <Pages />
        <Agents />
        <Packs />
        <Tools />
        <Privacy />
        <section id="faq"><div className="wrap split-2"><div><h2>Good questions.</h2><p className="fine">Something else? <a href={`${GH}/issues`} target="_blank" rel="noopener noreferrer">Open an issue on GitHub</a>.</p></div><Faq items={FAQ} /></div></section>
        <GetIsle />
      </main>
      <Footer coffee />
    </>
  );
}
