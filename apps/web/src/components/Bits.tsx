import type { ReactNode } from "react";
import { FLAGS } from "@/lib/config";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "./ui/accordion";
import { SplitButton } from "./Site";

/** Drifting clouds for scene backgrounds. */
const SPECS = [["210px", "8%", "95s", "0s", ".95"], ["150px", "30%", "120s", "-40s", ".7"], ["260px", "16%", "150s", "-90s", ".85"], ["120px", "44%", "110s", "-20s", ".6"]];
export function Clouds({ n = 3 }: { n?: number }) {
  return <>{SPECS.slice(0, n).map(([w, y, d, dl, o], i) => (
    <img key={i} className="cloud" src="/assets/cloud.svg" alt="" style={{ ["--w" as string]: w, ["--y" as string]: y, ["--d" as string]: d, ["--dl" as string]: dl, ["--o" as string]: o, ["--x" as string]: `${15 + i * 22}%` }} />
  ))}</>;
}

/** The pennant ribbon: two ropes of flags that march in opposite directions. */
function Rope({ rev, offset }: { rev?: boolean; offset: number }) {
  const items = [...FLAGS.slice(offset), ...FLAGS.slice(0, offset)];
  const one = items.map(([n, c], i) => <span key={n} className="fl2" style={{ ["--fb" as string]: c, ["--dl" as string]: `${-(i * 0.7).toFixed(1)}s` }}>{n}</span>);
  return <div className={`rope${rev ? " rev" : ""}`} style={{ ["--sp" as string]: rev ? "70s" : "60s" }} aria-hidden="true">{one}{one}</div>;
}
export const Flags = () => <div className="flags"><Rope offset={0} /><Rope rev offset={5} /></div>;

export function Faq({ items }: { items: [string, string][] }) {
  return <Accordion>{items.map(([q, a]) => <AccordionItem key={q}><AccordionTrigger>{q}</AccordionTrigger><AccordionContent>{a}</AccordionContent></AccordionItem>)}</Accordion>;
}

/** The boarding-pass ticket used for pricing and downloads. */
export function Ticket({ kick, title, route, fare }: { kick: string; title: ReactNode; route: [string, string][]; fare: string }) {
  return (
    <div className="ticket rv"><div className="tm"><span className="kick">{kick}</span><h3>{title}</h3>
      <div className="route">{route.map(([k, v]) => <div key={k}><span>{k}</span>{v}</div>)}</div><SplitButton /></div>
      <div className="stub"><div><span className="kick">Fare</span><div className="fare">{fare}</div></div>
        <div className="bars" aria-hidden="true">{Array.from({ length: 16 }, (_, i) => <i key={i} />)}</div></div></div>
  );
}

export const Ruled = ({ items }: { items: [string, string][] }) => (
  <div className="small4">{items.map(([t, d]) => <div className="rv" key={t}><h4>{t}</h4><p>{d}</p></div>)}</div>
);
