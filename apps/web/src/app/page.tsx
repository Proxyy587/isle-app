import { Bento, Board, Screens } from "@/components/Bento";
import { Footer, Nav } from "@/components/Chrome";
import { Faq } from "@/components/Bits";
import { Day } from "@/components/Day";
import { Flags, Start } from "@/components/Start";
import { FeedbackLink } from "@/components/Feedback";
import { GetIsle } from "@/components/GetIsle";
import { Hero } from "@/components/Hero";
import { Say } from "@/components/Say";
import { Skipper } from "@/components/Skipper";
import { Talk } from "@/components/Talk";
import { Tools } from "@/components/Tools";

const FAQ: [string, string][] = [
  ["How do I open it?", "Hover the notch, or on a Mac press Control Option Space. Click away or press Escape to close it."],
  ["How do I talk to it?", "Hold Control Option V (Ctrl Alt V on Windows), say what you want and let go. Your system asks once for the microphone, and a Mac also asks before Isle may use other apps. On Linux, voice needs a key for a speech service. Choose a model in Settings, Voice."],
  ["Does it need a notch?", "No. Without one the island floats at the top of the screen as a small capsule, on a Mac as well as on Windows and Linux. It runs on Macs (Apple silicon and Intel), Windows 10 and 11, and Linux (AppImage)."],
  ["Whose AI is it?", "Yours. Sign in with your Claude or ChatGPT plan, paste a key, or pick a model on your own machine. Many things need no AI at all: timers, reminders, opening apps, music and the volume."],
  ["Is it heavy on the computer?", "It is built to stay out of the way: pages you cannot see are asleep, and pictures move only while you look at them. If it ever feels heavy, tell us and we will fix it."],
  ["What leaves my computer?", "Little, unless you talk to Isle and pick an AI model: then your words, and what is on screen when a task needs it, go to the model you chose. If you ask for an exchange rate or the weather, that is looked up online, and so are exchange rates if you keep subscriptions in several currencies. If you turn on lyrics, the song title and artist go to lrclib.net and Isle asks first. When you are online it also checks GitHub for new versions. There is no account, and anonymous usage sharing stays off unless you turn it on. Isle reads the process list to spot agents, never their files."],
  ["Why does my system warn me?", "The installer files are not notarized by Apple or code-signed for Windows yet. The one-line command on the download page skips the warning. From a file: on a Mac, press Open Anyway in System Settings, Privacy & Security; on Windows, choose More info, then Run anyway."],
  ["Is it really free?", "Yes. There is no account, nothing is locked, and it updates itself."],
];

const QA = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })) };

export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(QA) }} />
      <Nav />
      <main id="top">
        <Hero />
        <Say />
        <Board />
        <Bento />
        <Flags />
        <Talk />
        <Screens />
        <Day />
        <Tools />
        <Start />
        <section id="faq"><div className="wrap asks"><div className="asks-l"><h2>fair questions.</h2><p>yours is not here? <FeedbackLink>write to us</FeedbackLink></p><Skipper px={7} /></div><Faq items={FAQ} /></div></section>
        <GetIsle />
      </main>
      <Footer />
    </>
  );
}
