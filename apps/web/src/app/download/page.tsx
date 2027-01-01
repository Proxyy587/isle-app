import { about } from "@/lib/seo";
import { Footer, Nav } from "@/components/Chrome";
import { GetIt, Platforms } from "@/components/Downloads";
import type { ReactNode } from "react";

export const metadata = about({ title: "Download Isle for Mac, Windows and Linux", text: "Get Isle for your Mac, Windows or Linux computer. It is free, needs no account and keeps itself up to date.", path: "/download/", pic: "download", alt: "The Isle island smiling in front of a setting sun, with the words: get your island. Free, for Mac, Windows and Linux" });

const MORE: [string, ReactNode][] = [
  ["Updates", <>Isle checks for a new version in the background when you are online, downloads it, and tells you in the notch when it is ready. Press Restart, or it applies the next time you open Isle. Every update is signed, and Isle refuses one that is not. You can turn this off in Settings, About.</>],
  ["What it touches", <>Your clipboard while it is running, the process list to spot agents, and files you drop on it. The update check asks GitHub for the newest version number and nothing else. No account. Anonymous usage sharing stays off unless you turn it on.</>],
  ["Code signing", <>How installers are built and signed, and how to uninstall Isle: <a href="/code-signing/">read the code signing policy</a>.</>],
];

export default function Download() {
  return (
    <>
      <Nav />
      <main id="top"><div className="wrap">
        <header className="phead dl"><h1>Get Isle.</h1><p>Free, and it updates itself.</p><GetIt /></header>
        <section><div className="head"><h2>Every file.</h2></div><Platforms /></section>
        <section><div className="head"><h2>Good to know.</h2></div><div className="know">{MORE.map(([h, p]) => <div key={h}><h3>{h}</h3><p>{p}</p></div>)}</div></section>
      </div></main>
      <Footer coffee />
    </>
  );
}
