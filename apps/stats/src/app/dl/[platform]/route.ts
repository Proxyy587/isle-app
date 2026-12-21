import { record } from "@/lib/db";
import { isPlatform, latestFor } from "@/lib/github";
import { clientIp, isBot, parseUA, visitorId } from "@/lib/visitor";

export const runtime = "nodejs";

/** A tracked download: /dl/mac, /dl/mac-intel, /dl/win, /dl/linux. Counts the click, then sends the visitor to the file. */
export async function GET(req: Request, ctx: { params: Promise<{ platform: string }> }) {
  const { platform } = await ctx.params;
  if (!isPlatform(platform)) return new Response("Unknown platform", { status: 404 });
  const { url, version } = await latestFor(platform);
  const ua = req.headers.get("user-agent") ?? "";
  if (!isBot(ua)) {
    const from = req.headers.get("referer");
    let path = "";
    try { path = from ? new URL(from).pathname : ""; } catch {}
    try { await record({ type: "download", platform, version, path, country: req.headers.get("x-vercel-ip-country") ?? "", ...parseUA(ua), visitor: visitorId(clientIp(req.headers), ua) }); } catch {}
  }
  return Response.redirect(url, 302);
}
