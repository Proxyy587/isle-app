import { icons } from "./Icons";

const Bars = () => <i className="bars" aria-hidden="true"><b /><b /><b /><b /></i>;
/** What it is in one breath. The things in it are small islands, the way they look on the closed notch. */
export function Says() {
  return (
    <section className="says"><div className="wrap">
      <p>Isle keeps your <span className="cap"><img src="/assets/isle/cover.svg" alt="" width="22" height="22" />music<Bars /></span> your <span className="cap"><i className="ring" aria-hidden="true" />timers</span> your <span className="cap"><i className="bi">{icons.shelf}</i>files</span> and your <span className="cap"><i className="dot" aria-hidden="true" />agents</span> one glance away. <em>Then it folds up, and all that is left is the notch.</em></p>
    </div></section>
  );
}
