// What the closed island shows, and where. On a Mac with a notch the camera housing is wide enough to host more than one
// thing: the main activity lives in the notch itself and the others sit as small capsules beside it ("wings"). Without a
// notch, or with one thing going on, the old single pill is used. Pure, so it is tested.
export type Kind = "voice" | "music" | "timer" | "agents";
export interface Plan {
  /** In the island body (the notch, stretched into wings when something is there). */
  center: Kind | null;
  /** A capsule left or right of the notch. */
  left: Kind | null;
  right: Kind | null;
  any: boolean;
}

/** Who wins the single pill when side pills are off or only one thing is happening. */
const SINGLE: Kind[] = ["voice", "music", "timer", "agents"];

export function planPills(eligible: Kind[], side: boolean): Plan {
  const has = (k: Kind) => eligible.includes(k);
  if (!side || eligible.length < 2) {
    const center = SINGLE.find(has) ?? null;
    return { center, left: null, right: null, any: center !== null };
  }
  // Fixed homes, so a pill never jumps sides when another one comes or goes: music left, agents right, voice and timer in the notch.
  const center: Kind | null = has("voice") ? "voice" : has("timer") ? "timer" : null;
  const left: Kind | null = has("music") ? "music" : null;
  // Voice and a timer together: the timer takes the right capsule unless agents already have it.
  const right: Kind | null = has("agents") ? "agents" : has("timer") && center === "voice" ? "timer" : null;
  return { center, left, right, any: true };
}
