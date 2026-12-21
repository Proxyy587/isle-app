// Transform clip: pure text transforms. Each throws an Error with a plain message when the input does not fit.
const utf8 = new TextEncoder(), un8 = new TextDecoder("utf-8", { fatal: true });

export function b64encode(s: string): string {
  let bin = ""; for (const b of utf8.encode(s)) bin += String.fromCharCode(b);
  return btoa(bin);
}
/** Accepts standard and URL-safe base64, with or without padding. */
export function b64decode(s: string): string {
  const t = s.trim().replace(/-/g, "+").replace(/_/g, "/").replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(t)) throw new Error("That is not valid base64");
  let bin: string; try { bin = atob(t + "=".repeat((4 - (t.length % 4)) % 4)); } catch { throw new Error("That is not valid base64"); }
  try { return un8.decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))); } catch { throw new Error("The decoded bytes are not text"); }
}
export function jsonPretty(s: string): string { return JSON.stringify(parse(s), null, 2); }
export function jsonMin(s: string): string { return JSON.stringify(parse(s)); }
function parse(s: string): unknown { try { return JSON.parse(s); } catch (e) { throw new Error(`Not valid JSON: ${(e as Error).message}`); } }

/** The payload of a JWT as pretty JSON. Decode only: the signature is never checked, so do not trust it. */
export function jwtPayload(s: string): string {
  const parts = s.trim().replace(/^Bearer\s+/i, "").split(".");
  if (parts.length < 2 || parts.length > 3) throw new Error("That does not look like a JWT (three parts joined by dots)");
  let payload: unknown; try { payload = JSON.parse(b64decode(parts[1]!)); } catch { throw new Error("The payload could not be decoded"); }
  const out = JSON.stringify(payload, null, 2), p = payload as Record<string, unknown>;
  const note = ["exp", "iat", "nbf"].filter((k) => typeof p?.[k] === "number").map((k) => `${k}: ${new Date((p[k] as number) * 1000).toISOString()}`);
  return note.length ? `${out}\n\n${note.join("\n")}` : out;
}
export const urlEncode = (s: string) => encodeURIComponent(s);
export function urlDecode(s: string): string { try { return decodeURIComponent(s.trim().replace(/\+/g, " ")); } catch { throw new Error("That is not valid URL encoding"); } }

/** Unix seconds or milliseconds (told apart by size) to ISO UTC and local time. */
export function unixToDate(s: string): string {
  const t = s.trim(); if (!/^-?\d{1,16}$/.test(t)) throw new Error("Expected a number of seconds or milliseconds");
  const n = Number(t), ms = Math.abs(n) >= 1e11 ? n : n * 1000, d = new Date(ms);
  if (Number.isNaN(d.getTime())) throw new Error("That number is out of range");
  return `${d.toISOString()}\n${d.toString()}`;
}

const words = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[^A-Za-z0-9]+/).filter(Boolean);
export const upper = (s: string) => s.toUpperCase();
export const lower = (s: string) => s.toLowerCase();
export const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s\-_(])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
export const camelCase = (s: string) => words(s).map((w, i) => (i ? w[0]!.toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase())).join("");
export const snakeCase = (s: string) => words(s).map((w) => w.toLowerCase()).join("_");
export const kebabCase = (s: string) => words(s).map((w) => w.toLowerCase()).join("-");

export interface Transform { id: string; label: string; run(s: string): string }
export const TRANSFORMS: Transform[] = [
  { id: "json", label: "JSON pretty", run: jsonPretty }, { id: "jsonmin", label: "JSON minify", run: jsonMin },
  { id: "jwt", label: "JWT payload", run: jwtPayload },
  { id: "urlenc", label: "URL encode", run: urlEncode }, { id: "urldec", label: "URL decode", run: urlDecode },
  { id: "b64enc", label: "Base64 encode", run: b64encode }, { id: "b64dec", label: "Base64 decode", run: b64decode },
  { id: "unix", label: "Unix time → date", run: unixToDate },
  { id: "upper", label: "UPPER", run: upper }, { id: "lower", label: "lower", run: lower }, { id: "title", label: "Title Case", run: titleCase },
  { id: "camel", label: "camelCase", run: camelCase }, { id: "snake", label: "snake_case", run: snakeCase }, { id: "kebab", label: "kebab-case", run: kebabCase },
];
