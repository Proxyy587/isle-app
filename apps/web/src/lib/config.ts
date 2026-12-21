/** The public address of the site. Set NEXT_PUBLIC_SITE_URL when building for your real domain (no trailing slash). */
export const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://isleapp.site").replace(/\/$/, "");
export const UPDATED = "17 December 2026";
export const GH = "https://github.com/Proxyy587/isle-app";

export const COFFEE_URL = "https://buymeacoffee.com/proxyy";
export const MAC_ZIP = "/downloads/Isle-mac.zip";
export const THEMES: Record<string, [string, string]> = {
  midnight: ["#000000", "#4d9bff"], graphite: ["#121315", "#7a9bc8"], dusk: ["#17120f", "#e0905a"], moss: ["#0e1411", "#6fb58f"],
  smoke: ["#3b4350", "#4d9bff"], soft: ["#7d7090", "#b49bd8"], terminal: ["#0a1a0f", "#4fc46a"], pixel: ["#1c3a8a", "#4cc9f0"],
};
export const FLAGS: [string, string][] = [["Clipboard", "#9cc2ff"], ["Timers", "#f6c58a"], ["Alarms", "#f2a7b3"], ["Agents", "#9fd8b8"], ["Shelf", "#f5e0a0"], ["Themes", "#9cc2ff"], ["Shortcuts", "#f6c58a"], ["Pins", "#f2a7b3"], ["Search", "#9fd8b8"], ["Stopwatch", "#d3b8f0"]];
/** The demo app. Hosts that drop ".html" (Vercel) only serve the folder URL; the dev server only serves the file. */
export const APP = process.env.NODE_ENV === "production" ? "/app/" : "/app/index.html";
export const embedSrc = (page: string, extra = "", theme = "midnight") => `${APP}?demo&embed&fill&notch&theme=${theme}&page=${page}${extra}`;
/** Post a message to every embedded Isle on the page. */
export function sendAll(m: { isle: string; id: string }, only?: string) {
  document.querySelectorAll<HTMLIFrameElement>("iframe[data-isle]").forEach((f) => { if (!only || f.id === only) try { f.contentWindow?.postMessage(m, "*"); } catch {} });
}

/** Where the stats app lives (no trailing slash). Production builds use stats.isleapp.site; set NEXT_PUBLIC_STATS_URL to override, or to "" semantics by pointing it elsewhere. Dev builds count nothing. */
export const STATS = (process.env.NEXT_PUBLIC_STATS_URL ?? (process.env.NODE_ENV === "production" ? "https://stats.isleapp.site" : "")).replace(/\/$/, "");
