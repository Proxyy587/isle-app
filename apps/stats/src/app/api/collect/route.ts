import { record } from "@/lib/db";
import { allowed, corsHeaders, selfHosts } from "@/lib/cors";
import { clientIp, isBot, parseUA, referrerHost, visitorId } from "@/lib/visitor";

export const runtime = "nodejs";

export async function OPTIONS(req: Request) {
  const o = allowed(req.headers.get("origin"));
  return new Response(null, { status: o ? 204 : 403, headers: o ? corsHeaders(o) : {} });
}

/** A page view. Body: { p: "/path", r: "referrer url" }. Returns 204 always (nobody needs to know), except for a wrong origin. */
export async function POST(req: Request) {
  const origin = allowed(req.headers.get("origin"));
  if (!origin) return new Response(null, { status: 403 });
  const headers = corsHeaders(origin);
  const ua = req.headers.get("user-agent") ?? "";
  if (isBot(ua)) return new Response(null, { status: 204, headers });
  try {
    const body = (await req.json()) as { p?: unknown; r?: unknown };
    const path = typeof body.p === "string" ? body.p.slice(0, 200).split("?")[0] || "/" : "/";
    const ref = typeof body.r === "string" ? body.r.slice(0, 500) : undefined;
    await record({
      type: "view", path, referrer: referrerHost(ref, selfHosts()), country: req.headers.get("x-vercel-ip-country") ?? "",
      ...parseUA(ua), visitor: visitorId(clientIp(req.headers), ua),
    });
  } catch { /* a bad event is dropped, never an error on the visitor's page */ }
  return new Response(null, { status: 204, headers });
}
