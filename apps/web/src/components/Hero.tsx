import { Harbour } from "./Harbour";
import { LiveApp } from "./LiveApp";
import { SplitButton } from "./Site";

/** What it is, in the middle of a plain page, and under it one wide picture: a screen with the real app at its top. */
export function Hero() {
  return (
    <section className="hero"><div className="wrap">
      <h1>The notch, finally doing something.</h1>
      <p className="hero-line">Music, files, timers and coding agents, one glance away. And an assistant that starts while you are still talking.</p>
      <SplitButton />
      <p className="fine">Free for Mac, Windows and Linux</p>
      <div className="screen"><Harbour rock={0.86} sun={0.12} boat={0.27} words /><LiveApp /></div>
    </div></section>
  );
}
