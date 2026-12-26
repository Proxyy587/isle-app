// Volume, brightness, power and devices, said in the closed notch as they change.
import type { PageCtx } from "../pages/types";
import { bridge, type SystemEvent } from "../platform/bridge";
import { glanceOf, squash } from "./system-model";

const GAP = 40; // ms between two rounds

export function startSystem(ctx: PageCtx) {
  let queue: SystemEvent[] = [], timer = 0;
  const round = () => {
    timer = 0;
    if (!queue.length) return;
    const now = squash(queue); queue = [];
    for (const e of now) { const g = glanceOf(e, ctx.settings); if (g) ctx.glance?.(g); }
    timer = setTimeout(round, GAP) as unknown as number;
  };
  // The first one shows at once; what follows within the gap waits for the next round.
  bridge.onSystem((e) => { queue.push(e); if (!timer) round(); });
}
