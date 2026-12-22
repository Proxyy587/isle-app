import type { Metadata } from "next";
import Link from "next/link";
import { GH } from "@/lib/config";
import { Footer, Nav } from "@/components/Chrome";
import { Faq, Ruled } from "@/components/Bits";
import { SplitButton } from "@/components/Site";
import { SetupStepper } from "@/components/SetupStepper";
import { icons, type IconName } from "@/components/Icons";

export const metadata: Metadata = { title: "Setup: Isle in five minutes", description: "How to install Isle on a Mac, Windows or Linux and set up themes, pages and agents.", alternates: { canonical: "/setup/" }, openGraph: { title: "Setup: Isle in five minutes", description: "How to install Isle on a Mac, Windows or Linux and set up themes, pages and agents.", url: "/setup/" } };

const LEARN: [IconName, string, string][] = [["clip", "Clipboard history", "Everything you copied, and what to pin."], ["timer", "Timers and alarms", "Start one and get back to work."], ["agent", "Agents in the island", "See who is working and who is waiting."], ["drop", "The shelf", "Park a file in the island and pick it up later."]];

export default function Setup() {
  return (
    <>
      <Nav current="Setup" />
      <main id="top"><div className="wrap">
        <header className="hero2" style={{ paddingBottom: 0 }}><h1 style={{ maxWidth: "12ch" }}>Isle in five minutes.</h1><p className="lead">Five steps from download to your first agent. Only the first three are required.</p></header>
        <SetupStepper />
        <section><div className="wrap" style={{ padding: 0 }}>
          <div className="sec-head rv"><h2>Good to know.</h2></div>
          <Ruled items={[["One shortcut", "On a Mac, Control Option Space shows or hides Isle. On Windows and Linux, point at the top centre."], ["Out of the Dock", "No Dock icon and no window. Quit it from the menu bar or tray."], ["Stays local", "No account, no analytics. Everything stays on your computer, except a lyrics lookup if you allow it."], ["No notch? Fine.", "It floats at the top as a small pill and opens the same way."]]} />
          <div className="faqp rv" style={{ marginTop: "var(--s6)" }}><h2>Learn each part.</h2>
            <div className="rlist">{LEARN.map(([k, b, d]) => <Link key={b} className="rl rv" href="/#pages"><span className="li">{icons[k]}</span><div><b>{b}</b><span>{d}</span></div><em>&rarr;</em></Link>)}</div></div>
          <div className="faqp rv" style={{ marginTop: "var(--s6)" }}><h2>If something is off.</h2>
            <div><Faq items={[["I can't see the island", "On a Mac, check the menu bar for Isle and press Control Option Space. On Windows and Linux, move the pointer to the top centre of the screen."], ["macOS says it can't verify the app", "Apple has not notarized Isle yet. Open System Settings, Privacy & Security, and press Open Anyway. If it says Isle is damaged, run xattr -cr /Applications/Isle.app in Terminal, then open it."], ["My agent does not show up", "The agent has to be running. Isle looks for known agents in the process list, so start one and give it a moment."], ["Windows or Linux will not start it", "Windows: choose More info, then Run anyway. Linux: run chmod +x on the AppImage and install libfuse2."]]} />
              <p className="small" style={{ marginTop: 20 }}>Still stuck? <a href={`${GH}/issues`} target="_blank" rel="noopener noreferrer">Open an issue on GitHub</a>.</p></div></div>
          <div className="close rv" style={{ marginTop: "var(--s6)" }}><h2>Ready when you are.</h2><p className="lead">Free for Mac, Windows and Linux. Open source.</p><SplitButton /></div>
        </div></section>
      </div></main>
      <Footer coffee />
    </>
  );
}
