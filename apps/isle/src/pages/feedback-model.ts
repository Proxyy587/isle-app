import type { GlyphName } from "../shell/glyphs";
// What a piece of feedback may hold. The same limits as on the server (apps/web/api/feedback.ts). Pure, so it is tested.
export const MAX_TEXT = 2000, MAX_PICTURES = 4;
/** Four of these, written as text, still fit in one request (4.4 MB). */
export const MAX_BYTES = 720_000;
/** Id, name, the question in the empty box; then its card in Settings: title, text and icon. */
export const KINDS: [string, string, string, string, string, GlyphName][] = [
  ["idea", "Idea", "What would make Isle better for you?", "Share an idea", "Something new, or something that could be nicer", "star"],
  ["problem", "Problem", "What happened, and what did you expect instead?", "Report a problem", "Something broke, looks wrong or is slow", "alert"],
  ["other", "Other", "Tell us anything.", "Say something else", "A question, or just a hello", "heart"],
];
const EMAIL = /^[^\s@<>()[\]`]+@[^\s@<>()[\]`]+\.[^\s@<>()[\]`]{2,}$/;
/** Empty is fine: the email is only for an answer. */
export const emailOk = (s: string) => { const t = s.trim(); return !t || (t.length <= 200 && EMAIL.test(t)); };
/** The size to draw a picture at: small text stays readable, and nothing is made larger. */
export function fit(w: number, h: number, most = 1920): [number, number] { const k = Math.min(1, most / Math.max(w, h, 1)); return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))]; }
/** Bytes in a data URL's base64 part. */
export const bytesOf = (url: string) => { const b = url.slice(url.indexOf(",") + 1); return Math.floor(b.length * 3 / 4) - (b.endsWith("==") ? 2 : b.endsWith("=") ? 1 : 0); };
