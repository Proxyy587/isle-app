import { Bento, Talk } from "@/components/Bento";
import { Footer, Nav } from "@/components/Chrome";
import { Faq } from "@/components/Bits";
import { Day } from "@/components/Day";
import { FeedbackLink } from "@/components/Feedback";
import { GetIsle } from "@/components/GetIsle";
import { Hero } from "@/components/Hero";
import { Say } from "@/components/Say";
import { Tools } from "@/components/Tools";

const FAQ: [string, string][] = [
  ["How do I open it?", "Hover the notch, or on a Mac press Control Option Space. Click away or press Escape to close it."],
  ["How do I talk to it?", "Hold Control Option V (Ctrl Alt V on Windows), say what you want and let go. Your system asks once for the microphone, and a Mac also asks before Isle may use other apps. On Linux, voice needs a key for a speech service. Choose a model in Settings, Voice."],
  ["Does it need a notch?", "No. Without one the island floats at the top of the screen as a small capsule, on a Mac as well as on Windows and Linux. It runs on Macs (Apple silicon and Intel), Windows 10 and 11, and Linux (AppImage)."],
  ["Which AI does it use?", "Yours. A Claude or ChatGPT plan you already pay for, your own key, or a model that runs on your computer. Many things need no AI at all: timers, reminders, opening apps, music and the volume."],
  ["Will it slow my computer down?", "It is built to stay out of the way: pages you cannot see are asleep, and pictures move only while you look at them. If it ever feels heavy, tell us and we will fix it."],
  ["What leaves my computer?", "Little, unless you talk to Isle and pick an AI model: then your words, and what is on screen when a task needs it, go to the model you chose. If you ask for an exchange rate or the weather, that is looked up online. If you turn on lyrics, the song title and artist go to lrclib.net and Isle asks first. When you are online it also checks GitHub for new versions. There is no account, and anonymous usage sharing stays off unless you turn it on. Isle reads the process list to spot agents, never their files."],
  ["Why does my system warn me?", "The installer files are not notarized by Apple or code-signed for Windows yet. The one-line command on the download page skips the warning. From a file: on a Mac, press Open Anyway in System Settings, Privacy & Security; on Windows, choose More info, then Run anyway."],
  ["Is it really free?", "Yes. It is open source, with no account and no locked features, and it updates itself."],
];

const STEPS: [string, string][] = [["download it", "one file for Mac, Windows or Linux. no account, no email."], ["let it in", "your computer asks once whether you trust it. say yes."], ["point at the notch", "or at the top of the screen. that is all there is to learn."]];

export default function Home() {
  return (
    <div className="low">
      <Nav />
      <main id="top">
        <Hero />
        <Say />
        <Bento />
        <Talk />
        <Day />
        <Tools />
        <section><div className="wrap"><div className="two"><h2>on your screen in a minute.</h2><p>you do this once. after that, it updates itself.</p></div><ol className="steps">{STEPS.map(([h, p], i) => <li key={h}><b>{i + 1}</b><h3>{h}</h3><p>{p}</p></li>)}</ol></div></section>
        <section id="faq"><div className="wrap ask-all"><div className="ask-head"><h2>questions.</h2><p>something else? <FeedbackLink>ask us</FeedbackLink></p></div><Faq items={FAQ} /></div></section>
        <GetIsle />
      </main>
      <Footer />
    </div>
  );
}
