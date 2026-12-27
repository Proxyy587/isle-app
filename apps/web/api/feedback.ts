// Feedback from the app and from this site, passed on to the team's Discord channel. The site itself is static files; this is the one piece that
// runs on the server, because Isle's code is public and whoever has the webhook's address can post to it, or delete it.
// The address is the environment variable DISCORD_FEEDBACK_WEBHOOK, and DISCORD_FEEDBACK_USER_ID may hold the Discord user id of
// whoever wants to be tagged. Nothing is stored or logged here.
export const LIMITS = { text: 2000, email: 200, pictures: 4, picture: 1_000_000, body: 4_400_000, sends: 5, everyMs: 10 * 60_000 };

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

/** Who sent how much lately: in memory only, so it is a brake and not a wall. */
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
  if (tooMany(req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "?")) return say(429, "often");
  try {
    const r = await fetch(hook, { method: "POST", body: message(note, process.env.DISCORD_FEEDBACK_USER_ID), signal: AbortSignal.timeout(20_000) });
    return r.ok ? say(200) : say(502, "discord");
  } catch { return say(502, "discord"); }
}
