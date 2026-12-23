import type { SceneId } from "@/components/Scene";

/** The public address of the site. Set NEXT_PUBLIC_SITE_URL when building for your real domain (no trailing slash). */
export const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://isleapp.site").replace(/\/$/, "");
export const UPDATED = "17 December 2026";
export const GH = "https://github.com/Proxyy587/isle-app";

export const COFFEE_URL = "https://buymeacoffee.com/proxyy";
export const MAC_ZIP = "/downloads/Isle-mac.zip";
/** The app's eight themes. `swatch` is the island's own colour; `scene` is the wallpaper the site puts behind it (see Scene.tsx). */
export type ThemeId = "midnight" | "graphite" | "dusk" | "moss" | "smoke" | "soft" | "terminal" | "pixel";
export const THEMES: Record<ThemeId, { name: string; swatch: string; scene: SceneId }> = {
  midnight: { name: "Midnight", swatch: "#000000", scene: "day" },
  graphite: { name: "Graphite", swatch: "#121315", scene: "night" },
  dusk: { name: "Dusk", swatch: "#17120f", scene: "dusk" },
  moss: { name: "Moss", swatch: "#0e1411", scene: "dawn" },
  smoke: { name: "Smoke", swatch: "#3b4350", scene: "ridge" },
  soft: { name: "Soft", swatch: "#7d7090", scene: "dunes" },
  terminal: { name: "Terminal", swatch: "#0a1a0f", scene: "tide" },
  pixel: { name: "Pixel", swatch: "#1c3a8a", scene: "day" },
};
/** The demo app. Hosts that drop ".html" (Vercel) only serve the folder URL; the dev server only serves the file. */
export const APP = process.env.NODE_ENV === "production" ? "/app/" : "/app/index.html";
export const embedSrc = (page: string, extra = "", theme = "midnight") => `${APP}?demo&embed&fill&notch&theme=${theme}&page=${page}${extra}`;
/** Post a message to every embedded Isle on the page. */
export function sendAll(m: { isle: string; id: string }, only?: string) {
  document.querySelectorAll<HTMLIFrameElement>("iframe[data-isle]").forEach((f) => { if (!only || f.id === only) try { f.contentWindow?.postMessage(m, "*"); } catch {} });
}

/** Where the stats app lives (no trailing slash). Production builds use stats.isleapp.site; set NEXT_PUBLIC_STATS_URL to override, or to "" semantics by pointing it elsewhere. Dev builds count nothing. */
export const STATS = (process.env.NEXT_PUBLIC_STATS_URL ?? (process.env.NODE_ENV === "production" ? "https://stats.isleapp.site" : "")).replace(/\/$/, "");
