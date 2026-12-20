/** A hold shorter than this is a tap: it locks listening on until the next tap. A hold has words in it. */
export const TAP_MS = 350;
export type ReleaseOutcome = "commit" | "handsfree";
export const releaseOutcome = (heldMs: number): ReleaseOutcome => (heldMs < TAP_MS ? "handsfree" : "commit");
