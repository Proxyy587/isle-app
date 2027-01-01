/** The public address of the site. Set NEXT_PUBLIC_SITE_URL when building for your real domain (no trailing slash). */
export const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.isleapp.site").replace(/\/$/, "");
export const UPDATED = "17 December 2026";
export const GH = "https://github.com/Proxyy587/isle-app";
/** The public repository that holds every release and nothing else. The code is in GH, which visitors cannot open. */
export const DOWNLOADS = "https://github.com/wannabeOSS/isle";

export const COFFEE_URL = "https://buymeacoffee.com/proxyy";
export const MAC_ZIP = "/downloads/Isle-mac.zip";
/** The demo app. Hosts that drop ".html" (Vercel) only serve the folder URL; the dev server only serves the file. */
export const APP = process.env.NODE_ENV === "production" ? "/app/" : "/app/index.html";
/** Post a message to every embedded Isle on the page. */
export function sendAll(m: { isle: string; id: string }, only?: string) {
  document.querySelectorAll<HTMLIFrameElement>("iframe[data-isle]").forEach((f) => { if (!only || f.id === only) try { f.contentWindow?.postMessage(m, "*"); } catch {} });
}

/** Where the stats app lives (no trailing slash). Production builds use stats.isleapp.site; set NEXT_PUBLIC_STATS_URL to override, or to "" semantics by pointing it elsewhere. Dev builds count nothing. */
export const STATS = (process.env.NEXT_PUBLIC_STATS_URL ?? (process.env.NODE_ENV === "production" ? "https://stats.isleapp.site" : "")).replace(/\/$/, "");
