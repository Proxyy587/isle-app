const list = () => (process.env.ALLOWED_ORIGINS ?? "https://isleapp.site,https://www.isleapp.site").split(",").map((s) => s.trim()).filter(Boolean);

/** The origin to echo back, or null if this site may not send events. Localhost is allowed outside production. */
export function allowed(origin: string | null): string | null {
  if (!origin) return null;
  if (list().includes(origin)) return origin;
  if (process.env.NODE_ENV !== "production" && /^http:\/\/localhost:\d+$/.test(origin)) return origin;
  return null;
}

export const selfHosts = () => list().map((o) => { try { return new URL(o).hostname.replace(/^www\./, ""); } catch { return ""; } }).filter(Boolean);

export const corsHeaders = (origin: string): Record<string, string> => ({
  "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type", "Vary": "Origin", "Access-Control-Max-Age": "86400",
});
