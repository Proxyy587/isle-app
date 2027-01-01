"use client";
import { useSite } from "./Site";

export function FeedbackLink({ className, children = "Feedback" }: { className?: string; children?: string }) {
  const { openFeedback } = useSite();
  return <button type="button" className={className} aria-haspopup="dialog" onClick={() => openFeedback()}>{children}</button>;
}
