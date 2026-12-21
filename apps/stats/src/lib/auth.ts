import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

const NAME = "isle_stats";
const secret = () => process.env.STATS_SECRET || "dev-secret";
const sign = (v: string) => createHmac("sha256", secret()).update(v).digest("hex");

export function checkPassword(given: string): boolean {
  const want = process.env.STATS_PASSWORD;
  if (!want) return process.env.NODE_ENV !== "production" && given === "dev"; // never open in production without a password
  const a = Buffer.from(given), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** "<expiry ms>.<signature>", valid for 30 days. */
export function makeToken(): string { const exp = String(Date.now() + 30 * 864e5); return `${exp}.${sign(exp)}`; }

export function validToken(t: string | undefined): boolean {
  if (!t) return false;
  const [exp, sig] = t.split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const a = Buffer.from(sig), b = Buffer.from(sign(exp));
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function signedIn(): Promise<boolean> { return validToken((await cookies()).get(NAME)?.value); }
export const COOKIE = NAME;
