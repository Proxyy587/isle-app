// Pure scheduling for the opt-in install ping (shell/ping.ts). No browser or OS access, so it is unit tested.
export const DAY_MS = 24 * 3600_000;

/** True when a ping should go out now. Pure: `lastSent` is when the last one succeeded (null: never); a failed try is
 *  not repeated until the next launch (`failedThisRun`), so a server that is down never gets hammered. */
export function pingDue(on: boolean, now: number, lastSent: number | null, failedThisRun = false): boolean {
  if (!on || failedThisRun) return false;
  if (lastSent === null || !Number.isFinite(lastSent)) return true;
  return lastSent > now || now - lastSent >= DAY_MS; // a clock set back counts as due rather than waiting for years
}
