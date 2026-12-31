"use client";
import { useSite } from "./Site";

export function FeedbackLink({ className }: { className?: string }) {
  const { openFeedback } = useSite();
  return <button type="button" className={className} aria-haspopup="dialog" onClick={() => openFeedback()}>Feedback</button>;
}
