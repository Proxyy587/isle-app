import { InstallLine, Version } from "./Downloads";
import { Scene } from "./Scene";
import { SplitButton } from "./Site";

/** The closing call: a closed island at night. Also ends the setup page. */
export function GetIsle() {
  return (
    <section id="get" className="get">
      <Scene scene="night" className="get-sea">
        <span className="nub" aria-hidden="true" />
        <h2>Put an island on your screen.</h2>
        <p className="fine">Free for Mac, Windows and Linux. <Version />.</p>
        <SplitButton />
        <InstallLine />
      </Scene>
    </section>
  );
}
