import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "./ui/accordion";

export function Faq({ items }: { items: [string, string][] }) {
  return <Accordion className="faq">{items.map(([q, a], k) => <AccordionItem key={q} first={!k}><AccordionTrigger>{q}</AccordionTrigger><AccordionContent>{a}</AccordionContent></AccordionItem>)}</Accordion>;
}

export const Ruled = ({ items }: { items: [string, string][] }) => (
  <div className="ruled">{items.map(([t, d]) => <div key={t}><h3>{t}</h3><p>{d}</p></div>)}</div>
);
