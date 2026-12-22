import type { Metadata } from "next";
import { Footer, Nav } from "@/components/Chrome";
import { Ticket } from "@/components/Bits";
import { Platforms, QuickInstall, Version } from "@/components/Downloads";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Download Isle", description: "Download Isle for macOS, Windows and Linux. Free, open source, and it updates itself.", alternates: { canonical: "/download/" }, openGraph: { title: "Download Isle", description: "Download Isle for macOS, Windows and Linux. Free, open source, and it updates itself.", url: "/download/" } };

const STEPS: ReactNode[] = [
  <><b>Mac, from the .dmg:</b> drag <b>Isle</b> to Applications and open it. When macOS blocks it, open <b>System Settings</b>, <b>Privacy &amp; Security</b>, and press <b>Open Anyway</b>. You only do this once.</>,
  <><b>Windows, from the .exe:</b> if SmartScreen warns you, choose <b>More info</b>, then <b>Run anyway</b>.</>,
  <><b>Linux, from the AppImage:</b> make it runnable (<code>chmod +x Isle*.AppImage</code>) and start it. If it does not open, install FUSE 2 (<code>libfuse2</code>).</>,
  <>Isle has no Dock or taskbar icon. On a Mac, hover the notch. On Windows and Linux, move the pointer to the top centre of the screen. Leave it and it tucks away.</>,
];

export default function Download() {
  return (
    <>
      <Nav />
      <main id="top"><div className="wrap">
        <header className="hero2"><h1 style={{ maxWidth: "11ch" }}>Get Isle.</h1><p className="lead">Free and open source. <Version />. It updates itself.</p></header>
        <QuickInstall />
        <div id="top-ticket" style={{ marginTop: "var(--s6)" }}><Ticket download kick="Departure · Mac, Windows, Linux" title={<>One notch.<br />Every desktop.</>} route={[["Account", "None"], ["Updates", "Automatic"], ["Price", "Free"]]} fare="$0" /></div>
        <p style={{ textAlign: "center", color: "var(--ink2)", marginTop: "var(--s5)" }}>Prefer an installer file? Your system may warn you about it the first time.</p>
        <Platforms />
        <div className="faqp rv" style={{ marginTop: "var(--s6)" }}><h2>Install it.</h2><div><ol className="isteps">{STEPS.map((s, i) => <li className="rv" key={i}><b>{i + 1}</b><div>{s}</div></li>)}</ol></div></div>
        <div className="faqp rv"><h2>Code signing policy.</h2><div><p style={{ color: "var(--ink2)", maxWidth: "34em" }}>How installers are built and signed, and how to uninstall Isle: <a href="/code-signing/" style={{ textDecoration: "underline" }}>read the code signing policy</a>.</p></div></div>
        <div className="faqp rv"><h2>Updates.</h2><div><p style={{ color: "var(--ink2)", maxWidth: "34em" }}>Isle checks for a new version in the background when you are online, downloads it, and tells you in the notch when it is ready. Press Restart, or it applies the next time you open Isle. Every update is signed, and Isle refuses one that is not. You can turn this off in Settings, About.</p></div></div>
        <div className="faqp rv"><h2>What it touches.</h2><div><p style={{ color: "var(--ink2)", maxWidth: "34em" }}>Your clipboard while it is running, the process list to spot agents, and files you drop on it. The update check asks GitHub for the newest version number and nothing else. No account. Anonymous usage sharing stays off unless you turn it on.</p></div></div>
      </div></main>
      <Footer coffee />
    </>
  );
}
