import { InstallLine, Version } from "./Downloads";
import { SplitButton } from "./Site";
import { Sky } from "./Sky";

/** The closing call: the next sunrise, with a closed island waiting. Also ends the setup page. */
export function GetIsle() {
  return (
    <section id="get" className="get">
      <Sky t={404} className="get-sky">
        <span className="nub" aria-hidden="true" />
        <div className="wrap open"><h2>Put an island on your screen.</h2>
          <div className="open-go"><p>Free for Mac, Windows and Linux. <Version />.</p><SplitButton /><InstallLine /></div></div>
      </Sky>
    </section>
  );
}
