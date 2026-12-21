import { checkPassword, COOKIE, makeToken } from "@/lib/auth";

export async function POST(req: Request) {
  const form = await req.formData();
  const ok = checkPassword(String(form.get("password") ?? ""));
  const dest = new URL(ok ? "/" : "/login?bad=1", req.url);
  const res = Response.redirect(dest, 303);
  const out = new Response(null, { status: 303, headers: new Headers(res.headers) });
  if (ok) out.headers.append("Set-Cookie", `${COOKIE}=${makeToken()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 86400}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`);
  return out;
}
