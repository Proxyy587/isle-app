// Prompter: pure helpers for scripts, reading time and scroll speed.
export interface Script { id: string; title: string; text: string }

export const SPEED_MIN = 1, SPEED_MAX = 10, SIZE_MIN = 16, SIZE_MAX = 56;
export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo));

export function wordCount(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}
/** Seconds to read `words` aloud at `wpm` (150 is a relaxed speaking pace). */
export function readingSeconds(words: number, wpm = 150): number {
  return words <= 0 ? 0 : Math.round((words / wpm) * 60);
}
export function formatDuration(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60), s = sec % 60;
  return s ? `${m}m ${s}s` : `${m}m`;
}
/** "132 words · 53s" */
export function scriptSummary(text: string, wpm = 150): string {
  const w = wordCount(text);
  return `${w} ${w === 1 ? "word" : "words"} · ${formatDuration(readingSeconds(w, wpm))}`;
}
/** Scroll speed 1..10 as pixels per second (1 is slow, 10 brisk). */
export const pxPerSecond = (speed: number) => Math.round(8 + (clamp(speed, SPEED_MIN, SPEED_MAX) - 1) * 10);

export function titleOf(text: string): string {
  const first = text.split("\n").find((l) => l.trim())?.trim() ?? "";
  return first ? (first.length > 32 ? first.slice(0, 31) + "…" : first) : "Untitled";
}
export function addScript(list: Script[], id: string, text = ""): Script[] {
  return [{ id, title: titleOf(text), text }, ...list];
}
export function updateScript(list: Script[], id: string, text: string): Script[] {
  return list.map((s) => (s.id === id ? { ...s, text, title: titleOf(text) } : s));
}
export function removeScript(list: Script[], id: string): Script[] {
  return list.filter((s) => s.id !== id);
}
export const SAMPLE_SCRIPT = "Welcome back. Today I want to show you three small changes that make the notch feel calmer.\n\nFirst, everything you need sits one tap away. Second, nothing leaves your Mac unless you say so. Third, it stays out of the way until you want it.\n\nLet's get started.";
