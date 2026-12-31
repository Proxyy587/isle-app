import { Land } from "./Land";
import { SplitButton } from "./Site";
import { Skipper } from "./Skipper";

/** The closing call: the island itself, and the button. Also ends the setup page. */
export function GetIsle() {
  return <section id="get" className="get"><div className="get-sea"><Land /><Skipper px={5} /><h2>get your island.</h2><p>free, and it takes a minute. then point at your notch.</p><SplitButton /></div></section>;
}
