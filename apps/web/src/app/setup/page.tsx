import { about } from "@/lib/seo";
import Link from "next/link";
import { DOWNLOADS } from "@/lib/config";
import { Footer, Nav } from "@/components/Chrome";
import { Faq, Ruled } from "@/components/Bits";
import { GetIsle } from "@/components/GetIsle";
import { SetupStepper } from "@/components/SetupStepper";
import "./setup.css";
import { icons, type IconName } from "@/components/Icons";

export const metadata = about({ title: "How to set up Isle on Mac, Windows and Linux", text: "Install Isle, open it from the notch, and say your first command. Then pick a theme, your pages and your coding agents.", path: "/setup/", pic: "setup", alt: "The Isle island rising out of the sea in three steps, download it, open it, say hello, with the words: isle in five minutes" });

const LEARN: [IconName, string, string][] = [["clip", "Clipboard history", "Everything you copied, and what to pin."], ["timer", "Timers and alarms", "Start one and get back to work."], ["agent", "Agents in the island", "See who is working and who is waiting."], ["drop", "The shelf", "Park a file in the island and pick it up later."]];

export default function Setup() {
  return (
    <>
      <Nav current="Setup" />
      <main id="top"><div className="wrap">
        <header className="phead"><h1>Isle in five minutes.</h1><p>Five steps, and your first agent is on the island. Only the first three are required.</p></header>
        <SetupStepper />
        <section><div className="head"><h2>Good to know.</h2></div>
          <Ruled items={[["One shortcut", "On a Mac, Control Option Space shows or hides Isle. On Windows and Linux, point at the top centre."], ["Out of the Dock", "No Dock icon and no window. Quit it from the menu bar or tray."], ["Stays local", "No account. What leaves your computer, and when, is listed on the privacy page."], ["No notch? Fine.", "It floats at the top as a small capsule and opens the same way."]]} /></section>
        <section><div className="head"><h2>Learn each part.</h2></div>
          <div className="rlist">{LEARN.map(([k, b, d]) => <Link key={b} className="rl" href="/#features"><span className="bi">{icons[k]}</span><div><b>{b}</b><span>{d}</span></div><em className="bi">{icons.arrow}</em></Link>)}</div></section>
        <section><div className="head"><h2>If something is off.</h2><p>Still stuck? <a href={`${DOWNLOADS}/issues`} target="_blank" rel="noopener noreferrer">Open an issue on GitHub</a>.</p></div>
          <Faq items={[["I can't see the island", "On a Mac, check the menu bar for Isle and press Control Option Space. On Windows and Linux, move the pointer to the top centre of the screen."], ["macOS says it can't verify the app", "Apple has not notarized Isle yet. Open System Settings, Privacy & Security, and press Open Anyway. If it says Isle is damaged, run xattr -cr /Applications/Isle.app in Terminal, then open it."], ["My agent does not show up", "The agent has to be running. Isle looks for known agents in the process list, so start one and give it a moment."], ["Windows or Linux will not start it", "Windows: choose More info, then Run anyway. Linux: run chmod +x on the AppImage and install libfuse2."]]} /></section>
      </div><GetIsle /></main>
      <Footer coffee />
    </>
  );
}
