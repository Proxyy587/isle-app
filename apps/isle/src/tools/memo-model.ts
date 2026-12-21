// Voice memo: pure helpers.
/** Pick a recording format the webview supports; WebKit does mp4, Chromium webm. */
export function pickMime(supported: (m: string) => boolean): { mime: string; ext: string } | null {
  for (const [mime, ext] of [["audio/webm;codecs=opus", "webm"], ["audio/webm", "webm"], ["audio/mp4", "mp4"], ["audio/ogg;codecs=opus", "ogg"]] as const) if (supported(mime)) return { mime, ext };
  return null;
}
export function mimeForExt(ext: string): string { return ext === "mp4" || ext === "m4a" ? "audio/mp4" : ext === "ogg" ? "audio/ogg" : ext === "wav" ? "audio/wav" : "audio/webm"; }
export const extOf = (name: string) => name.slice(name.lastIndexOf(".") + 1);
export function clock(sec: number): string {
  const s = Math.max(0, Math.floor(sec)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
export function sizeLabel(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : bytes < 1048576 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1048576).toFixed(1)} MB`;
}
/** "Today 14:05", "Yesterday 09:30", or "12 Mar". `at` is epoch seconds. */
export function whenLabel(at: number, now = Date.now()): string {
  const d = new Date(at * 1000), n = new Date(now), day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const t = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  const diff = Math.round((day(n) - day(d)) / 864e5);
  return diff === 0 ? `Today ${t}` : diff === 1 ? `Yesterday ${t}` : d.toLocaleDateString([], { day: "numeric", month: "short" });
}
