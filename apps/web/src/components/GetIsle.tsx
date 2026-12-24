import { Version } from "./Downloads";
import { Harbour } from "./Harbour";
import { SplitButton } from "./Site";

/** The closing call: the harbour at night. Also ends the setup page. */
export function GetIsle() {
  return (
    <section id="get" className="get">
      <div className="get-sea"><Harbour rock={0.84} sun={0.14} boat={0.3} hour={21.5} words />
        <h2>Put an island on your screen.</h2>
        <p className="fine">Free for Mac, Windows and Linux. <Version />.</p>
        <SplitButton />
      </div>
    </section>
  );
}
