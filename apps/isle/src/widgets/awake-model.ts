// Pure logic for the Keep awake widget.
export interface AwakeChoice { id: "15m" | "1h" | "off"; label: string; secs: number | null }
export const AWAKE_CHOICES: AwakeChoice[] = [
  { id: "15m", label: "15 min", secs: 15 * 60 },
  { id: "1h", label: "1 hour", secs: 60 * 60 },
  { id: "off", label: "Until off", secs: null },
];

/** Whole seconds left until `untilMs` (never negative); null for an open-ended hold. */
export function secsLeft(untilMs: number | null, now: number): number | null {
  return untilMs == null ? null : Math.max(0, Math.ceil((untilMs - now) / 1000));
}

/** 59:59 or 1:00:00 style countdown. */
export function clockText(secs: number): string {
  const s = Math.max(0, Math.floor(secs)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const p = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(r)}` : `${m}:${p(r)}`;
}

/** What the widget says under its title. */
export function awakeLine(st: { on: boolean; untilMs: number | null; supported: boolean }, now: number): string {
  if (!st.supported) return "Not available on this system";
  if (!st.on) return "Your Mac can sleep normally";
  const left = secsLeft(st.untilMs, now);
  return left == null ? "Staying awake until you turn it off" : `Staying awake · ${clockText(left)} left`;
}

/** Which choice is running: matches a timed hold to the nearest preset length, an open-ended one to "off". */
export function activeChoice(st: { on: boolean; untilMs: number | null }, startedWith: AwakeChoice["id"] | null): AwakeChoice["id"] | null {
  if (!st.on) return null;
  if (st.untilMs == null) return "off";
  return startedWith && startedWith !== "off" ? startedWith : null;
}
