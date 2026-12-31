import { GH } from "@/lib/config";
import { Footer, Nav } from "@/components/Chrome";
import { Faq, Ruled } from "@/components/Bits";
import { Features } from "@/components/Features";
import { GetIsle } from "@/components/GetIsle";
import { Hero } from "@/components/Hero";
import { Says } from "@/components/Says";
import { Tour } from "@/components/Tour";
import { Voice } from "@/components/Voice";

const FREE: [string, string][] = [
  ["Nothing to pay", "Every feature is in the free app. No trial, no daily limit from us, and it updates itself."],
  ["No account", "Install it and it works. Usage sharing is off unless you turn it on."],
  ["Your choice of AI", "Many requests need no AI at all. For the rest, use a plan you already have, your own key, or a model on your computer."],
  ["Open source", "Read what it does, build it yourself, or help to make it better on GitHub."],
];
const FAQ: [string, string][] = [
  ["How do I open it?", "Hover the notch, or on a Mac press Control Option Space. Click away or press Escape to close it."],
  ["How do I talk to it?", "Hold Control Option V (Ctrl Alt V on Windows), say what you want and let go. Your system asks once for the microphone, and a Mac also asks before Isle may use other apps. On Linux, voice needs a key for a speech service. Choose a model in Settings, Voice."],
  ["Does it need a notch?", "No. Without one the island floats at the top of the screen as a small capsule, on a Mac as well as on Windows and Linux. It runs on Macs (Apple silicon and Intel), Windows 10 and 11, and Linux (AppImage)."],
  ["What leaves my computer?", "Little, unless you talk to Isle and pick an AI model: then your words, and what is on screen when a task needs it, go to the model you chose. If you ask for an exchange rate or the weather, that is looked up online. If you turn on lyrics, the song title and artist go to lrclib.net and Isle asks first. When you are online it also checks GitHub for new versions. There is no account, and anonymous usage sharing stays off unless you turn it on. Isle reads the process list to spot agents, never their files."],
  ["Why does my system warn me?", "The installer files are not notarized by Apple or code-signed for Windows yet. The one-line command on the download page skips the warning. From a file: on a Mac, press Open Anyway in System Settings, Privacy & Security; on Windows, choose More info, then Run anyway."],
  ["Is it really free?", "Yes. It is open source, with no account and no locked features, and it updates itself."],
];

export default function Home() {
  return (
    <>
      <Nav over />
      <main id="top">
        <Hero />
        <Says />
        <Tour />
        <Voice />
        <Features />
        <section id="free"><div className="wrap">
          <div className="head"><h2>Free, and yours.</h2><p>No plan to pick and nothing to sign up for.</p></div>
          <Ruled items={FREE} />
        </div></section>
        <section id="faq"><div className="wrap split-2"><div><h2>Good questions.</h2><p className="fine">Something else? <a href={`${GH}/issues`} target="_blank" rel="noopener noreferrer">Open an issue on GitHub</a>.</p></div><Faq items={FAQ} /></div></section>
        <GetIsle />
      </main>
      <Footer coffee />
    </>
  );
}
