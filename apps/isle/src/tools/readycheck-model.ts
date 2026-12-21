// Ready check: pure helpers that turn raw readings into checklist rows. Nothing here touches a device.
export type State = "ok" | "warn" | "bad" | "idle";
export interface Row { id: string; label: string; state: State; detail: string }

/** Mean brightness 0..255 of RGBA pixels (Rec. 709 luma), sampling every `step`th pixel to stay cheap. */
export function meanBrightness(rgba: ArrayLike<number>, step = 8): number {
  let sum = 0, n = 0;
  for (let i = 0; i + 2 < rgba.length; i += 4 * step) { sum += 0.2126 * rgba[i]! + 0.7152 * rgba[i + 1]! + 0.0722 * rgba[i + 2]!; n++; }
  return n ? sum / n : 0;
}
export function lightRow(b: number | null): Row {
  if (b === null) return { id: "light", label: "Light", state: "idle", detail: "Waiting for the camera" };
  const pct = Math.round((b / 255) * 100);
  if (b < 45) return { id: "light", label: "Light", state: "bad", detail: `Too dark (${pct}%). Face a window or a lamp` };
  if (b < 80) return { id: "light", label: "Light", state: "warn", detail: `A little dim (${pct}%)` };
  if (b > 215) return { id: "light", label: "Light", state: "bad", detail: `Too bright (${pct}%). Turn away from the light` };
  if (b > 185) return { id: "light", label: "Light", state: "warn", detail: `Quite bright (${pct}%)` };
  return { id: "light", label: "Light", state: "ok", detail: `Good (${pct}%)` };
}
export function diskRow(gb: number | null): Row {
  if (gb === null) return { id: "disk", label: "Free space", state: "idle", detail: "Not available here" };
  const t = `${gb >= 100 ? Math.round(gb) : gb.toFixed(1)} GB free`;
  if (gb < 5) return { id: "disk", label: "Free space", state: "bad", detail: `${t}. Not enough for a long recording` };
  if (gb < 20) return { id: "disk", label: "Free space", state: "warn", detail: t };
  return { id: "disk", label: "Free space", state: "ok", detail: t };
}
/** `device`: the label of the microphone the browser would use; `busy`: an app already recording, when the OS says. */
export function micRow(device: string | null, busy: string | null): Row {
  if (!device) return { id: "mic", label: "Microphone", state: "bad", detail: "No microphone found" };
  if (busy) return { id: "mic", label: "Microphone", state: "warn", detail: `${device}. In use by ${busy}` };
  return { id: "mic", label: "Microphone", state: "ok", detail: device };
}
/** Level 0..1 from time-domain samples (-1..1 or 0..255 centred at 128). */
export function rmsLevel(samples: ArrayLike<number>): number {
  let s = 0; const n = samples.length; if (!n) return 0;
  for (let i = 0; i < n; i++) { const v = (samples[i]! - 128) / 128; s += v * v; }
  return Math.min(1, Math.sqrt(s / n) * 3);
}
/** A row the person ticks themselves (framing, notifications): nothing is guessed. */
export const manualRow = (id: string, label: string, done: boolean, hint: string): Row => ({ id, label, state: done ? "ok" : "idle", detail: done ? "Done" : hint });
export const allReady = (rows: Row[]) => rows.every((r) => r.state === "ok" || r.state === "idle") && rows.some((r) => r.state === "ok") && !rows.some((r) => r.state === "idle" && r.id.startsWith("m-"));
