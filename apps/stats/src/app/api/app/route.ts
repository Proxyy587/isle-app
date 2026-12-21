import { recordInstall } from "@/lib/db";

export const runtime = "nodejs";

const OS = new Set(["macos", "windows", "linux"]);
const ARCH = new Set(["aarch64", "x86_64"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The opt-in install ping from the Isle app: { id, v, os, arch }. Nothing else is read or stored. The country comes from the
 * request's network edge, the address itself is never kept. Always 204, so the app never has anything to retry or show.
 */
export async function POST(req: Request) {
  try {
    const b = (await req.json()) as { id?: unknown; v?: unknown; os?: unknown; arch?: unknown };
    const id = typeof b.id === "string" ? b.id : "", v = typeof b.v === "string" ? b.v.slice(0, 20) : "", os = typeof b.os === "string" ? b.os : "", arch = typeof b.arch === "string" ? b.arch : "";
    if (UUID.test(id) && /^[0-9A-Za-z.+-]{1,20}$/.test(v) && OS.has(os) && ARCH.has(arch)) {
      await recordInstall({ id: id.toLowerCase(), version: v, os, arch, country: req.headers.get("x-vercel-ip-country") ?? "" });
    }
  } catch { /* a bad ping is dropped */ }
  return new Response(null, { status: 204 });
}
