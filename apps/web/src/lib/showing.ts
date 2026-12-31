"use client";
import { useSyncExternalStore } from "react";
import type { Said } from "@/components/Island";
import type { Moment } from "@/components/Moments";

/** What the notch of this very page is showing. The part of the page being read asks for it, and lets go when it is scrolled past. */
export type Want = { what: Moment } | { said: Said; t: number } | null;
let now: Want = null, whose = ""; const all = new Set<() => void>();
export function ask(who: string, want: Want) { if (!want && whose !== who) return; whose = want ? who : ""; now = want; all.forEach((f) => f()); }
export const useWant = () => useSyncExternalStore((f) => { all.add(f); return () => { all.delete(f); }; }, () => now, () => null);
