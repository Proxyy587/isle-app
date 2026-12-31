"use client";
import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * shadcn-style Accordion with the same API shape as the Radix one (Accordion / AccordionItem / AccordionTrigger / AccordionContent).
 * Radix unmounts closed content, which would kill the grid-rows closing animation, so this keeps it mounted.
 */
const Ctx = React.createContext<{ open: boolean; toggle: () => void; id: string }>({ open: false, toggle: () => {}, id: "" });

export function Accordion({ children, className }: { children: React.ReactNode; className?: string }) { return <div className={className}>{children}</div>; }

export function AccordionItem({ children, className, first = false }: { children: React.ReactNode; className?: string; /** open from the start */ first?: boolean }) {
  const [open, setOpen] = React.useState(first);
  const id = React.useId();
  return (
    <Ctx.Provider value={{ open, toggle: () => setOpen((o) => !o), id }}>
      <div className={cn("qa", open && "open", className)} data-state={open ? "open" : "closed"}>{children}</div>
    </Ctx.Provider>
  );
}

export function AccordionTrigger({ children, className }: { children: React.ReactNode; className?: string }) {
  const { open, toggle, id } = React.useContext(Ctx);
  return <button type="button" className={cn("q", className)} id={`${id}-q`} aria-expanded={open} aria-controls={`${id}-a`} onClick={toggle}>{children}</button>;
}

export function AccordionContent({ children, className }: { children: React.ReactNode; className?: string }) {
  const { id } = React.useContext(Ctx);
  return <div className={cn("ans", className)} id={`${id}-a`} role="region" aria-labelledby={`${id}-q`}><div><p>{children}</p></div></div>;
}
