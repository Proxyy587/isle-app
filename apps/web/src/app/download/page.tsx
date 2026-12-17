import type { Metadata } from "next";
import { GH } from "@/lib/config";
import { Footer, Nav } from "@/components/Chrome";
import { Ticket } from "@/components/Bits";
import { icons } from "@/components/Icons";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Download Isle for Mac", description: "Download Isle for macOS, with install steps and a checksum. Windows and Linux are not built yet." };

const STEPS = [
  <>Unzip <b>Isle-mac.zip</b> and drag <b>Isle</b> to Applications.</>,
  <>The first time, right-click Isle and choose <b>Open</b>. macOS asks once because the app is not notarized yet.</>,
  <>Isle has no Dock icon. Hover the notch or look in the menu bar.</>,
  <>Show or hide it with <kbd>Control</kbd> <kbd>Option</kbd> <kbd>Space</kbd>.</>,
];

export default function Download() {
  return (
    <>
      <Nav current="Download" />
      <main id="top"><div className="wrap">
        <header className="hero2"><h1 style={{ maxWidth: "11ch" }}>Get Isle.</h1><p className="lead">Free and open source. Version 0.1, 2.6 MB.</p></header>
        <div id="mac"><Ticket download kick="Departure · macOS" title={<>Apple silicon.<br />Version 0.1.</>} route={[["Size", "2.6 MB"], ["Type", "Zip"], ["Account", "None"]]} fare="$0" /></div>
        <div className="ports">
          <div className="port rv" id="windows"><span className="pi2">{icons.win}</span><div><h3>Windows</h3><p>Planned. The app is built with Tauri, so it is possible, but nothing is built yet.</p></div><span className="state">Not built yet</span></div>
          <div className="port rv" id="linux"><span className="pi2">{icons.lin}</span><div><h3>Linux</h3><p>Planned. Nothing is built yet.</p></div><span className="state">Not built yet</span></div>
          <div className="port rv"><span className="pi2">{icons.code}</span><div><h3>Source</h3><p>Read it, build it, or open an issue.</p></div><Button asChild variant="ghost" size="sm"><a href={GH}>GitHub</a></Button></div>
        </div>
        <div className="faqp rv" style={{ marginTop: "var(--s6)" }}><h2>Install it.</h2><div><ol className="isteps">{STEPS.map((s, i) => <li className="rv" key={i}><b>{i + 1}</b><div>{s}</div></li>)}</ol></div></div>
        <div className="faqp rv"><h2>Check it.</h2><div><p style={{ color: "var(--ink2)" }}>The SHA-256 checksum of Isle-mac.zip is:</p><code className="mono">b860a32cf11ddb59e85b0bcec29d00c6efa9dcf76ba4b5549429df3cf5c6b31a</code><code className="mono">shasum -a 256 Isle-mac.zip</code></div></div>
        <div className="faqp rv"><h2>What it touches.</h2><div><p style={{ color: "var(--ink2)", maxWidth: "34em" }}>Your clipboard while it is running, the process list to spot agents, and files you drop on it. No account and no analytics. Version 0.1 is the first release: clipboard, timers, agents, files from your phone and eight themes.</p></div></div>
      </div></main>
      <Footer />
    </>
  );
}
