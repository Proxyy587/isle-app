import { brake, type Hit } from "@/lib/brake";

export const runtime = "nodejs";

/**
 * Counts for the website's feedback form, so that nobody can flood the team (apps/web/api/feedback.ts asks here before it passes a
 * message on). Body: { hits: [[key, windowMs, max], ...] }. Answer: { over } is the place of the first limit that is used up, or -1.
 * The keys are made with a secret of the website, so nobody else can use up somebody's turn: they can only count keys of their own.
 */
export async function POST(req: Request) {
  let hits: Hit[] = [];
  try {
    const raw = (await req.json() as { hits?: unknown }).hits;
    if (Array.isArray(raw) && raw.length && raw.length <= 6 && raw.every((h) => Array.isArray(h) && h.length === 3 && typeof h[0] === "string" && /^[0-9a-f]{64}$/.test(h[0])
      && Number.isInteger(h[1]) && h[1] >= 1000 && h[1] <= 86_400_000 && Number.isInteger(h[2]) && h[2] >= 1 && h[2] <= 1000)) hits = raw as Hit[];
  } catch { /* not JSON */ }
  if (!hits.length) return Response.json({ error: "form" }, { status: 400 });
  return Response.json({ over: await brake(hits) });
}
