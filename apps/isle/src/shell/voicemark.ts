// The one sign of Isle's voice: in the notch, in Settings and on the welcome page.
import type { View } from "../voice/session";

export const CHECK = '<svg viewBox="0 0 12 12"><path d="M2.6 6.4 5 8.8l4.4-5.2"/></svg>';
/** Isle's voice as five bars. White moves with the person's voice, the accent colour is Isle talking, small dots are work. */
export const voiceMark = (m = "hear") => `<span class="vm" data-m="${m}" aria-hidden="true"><s></s><s></s><s></s><s></s><s></s>${CHECK}</span>`;
export const markOf = (v: View) => (v.muted && v.rest ? "off" : v.ask && v.k === "confirm" ? "ask" : v.k === "listening" ? (v.opening ? "work" : "hear") : v.aloud ? "talk" : v.k === "done" ? (v.ok ? "ok" : "bad") : "work");
