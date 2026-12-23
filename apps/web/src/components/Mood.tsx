"use client";
import { useEffect, useState } from "react";
import { icons } from "./Icons";
import { Bars } from "./Scene";

/** What the closed notch shows, the way the app's own closed island does: one thing at a time. */
export type Mood = "music" | "timer" | "agent" | "copied";

export function MoodView({ mood, left }: { mood: Mood; left: number }) {
  const mm = String(Math.floor(left / 60)).padStart(2, "0"), ss = String(left % 60).padStart(2, "0");
  if (mood === "music") return <><Cover /><Bars live /></>;
  if (mood === "timer") return <><span className="m-ring" /><b className="tnum">{mm}:{ss}</b></>;
  if (mood === "agent") return <><span className="m-dot" /><b>1 waiting</b></>;
  return <><span className="m-ok">{icons.check}</span><b>Copied</b></>;
}

/** The sample album cover from the app's demo song. */
const Cover = () => <svg className="cover" viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" fill="#b9452f" /><circle cx="27" cy="14" r="8" fill="#f0b04a" /><path d="M0 31 12 20l9 9 7-6 12 10v7H0Z" fill="#3a1c1c" /></svg>;

export function useCountdown(from = 1498) {
  const [left, setLeft] = useState(from);
  useEffect(() => { const iv = setInterval(() => { if (!document.hidden) setLeft((s) => (s <= 1 ? 1500 : s - 1)); }, 1000); return () => clearInterval(iv); }, []);
  return left;
}
