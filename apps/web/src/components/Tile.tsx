import type { ReactNode } from "react";
import { icons, type IconName } from "./Icons";

const Own: Record<string, ReactNode> = {
  cal: <svg viewBox="0 0 40 40"><rect x=".5" y=".5" width="39" height="39" rx="10" fill="#fff" stroke="#dedee3" /><path d="M0 10A10 10 0 0 1 10 0h20a10 10 0 0 1 10 10v3H0z" fill="#ff453a" /><path d="M9 20h4v4H9zM18 20h4v4h-4zM27 20h4v4h-4zM9 28h4v4H9z" fill="#c9c9cf" /><rect x="17" y="27" width="6" height="6" rx="3" fill="#ff453a" /></svg>,
  clock: <svg viewBox="0 0 40 40"><rect width="40" height="40" rx="10" fill="#1c1c1f" /><circle cx="20" cy="20" r="14.5" fill="#fff" /><path d="M20 8v2.6M20 29.4V32M8 20h2.600M29.4 20H32" stroke="#9a9aa2" strokeWidth="1.8" strokeLinecap="round" /><path d="M20 20v-7M20 20l5.500 3.200" stroke="#1c1c1f" strokeWidth="2.400" strokeLinecap="round" /><path d="M20 24.500V12" stroke="#ff8a1f" strokeWidth="1.200" strokeLinecap="round" /><circle cx="20" cy="20" r="1.800" fill="#ff8a1f" /></svg>,
  folder: <svg viewBox="0 0 40 40"><path d="M3 11a4 4 0 0 1 4-4h8.500a4 4 0 0 1 2.700 1L21 10.500h12a4 4 0 0 1 4 4V30a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z" fill="#3aa3ea" /><path d="M3 17a3 3 0 0 1 3-3h28a3 3 0 0 1 3 3v13a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z" fill="#73c8fb" /></svg>,
};
const Look: Record<string, [IconName, string]> = {
  music: ["music", "#ff6a85,#f5294e"], agent: ["agent", "#ffa14d,#f26a1b"], voice: ["mic", "#7d8bff,#5a45f0"], bell: ["bell", "#ff7466,#f0362b"], clip: ["clip", "#ffc64a,#f59a0b"], shot: ["generate", "#b07bff,#7a3df0"],
  share: ["transform", "#3fd0c9,#119a9f"], rule: ["ready", "#5fd47c,#23a64a"], gauge: ["tuner", "#4a4a52,#1c1c20"], paint: ["colour", "#ff8fc0,#e0418c"], clean: ["thismac", "#5fc0ff,#1f84ec"], lock: ["lock", "#a3a3ad,#6f6f7a"], paste: ["copy", "#5f9dff,#2464e8"], day: ["awake", "#ffb95e,#f2812a"], doc: ["prompter", "#6db1ff,#2f79ea"], code: ["code", "#4a4a52,#1c1c20"], web: ["search", "#54c6ff,#1590e0"],
};
/** A small coloured picture of a thing, the way a Mac draws its apps. */
export function Tile({ of }: { of: string }) {
  if (Own[of]) return <i className="tile" aria-hidden="true">{Own[of]}</i>;
  const [icon, look] = Look[of]!; return <i className="tile glyph" aria-hidden="true" style={{ background: `linear-gradient(${look})` }}>{icons[icon]}</i>;
}
