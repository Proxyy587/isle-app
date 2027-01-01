/** What the feedback form may hold. The same limits as on the server (api/feedback.ts); feedback.test.ts compares them. */
export const MAX_TEXT = 2000, MAX_PICTURES = 4;
/** Four of these, written as text, still fit in one request. */
export const MAX_BYTES = 720_000;
export type Kind = "idea" | "problem" | "other";
export const KINDS: { id: Kind; name: string; ask: string; title: string; about: string }[] = [
  { id: "idea", name: "Idea", ask: "What would make Isle better for you?", title: "Share an idea", about: "Something new, or something that could be nicer" },
  { id: "problem", name: "Problem", ask: "What happened, and what did you expect instead?", title: "Report a problem", about: "Something broke, looks wrong or is slow" },
  { id: "other", name: "Other", ask: "Tell us anything.", title: "Say something else", about: "A question, or just a hello" },
];
const EMAIL = /^[^\s@<>()[\]`]+@[^\s@<>()[\]`]+\.[^\s@<>()[\]`]{2,}$/;
/** Empty is fine: the email is only for an answer. */
export const emailOk = (s: string) => { const t = s.trim(); return !t || (t.length <= 200 && EMAIL.test(t)); };

/** Smaller, and drawn anew: where and when a photo was taken does not go along. */
export async function shrink(f: Blob): Promise<string> {
  const src = URL.createObjectURL(f), img = new Image(); img.src = src;
  try {
    try { await img.decode(); } catch { throw "This picture cannot be opened here. Try a PNG or JPEG"; }
    const k = Math.min(1, 1920 / Math.max(img.naturalWidth, img.naturalHeight, 1)), c = document.createElement("canvas");
    let w = Math.max(1, Math.round((img.naturalWidth || 800) * k)), h = Math.max(1, Math.round((img.naturalHeight || 800) * k));
    for (let q = 0.86; ; q = Math.max(0.6, q - 0.1)) {
      c.width = w; c.height = h; const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
      const out = c.toDataURL("image/jpeg", q); if ((out.length - out.indexOf(",") - 1) * 3 / 4 <= MAX_BYTES) return out;
      if (q <= 0.6) { w = Math.max(1, Math.round(w * 0.8)); h = Math.max(1, Math.round(h * 0.8)); }
    }
  } finally { URL.revokeObjectURL(src); }
}

/** Sends it to this site's own function, which passes it on. Throws the words to show when it did not work. */
export async function sendFeedback(n: { kind: Kind; text: string; email: string; pictures: string[] }) {
  let status = 0, why = "";
  try { const r = await fetch("/api/feedback/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...n, os: "web", pictures: n.pictures.map((p) => p.slice(p.indexOf(",") + 1)) }), signal: AbortSignal.timeout(60_000) }); status = r.status; if (status === 429) why = ((await r.json().catch(() => ({}))) as { error?: string }).error ?? ""; }
  catch { throw "It could not be sent. Check your connection and try again"; }
  if (status === 429) throw why === "same" ? "We already have this one. Thank you" : why === "full" ? "A lot of feedback is coming in right now. Your words are still here, try again later" : "That is a lot of feedback. Your words are still here, try again later";
  if (status === 413) throw "The pictures are too large together. Remove one and try again";
  if (status !== 200) throw "It could not be delivered. Your words are still here, try again later";
}
