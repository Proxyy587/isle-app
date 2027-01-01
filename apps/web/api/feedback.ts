// Feedback from the app and from this site, passed on to the team's Discord channel. The site itself is static files; this is the one piece that
// runs on the server, because Isle's code is public and whoever has the webhook's address can post to it, or delete it.
// The address is the environment variable DISCORD_FEEDBACK_WEBHOOK, and DISCORD_FEEDBACK_USER_ID may hold the Discord user id of
// whoever wants to be tagged. What people write is never stored or logged here.
import { createHmac } from "node:crypto";

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
export const LIMITS = { text: 2000, email: 200, pictures: 4, picture: 1_000_000, body: 4_400_000, sends: 3, everyMs: 10 * MIN, daily: 10, same: 3, allHour: 30, allDay: 100 };

const KINDS: Record<string, [string, number]> = { idea: ["Idea", 0x5e8bff], problem: ["Problem", 0xff6a55], other: ["Something else", 0x9a9aa2] };
const OS: Record<string, string> = { macos: "macOS", windows: "Windows", linux: "Linux" };
export const EMAIL = /^[^\s@<>()[\]`]+@[^\s@<>()[\]`]+\.[^\s@<>()[\]`]{2,}$/;

export interface Note { kind: string; text: string; email: string; app: string; pictures: { bytes: Uint8Array<ArrayBuffer>; ext: string }[] }

/** The kind of picture by its first bytes, never by what the sender calls it. */
function extOf(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  return b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 ? "png" : null;
}

/** What was sent, checked, or null when it is not something the app or the site sends. */
export function read(raw: unknown): Note | null {
  if (!raw || typeof raw !== "object") return null;
  const b = raw as Record<string, unknown>, str = (k: string) => (typeof b[k] === "string" ? (b[k] as string).trim() : "");
  const text = str("text"), email = str("email"), kind = str("kind"), v = str("v"), pics = b.pictures ?? [];
  if (!text || text.length > LIMITS.text || !Object.hasOwn(KINDS, kind)) return null;
  if (email && (email.length > LIMITS.email || !EMAIL.test(email))) return null;
  if (!Array.isArray(pics) || pics.length > LIMITS.pictures) return null;
  const pictures: Note["pictures"] = [];
  for (const p of pics) {
    if (typeof p !== "string" || p.length > LIMITS.picture * 1.4) return null;
    const bytes = new Uint8Array(Buffer.from(p, "base64")), ext = extOf(bytes);
    if (!ext || bytes.length > LIMITS.picture) return null;
    pictures.push({ bytes, ext });
  }
  const arch = str("arch");
  const app = str("os") === "web" ? "From the website" : [/^[0-9A-Za-z.+-]{1,20}$/.test(v) ? `Isle ${v}` : "Isle", OS[str("os")] ?? "", arch === "aarch64" ? "ARM" : arch === "x86_64" ? "x64" : ""].filter(Boolean).join(" · ");
  return { kind, text, email, app, pictures };
}

/** The Discord message: a card with the words, and the pictures below it. It tags `ping` and nobody else, whatever is written. */
export function message(n: Note, ping = ""): FormData {
  const [title, color] = KINDS[n.kind]!, f = new FormData(), who = /^\d{15,22}$/.test(ping.trim()) ? ping.trim() : "";
  f.set("payload_json", JSON.stringify({
    username: "Isle feedback", ...(who ? { content: `<@${who}>` } : {}), allowed_mentions: { parse: [], ...(who ? { users: [who] } : {}) },
    embeds: [{ title, description: n.text, color, fields: n.email ? [{ name: "Reply to", value: n.email }] : [], footer: { text: n.app }, timestamp: new Date().toISOString() }],
  }));
  n.pictures.forEach((p, i) => f.set(`files[${i}]`, new Blob([p.bytes]), `picture-${i + 1}.${p.ext}`));
  return f;
}

/** One sender. A home or phone with IPv6 has a whole range of addresses, so the range counts as one. */
export function sender(h: Headers): string {
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "?";
  if (!ip.includes(":") || ip.includes(".")) return ip.slice(ip.lastIndexOf(":") + 1);
  const [a = "", b] = ip.toLowerCase().split("::"), left = a ? a.split(":") : [], right = b ? b.split(":") : [];
  const all = b === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":");
}

/**
 * The counts that last, shared by every copy of this function: the stats app keeps them (apps/stats, /api/brake). It gets scrambled
 * codes, never an address or a word of the message, and forgets each when its time is over. The webhook's address is the secret they are
 * made with, so nobody else can make them. Answers "" (go on), "often" (this person), "same" (this text) or "full" (everybody together).
 * When the stats app does not answer, the count in memory below is what is left: feedback is not lost because of it.
 */
export async function used(secret: string, who: string, text: string): Promise<"" | "often" | "same" | "full"> {
  const key = (k: string) => createHmac("sha256", secret).update(`feedback|${k}`).digest("hex"), words = text.toLowerCase().replace(/\s+/g, " ");
  const hits: [string, number, number, "often" | "same" | "full"][] = [
    [key(`few|${who}`), LIMITS.everyMs, LIMITS.sends, "often"], [key(`day|${who}`), DAY, LIMITS.daily, "often"], [key(`text|${words}`), DAY, LIMITS.same, "same"],
    [key("all hour"), HOUR, LIMITS.allHour, "full"], [key("all day"), DAY, LIMITS.allDay, "full"],
  ];
  try {
    const r = await fetch(`${process.env.FEEDBACK_BRAKE_URL ?? "https://stats.isleapp.site"}/api/brake`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ hits: hits.map((h) => h.slice(0, 3)) }), signal: AbortSignal.timeout(4000) });
    if (!r.ok) throw r.status;
    return hits[((await r.json()) as { over: number }).over]?.[3] ?? "";
  } catch (e) { console.error("feedback: no shared count,", e instanceof Error ? e.name : e); return ""; }
}

/** The same for one person, in memory: quick, and still there when the shared count is not. */
const recent = new Map<string, number[]>();
export function tooMany(who: string, now = Date.now()): boolean {
  if (recent.size > 5000) for (const [k, l] of recent) if (now - l[l.length - 1]! > LIMITS.everyMs) recent.delete(k);
  const l = (recent.get(who) ?? []).filter((t) => now - t < LIMITS.everyMs);
  if (l.length >= LIMITS.sends) { recent.set(who, l); return true; }
  recent.set(who, [...l, now]); return false;
}

const say = (status: number, error?: string) => Response.json(error ? { error } : { ok: true }, { status });

export async function POST(req: Request): Promise<Response> {
  const hook = process.env.DISCORD_FEEDBACK_WEBHOOK;
  if (!hook) return say(503, "off");
  // Only the app and this site send this. A page on another site cannot use this type without asking first, and is never told yes.
  if (!req.headers.get("content-type")?.startsWith("application/json")) return say(415, "type");
  if (Number(req.headers.get("content-length") ?? 0) > LIMITS.body) return say(413, "size");
  let note: Note | null = null;
  try { const t = await req.text(); if (t.length > LIMITS.body) return say(413, "size"); note = read(JSON.parse(t)); } catch { /* not JSON */ }
  if (!note) return say(400, "form");
  const who = sender(req.headers);
  if (tooMany(who)) return say(429, "often");
  const over = await used(hook, who, note.text);
  if (over) return say(429, over);
  try {
    const r = await fetch(hook, { method: "POST", body: message(note, process.env.DISCORD_FEEDBACK_USER_ID), signal: AbortSignal.timeout(20_000) });
    return r.ok ? say(200) : say(502, "discord");
  } catch { return say(502, "discord"); }
}
