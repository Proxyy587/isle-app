"use client";
import { useEffect } from "react";

const KEY = "isle-theme", PAPER = { light: "#ffffff", dark: "#0f1117" };
/** Runs before anything is drawn, so the page never shows up in the wrong colours: what you chose here, or else what your computer uses. */
export const THEME = `(()=>{let t=null;try{t=localStorage.getItem("${KEY}")}catch{}document.documentElement.dataset.theme=t==="light"||t==="dark"?t:matchMedia("(prefers-color-scheme:dark)").matches?"dark":"light"})()`;

function wear(theme: "light" | "dark") {
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => { m.content = PAPER[theme]; });
}
const chosen = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

/** A sun in the light, a moon in the dark: press it for the other one. */
export function ThemeButton() {
  useEffect(() => {
    const sys = matchMedia("(prefers-color-scheme:dark)"), follow = () => { if (!chosen()) wear(sys.matches ? "dark" : "light"); }, other = (e: StorageEvent) => { if (e.key === KEY && (e.newValue === "light" || e.newValue === "dark")) wear(e.newValue); };
    if (chosen()) wear(document.documentElement.dataset.theme as "light" | "dark");
    sys.addEventListener("change", follow); addEventListener("storage", other); return () => { sys.removeEventListener("change", follow); removeEventListener("storage", other); };
  }, []);
  const turn = () => {
    const to = document.documentElement.dataset.theme === "dark" ? "light" : "dark"; try { localStorage.setItem(KEY, to); } catch { /* it still changes, until the page is closed */ }
    if (document.startViewTransition && !matchMedia("(prefers-reduced-motion:reduce)").matches) document.startViewTransition(() => wear(to)); else wear(to);
  };
  return <button className="theme" type="button" aria-label="Switch between light and dark" title="Light or dark" onClick={turn}>
    <svg className="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2" /><path d="M12 2.8v2M12 19.200v2M2.800 12h2M19.200 12h2M5.500 5.500l1.400 1.400M17.100 17.100l1.400 1.400M5.500 18.500l1.400-1.400M17.100 6.900l1.400-1.400" /></svg>
    <svg className="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.200A8.300 8.300 0 0 1 9.800 4a8.300 8.300 0 1 0 10.200 10.200z" /></svg></button>;
}
