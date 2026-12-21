import { createHash, createHmac } from "node:crypto";

const BOTS = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|curl|wget|python-requests|vercel/i;
export const isBot = (ua: string) => !ua || BOTS.test(ua);

/**
 * An anonymous id that changes every day. It is a hash of the day, the address and the browser, with a secret salt, so it
 * can count unique visitors within a day but cannot be traced back to a person, and cannot link one day to the next.
 * The address itself is never stored.
 */
export function visitorId(ip: string, ua: string, now = new Date()): string {
  const day = now.toISOString().slice(0, 10);
  const salt = createHmac("sha256", process.env.STATS_SECRET || "dev-secret").update(day).digest("hex");
  return createHash("sha256").update(`${salt}|${ip}|${ua}`).digest("hex").slice(0, 24);
}

export function parseUA(ua: string): { browser: string; os: string; device: string } {
  const browser = /edg\//i.test(ua) ? "Edge" : /opr\/|opera/i.test(ua) ? "Opera" : /firefox/i.test(ua) ? "Firefox" : /chrome|crios/i.test(ua) ? "Chrome" : /safari/i.test(ua) ? "Safari" : "Other";
  const os = /windows/i.test(ua) ? "Windows" : /iphone|ipad|ipod/i.test(ua) ? "iOS" : /android/i.test(ua) ? "Android" : /mac os x|macintosh/i.test(ua) ? "macOS" : /linux|x11/i.test(ua) ? "Linux" : "Other";
  const device = /ipad|tablet/i.test(ua) ? "Tablet" : /mobi|iphone|android/i.test(ua) ? "Mobile" : "Desktop";
  return { browser, os, device };
}

/** "https://www.google.com/search?q=x" -> "google.com". Empty for direct visits and for the site itself. */
export function referrerHost(ref: string | undefined, selfHosts: string[]): string {
  if (!ref) return "";
  try {
    const h = new URL(ref).hostname.replace(/^www\./, "");
    return selfHosts.includes(h) ? "" : h;
  } catch { return ""; }
}

export function clientIp(h: Headers): string {
  return (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "0.0.0.0";
}
