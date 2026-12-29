import { LiveApp } from "./LiveApp";
import { Harbour } from "./Harbour";
import { SplitButton } from "./Site";

/** What it is, the download, then the app hanging over its harbour. */
export function Hero() {
  return (
    <section className="hero"><div className="wrap">
      <h1>The notch, finally doing something.</h1>
      <p className="hero-line">Music, files, timers and your day at the top of your screen. And an assistant that does what you ask, in your own apps.</p>
      <SplitButton />
      <p className="fine">Free and open source. No account. Mac, Windows and Linux.</p>
      <div className="screen"><Harbour rock={0.155} sun={0.88} boat={0.8} /><LiveApp /></div>
      <p className="under">This is the real app with sample data. Try it.</p>
    </div></section>
  );
}
