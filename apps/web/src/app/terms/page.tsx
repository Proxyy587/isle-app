import { about } from "@/lib/seo";
import { DOWNLOADS, GH, UPDATED } from "@/lib/config";
import { Footer, Nav } from "@/components/Chrome";

export const metadata = about({ title: "Terms | Isle", text: "The terms for using Isle and this website: free to use, not to copy, and provided as is.", path: "/terms/" });

export default function Terms() {
  return (
    <>
      <Nav />
      <main id="top"><div className="wrap">
        <header className="phead"><h1>Terms.</h1><p>Isle is free to use. These are the plain terms for using it and this website.</p><p className="fine">Last updated {UPDATED}</p></header>
        <article className="legal-doc">
          <section className="ld"><h2>Using Isle</h2><p>Isle is free, at home and at work. Its source is public to read, but it is not open source: the <a href={`${GH}/blob/main/LICENSE.md`} target="_blank" rel="noopener noreferrer">license</a> lets you use Isle, read the code and change it for yourself. These terms do not take away any right the license gives you.</p></section>
          <section className="ld"><h2>Copying Isle</h2><p>You may not share, publish, host or sell Isle or a changed version of it, for money or for free. You may not put its code, screens, artwork, icons, animations, sounds or texts, or those of this website, in another product, whether you copy them by hand or with an AI tool. Screenshots and videos in a review, a lesson or a post are welcome. For anything else, ask first. We may ask the service that hosts a copy to take it down.</p></section>
          <section className="ld"><h2>No warranty</h2><p>Isle is provided &ldquo;as is&rdquo;, without warranty of any kind. It is early software. It runs on your computer, reads the clipboard, the process list and files you drop on it, and it can fail. Keep backups of anything you cannot lose, and do not rely on it for critical work.</p></section>
          <section className="ld"><h2>Limit of liability</h2><p>To the fullest extent the law allows, the authors and contributors are not liable for any damage, data loss or other claim that comes from using Isle or this website. Some places do not allow this limit, and then it applies only as far as the law permits.</p></section>
          <section className="ld"><h2>Updates</h2><p>Isle checks for updates and installs them for you unless you switch that off in Settings. Updates are signed and downloaded from GitHub Releases. The app is not yet code-signed or notarized for each system, so macOS and Windows may warn you the first time you open it.</p></section>
          <section className="ld"><h2>Third-party services</h2><p>Isle and this site use GitHub, lrclib.net (only if you enable lyrics), open-meteo.com (only if you choose a town for the weather) and Buy Me a Coffee. Their own terms apply when you use them. Isle is not affiliated with or endorsed by Apple, Microsoft, Spotify, Anthropic, OpenAI or any other company whose name or product appears here. Product names belong to their owners.</p></section>
          <section className="ld"><h2>Tips</h2><p>Tips through Buy Me a Coffee are voluntary gifts. They do not buy support, features or a license, and they are not refundable by us because we do not handle the payment.</p></section>
          <section className="ld"><h2>Acceptable use</h2><p>Do not use Isle or this website to break the law, to attack other people&rsquo;s systems, or to harm the project. Do not suggest that we made or approve of something we did not.</p></section>
          <section className="ld"><h2>Contributing</h2><p>If you send code, text or art to the project, you keep your copyright and allow us to use, change, publish and license it as part of Isle, as the license says.</p></section>
          <section className="ld"><h2>Changes and contact</h2><p>These terms may change. The version on this page, with its date, is the current one, and continuing to use Isle after a change means you accept it. Questions: <a href={`${DOWNLOADS}/issues`} target="_blank" rel="noopener noreferrer">open an issue on GitHub</a>.</p></section>
        </article>
      </div></main>
      <Footer />
    </>
  );
}
