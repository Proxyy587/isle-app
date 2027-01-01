import Link from "next/link";
import { Land } from "./Land";
import { SplitButton } from "./Site";
import { Skipper } from "./Skipper";

/** The end of the page: the island from one side to the other, with Skipper on its hill. Also ends the setup page. */
export function GetIsle() {
  return <section id="get" className="get"><div className="shore"><Land light="open-sky" /><div className="shore-say"><h2>get your island.</h2><p>free, and it takes a minute. then look up.</p><SplitButton><Link className="btn ghost" href="/setup">how to set it up</Link></SplitButton></div><span className="onhill" aria-hidden="true"><Skipper /></span></div></section>;
}
