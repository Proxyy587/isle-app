import type { Metadata } from "next";
import Link from "next/link";
import { GH } from "@/lib/config";
import { Footer, Nav } from "@/components/Chrome";
import { Faq, Ruled } from "@/components/Bits";
import { GetIsle } from "@/components/GetIsle";
import { SetupStepper } from "@/components/SetupStepper";
import "./setup.css";
import { icons, type IconName } from "@/components/Icons";

export const metadata: Metadata = { title: "Setup: Isle in five minutes", description: "How to install Isle on a Mac, Windows or Linux and set up themes, pages and agents.", alternates: { canonical: "/setup/" }, openGraph: { title: "Setup: Isle in five minutes", description: "How to install Isle on a Mac, Windows or Linux and set up themes, pages and agents.", url: "/setup/" } };

const LEARN: [IconName, string, string][] = [["clip", "Clipboard history", "Everything you copied, and what to pin."], ["timer", "Timers and alarms", "Start one and get back to work."], ["agent", "Agents in the island", "See who is working and who is waiting."], ["drop", "The shelf", "Park a file in the island and pick it up later."]];

export default function Setup() {
  return (
    <>
      <Nav current="Setup" />
      <main id="top"><div className="wrap">
        <header className="phead"><h1>Isle in five minutes.</h1><p>Five steps from download to your first agent. Only the first three are required.</p></header>
        <SetupStepper />
        <section><div className="head"><h2>Good to know.</h2></div>
          <Ruled items={[["One shortcut", "On a Mac, Control Option Space shows or hides Isle. On Windows and Linux, point at the top centre."], ["Out of the Dock", "No Dock icon and no window. Quit it from the menu bar or tray."], ["Stays local", "No account. Everything stays on your computer unless you turn on lyrics or anonymous usage."], ["No notch? Fine.", "It floats at the top as a small pill and opens the same way."]]} /></section>
        <section className="split-2"><h2>Learn each part.</h2>
          <div className="rlist">{LEARN.map(([k, b, d]) => <Link key={b} className="rl" href="/#pages"><span className="bi">{icons[k]}</span><div><b>{b}</b><span>{d}</span></div><em className="bi">{icons.arrow}</em></Link>)}</div></section>
        <section className="split-2"><div><h2>If something is off.</h2><p className="fine">Still stuck? <a href={`${GH}/issues`} target="_blank" rel="noopener noreferrer">Open an issue on GitHub</a>.</p></div>
          <Faq items={[["I can't see the island", "On a Mac, check the menu bar for Isle and press Control Option Space. On Windows and Linux, move the pointer to the top centre of the screen."], ["macOS says it can't verify the app", "Apple has not notarized Isle yet. Open System Settings, Privacy & Security, and press Open Anyway. If it says Isle is damaged, run xattr -cr /Applications/Isle.app in Terminal, then open it."], ["My agent does not show up", "The agent has to be running. Isle looks for known agents in the process list, so start one and give it a moment."], ["Windows or Linux will not start it", "Windows: choose More info, then Run anyway. Linux: run chmod +x on the AppImage and install libfuse2."]]} /></section>
      </div><GetIsle /></main>
      <Footer coffee />
    </>
  );
}
