import type { Metadata } from "next";
import { GH, UPDATED } from "@/lib/config";
import { Footer, Nav } from "@/components/Chrome";

export const metadata: Metadata = { title: "Privacy", description: "What Isle keeps on your computer, what it sends, and what this website does. In short: no account and no analytics.", alternates: { canonical: "/privacy/" }, openGraph: { title: "Privacy", description: "What Isle keeps on your computer, what it sends, and what this website does. In short: no account and no analytics.", url: "/privacy/" } };

export default function Privacy() {
  return (
    <>
      <Nav />
      <main id="top"><div className="wrap">
        <header className="hero2" style={{ paddingBottom: 0 }}><h1 style={{ maxWidth: "14ch" }}>Privacy.</h1><p className="lead">No account, no analytics, and almost nothing leaves your computer. Here is exactly what does.</p><p className="small">Last updated {UPDATED}</p></header>
        <article className="legal-doc">
          <section className="ld"><h2>The short version</h2><p>Isle has no account, no sign-in and no ads, and no analytics unless you turn on one optional switch (off by default, described below). What you copy, the files on your shelf, your notes and your settings stay on your computer. Nothing is sent to us unless you turn that switch on.</p></section>
          <section className="ld"><h2>What the app keeps on your computer</h2><ul><li>Your settings, page order, notes, tasks, timers and alarms.</li><li>Clipboard history and the shelf. Copies from password managers are never saved, and you can clear the history at any time.</li><li>A list of running processes, read only to recognise AI coding agents. Isle never reads an agent&rsquo;s files, conversations or credentials.</li><li>Microphone use is only checked (is another app recording?), never recorded.</li></ul><p>All of this is stored in the app&rsquo;s own data folder. Delete the app and that folder and it is gone.</p></section>
          <section className="ld"><h2>What leaves your computer</h2><ul><li><b>Update checks.</b> Isle asks GitHub whether a newer release exists and downloads it from there when it does. GitHub sees your IP address the way any website does, and its own policy applies.</li><li><b>Lyrics, only if you turn them on.</b> The song title and artist are sent to lrclib.net to look up lyrics. Isle asks first and it is off by default.</li><li><b>Album art and now-playing details</b> come from the music app on your own computer and are not uploaded.</li><li><b>Anonymous usage, only if you turn it on.</b> In Settings &gt; About, &ldquo;Share anonymous usage&rdquo; is off by default. When you switch it on, Isle sends one small message at launch and then at most once a day: a random id made on your computer (not tied to you, your hardware or any account), the Isle version, your operating system and your chip type (for example macOS and aarch64). Nothing about what you copy, open or do is included. The server sees your IP address in the ordinary way for any request but does not store it. Turn the switch off and nothing is sent.</li></ul><p>Nothing else is sent. There is no crash reporter and no tracking of what you do.</p></section>
          <section className="ld"><h2>This website</h2><ul><li>It does not use cookies. It counts page views, download clicks and installs made with the install command with its own small counter: the page, the site you came from, your country, your browser and system, and a daily anonymous id. Your IP address is never stored, the id changes every day, and nothing is shared with anyone. If your browser sends Do Not Track, nothing is counted.</li><li>It loads fonts from Google Fonts, so Google receives your IP address when a page loads.</li><li>The download buttons ask the GitHub API for the latest release in your browser, and a click on Download is counted by our counter before it sends you to GitHub. GitHub sees the download.</li><li>The demos you see are the real app running with sample data. They store a few settings in your browser&rsquo;s local storage and send nothing anywhere.</li><li>Links to GitHub and Buy Me a Coffee leave this site. Those services have their own policies.</li></ul></section>
          <section className="ld"><h2>Buying a coffee</h2><p>Isle is free. Tips go through Buy Me a Coffee, which handles payment and your details. We never see your card and a tip never unlocks anything.</p></section>
          <section className="ld"><h2>Your choices</h2><p>You can switch off update checks in Settings, turn lyrics off, leave anonymous usage off (or switch it off again), clear clipboard history, and quit or uninstall at any time. Because we hold none of your data, there is nothing for us to export or delete on your behalf.</p></section>
          <section className="ld"><h2>Children</h2><p>Isle is a general utility and is not aimed at children. We do not knowingly collect anything from anyone.</p></section>
          <section className="ld"><h2>Changes and contact</h2><p>If this changes, the new version is posted here with a new date, and changes to what the app sends are listed in the release notes. Questions: <a href={`${GH}/issues`} target="_blank" rel="noopener noreferrer">open an issue on GitHub</a>.</p></section>
        </article>
      </div></main>
      <Footer />
    </>
  );
}
