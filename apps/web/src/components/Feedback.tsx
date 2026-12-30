"use client";
import { KINDS } from "@/lib/feedback";
import { icons } from "./Icons";
import { useSite } from "./Site";

const ICON = { idea: icons.generate, problem: icons.bell, other: icons.message };

export function FeedbackLink({ className }: { className?: string }) {
  const { openFeedback } = useSite();
  return <button type="button" className={className} aria-haspopup="dialog" onClick={() => openFeedback()}>Feedback</button>;
}

/** Above the footer on every page. */
export function FeedbackBand() {
  const { openFeedback } = useSite();
  return (
    <div className="fbb"><div><h2>Tell us what you think.</h2><p>With pictures if they help. We read everything.</p></div>
      <ul>{KINDS.map((k) => <li key={k.id}><button type="button" aria-haspopup="dialog" onClick={() => openFeedback(k.id)}><span className="bi">{ICON[k.id]}</span><b>{k.title}</b><small>{k.about}</small></button></li>)}</ul></div>
  );
}
