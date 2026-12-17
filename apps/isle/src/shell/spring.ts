// A damped spring defined the way designers think: `response` (seconds to settle roughly one cycle) and `damping`
// (1 = no overshoot, below 1 overshoots). Integrated with fixed sub-steps so it is stable at any frame rate.

export interface SpringSpec { response: number; damping: number }

/** Feel presets (docs/isle/design.md). */
export const SPRINGS = {
  open: { response: 0.42, damping: 0.82 },
  close: { response: 0.32, damping: 0.9 },
  content: { response: 0.3, damping: 0.88 },
  press: { response: 0.18, damping: 1 },
} as const satisfies Record<string, SpringSpec>;

export class Spring {
  value: number;
  velocity = 0;
  target: number;
  spec: SpringSpec;

  constructor(value: number, spec: SpringSpec = SPRINGS.content) {
    this.value = value;
    this.target = value;
    this.spec = spec;
  }

  /** Move toward `target` with `spec`. Velocity is kept, so interrupting mid-flight stays smooth. */
  to(target: number, spec?: SpringSpec) {
    this.target = target;
    if (spec) this.spec = spec;
  }

  /** Jump with no animation. */
  set(value: number) { this.value = value; this.target = value; this.velocity = 0; }

  get settled() { return Math.abs(this.target - this.value) < 0.05 && Math.abs(this.velocity) < 0.05; }

  /** Advance by `dt` seconds. Returns true while still moving. */
  step(dt: number): boolean {
    if (this.settled) { this.value = this.target; this.velocity = 0; return false; }
    const { response, damping } = this.spec;
    const omega = (2 * Math.PI) / Math.max(response, 0.08); // fixed 1/240 s sub-steps stay stable up to omega 480
    const k = omega * omega;
    const c = 2 * damping * omega;
    let left = Math.min(dt, 0.064);
    const h = 1 / 240;
    while (left > 1e-6) {
      const s = Math.min(h, left);
      const a = -k * (this.value - this.target) - c * this.velocity;
      this.velocity += a * s;
      this.value += this.velocity * s;
      left -= s;
    }
    return !this.settled;
  }
}
