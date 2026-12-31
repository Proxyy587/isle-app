import { CREW, Islander, type Name } from "./Islander";
import { Land } from "./Land";
import { SplitButton } from "./Site";

/** The closing call: everyone on the beach, and the button. The page ends in their sand. */
export function GetIsle() {
  return <section id="get" className="get onland"><Land light="late" shore /><div className="hero-say"><h2>Get your island.</h2><p>Free and open source. It takes a minute, and there is no account to make.</p><SplitButton /></div>
    <div className="crew still">{(Object.keys(CREW) as Name[]).map((w) => <Islander key={w} who={w} />)}</div></section>;
}
