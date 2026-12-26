// Two fingers sideways on the closed notch: one gesture, one skip. Pure: the time comes in from outside.
const GO = 42, QUIET = 160;
export class Swipe {
  private acc = 0; private last = -Infinity; private done = false; private mag = 0;
  /** 1 for the next song, -1 for the one before, 0 for nothing yet. */
  move(dx: number, dy: number, now: number): 1 | -1 | 0 {
    const gap = now - this.last, mag = Math.abs(dx); this.last = now;
    // After a skip the fingers have left but the wheel runs on: wait until it is quiet, or a clearly new push comes.
    if (gap > QUIET || (this.done && gap > 60 && mag > this.mag * 1.6 + 6)) { this.acc = 0; this.done = false; }
    this.mag = mag;
    if (this.done || mag <= Math.abs(dy) * 1.2) return 0;
    if (Math.sign(dx) !== Math.sign(this.acc)) this.acc = 0;
    this.acc += dx;
    if (Math.abs(this.acc) < GO) return 0;
    this.done = true; return this.acc > 0 ? 1 : -1;
  }
}
