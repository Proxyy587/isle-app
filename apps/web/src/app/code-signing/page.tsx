import type { Metadata } from "next";
import { GH, SITE } from "@/lib/config";
import { Footer, Nav } from "@/components/Chrome";

export const metadata: Metadata = { title: "Code signing policy", description: "How Isle's installers are built and signed, who can change and release the code, and how to uninstall.", alternates: { canonical: "/code-signing/" }, openGraph: { title: "Code signing policy", url: `${SITE}/code-signing/` } };

const Ext = ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;

export default function CodeSigning() {
  return (
    <>
      <Nav />
      <main id="top"><div className="wrap">
        <header className="hero2" style={{ paddingBottom: 0 }}><h1 style={{ maxWidth: "14ch" }}>Code signing policy.</h1><p className="lead">How Isle is built and signed, and who is allowed to release it.</p></header>
        <article className="legal-doc">
          <section className="ld"><h2>Where things stand</h2><ul><li><b>Windows:</b> not signed yet. We are applying to SignPath Foundation, which signs open source projects for free. Once approved, this page will read: “Free code signing provided by <Ext href="https://about.signpath.io">SignPath.io</Ext>, certificate by <Ext href="https://signpath.org">SignPath Foundation</Ext>”.</li><li><b>macOS:</b> self-signed, not notarized by Apple.</li><li><b>Linux:</b> not code-signed.</li><li><b>Updates</b> on every system carry Isle&rsquo;s own signature, and the app refuses one that does not.</li></ul></section>
          <section className="ld"><h2>How releases are built</h2><p>Every installer is built by <Ext href={`${GH}/actions/workflows/release.yml`}>GitHub Actions</Ext> from the <Ext href={GH}>public source</Ext>, including the build scripts. Nothing built on a personal computer is released. A release is published only when the builds for all systems succeed.</p></section>
          <section className="ld"><h2>Team and roles</h2><ul><li><b>Committers and reviewers:</b> <Ext href="https://github.com/Proxyy587">Proxyy587</Ext>. Changes from anyone else are reviewed by a team member before they are merged.</li><li><b>Approvers:</b> <Ext href="https://github.com/Proxyy587">Proxyy587</Ext> approves each signing request by hand.</li></ul></section>
          <section className="ld"><h2>Privacy</h2><p>What Isle sends, and how to switch it off, is in the <a href="/privacy/">privacy policy</a>.</p></section>
          <section className="ld"><h2>Uninstall</h2><ul><li><b>macOS:</b> quit Isle from the menu bar and drag it from Applications to the Trash. To remove its data too, delete <code>~/Library/Application Support/app.isle.notch</code>.</li><li><b>Windows:</b> Settings, Apps, Installed apps, Isle, Uninstall.</li><li><b>Linux:</b> <code>rm ~/.local/bin/Isle.AppImage ~/.local/share/applications/isle.desktop</code></li><li>If you pasted Isle&rsquo;s hooks into your coding agent&rsquo;s settings, remove them there.</li></ul></section>
          <section className="ld"><h2>Report a problem</h2><p>If a file claiming to be Isle looks wrong, <Ext href={`${GH}/issues`}>open an issue</Ext>.</p></section>
        </article>
      </div></main>
      <Footer />
    </>
  );
}
