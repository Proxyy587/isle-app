import { GH } from "@/lib/config";
import { Footer, Nav } from "@/components/Chrome";
import { Faq } from "@/components/Bits";
import { GetIsle } from "@/components/GetIsle";
import { Hero } from "@/components/Hero";
import { Voice } from "@/components/Voice";
import { Day } from "@/components/Day";
import { Play } from "@/components/Play";
import { Tools } from "@/components/Tools";

const FAQ: [string, string][] = [
  ["How do I open it?", "Hover the notch, or on a Mac press Control Option Space. Click away or press Escape to close it."],
  ["How do I talk to it?", "Hold Control Option V (Ctrl Alt V on Windows), say what you want and let go. Your system asks once for the microphone, and a Mac also asks before Isle may use other apps. On Linux, voice needs a key for a speech service. Choose a model in Settings, Voice."],
  ["Does it need a notch?", "No. Without one the island floats at the top as a small pill, or drops down from the top centre on Windows and Linux. It runs on Macs (Apple silicon and Intel), Windows 10 and 11, and Linux (AppImage)."],
  ["What leaves my computer?", "Little, unless you talk to Isle and pick an AI model: then your words, and what is on screen when a task needs it, go to the model you chose. If you turn on lyrics, the song title and artist go to lrclib.net and Isle asks first. When you are online it also checks GitHub for new versions. There is no account, and anonymous usage sharing stays off unless you turn it on. Isle reads the process list to spot agents, never their files."],
  ["Why does my system warn me?", "The installer files are not notarized by Apple or code-signed for Windows yet. The one-line command on the download page skips the warning. From a file: on a Mac, press Open Anyway in System Settings, Privacy & Security; on Windows, choose More info, then Run anyway."],
  ["Is it really free?", "Yes. It is open source, with no account and no locked features, and it updates itself."],
];

export default function Home() {
  return (
    <>
      <Nav />
      <main id="top">
        <Hero />
        <Voice />
        <Day />
        <Play />
        <Tools />
        <section id="faq"><div className="wrap split-2"><div><h2>Good questions.</h2><p className="fine">Something else? <a href={`${GH}/issues`} target="_blank" rel="noopener noreferrer">Open an issue on GitHub</a>.</p></div><Faq items={FAQ} /></div></section>
        <GetIsle />
      </main>
      <Footer coffee />
    </>
  );
}
