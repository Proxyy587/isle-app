import { Harbour } from "./Harbour";
import { LiveApp } from "./LiveApp";
import { SplitButton } from "./Site";

/** The page begins as a screen: a menu bar, the island in the middle of it, the harbour behind, and what it is in the sky. */
export function Hero() {
  return (
    <section className="hero"><Harbour rock={0.86} sun={0.12} boat={0.24} words />
      <LiveApp />
      <div className="hero-say">
        <h1>The notch, finally doing something.</h1>
        <p>Your music, files, timers and coding agents at the top of your screen. And an assistant that starts while you are still talking.</p>
        <SplitButton />
        <p className="fine">Free and open source. Mac, Windows and Linux.</p>
      </div>
    </section>
  );
}
