// What the closed notch says when something is copied. Pure, so it is tested.
const nf = new Intl.NumberFormat("en-US");

/** "Copied" for a short snippet; for long text, how much of it: "Copied · 4,812 chars" or "Copied · 38 lines". */
export function copyLabel(text: string): string {
  const t = text.replace(/\r\n?/g, "\n").trim();
  if (!t) return "Copied";
  const lines = t.split("\n").filter((l) => l.trim()).length, chars = [...t].length;
  if (lines >= 4) return `Copied · ${nf.format(lines)} lines`;
  if (chars > 80) return `Copied · ${chars >= 10_000 ? `${Math.round(chars / 1000)}k` : nf.format(chars)} chars`;
  return "Copied";
}
