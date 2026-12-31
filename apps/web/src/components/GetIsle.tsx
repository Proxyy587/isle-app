import { Land } from "./Land";
import { SplitButton } from "./Site";
import { Skipper } from "./Skipper";

/** The end of the page is the shore: words over the open water, and Skipper on the hill. Also ends the setup page. */
export function GetIsle() {
  return <section id="get" className="get"><div className="shore"><Land light="night" /><span className="onhill" aria-hidden="true"><Skipper /></span><div className="shore-say"><h2>Come ashore.</h2><p>Isle is free. Put it on your computer, point at the top of the screen, and stay a while.</p><SplitButton /></div></div></section>;
}
